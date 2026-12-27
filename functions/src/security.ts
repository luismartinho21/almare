import { Request } from 'express';
import { getAuth } from 'firebase-admin/auth';
import { Firestore } from 'firebase-admin/firestore';
import { timingSafeEqual } from 'crypto';

export type AlmareRole = 'admin' | 'gestor_barber' | 'gestor_beauty' | 'staff';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://almarebarberbeauty.online',
  'https://www.almarebarberbeauty.online',
];

export const getAllowedOrigins = (): string[] => {
  const raw = process.env.ALLOWED_ORIGINS?.trim();
  if (!raw || raw === '*') {
    return DEFAULT_ALLOWED_ORIGINS;
  }
  const parsed = raw
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : DEFAULT_ALLOWED_ORIGINS;
};

export const safeEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
};

// =============================================================================
// RATE LIMITER EM MEMÓRIA CONTRA FORÇA BRUTA DE PIN
// =============================================================================
const PIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const PIN_MAX_ATTEMPTS = 5;
const failedPinAttempts = new Map<string, { count: number; resetAt: number }>();

const getClientIp = (req: Request): string => {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
};

export const checkPinRateLimit = (req: Request): { allowed: boolean; retryAfterSec?: number } => {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = failedPinAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return { allowed: true };
  }
  if (entry.count >= PIN_MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
};

export const recordPinFailure = (req: Request): void => {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = failedPinAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    failedPinAttempts.set(ip, { count: 1, resetAt: now + PIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
};

export const clearPinFailures = (req: Request): void => {
  failedPinAttempts.delete(getClientIp(req));
};

// =============================================================================
// VALIDAÇÃO DE PIN NO SERVIDOR (SEM ALTERAR DADOS EXISTENTES NO FIRESTORE)
// =============================================================================
export interface VerifiedPinResult {
  role: AlmareRole;
  branch?: 'barber' | 'beauty';
  staffId?: string;
  displayName?: string;
}

export const verifyPinAgainstFirestore = async (
  db: Firestore,
  enteredPin: string
): Promise<VerifiedPinResult | null> => {
  const cleanPin = (enteredPin || '').trim();
  if (!/^\d{4,8}$/.test(cleanPin)) return null;

  // 1. Verificar PINs de gestão em `settings/businessConfig` PRIMEIRO
  const configSnap = await db.collection('settings').doc('businessConfig').get();
  const configData = (configSnap.exists ? configSnap.data() : {}) as {
    pins?: {
      adminPin?: string;
      gestorBarberPin?: string;
      gestorBeautyPin?: string;
      staffPin?: string;
    };
    gestorBarberProfile?: { name?: string };
    gestorBeautyProfile?: { name?: string };
  };

  const pins = configData.pins || {};
  if (pins.adminPin && safeEqual(cleanPin, String(pins.adminPin).trim())) {
    return { role: 'admin', displayName: 'Administrador' };
  }
  if (pins.gestorBarberPin && safeEqual(cleanPin, String(pins.gestorBarberPin).trim())) {
    return {
      role: 'gestor_barber',
      branch: 'barber',
      displayName: configData.gestorBarberProfile?.name || 'Gestor Barber',
    };
  }
  if (pins.gestorBeautyPin && safeEqual(cleanPin, String(pins.gestorBeautyPin).trim())) {
    return {
      role: 'gestor_beauty',
      branch: 'beauty',
      displayName: configData.gestorBeautyProfile?.name || 'Gestor Beauty',
    };
  }
  if (pins.staffPin && safeEqual(cleanPin, String(pins.staffPin).trim())) {
    return { role: 'staff', displayName: 'Equipa Almare' };
  }

  // 2. Verificar PIN individual de funcionário na coleção `staff`
  const staffSnap = await db.collection('staff').get();
  for (const docSnap of staffSnap.docs) {
    const data = docSnap.data() as {
      id?: string;
      pin?: string;
      name?: string;
      branch?: 'barber' | 'beauty';
    };
    if (typeof data.pin === 'string' && data.pin.trim() && safeEqual(cleanPin, data.pin.trim())) {
      return {
        role: 'staff',
        branch: data.branch,
        staffId: data.id || docSnap.id,
        displayName: data.name,
      };
    }
  }

  return null;
};

// =============================================================================
// AUTENTICAÇÃO DE ENDPOINTS PRIVADOS (FIREBASE ID TOKEN)
// =============================================================================
export const verifyAuthToken = async (
  req: Request,
  allowedRoles: AlmareRole[]
): Promise<{ ok: true; uid: string; role: AlmareRole } | { ok: false; status: number; error: string }> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Autenticação obrigatória (Bearer token em falta).' };
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return { ok: false, status: 401, error: 'Token de autenticação vazio.' };
  }

  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    const role = decoded.role as AlmareRole | undefined;
    if (!role || !allowedRoles.includes(role)) {
      return { ok: false, status: 403, error: 'Sem permissão para executar esta operação.' };
    }
    return { ok: true, uid: decoded.uid, role };
  } catch {
    return { ok: false, status: 401, error: 'Token de autenticação inválido ou expirado.' };
  }
};

// =============================================================================
// RECÁLCULO SEGURO DE PREÇO NO SERVIDOR A PARTIR DO CATÁLOGO `services`
// =============================================================================
interface ServiceCatalogDoc {
  id: string;
  price?: number;
  zoneConfig?: {
    enabled?: boolean;
    zones?: Array<{
      id?: string;
      name?: string;
      priceSupplement?: number;
    }>;
  };
  experienceConfig?: {
    enabled?: boolean;
    restaurants?: Array<{
      name?: string;
      menus?: Array<{
        name?: string;
        priceSupplement?: number;
      }>;
    }>;
  };
}

interface AppointmentPriceInput {
  serviceId?: string;
  servicePrice?: number;
  servicesList?: Array<{ id?: string }>;
  selectedZonesMap?: Record<
    string,
    Array<{ id?: string; name?: string; priceSupplement?: number }>
  >;
  experienceSelection?: {
    restaurantName?: string;
    menuName?: string;
    priceSupplement?: number;
  };
}

export const computeServerAppointmentPrice = async (
  db: Firestore,
  appointment: AppointmentPriceInput
): Promise<number> => {
  const serviceIds: string[] = [];
  if (Array.isArray(appointment.servicesList) && appointment.servicesList.length > 0) {
    for (const s of appointment.servicesList) {
      if (s && typeof s.id === 'string' && s.id.trim()) {
        serviceIds.push(s.id.trim());
      }
    }
  } else if (typeof appointment.serviceId === 'string' && appointment.serviceId.trim()) {
    serviceIds.push(appointment.serviceId.trim());
  }

  if (serviceIds.length === 0) {
    return 0;
  }

  const refs = serviceIds.map(id => db.collection('services').doc(id));
  const snaps = await db.getAll(...refs);

  let catalogTotal = 0;
  let validSupplement = 0;
  let validZoneSupplement = 0;

  for (const snap of snaps) {
    if (!snap.exists) continue;
    const svc = snap.data() as ServiceCatalogDoc;
    const price = Number(svc.price);
    if (Number.isFinite(price) && price > 0) {
      catalogTotal += price;
    }

    // Valida suplementos de zonas selecionadas contra o catálogo oficial do serviço
    const chosenZones = appointment.selectedZonesMap?.[snap.id];
    if (
      Array.isArray(chosenZones) &&
      chosenZones.length > 0 &&
      svc.zoneConfig?.enabled &&
      Array.isArray(svc.zoneConfig.zones)
    ) {
      for (const cz of chosenZones) {
        const matchedZone = svc.zoneConfig.zones.find(
          z => (z.id && cz.id && z.id === cz.id) || (z.name && cz.name && z.name === cz.name)
        );
        const zSup = Number(matchedZone?.priceSupplement);
        if (Number.isFinite(zSup) && zSup > 0) {
          validZoneSupplement += zSup;
        }
      }
    }

    // Valida suplemento de experiência contra os menus oficiais configurados no serviço
    if (
      appointment.experienceSelection &&
      svc.experienceConfig?.enabled &&
      Array.isArray(svc.experienceConfig.restaurants)
    ) {
      for (const rest of svc.experienceConfig.restaurants) {
        if (!Array.isArray(rest.menus)) continue;
        const matchedMenu = rest.menus.find(
          m =>
            m.name === appointment.experienceSelection?.menuName &&
            Number(m.priceSupplement) >= 0
        );
        if (matchedMenu && Number.isFinite(Number(matchedMenu.priceSupplement))) {
          validSupplement = Number(matchedMenu.priceSupplement);
          break;
        }
      }
    }
  }

  // Se o serviço tiver suplemento oficial, soma-o; se não houver restaurantes configurados no catálogo
  // mas houver suplemento positivo razoável, usa-o apenas se for >= 0 e <= 500
  if (
    validSupplement === 0 &&
    appointment.experienceSelection &&
    Number.isFinite(Number(appointment.experienceSelection.priceSupplement))
  ) {
    const rawSup = Number(appointment.experienceSelection.priceSupplement);
    if (rawSup > 0 && rawSup <= 500) {
      validSupplement = rawSup;
    }
  }

  return Number((catalogTotal + validSupplement + validZoneSupplement).toFixed(2));
};
