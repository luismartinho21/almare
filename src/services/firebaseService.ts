import { initializeApp, getApps, getApp, deleteApp, FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  Firestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import {
  FirebaseCredentials,
  DEFAULT_FIREBASE_CONFIG,
  loadStoredFirebaseConfig,
  isFirebaseConfigured,
} from '../config/firebaseConfig';
import { Appointment, BookedSlot, Service, StaffMember, BusinessConfig } from '../types';
import {
  saveAppointments,
  saveServices,
  saveStaff,
  saveBusinessConfig,
  migrateLegacyConfig,
} from '../storage/storageHelper';

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let activeConfig: FirebaseCredentials = DEFAULT_FIREBASE_CONFIG;
let isConnected = false;

// Callbacks for real-time status updates
type ConnectionStatusCallback = (status: { connected: boolean; projectId: string }) => void;
const statusListeners = new Set<ConnectionStatusCallback>();

export const onCloudStatusChange = (cb: ConnectionStatusCallback) => {
  statusListeners.add(cb);
  cb({ connected: isConnected, projectId: activeConfig.projectId });
  return () => {
    statusListeners.delete(cb);
  };
};

const notifyStatus = () => {
  statusListeners.forEach(cb => cb({ connected: isConnected, projectId: activeConfig.projectId }));
};

/**
 * Initializes Firebase using stored credentials or default production config (almare-553e8).
 */
export const initFirebaseCloud = async (): Promise<boolean> => {
  try {
    const creds = await loadStoredFirebaseConfig();

    if (!isFirebaseConfigured(creds)) {
      activeConfig = DEFAULT_FIREBASE_CONFIG;
    } else {
      activeConfig = creds;
    }

    if (getApps().length > 0) {
      const existing = getApp();
      const existingOpts = existing.options;
      if (
        existingOpts.projectId !== activeConfig.projectId ||
        existingOpts.apiKey !== activeConfig.apiKey
      ) {
        await deleteApp(existing);
        appInstance = initializeApp(activeConfig);
      } else {
        appInstance = existing;
      }
    } else {
      appInstance = initializeApp(activeConfig);
    }

    dbInstance = getFirestore(appInstance);
    isConnected = true;
    notifyStatus();
    return true;
  } catch (err) {
    console.warn('[Firebase Cloud] Initialization error:', err);
    isConnected = false;
    notifyStatus();
    return false;
  }
};

export const getIsCloudConnected = (): boolean => isConnected;
export const getActiveCloudConfig = (): FirebaseCredentials => activeConfig;

// =========================================================================
// REAL-TIME FIRESTORE SUBSCRIPTIONS
// =========================================================================

const sanitizeForFirestore = <T,>(data: T): T => JSON.parse(JSON.stringify(data));

/**
 * Converte uma marcação completa numa vaga pública anónima (`bookedSlots`).
 * Sem nome, sem telemóvel, sem notas — máxima privacidade RGPD e baixo consumo de memória.
 */
export const toBookedSlot = (appointment: Appointment): BookedSlot => ({
  id: appointment.id,
  branch: appointment.branch,
  staffId: appointment.staffId,
  date: appointment.date,
  timeSlot: appointment.timeSlot,
  serviceDuration: appointment.serviceDuration,
  status: appointment.status,
});

/**
 * Subscreve em tempo real APENAS às vagas ocupadas futuras (coleção `bookedSlots`, `date >= minDate`).
 * Usado no Modo Cliente: zero dados pessoais de outros clientes são descarregados e o consumo
 * de memória/rede mantém-se mínimo (<5 KB) mesmo com milhares de clientes em simultâneo.
 */
export const subscribeToCloudBookedSlots = (
  onData: (slotsAsAppointments: Appointment[]) => void,
  minDate: string
): Unsubscribe | null => {
  if (!dbInstance || !isConnected) return null;

  try {
    const q = query(collection(dbInstance, 'bookedSlots'), where('date', '>=', minDate));
    const unsub = onSnapshot(
      q,
      snapshot => {
        const items: Appointment[] = [];
        snapshot.forEach(docSnap => {
          const slot = docSnap.data() as BookedSlot;
          if (slot && slot.id) {
            items.push({
              id: slot.id,
              branch: slot.branch,
              clientName: '',
              clientPhone: '',
              serviceId: '',
              serviceName: '',
              servicePrice: 0,
              serviceDuration: slot.serviceDuration || 30,
              staffId: slot.staffId,
              staffName: '',
              date: slot.date,
              timeSlot: slot.timeSlot,
              status: slot.status,
              createdAt: '',
            });
          }
        });
        onData(items);
      },
      err => {
        console.warn('[Firebase Cloud] bookedSlots listener error:', err);
      }
    );
    return unsub;
  } catch (e) {
    console.error('[Firebase Cloud] Failed to subscribe to bookedSlots:', e);
    return null;
  }
};

/**
 * Subscribes in real-time to Appointments collection.
 * Any booking created or updated on mobile or PC triggers this listener immediately (<1s).
 * Also detects newly added appointments after initial load for live Gestor/Staff notifications.
 */
export const subscribeToCloudAppointments = (
  onData: (
    appointments: Appointment[],
    newlyAdded: Appointment[],
    paymentReported: Appointment[]
  ) => void,
  initialLocal: Appointment[]
): Unsubscribe | null => {
  if (!dbInstance || !isConnected) return null;

  let isInitialSnapshot = true;
  const knownIds = new Set<string>();
  const knownPaymentStatuses = new Map<string, string | undefined>();

  try {
    const colRef = collection(dbInstance, 'appointments');
    const unsub = onSnapshot(
      colRef,
      async snapshot => {
        if (snapshot.empty && !snapshot.metadata.fromCache) {
          // Cloud collection is genuinely empty on server (e.g. after cleaning test bookings).
          // Never resurrect cached local appointments back to Firestore.
          isInitialSnapshot = false;
          await saveAppointments([]);
          onData([], [], []);
          return;
        }

        const newlyAdded: Appointment[] = [];
        const paymentReported: Appointment[] = [];

        if (!isInitialSnapshot) {
          snapshot.docChanges().forEach(change => {
            const data = change.doc.data() as Appointment;
            if (!data || !data.id) return;

            if (change.type === 'added' && !knownIds.has(data.id)) {
              newlyAdded.push(data);
            } else if (change.type === 'modified') {
              const prevStatus = knownPaymentStatuses.get(data.id);
              if (
                data.experiencePaymentStatus === 'client_reported_paid' &&
                prevStatus !== 'client_reported_paid'
              ) {
                paymentReported.push(data);
              }
            }
          });
        }

        const items: Appointment[] = [];
        snapshot.forEach(docSnap => {
          const item = docSnap.data() as Appointment;
          if (item && item.id) {
            knownIds.add(item.id);
            knownPaymentStatuses.set(item.id, item.experiencePaymentStatus);
            items.push(item);
          }
        });

        isInitialSnapshot = false;

        // Sort appointments descending by date / time
        items.sort((a, b) => (b.date + b.timeSlot).localeCompare(a.date + a.timeSlot));

        // Save to local backup storage
        await saveAppointments(items);
        onData(items, newlyAdded, paymentReported);
      },
      err => {
        console.warn('[Firebase Cloud] appointments listener error:', err);
      }
    );
    return unsub;
  } catch (e) {
    console.error('[Firebase Cloud] Failed to subscribe to appointments:', e);
    return null;
  }
};

/**
 * Subscribes in real-time to Services & Extras collection.
 */
export const subscribeToCloudServices = (
  onData: (services: Service[]) => void,
  initialLocal: Service[]
): Unsubscribe | null => {
  if (!dbInstance || !isConnected) return null;

  try {
    const colRef = collection(dbInstance, 'services');
    const unsub = onSnapshot(
      colRef,
      async snapshot => {
        if (snapshot.empty && !snapshot.metadata.fromCache && initialLocal.length > 0) {
          for (const s of initialLocal) {
            await setDoc(doc(dbInstance!, 'services', s.id), sanitizeForFirestore(s));
          }
          return;
        }

        const items: Service[] = [];
        for (const docSnap of snapshot.docs) {
          const s = docSnap.data() as Service;
          if ((s.id === 'b-romance' || s.id === 'be-romance' || s.experienceConfig?.enabled) && s.category === 'Experiências') {
            const migrated: Service = { ...s, category: 'Signature' };
            items.push(migrated);
            setDoc(doc(dbInstance!, 'services', s.id), sanitizeForFirestore(migrated)).catch(() => {});
          } else {
            items.push(s);
          }
        }

        await saveServices(items);
        onData(items);
      },
      err => {
        console.warn('[Firebase Cloud] services listener error:', err);
      }
    );
    return unsub;
  } catch (e) {
    console.error('[Firebase Cloud] Failed to subscribe to services:', e);
    return null;
  }
};

/**
 * Subscribes in real-time to Staff collection.
 */
export const subscribeToCloudStaff = (
  onData: (staff: StaffMember[]) => void,
  initialLocal: StaffMember[]
): Unsubscribe | null => {
  if (!dbInstance || !isConnected) return null;

  try {
    const colRef = collection(dbInstance, 'staff');
    const unsub = onSnapshot(
      colRef,
      async snapshot => {
        if (snapshot.empty && !snapshot.metadata.fromCache && initialLocal.length > 0) {
          for (const m of initialLocal) {
            await setDoc(doc(dbInstance!, 'staff', m.id), sanitizeForFirestore(m));
          }
          return;
        }

        const items: StaffMember[] = [];
        snapshot.forEach(docSnap => {
          items.push(docSnap.data() as StaffMember);
        });

        await saveStaff(items);
        onData(items);
      },
      err => {
        console.warn('[Firebase Cloud] staff listener error:', err);
      }
    );
    return unsub;
  } catch (e) {
    console.error('[Firebase Cloud] Failed to subscribe to staff:', e);
    return null;
  }
};

/**
 * Subscribes in real-time to Business Configuration document.
 */
export const subscribeToCloudConfig = (
  onData: (config: BusinessConfig) => void,
  initialLocal: BusinessConfig
): Unsubscribe | null => {
  if (!dbInstance || !isConnected) return null;

  try {
    const docRef = doc(dbInstance, 'settings', 'businessConfig');
    const unsub = onSnapshot(
      docRef,
      async docSnap => {
        if (!docSnap.exists() && !docSnap.metadata.fromCache) {
          await setDoc(docRef, sanitizeForFirestore(initialLocal));
          return;
        }

        if (docSnap.exists()) {
          const raw = docSnap.data() as BusinessConfig;
          const conf = migrateLegacyConfig(raw);
          await saveBusinessConfig(conf);
          onData(conf);
          if (JSON.stringify(conf) !== JSON.stringify(raw) && !docSnap.metadata.fromCache) {
            // Corrige também o documento na nuvem (remove dados fictícios antigos)
            setDoc(docRef, sanitizeForFirestore(conf)).catch(() => {});
          }
        }
      },
      err => {
        console.warn('[Firebase Cloud] config listener error:', err);
      }
    );
    return unsub;
  } catch (e) {
    console.error('[Firebase Cloud] Failed to subscribe to config:', e);
    return null;
  }
};

// =========================================================================
// CLOUD MUTATION HELPERS
// =========================================================================

export const subscribeToSingleAppointment = (
  appointmentId: string,
  onData: (appointment: Appointment | null) => void
): Unsubscribe | null => {
  if (!dbInstance || !isConnected || !appointmentId) return null;
  try {
    const docRef = doc(dbInstance, 'appointments', appointmentId);
    return onSnapshot(
      docRef,
      docSnap => {
        if (docSnap.exists()) {
          onData(docSnap.data() as Appointment);
        } else {
          onData(null);
        }
      },
      err => {
        console.warn('[Firebase Cloud] single appointment listener error:', err);
      }
    );
  } catch (e) {
    console.error('[Firebase Cloud] Failed to subscribe to single appointment:', e);
    return null;
  }
};

export const cloudSaveAppointment = async (appointment: Appointment): Promise<boolean> => {
  if (!dbInstance || !isConnected) return false;
  try {
    await Promise.all([
      setDoc(doc(dbInstance, 'appointments', appointment.id), sanitizeForFirestore(appointment)),
      setDoc(doc(dbInstance, 'bookedSlots', appointment.id), sanitizeForFirestore(toBookedSlot(appointment))),
    ]);
    return true;
  } catch (e) {
    console.warn('[Firebase Cloud] Failed to save appointment to cloud:', e);
    return false;
  }
};

export const cloudSaveService = async (service: Service): Promise<void> => {
  if (!dbInstance || !isConnected) return;
  try {
    await setDoc(doc(dbInstance, 'services', service.id), sanitizeForFirestore(service));
  } catch (e) {
    console.warn('[Firebase Cloud] Failed to save service to cloud:', e);
  }
};

export const cloudDeleteService = async (id: string): Promise<void> => {
  if (!dbInstance || !isConnected) return;
  try {
    await deleteDoc(doc(dbInstance, 'services', id));
  } catch (e) {
    console.warn('[Firebase Cloud] Failed to delete service from cloud:', e);
  }
};

export const cloudSaveStaffMember = async (member: StaffMember): Promise<void> => {
  if (!dbInstance || !isConnected) return;
  try {
    await setDoc(doc(dbInstance, 'staff', member.id), sanitizeForFirestore(member));
  } catch (e) {
    console.warn('[Firebase Cloud] Failed to save staff to cloud:', e);
  }
};

export const cloudDeleteStaffMember = async (id: string): Promise<void> => {
  if (!dbInstance || !isConnected) return;
  try {
    await deleteDoc(doc(dbInstance, 'staff', id));
  } catch (e) {
    console.warn('[Firebase Cloud] Failed to delete staff from cloud:', e);
  }
};

export const cloudSaveConfig = async (config: BusinessConfig): Promise<void> => {
  if (!dbInstance || !isConnected) return;
  try {
    await setDoc(doc(dbInstance, 'settings', 'businessConfig'), sanitizeForFirestore(config));
  } catch (e) {
    console.warn('[Firebase Cloud] Failed to save config to cloud:', e);
  }
};

/**
 * Seeds all local data up to Firestore immediately (One-click Cloud Sync).
 */
export const syncAllLocalToCloud = async (
  appointments: Appointment[],
  services: Service[],
  staff: StaffMember[],
  config: BusinessConfig
): Promise<{ success: boolean; count: number; error?: string }> => {
  if (!dbInstance || !isConnected) {
    return { success: false, count: 0, error: 'Firebase não está conectado ou configurado.' };
  }

  try {
    let count = 0;
    for (const a of appointments) {
      await setDoc(doc(dbInstance, 'appointments', a.id), sanitizeForFirestore(a));
      await setDoc(doc(dbInstance, 'bookedSlots', a.id), sanitizeForFirestore(toBookedSlot(a)));
      count++;
    }
    for (const s of services) {
      await setDoc(doc(dbInstance, 'services', s.id), sanitizeForFirestore(s));
      count++;
    }
    for (const st of staff) {
      await setDoc(doc(dbInstance, 'staff', st.id), sanitizeForFirestore(st));
      count++;
    }
    await setDoc(doc(dbInstance, 'settings', 'businessConfig'), sanitizeForFirestore(config));
    count++;

    return { success: true, count };
  } catch (e: any) {
    return { success: false, count: 0, error: e?.message || 'Erro ao sincronizar com a nuvem' };
  }
};
