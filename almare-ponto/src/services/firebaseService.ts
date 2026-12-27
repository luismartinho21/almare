import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInWithCustomToken } from 'firebase/auth';
import { getFirestore, collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { Appointment, ManagerPins, ManagerScope, StaffMember } from '../types';

const ALMARE_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBmW_MhPT22CWpXvQMw-S8fYLjnWUzJuIw',
  authDomain: 'almare-553e8.firebaseapp.com',
  projectId: 'almare-553e8',
  storageBucket: 'almare-553e8.firebasestorage.app',
  messagingSenderId: '982086416122',
  appId: '1:982086416122:web:47ed6463999ae67337fb43',
};

const app = getApps().length ? getApps()[0] : initializeApp(ALMARE_FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);
const VERIFY_PIN_URL = 'https://europe-west1-almare-553e8.cloudfunctions.net/stripeApi/verify-pin';

export async function signInPontoManagerWithPin(
  pin: string,
  fallbackPins: ManagerPins
): Promise<{ ok: true; scope: ManagerScope } | { ok: false; error: string }> {
  const clean = pin.trim();
  try {
    const res = await fetch(VERIFY_PIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: clean }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.customToken) {
      const role = String(data.role || '');
      if (role !== 'admin' && role !== 'gestor_barber' && role !== 'gestor_beauty') {
        return { ok: false, error: 'Apenas PIN de Gestor ou Administrador.' };
      }
      await signInWithCustomToken(auth, data.customToken);
      const scope: ManagerScope =
        role === 'gestor_barber' ? 'barber' : role === 'gestor_beauty' ? 'beauty' : 'admin';
      return { ok: true, scope };
    }
    if (res.status === 401 || res.status === 429) {
      return { ok: false, error: data?.error || 'PIN de gestor incorreto.' };
    }
  } catch {
    // Fallback offline para PINs locais se sem rede
  }

  if (clean && clean === fallbackPins.adminPin) return { ok: true, scope: 'admin' };
  if (clean && clean === fallbackPins.gestorBarberPin) return { ok: true, scope: 'barber' };
  if (clean && clean === fallbackPins.gestorBeautyPin) return { ok: true, scope: 'beauty' };
  return { ok: false, error: 'PIN de gestor incorreto.' };
}

export const DEFAULT_MANAGER_PINS: ManagerPins = {
  adminPin: '9999',
  gestorBarberPin: '1111',
  gestorBeautyPin: '2222',
};

export interface AlmareCloudData {
  staff: StaffMember[];
  appointments: Appointment[];
  managerPins: ManagerPins;
  connected: boolean;
}

export async function fetchAlmareCloudData(): Promise<AlmareCloudData> {
  try {
    // 1. Carrega equipa e configurações (leitura pública autorizada nas firestore.rules)
    const [staffSnap, configSnap] = await Promise.all([
      getDocs(collection(db, 'staff')),
      getDoc(doc(db, 'settings', 'businessConfig')),
    ]);

    const staff: StaffMember[] = staffSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        branch: data.branch === 'beauty' ? 'beauty' : 'barber',
        name: String(data.name || 'Sem nome'),
        roleTitle: String(data.roleTitle || 'Colaborador'),
        phone: data.phone ? String(data.phone) : undefined,
        status: data.status || 'active',
        pin: data.pin ? String(data.pin) : undefined,
      };
    });

    // 2. Marcações completas exigem sessão autenticada (RGPD); se não autenticado, não falha a ligação Cloud
    let appointments: Appointment[] = [];
    try {
      const apptSnap = await getDocs(collection(db, 'appointments'));
      appointments = apptSnap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            branch: (data.branch === 'beauty' ? 'beauty' : 'barber') as Appointment['branch'],
            clientName: String(data.clientName || ''),
            clientPhone: String(data.clientPhone || ''),
            serviceId: String(data.serviceId || ''),
            serviceName: String(data.serviceName || ''),
            servicePrice: Number(data.servicePrice || 0),
            serviceDuration: Number(data.serviceDuration || 30),
            staffId: String(data.staffId || ''),
            staffName: String(data.staffName || ''),
            date: String(data.date || ''),
            timeSlot: String(data.timeSlot || ''),
            status: (data.status as Appointment['status']) || 'confirmed',
            notes: data.notes ? String(data.notes) : undefined,
          };
        })
        .sort((a, b) => `${b.date} ${b.timeSlot}`.localeCompare(`${a.date} ${a.timeSlot}`));
    } catch {
      appointments = [];
    }

    let managerPins = DEFAULT_MANAGER_PINS;
    if (configSnap.exists()) {
      const cfg = configSnap.data();
      if (cfg.pins) {
        managerPins = {
          adminPin: String(cfg.pins.adminPin || DEFAULT_MANAGER_PINS.adminPin),
          gestorBarberPin: String(cfg.pins.gestorBarberPin || DEFAULT_MANAGER_PINS.gestorBarberPin),
          gestorBeautyPin: String(cfg.pins.gestorBeautyPin || DEFAULT_MANAGER_PINS.gestorBeautyPin),
        };
      }
    }

    return {
      staff,
      appointments,
      managerPins,
      connected: true,
    };
  } catch (err) {
    console.warn('Falha ao sincronizar com Firebase Almare:', err);
    return {
      staff: [],
      appointments: [],
      managerPins: DEFAULT_MANAGER_PINS,
      connected: false,
    };
  }
}
