import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { Appointment, Service, StaffMember, ClientHistoryNote, BusinessConfig } from '../types';
import { INITIAL_APPOINTMENTS, INITIAL_SERVICES, INITIAL_STAFF, INITIAL_BUSINESS_CONFIG, INITIAL_ROLE_PINS } from '../constants/mockData';

const KEYS = {
  APPOINTMENTS: '@almare_appointments',
  CLIENT_OWN_BOOKINGS: '@almare_client_own_bookings',
  SERVICES: '@almare_services_v3',
  SERVICES_LEGACY: '@almare_services',
  DELETED_SERVICES: '@almare_deleted_services',
  STAFF: '@almare_staff',
  CLIENT_HISTORY: '@almare_client_history',
  CONFIG: '@almare_business_config',
};

// Memory fallback store if storage fails
let memoryStore: Record<string, string> = {};

const getItem = async (key: string): Promise<string | null> => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      const val = window.localStorage.getItem(key);
      if (val !== null) return val;
    } catch {
      // LocalStorage access restricted
    }
    return memoryStore[key] || null;
  }

  try {
    const val = await AsyncStorage.getItem(key);
    if (val !== null) return val;
  } catch {
    // AsyncStorage failed, fall back to memoryStore
  }
  return memoryStore[key] || null;
};

const setItem = async (key: string, value: string): Promise<void> => {
  // Always update memory store immediately
  memoryStore[key] = value;

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(key, value);
    } catch (err) {
      console.warn(`[storageHelper] window.localStorage.setItem failed for key ${key}:`, err);
      // If QuotaExceededError occurs, clean legacy keys and retry once
      try {
        window.localStorage.removeItem(KEYS.SERVICES_LEGACY);
        window.localStorage.setItem(key, value);
      } catch {
        // Fallback safely to memoryStore without crashing
      }
    }
    return;
  }

  try {
    await AsyncStorage.setItem(key, value);
  } catch (err) {
    console.warn(`[storageHelper] AsyncStorage.setItem failed for key ${key}:`, err);
  }
};

// --- APPOINTMENTS ---
export const loadAppointments = async (): Promise<Appointment[]> => {
  const json = await getItem(KEYS.APPOINTMENTS);
  if (!json) {
    await saveAppointments(INITIAL_APPOINTMENTS);
    return INITIAL_APPOINTMENTS;
  }
  try {
    const stored: Appointment[] = JSON.parse(json);
    return Array.isArray(stored) ? stored : INITIAL_APPOINTMENTS;
  } catch (e) {
    return INITIAL_APPOINTMENTS;
  }
};

export const saveAppointments = async (appointments: Appointment[]): Promise<void> => {
  await setItem(KEYS.APPOINTMENTS, JSON.stringify(appointments));
};

export const addAppointment = async (appointment: Appointment): Promise<Appointment[]> => {
  const existing = await loadAppointments();
  const updated = [appointment, ...existing];
  await saveAppointments(updated);
  return updated;
};

// --- CLIENT OWN BOOKINGS (Device-local, RGPD safe) ---
export const loadClientOwnBookings = async (): Promise<Appointment[]> => {
  const json = await getItem(KEYS.CLIENT_OWN_BOOKINGS);
  if (!json) return [];
  try {
    const parsed: Appointment[] = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const saveClientOwnBooking = async (booking: Appointment): Promise<Appointment[]> => {
  const existing = await loadClientOwnBookings();
  const filtered = existing.filter(b => b.id !== booking.id);
  const updated = [booking, ...filtered].slice(0, 30);
  await setItem(KEYS.CLIENT_OWN_BOOKINGS, JSON.stringify(updated));
  return updated;
};

// Track IDs of user-deleted services to prevent them from resurrecting
export const trackDeletedServiceId = async (id: string): Promise<void> => {
  try {
    const raw = await getItem(KEYS.DELETED_SERVICES);
    const set: string[] = raw ? JSON.parse(raw) : [];
    if (!set.includes(id)) {
      set.push(id);
      await setItem(KEYS.DELETED_SERVICES, JSON.stringify(set));
    }
  } catch (e) {
    // ignore
  }
};

export const getDeletedServiceIds = async (): Promise<Set<string>> => {
  try {
    const raw = await getItem(KEYS.DELETED_SERVICES);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch (e) {
    return new Set();
  }
};

// --- SERVICES ---
export const loadServices = async (): Promise<Service[]> => {
  let json = await getItem(KEYS.SERVICES);
  if (!json) {
    // Check legacy key
    json = await getItem(KEYS.SERVICES_LEGACY);
  }
  if (!json) {
    await saveServices(INITIAL_SERVICES);
    return INITIAL_SERVICES;
  }
  try {
    let stored: Service[] = JSON.parse(json);
    let changed = false;

    // Map of initial services by id
    const initialMap = new Map<string, Service>(INITIAL_SERVICES.map(s => [s.id, s]));

    // Reconcile stored services: ensure updated compatibleExtraIds and categories from INITIAL_SERVICES
    stored = stored.map(s => {
      const initial = initialMap.get(s.id);
      if (initial) {
        let itemUpdated = false;
        const newObj = { ...s };

        if (!newObj.compatibleExtraIds || newObj.compatibleExtraIds.length === 0) {
          if (initial.compatibleExtraIds && initial.compatibleExtraIds.length > 0) {
            newObj.compatibleExtraIds = initial.compatibleExtraIds;
            itemUpdated = true;
          }
        }

        if (s.branch === 'beauty' && (s.category === 'Cabelo' || s.category === 'Combos')) {
          newObj.category = initial.category;
          itemUpdated = true;
        }

        if ((s.id === 'b-romance' || s.id === 'be-romance' || s.experienceConfig?.enabled) && s.category === 'Experiências') {
          newObj.category = 'Signature';
          itemUpdated = true;
        }

        if (itemUpdated) {
          changed = true;
          return newObj;
        }
      }
      return s;
    });

    // Ensure any newly added initial services exist, BUT exclude any explicitly deleted by the user
    const deletedIds = await getDeletedServiceIds();
    const storedIds = new Set(stored.map(s => s.id));
    const missing = INITIAL_SERVICES.filter(s => !storedIds.has(s.id) && !deletedIds.has(s.id));
    if (missing.length > 0) {
      stored = [...stored, ...missing];
      changed = true;
    }

    if (changed || !(await getItem(KEYS.SERVICES))) {
      await saveServices(stored);
    }
    return stored;
  } catch (e) {
    return INITIAL_SERVICES;
  }
};

export const saveServices = async (services: Service[]): Promise<void> => {
  await setItem(KEYS.SERVICES, JSON.stringify(services));
};

// --- STAFF ---
export const loadStaff = async (): Promise<StaffMember[]> => {
  const json = await getItem(KEYS.STAFF);
  if (!json) {
    await saveStaff(INITIAL_STAFF);
    return INITIAL_STAFF;
  }
  try {
    const list: StaffMember[] = JSON.parse(json);
    let updated = false;
    const patched = list.map((s, idx) => {
      let member = { ...s };
      if (!member.pin) {
        updated = true;
        const base = member.branch === 'barber' ? 1000 : 2000;
        member.pin = String(base + idx + 1);
      }
      // Migrate default hours to 09:30/12:30 & 14:00/19:00
      if (member.workingHours?.start === '09:00' || member.workingHours?.lunchStart === '12:00') {
        updated = true;
        member.workingHours = {
          ...member.workingHours,
          start: '09:30',
          lunchStart: '12:30',
          lunchEnd: '14:00',
          end: '19:00',
        };
      }
      // Auto-heal: If member has an oversized raw base64 avatar (> 75KB), sanitize it to avoid QuotaExceededError
      if (member.avatar && member.avatar.startsWith('data:image') && member.avatar.length > 75000) {
        updated = true;
        const defaultAv =
          member.branch === 'barber'
            ? 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=200'
            : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200';
        member.avatar = defaultAv;
      }
      return member;
    });
    if (updated) {
      try {
        await saveStaff(patched);
      } catch (e) {
        console.warn('Could not auto-save patched staff:', e);
      }
    }
    return patched;
  } catch (e) {
    console.error('Failed to parse staff from storage:', e);
    return INITIAL_STAFF;
  }
};

export const saveStaff = async (staff: StaffMember[]): Promise<void> => {
  await setItem(KEYS.STAFF, JSON.stringify(staff));
};

// --- CLIENT HISTORY (Staff 3 months local store) ---
export const loadClientHistory = async (): Promise<ClientHistoryNote[]> => {
  const json = await getItem(KEYS.CLIENT_HISTORY);
  if (!json) return [];
  try {
    const list: ClientHistoryNote[] = JSON.parse(json);
    // Filter history older than 90 days (3 months)
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    const validHistory = list.filter(item => new Date(item.date) >= ninetyDaysAgo);
    return validHistory;
  } catch (e) {
    return [];
  }
};

export const saveClientHistoryNote = async (note: ClientHistoryNote): Promise<ClientHistoryNote[]> => {
  const existing = await loadClientHistory();
  const updated = [note, ...existing];
  await setItem(KEYS.CLIENT_HISTORY, JSON.stringify(updated));
  return updated;
};

// --- BUSINESS CONFIG ---
const LEGACY_FAKE_PHONES = [
  '+351 912 345 678',
  '+351 912 345 679',
  '912345678',
  '912345679',
  '+351 914 098 280',
  '914 098 280',
  '914098280',
];

const OFFICIAL_OPEN_DAYS = 'Terça a Sábado\n09:30 - 12:30\n14:00 - 19:00';

const normalizeOpenDays = (val: string | undefined): string => {
  if (!val || !val.trim()) return OFFICIAL_OPEN_DAYS;
  // Substitui qualquer horário antigo guardado (ex: "09:30 - 20:00", "09:00 - 19:00", linha única antiga) pelo formato oficial
  if (
    /20:00/.test(val) ||
    /09:00/.test(val) ||
    !/12:30/.test(val) ||
    !/14:00/.test(val) ||
    val.trim() === 'Terça a Sábado: 09:30 - 12:30 e 14:00 - 19:00'
  ) {
    return OFFICIAL_OPEN_DAYS;
  }
  return val;
};

/**
 * Replaces leftover demo values (fake phones/addresses/names) and outdated hours
 * that may still be stored locally or in the cloud with the real Almare identity.
 */
export const migrateLegacyConfig = (c: BusinessConfig): BusinessConfig => {
  const fixPhone = (p: string | undefined, realPhone: string) =>
    !p || LEGACY_FAKE_PHONES.includes(p.trim()) ? realPhone : p;
  const fixMbway = (p: string | undefined, defVal: string) =>
    !p || LEGACY_FAKE_PHONES.includes(p.trim()) ? defVal : p;
  const fixAddr = (a: string | undefined, real: string) =>
    !a || /Rua Principal Almare/i.test(a) ? real : a;
  const fixName = (n: string | undefined, real: string) =>
    !n || /Para (Eles|Elas)/i.test(n) ? real : n;
  return {
    ...c,
    barberShopName: fixName(c.barberShopName, INITIAL_BUSINESS_CONFIG.barberShopName),
    barberAddress: fixAddr(c.barberAddress, INITIAL_BUSINESS_CONFIG.barberAddress),
    barberPhone: fixPhone(c.barberPhone, INITIAL_BUSINESS_CONFIG.barberPhone),
    barberOpenDays: normalizeOpenDays(c.barberOpenDays),
    beautyShopName: fixName(c.beautyShopName, INITIAL_BUSINESS_CONFIG.beautyShopName),
    beautyAddress: fixAddr(c.beautyAddress, INITIAL_BUSINESS_CONFIG.beautyAddress),
    beautyPhone: fixPhone(c.beautyPhone, INITIAL_BUSINESS_CONFIG.beautyPhone),
    beautyOpenDays: normalizeOpenDays(c.beautyOpenDays),
    mbwayPhone: fixMbway(c.mbwayPhone, INITIAL_BUSINESS_CONFIG.mbwayPhone || '963 481 900'),
    mbwayPhoneBeauty: fixMbway(c.mbwayPhoneBeauty, INITIAL_BUSINESS_CONFIG.mbwayPhoneBeauty || '967 753 040'),
    stripeEnabled: false,
    ifthenpayEnabled: c.ifthenpayEnabled !== undefined ? c.ifthenpayEnabled : true,
    ifthenpayApiBaseUrl:
      c.ifthenpayApiBaseUrl && c.ifthenpayApiBaseUrl.trim()
        ? c.ifthenpayApiBaseUrl.trim()
        : 'https://europe-west1-almare-553e8.cloudfunctions.net/ifthenpayApi',
  };
};

export const loadBusinessConfig = async (): Promise<BusinessConfig> => {
  const json = await getItem(KEYS.CONFIG);
  if (!json) {
    await saveBusinessConfig(INITIAL_BUSINESS_CONFIG);
    return INITIAL_BUSINESS_CONFIG;
  }
  try {
    const parsed = JSON.parse(json);
    const updatedConfig: BusinessConfig = {
      ...INITIAL_BUSINESS_CONFIG,
      ...parsed,
      barberOpenDays: (parsed.barberOpenDays || INITIAL_BUSINESS_CONFIG.barberOpenDays).replace('09:00 - 12:00', '09:30 - 12:30'),
      beautyOpenDays: (parsed.beautyOpenDays || INITIAL_BUSINESS_CONFIG.beautyOpenDays).replace('09:00 - 12:00', '09:30 - 12:30'),
      mbwayPhone: parsed.mbwayPhone ?? INITIAL_BUSINESS_CONFIG.mbwayPhone,
      mbwayPhoneBeauty: parsed.mbwayPhoneBeauty ?? INITIAL_BUSINESS_CONFIG.mbwayPhoneBeauty,
      ibanNumber: parsed.ibanNumber ?? INITIAL_BUSINESS_CONFIG.ibanNumber,
      nibNumber: parsed.nibNumber ?? INITIAL_BUSINESS_CONFIG.nibNumber,
      multibancoEntity: parsed.multibancoEntity ?? INITIAL_BUSINESS_CONFIG.multibancoEntity,
      multibancoReference: parsed.multibancoReference ?? INITIAL_BUSINESS_CONFIG.multibancoReference,
      paymentHolder: parsed.paymentHolder ?? INITIAL_BUSINESS_CONFIG.paymentHolder,
      pins: {
        ...INITIAL_ROLE_PINS,
        ...(parsed.pins || {}),
      },
    };
    return migrateLegacyConfig(updatedConfig);
  } catch (e) {
    return INITIAL_BUSINESS_CONFIG;
  }
};

export const saveBusinessConfig = async (config: BusinessConfig): Promise<void> => {
  await setItem(KEYS.CONFIG, JSON.stringify(config));
};
