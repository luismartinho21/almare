import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInWithCustomToken, signOut } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import {
  AnamneseRecord,
  AnamneseTemplate,
  AppointmentItem,
  AuthSession,
  DEFAULT_ANAMNESE_TEMPLATE,
  ServiceItem,
  StaffMember,
  StaffRole,
  SalonBranch,
} from '../types';

const ALMARE_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBmW_MhPT22CWpXvQMw-S8fYLjnWUzJuIw',
  authDomain: 'almare-553e8.firebaseapp.com',
  projectId: 'almare-553e8',
  storageBucket: 'almare-553e8.firebasestorage.app',
  messagingSenderId: '982086416122',
  appId: '1:982086416122:web:47ed6463999ae67337fb43',
};

const VERIFY_PIN_URL =
  'https://europe-west1-almare-553e8.cloudfunctions.net/stripeApi/verify-pin';

const app = getApps().length ? getApps()[0] : initializeApp(ALMARE_FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);

const sanitize = <T>(obj: T): T => JSON.parse(JSON.stringify(obj));

export async function authenticateWithPin(
  pin: string
): Promise<{ ok: true; session: AuthSession } | { ok: false; error: string }> {
  try {
    const res = await fetch(VERIFY_PIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: pin.trim() }),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data?.customToken) {
      return {
        ok: false,
        error: data?.error || 'PIN incorreto ou não autorizado.',
      };
    }

    await signInWithCustomToken(auth, data.customToken);

    const role = (data.role || 'staff') as StaffRole;
    const branch: SalonBranch | null =
      data.branch === 'barber' || data.branch === 'beauty' ? data.branch : null;

    return {
      ok: true,
      session: {
        role,
        branch,
        staffId: data.staffId || null,
        displayName:
          data.displayName ||
          (role === 'admin'
            ? 'Administrador Almare'
            : role === 'gestor_barber'
            ? 'Gestor Barber'
            : role === 'gestor_beauty'
            ? 'Gestor Beauty'
            : 'Equipa Almare'),
      },
    };
  } catch {
    return {
      ok: false,
      error: 'Sem ligação ao servidor seguro Almare. Verifique a internet.',
    };
  }
}

export async function verifyQuickPinOnly(pin: string): Promise<boolean> {
  try {
    const res = await fetch(VERIFY_PIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: pin.trim() }),
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => ({}));
    if (data?.customToken) {
      await signInWithCustomToken(auth, data.customToken);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function logoutSession(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // ignore
  }
}

export async function fetchSalonContext(): Promise<{
  staff: StaffMember[];
  services: ServiceItem[];
  appointments: AppointmentItem[];
}> {
  const [staffSnap, servicesSnap, apptSnap] = await Promise.all([
    getDocs(collection(db, 'staff')).catch(() => null),
    getDocs(collection(db, 'services')).catch(() => null),
    getDocs(collection(db, 'appointments')).catch(() => null),
  ]);

  const staff: StaffMember[] = (staffSnap?.docs || []).map((d) => {
    const raw = d.data();
    return {
      id: String(raw.id || d.id),
      branch: raw.branch === 'beauty' ? 'beauty' : 'barber',
      name: String(raw.name || 'Profissional'),
      roleTitle: String(raw.roleTitle || ''),
      status: raw.status ? String(raw.status) : 'active',
    };
  });

  const services: ServiceItem[] = (servicesSnap?.docs || []).map((d) => {
    const raw = d.data();
    return {
      id: String(raw.id || d.id),
      branch: raw.branch === 'beauty' ? 'beauty' : 'barber',
      category: String(raw.category || 'Geral'),
      name: String(raw.name || 'Serviço'),
      price: Number(raw.price || 0),
      durationMinutes: Number(raw.durationMinutes || 30),
    };
  });

  const appointments: AppointmentItem[] = (apptSnap?.docs || [])
    .map((d) => {
      const raw = d.data();
      return {
        id: String(raw.id || d.id),
        branch: (raw.branch === 'beauty' ? 'beauty' : 'barber') as SalonBranch,
        clientName: String(raw.clientName || ''),
        clientPhone: String(raw.clientPhone || ''),
        serviceId: String(raw.serviceId || ''),
        serviceName: String(raw.serviceName || ''),
        staffId: String(raw.staffId || ''),
        staffName: String(raw.staffName || ''),
        date: String(raw.date || ''),
        timeSlot: String(raw.timeSlot || ''),
        status: String(raw.status || 'confirmed'),
      };
    })
    .filter((a) => a.status !== 'cancelled' && !a.id.endsWith('-partner'))
    .sort((a, b) => `${b.date} ${b.timeSlot}`.localeCompare(`${a.date} ${a.timeSlot}`));

  return { staff, services, appointments };
}

export function subscribeToAnamneses(
  onData: (records: AnamneseRecord[]) => void,
  onError?: (err: string) => void
): Unsubscribe {
  const colRef = collection(db, 'anamneses');
  return onSnapshot(
    colRef,
    (snap) => {
      const list: AnamneseRecord[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as AnamneseRecord;
        if (data && data.id) {
          list.push(data);
        }
      });
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => {
      console.warn('[Anamnese] Listener error:', err);
      onError?.(err.message || 'Erro ao sincronizar fichas de anamnese.');
    }
  );
}

export function subscribeToAnamneseTemplate(
  onData: (template: AnamneseTemplate) => void
): Unsubscribe {
  const ref = doc(db, 'settings', 'anamneseTemplate');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as AnamneseTemplate;
        if (Array.isArray(data?.questions) && data.questions.length > 0) {
          onData({
            questions: data.questions,
            consentText: data.consentText || DEFAULT_ANAMNESE_TEMPLATE.consentText,
            updatedAt: data.updatedAt || new Date().toISOString(),
            updatedBy: data.updatedBy,
          });
          return;
        }
      }
      onData(DEFAULT_ANAMNESE_TEMPLATE);
    },
    () => {
      onData(DEFAULT_ANAMNESE_TEMPLATE);
    }
  );
}

export async function saveAnamneseTemplate(template: AnamneseTemplate): Promise<void> {
  const ref = doc(db, 'settings', 'anamneseTemplate');
  await setDoc(ref, sanitize(template));
}

export async function saveAnamneseRecord(record: AnamneseRecord): Promise<void> {
  const ref = doc(db, 'anamneses', record.id);
  await setDoc(ref, sanitize(record));
}

export async function deleteAnamneseRecord(id: string): Promise<void> {
  const ref = doc(db, 'anamneses', id);
  await deleteDoc(ref);
}
