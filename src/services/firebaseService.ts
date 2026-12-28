import { initializeApp, getApps, getApp, deleteApp, FirebaseApp } from 'firebase/app';
import { getAuth, Auth, signInWithCustomToken, signOut } from 'firebase/auth';
import {
  getFirestore,
  Firestore,
  collection,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  runTransaction,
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
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let activeConfig: FirebaseCredentials = DEFAULT_FIREBASE_CONFIG;
let isConnected = false;

const DEFAULT_AUTH_API_BASE_URL = 'https://europe-west1-almare-553e8.cloudfunctions.net/stripeApi';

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

    authInstance = getAuth(appInstance);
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

export interface ServerPinAuthResult {
  ok: boolean;
  role?: 'admin' | 'gestor_barber' | 'gestor_beauty' | 'staff';
  branch?: 'barber' | 'beauty' | null;
  staffId?: string | null;
  displayName?: string | null;
  error?: string;
}

/**
 * Valida o PIN no servidor (com proteção contra força bruta) e autentica a sessão
 * no Firebase Auth com Custom Token para cumprir as regras de segurança do Firestore.
 */
export const signInWithServerPin = async (
  pin: string,
  apiBaseUrl?: string
): Promise<ServerPinAuthResult> => {
  const base = (
    apiBaseUrl && apiBaseUrl.trim() && apiBaseUrl.includes('cloudfunctions.net')
      ? apiBaseUrl
      : DEFAULT_AUTH_API_BASE_URL
  ).replace(/\/+$/, '');
  try {
    const response = await fetch(`${base}/verify-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const data = await response.json().catch(() => ({}));

    if (response.status === 404 || response.status >= 500) {
      return {
        ok: false,
        error: 'Sem ligação ao servidor de autenticação.',
      };
    }

    if (!response.ok || !data?.customToken) {
      return {
        ok: false,
        error: data?.error || 'PIN incorreto. Tente novamente.',
      };
    }

    if (!authInstance && appInstance) {
      authInstance = getAuth(appInstance);
    }
    if (authInstance) {
      await signInWithCustomToken(authInstance, data.customToken);
    }

    return {
      ok: true,
      role: data.role,
      branch: data.branch ?? null,
      staffId: data.staffId ?? null,
      displayName: data.displayName ?? null,
    };
  } catch {
    return {
      ok: false,
      error: 'Sem ligação ao servidor de autenticação. Verifique a internet.',
    };
  }
};

export const getFirebaseIdToken = async (): Promise<string | null> => {
  try {
    if (!authInstance && appInstance) {
      authInstance = getAuth(appInstance);
    }
    const user = authInstance?.currentUser;
    if (!user) return null;
    return await user.getIdToken();
  } catch {
    return null;
  }
};

export const getCurrentAuthClaimRole = async (): Promise<string | null> => {
  try {
    if (!authInstance && appInstance) {
      authInstance = getAuth(appInstance);
    }
    const user = authInstance?.currentUser;
    if (!user) return null;
    const tokenResult = await user.getIdTokenResult();
    return typeof tokenResult?.claims?.role === 'string' ? tokenResult.claims.role : null;
  } catch {
    return null;
  }
};

/**
 * Garante que a sessão Firebase Auth tem o token customizado de Gestor/Admin ativo
 * (essencial na App Mobile nativa onde a memória do Auth não persiste entre reinícios ou trocas de perfil).
 */
export const ensureManagerFirebaseAuth = async (
  targetRole: 'admin' | 'gestor_barber' | 'gestor_beauty',
  fallbackPin?: string,
  apiBaseUrl?: string
): Promise<boolean> => {
  const activeClaimRole = await getCurrentAuthClaimRole();
  if (
    activeClaimRole === 'admin' ||
    activeClaimRole === 'gestor_barber' ||
    activeClaimRole === 'gestor_beauty'
  ) {
    return true;
  }
  if (!fallbackPin || !fallbackPin.trim()) {
    return false;
  }
  const authRes = await signInWithServerPin(fallbackPin.trim(), apiBaseUrl);
  return Boolean(authRes.ok);
};

export const signOutFirebaseAuth = async (): Promise<void> => {
  try {
    if (authInstance?.currentUser) {
      await signOut(authInstance);
    }
  } catch {
    // ignore signout errors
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

/**
 * Gera um ID simples e sequencial a partir de 0 (ex: ALM-0001, ALM-0002, ...).
 * Verifica em `bookedSlots` (leitura pública RGPD) para evitar colisões entre dispositivos.
 */
export const generateNextSimpleAppointmentId = async (
  existingAppointments: Appointment[]
): Promise<string> => {
  let maxNum = 0;
  for (const app of existingAppointments) {
    const match = /^ALM-(\d+)$/i.exec(app.id || '');
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }

  let candidateNum = maxNum + 1;

  if (dbInstance && isConnected) {
    for (let attempt = 0; attempt < 25; attempt++) {
      const candidateId = `ALM-${String(candidateNum).padStart(4, '0')}`;
      try {
        const snap = await getDoc(doc(dbInstance, 'bookedSlots', candidateId));
        if (!snap.exists()) {
          return candidateId;
        }
        candidateNum++;
      } catch {
        return candidateId;
      }
    }
  }

  return `ALM-${String(candidateNum).padStart(4, '0')}`;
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

export const cloudDeleteAppointmentsBatch = async (
  appointmentIds: string[],
  apiBaseUrl?: string
): Promise<boolean> => {
  const uniqueIds = Array.from(new Set(appointmentIds.filter(Boolean)));
  if (uniqueIds.length === 0) return true;
  if (!dbInstance || !isConnected) return false;

  // 1. Tenta eliminação direta via Firestore SDK
  try {
    const ops: Promise<void>[] = [];
    for (const id of uniqueIds) {
      ops.push(
        deleteDoc(doc(dbInstance, 'appointments', id)),
        deleteDoc(doc(dbInstance, 'bookedSlots', id))
      );
    }
    await Promise.all(ops);
    return true;
  } catch (directErr) {
    console.warn('[Firebase Cloud] Direct Firestore delete failed, trying server API fallback:', directErr);
  }

  // 2. Fallback garantido via Cloud Function Admin SDK (/gestor-delete-appointments)
  try {
    const idToken = await getFirebaseIdToken();
    if (!idToken) return false;
    const base = (
      apiBaseUrl && apiBaseUrl.trim() && apiBaseUrl.includes('cloudfunctions.net')
        ? apiBaseUrl
        : DEFAULT_AUTH_API_BASE_URL
    ).replace(/\/+$/, '');
    const resp = await fetch(`${base}/gestor-delete-appointments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ appointmentIds: uniqueIds }),
    });
    const payload = await resp.json().catch(() => ({}));
    return Boolean(resp.ok && payload?.ok);
  } catch (apiErr) {
    console.warn('[Firebase Cloud] Server delete fallback also failed:', apiErr);
    return false;
  }
};

export const cloudDeleteAppointment = async (
  appointmentId: string,
  linkedAppointmentId?: string,
  apiBaseUrl?: string
): Promise<boolean> => {
  const ids = [appointmentId];
  if (linkedAppointmentId) ids.push(linkedAppointmentId);
  return cloudDeleteAppointmentsBatch(ids, apiBaseUrl);
};

/**
 * Atualiza atomicamente a marcação principal, o respetivo bookedSlot e (se existir)
 * a marcação parceira de Experiência a 2 numa única transação Firestore.
 */
export const cloudRescheduleAppointmentAtomic = async (
  updatedMain: Appointment,
  updatedPartner?: Appointment | null
): Promise<boolean> => {
  if (!dbInstance || !isConnected) return false;
  try {
    await runTransaction(dbInstance, async tx => {
      const mainAppRef = doc(dbInstance!, 'appointments', updatedMain.id);
      const mainSlotRef = doc(dbInstance!, 'bookedSlots', updatedMain.id);
      tx.set(mainAppRef, sanitizeForFirestore(updatedMain));
      tx.set(mainSlotRef, sanitizeForFirestore(toBookedSlot(updatedMain)));

      if (updatedPartner) {
        const partnerAppRef = doc(dbInstance!, 'appointments', updatedPartner.id);
        const partnerSlotRef = doc(dbInstance!, 'bookedSlots', updatedPartner.id);
        tx.set(partnerAppRef, sanitizeForFirestore(updatedPartner));
        tx.set(partnerSlotRef, sanitizeForFirestore(toBookedSlot(updatedPartner)));
      }
    });
    return true;
  } catch (e) {
    console.warn('[Firebase Cloud] Atomic reschedule transaction failed:', e);
    return false;
  }
};

export const cloudSaveService = async (service: Service): Promise<void> => {
  if (!dbInstance || !isConnected) return;
  try {
    await setDoc(doc(dbInstance, 'services', service.id), sanitizeForFirestore(service));
  } catch (e: unknown) {
    console.warn('[Firebase Cloud] Failed to save service to cloud:', e);
    const errDetail = e instanceof Error ? e.message : String(e);
    const uid = authInstance?.currentUser?.uid || 'sem-sessao';
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(`⚠️ Erro ao gravar serviço (${uid}): ${errDetail}`);
    }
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

export const cloudSaveStaffMember = async (member: StaffMember): Promise<boolean> => {
  if (!dbInstance || !isConnected) return false;
  try {
    await setDoc(doc(dbInstance, 'staff', member.id), sanitizeForFirestore(member));
    return true;
  } catch (e: unknown) {
    console.warn('[Firebase Cloud] Failed to save staff to cloud:', e);
    return false;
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

export interface CloudSyncFailure {
  collection: string;
  id: string;
  reason: string;
}

/**
 * Seeds all local data up to Firestore immediately (One-click Cloud Sync).
 * Um documento rejeitado NÃO aborta a sincronização: os restantes
 * (incl. equipa/fotos) são enviados na mesma e as falhas são reportadas
 * com coleção, id e motivo.
 */
export const syncAllLocalToCloud = async (
  appointments: Appointment[],
  services: Service[],
  staff: StaffMember[],
  config: BusinessConfig
): Promise<{ success: boolean; count: number; error?: string; failures?: CloudSyncFailure[] }> => {
  if (!dbInstance || !isConnected) {
    return { success: false, count: 0, error: 'Firebase não está conectado ou configurado.' };
  }

  const failures: CloudSyncFailure[] = [];
  let count = 0;

  const push = async (collectionName: string, id: string, data: unknown) => {
    try {
      await setDoc(doc(dbInstance!, collectionName, id), sanitizeForFirestore(data));
      count++;
    } catch (e: any) {
      failures.push({
        collection: collectionName,
        id,
        reason: e?.message || 'erro desconhecido',
      });
    }
  };

  // Equipa e serviços primeiro: uma marcação inválida não pode bloquear fotos/equipa.
  for (const st of staff) {
    await push('staff', st.id, st);
  }
  for (const s of services) {
    await push('services', s.id, s);
  }
  for (const a of appointments) {
    await push('appointments', a.id, a);
    await push('bookedSlots', a.id, toBookedSlot(a));
  }
  await push('settings', 'businessConfig', config);

  if (failures.length === 0) {
    return { success: true, count, failures };
  }

  const preview = failures
    .slice(0, 5)
    .map(f => `${f.collection}/${f.id}: ${f.reason}`)
    .join('\n');
  const extra = failures.length > 5 ? `\n…e mais ${failures.length - 5}.` : '';
  return {
    success: false,
    count,
    failures,
    error: `${count} registos sincronizados, mas ${failures.length} falharam:\n${preview}${extra}`,
  };
};
