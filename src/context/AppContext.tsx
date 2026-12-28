import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SalonBranch,
  UserRole,
  Service,
  ServiceZoneOption,
  StaffMember,
  Appointment,
  ClientHistoryNote,
  BusinessConfig,
  BookingExperienceSelection,
} from '../types';
import {
  loadAppointments,
  addAppointment,
  saveAppointments,
  loadClientOwnBookings,
  saveClientOwnBooking,
  loadServices,
  saveServices,
  trackDeletedServiceId,
  loadStaff,
  saveStaff,
  loadClientHistory,
  saveClientHistoryNote,
  loadBusinessConfig,
  saveBusinessConfig,
} from '../storage/storageHelper';
import { INITIAL_BUSINESS_CONFIG } from '../constants/mockData';
import {
  scheduleTwoHourReminder,
  checkAndTriggerDueReminders,
  buildReminderNotificationBody,
} from '../utils/reminderHelper';
import { getFreeStaffForInterval, getTodayDateString, isServiceCrossBranchBlocking } from '../utils/scheduleHelper';
import {
  initFirebaseCloud,
  subscribeToCloudAppointments,
  subscribeToCloudBookedSlots,
  subscribeToCloudServices,
  subscribeToCloudStaff,
  subscribeToCloudConfig,
  cloudSaveAppointment,
  cloudDeleteAppointment,
  cloudDeleteAppointmentsBatch,
  ensureManagerFirebaseAuth,
  cloudRescheduleAppointmentAtomic,
  generateNextSimpleAppointmentId,
  cloudSaveService,
  cloudDeleteService,
  cloudSaveStaffMember,
  cloudDeleteStaffMember,
  cloudSaveConfig,
  syncAllLocalToCloud,
  onCloudStatusChange,
  signOutFirebaseAuth,
} from '../services/firebaseService';
import {
  FirebaseCredentials,
  saveStoredFirebaseConfig,
} from '../config/firebaseConfig';

interface AppContextType {
  role: UserRole;
  setRole: (role: UserRole) => void;
  activeBranch: SalonBranch;
  setActiveBranch: (branch: SalonBranch) => void;

  services: Service[];
  staff: StaffMember[];
  appointments: Appointment[];
  clientOwnBookings: Appointment[];
  recordClientOwnBooking: (booking: Appointment) => Promise<void>;
  clientHistory: ClientHistoryNote[];
  config: BusinessConfig;

  // Cloud Real-Time Sync Status
  cloudConnected: boolean;
  cloudProjectId: string;
  syncWithCloudNow: () => Promise<{ success: boolean; count: number; error?: string }>;
  connectCloudWithCredentials: (creds: FirebaseCredentials) => Promise<boolean>;

  // Multi-service appointment creation
  createAppointment: (
    branch: SalonBranch,
    clientName: string,
    clientPhone: string,
    selectedServices: Service[],
    staffMember: StaffMember,
    date: string,
    timeSlot: string,
    notes?: string,
    experienceSelection?: BookingExperienceSelection,
    paymentOptions?: {
      depositPercent?: 50 | 100;
      paymentStatus?: Appointment['paymentStatus'];
      zoneSelections?: Record<string, ServiceZoneOption[]>;
    }
  ) => Promise<Appointment>;

  updateAppointmentStatus: (id: string, status: Appointment['status']) => Promise<void>;
  updateAppointmentDetailsAsGestor: (
    id: string,
    updates: Partial<
      Pick<
        Appointment,
        | 'clientName'
        | 'clientPhone'
        | 'serviceId'
        | 'serviceName'
        | 'servicePrice'
        | 'serviceDuration'
        | 'staffId'
        | 'staffName'
        | 'date'
        | 'timeSlot'
        | 'status'
        | 'paymentStatus'
        | 'amountPaid'
        | 'notes'
      >
    >
  ) => Promise<boolean>;
  deleteAppointmentAsGestor: (id: string) => Promise<boolean>;
  deleteClientAppointmentsAsGestor: (appointmentIds: string[]) => Promise<boolean>;
  rescheduleAppointmentAsGestor: (
    appointmentId: string,
    params: { date: string; timeSlot: string; staffId?: string }
  ) => Promise<{ ok: boolean; error?: string; warning?: string }>;
  updateAppointmentPaymentStatus: (
    id: string,
    paymentStatus: 'pending' | 'client_reported_paid' | 'paid'
  ) => Promise<void>;
  updateAppointmentStripeFields: (
    id: string,
    fields: Partial<
      Pick<
        Appointment,
        | 'paymentStatus'
        | 'amountPaid'
        | 'depositPercent'
        | 'stripeSessionId'
        | 'stripePaymentIntentId'
        | 'paidAt'
      >
    >
  ) => Promise<void>;
  updateAppointmentReminder: (id: string, reminderEnabled: boolean) => Promise<void>;
  addStaffNoteForClient: (note: Omit<ClientHistoryNote, 'id' | 'createdAt'>) => Promise<void>;
  
  // In-app notifications
  activeNotification: { title: string; message: string; branch: SalonBranch } | null;
  dismissNotification: () => void;

  // Gestor automatic new-booking reminders (per branch)
  pendingGestorBookings: { barber: Appointment[]; beauty: Appointment[] };
  dismissGestorBookingAlert: (branch: SalonBranch, appointmentId?: string) => void;
  markAllGestorBookingsSeen: (branch: SalonBranch) => void;
  
  // Staff management & personal profile
  currentStaffId: string | null;
  setCurrentStaffId: (id: string | null) => void;
  currentStaffMember: StaffMember | null;
  generateStaffPin: (branch: SalonBranch) => string;
  updateStaffWorkingHours: (id: string, workingHours: { start: string; end: string; lunchStart?: string; lunchEnd?: string }) => Promise<void>;
  updateStaffMember: (updatedMember: StaffMember) => Promise<boolean>;
  addStaffMember: (newStaff: Omit<StaffMember, 'id'>) => Promise<StaffMember>;
  deleteStaffMember: (id: string) => Promise<void>;
  addService: (newService: Omit<Service, 'id'>) => Promise<Service>;
  updateService: (updatedService: Service) => Promise<void>;
  deleteService: (id: string) => Promise<void>;
  renameCategory: (branch: SalonBranch, oldCategory: string, newCategory: string) => Promise<void>;
  deleteCategory: (branch: SalonBranch, categoryToDelete: string, fallbackCategory?: string) => Promise<void>;
  updateConfig: (newConfig: BusinessConfig) => Promise<void>;
  resetFinances: (scope: 'all' | 'barber' | 'beauty') => Promise<void>;
  refreshData: () => Promise<void>;
}

const PENDING_GESTOR_BOOKINGS_KEY = '@almare_pending_gestor_booking_ids';

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [role, setRole] = useState<UserRole>('client');
  const [activeBranch, setActiveBranch] = useState<SalonBranch>('barber');
  const [currentStaffId, setCurrentStaffId] = useState<string | null>(null);

  const [services, setServices] = useState<Service[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clientOwnBookings, setClientOwnBookings] = useState<Appointment[]>([]);
  const [clientHistory, setClientHistory] = useState<ClientHistoryNote[]>([]);
  const [config, setConfig] = useState<BusinessConfig>(INITIAL_BUSINESS_CONFIG);

  // Cloud Realtime State
  const [cloudConnected, setCloudConnected] = useState<boolean>(false);
  const [cloudProjectId, setCloudProjectId] = useState<string>('');
  const roleRef = useRef<UserRole>(role);
  const locallyCreatedIdsRef = useRef<Set<string>>(new Set());
  const ownSessionBookingsRef = useRef<Map<string, Appointment>>(new Map());

  useEffect(() => {
    const prevRole = roleRef.current;
    roleRef.current = role;
    if (role === 'client' && prevRole !== 'client') {
      signOutFirebaseAuth();
    }
  }, [role]);

  const currentStaffMember = useMemo(() => {
    if (!currentStaffId) return null;
    return staff.find(s => s.id === currentStaffId) || null;
  }, [staff, currentStaffId]);

  const [activeNotification, setActiveNotification] = useState<{
    title: string;
    message: string;
    branch: SalonBranch;
  } | null>(null);

  const [pendingGestorBookingIds, setPendingGestorBookingIds] = useState<{
    barber: string[];
    beauty: string[];
  }>({ barber: [], beauty: [] });

  const persistPendingGestorIds = useCallback((next: { barber: string[]; beauty: string[] }) => {
    AsyncStorage.setItem(PENDING_GESTOR_BOOKINGS_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const enqueuePendingGestorBookings = useCallback(
    (newItems: Appointment[]) => {
      if (!newItems || newItems.length === 0) return;
      setPendingGestorBookingIds(prev => {
        let changed = false;
        const nextBarber = [...prev.barber];
        const nextBeauty = [...prev.beauty];

        for (const item of newItems) {
          if (!item || !item.id || item.status === 'cancelled') continue;
          const targetList = item.branch === 'barber' ? nextBarber : nextBeauty;
          if (!targetList.includes(item.id)) {
            targetList.unshift(item.id);
            changed = true;
          }
        }

        if (!changed) return prev;
        const next = {
          barber: nextBarber.slice(0, 50),
          beauty: nextBeauty.slice(0, 50),
        };
        persistPendingGestorIds(next);
        return next;
      });
    },
    [persistPendingGestorIds]
  );

  const dismissGestorBookingAlert = useCallback(
    (branch: SalonBranch, appointmentId?: string) => {
      setPendingGestorBookingIds(prev => {
        const nextList = appointmentId
          ? prev[branch].filter(id => id !== appointmentId)
          : [];
        const next = { ...prev, [branch]: nextList };
        persistPendingGestorIds(next);
        return next;
      });
    },
    [persistPendingGestorIds]
  );

  const markAllGestorBookingsSeen = useCallback(
    (branch: SalonBranch) => {
      dismissGestorBookingAlert(branch);
    },
    [dismissGestorBookingAlert]
  );

  const pendingGestorBookings = useMemo(() => {
    const byId = new Map(appointments.map(a => [a.id, a]));
    const resolveBranch = (ids: string[]) =>
      ids
        .map(id => byId.get(id))
        .filter((a): a is Appointment => Boolean(a && a.status !== 'cancelled'));

    return {
      barber: resolveBranch(pendingGestorBookingIds.barber),
      beauty: resolveBranch(pendingGestorBookingIds.beauty),
    };
  }, [appointments, pendingGestorBookingIds]);

  const dismissNotification = () => setActiveNotification(null);

  const refreshData = async () => {
    const loadedApps = await loadAppointments();
    const loadedServs = await loadServices();
    const loadedStaff = await loadStaff();
    const loadedHist = await loadClientHistory();
    const loadedConf = await loadBusinessConfig();

    setAppointments(loadedApps);
    setServices(loadedServs);
    setStaff(loadedStaff);
    setClientHistory(loadedHist);
    setConfig(loadedConf);
  };

  useEffect(() => {
    let active = true;

    // Core Cloud Listeners (Services, Staff, Config — lightweight & public)
    let unsubServs: (() => void) | null = null;
    let unsubStaff: (() => void) | null = null;
    let unsubConf: (() => void) | null = null;
    let isSubscribed = false;

    const cleanupCloudListeners = () => {
      if (unsubServs) {
        unsubServs();
        unsubServs = null;
      }
      if (unsubStaff) {
        unsubStaff();
        unsubStaff = null;
      }
      if (unsubConf) {
        unsubConf();
        unsubConf = null;
      }
      isSubscribed = false;
    };

    const setupCloudListeners = async () => {
      if (isSubscribed || !active) return;
      isSubscribed = true;
      const currentServs = await loadServices();
      const currentStaff = await loadStaff();
      const currentConf = await loadBusinessConfig();

      unsubServs = subscribeToCloudServices(items => {
        if (active) setServices(items);
      }, currentServs);
      unsubStaff = subscribeToCloudStaff(items => {
        if (active) setStaff(items);
      }, currentStaff);
      unsubConf = subscribeToCloudConfig(c => {
        if (active) setConfig(c);
      }, currentConf);
    };

    const unsubStatus = onCloudStatusChange(status => {
      if (!active) return;
      setCloudConnected(status.connected);
      setCloudProjectId(status.projectId);
      if (status.connected) {
        setupCloudListeners();
      } else {
        cleanupCloudListeners();
      }
    });

    // Load local backup first, then connect to Firebase Firestore so cloud is always authoritative
    Promise.all([
      loadServices(),
      loadStaff(),
      loadClientHistory(),
      loadBusinessConfig(),
      loadClientOwnBookings(),
      AsyncStorage.getItem(PENDING_GESTOR_BOOKINGS_KEY).catch(() => null),
    ]).then(([loadedServs, loadedStaff, loadedHist, loadedConf, loadedOwnBookings, rawPending]) => {
      if (!active) return;
      setServices(loadedServs);
      setStaff(loadedStaff);
      setClientHistory(loadedHist);
      setConfig(loadedConf);
      setClientOwnBookings(loadedOwnBookings);
      if (rawPending) {
        try {
          const parsed = JSON.parse(rawPending);
          if (parsed && Array.isArray(parsed.barber) && Array.isArray(parsed.beauty)) {
            setPendingGestorBookingIds({
              barber: parsed.barber,
              beauty: parsed.beauty,
            });
          }
        } catch {
          // ignore corrupted storage
        }
      }
      initFirebaseCloud();
    });

    // Check for any due reminders (configurable lead time before appointments)
    const runReminderCheck = async () => {
      await checkAndTriggerDueReminders(rem => {
        const branchLabel = rem.branch === 'barber' ? 'Barber' : 'Beauty';
        setActiveNotification({
          title: `⏰ Lembrete Almare ${branchLabel}`,
          message: buildReminderNotificationBody(rem),
          branch: rem.branch,
        });
      });
    };

    runReminderCheck();
    const interval = setInterval(runReminderCheck, 45000); // Check every 45s

    return () => {
      active = false;
      clearInterval(interval);
      unsubStatus();
      cleanupCloudListeners();
    };
  }, []);

  // Role-based Appointments / BookedSlots Listener:
  // - Cliente: subscreve APENAS a `bookedSlots` futuras (sem nomes nem telemóveis de outros clientes, <5 KB)
  // - Gestor / Staff / Admin: subscreve à coleção completa `appointments` com alertas em tempo real
  useEffect(() => {
    if (!cloudConnected) return;
    let active = true;
    let unsub: (() => void) | null = null;

    if (role === 'client') {
      const today = getTodayDateString();
      unsub = subscribeToCloudBookedSlots(slots => {
        if (!active) return;
        // Preserva os detalhes completos das marcações criadas pelo próprio cliente nesta sessão
        const merged = slots.map(slot => ownSessionBookingsRef.current.get(slot.id) || slot);
        ownSessionBookingsRef.current.forEach((ownBooking, id) => {
          if (!merged.some(m => m.id === id)) {
            merged.unshift(ownBooking);
          }
        });
        setAppointments(merged);
      }, today);
    } else {
      const startManagerAppointmentsStream = async () => {
        // Garante sessão Firebase Auth com custom claims na App Mobile & Web
        if (role === 'admin' || role === 'gestor_barber' || role === 'gestor_beauty') {
          const fallbackPin =
            role === 'admin'
              ? config.pins?.adminPin
              : role === 'gestor_barber'
              ? config.pins?.gestorBarberPin
              : config.pins?.gestorBeautyPin;
          await ensureManagerFirebaseAuth(role, fallbackPin, config.paymentApiBaseUrl);
        }

        const currentApps = await loadAppointments();
        if (!active) return;
        setAppointments(currentApps);
        unsub = subscribeToCloudAppointments((items, newlyAdded, paymentReported) => {
          if (!active) return;
          setAppointments(items);

          // 1. Notificação prioritária ao Gestor quando o cliente indica que pagou a Experiência
          if (paymentReported && paymentReported.length > 0 && roleRef.current !== 'client') {
            const mainReported =
              paymentReported.find(a => !a.isExperiencePartnerSlot) || paymentReported[0];
            if (mainReported) {
              const branchLabel = mainReported.branch === 'barber' ? 'Barber' : 'Beauty';
              setActiveNotification({
                title: `💳 Confirmação de Marcação & Pagamento (${branchLabel})`,
                message: `${mainReported.clientName} indicou o pagamento da Experiência (${mainReported.servicePrice.toFixed(2)} €) para ${mainReported.date} às ${mainReported.timeSlot}. Valide o pagamento na agenda!`,
                branch: mainReported.branch,
              });
              return;
            }
          }

          // 2. Notificação de nova marcação recebida em tempo real
          if (newlyAdded && newlyAdded.length > 0) {
            enqueuePendingGestorBookings(newlyAdded);

            const remoteNew = newlyAdded.filter(
              a => !locallyCreatedIdsRef.current.has(a.id) && !a.isExperiencePartnerSlot
            );
            const latest = remoteNew[0] || (roleRef.current !== 'client' ? newlyAdded[0] : undefined);
            if (latest) {
              const isViewingMatchingGestor =
                (roleRef.current === 'gestor_barber' && latest.branch === 'barber') ||
                (roleRef.current === 'gestor_beauty' && latest.branch === 'beauty');

              const branchLabel = latest.branch === 'barber' ? 'Barber' : 'Beauty';
              const isExpPending = Boolean(
                latest.experienceSelection && latest.experiencePaymentStatus === 'pending'
              );

              if (isViewingMatchingGestor) {
                if (
                  typeof window !== 'undefined' &&
                  'Notification' in window &&
                  Notification.permission === 'granted'
                ) {
                  try {
                    new Notification(`Almare ${branchLabel} • Nova Marcação`, {
                      body: `${latest.clientName} agendou ${latest.serviceName} (${latest.date} às ${latest.timeSlot}).`,
                      icon: '/assets/logo.jpg',
                    });
                  } catch {
                    // ignore browser notification errors
                  }
                }
              } else {
                setActiveNotification({
                  title: isExpPending
                    ? `⏳ Pré-Reserva Experiência Pendente (${branchLabel})`
                    : `🔔 Nova Marcação Recebida (${branchLabel})`,
                  message: isExpPending
                    ? `${latest.clientName} pré-reservou ${latest.serviceName} para ${latest.date} às ${latest.timeSlot} (aguarda indicação de pagamento NIB/IBAN ou Referência).`
                    : `${latest.clientName} agendou ${latest.serviceName} com ${latest.staffName} para ${latest.date} às ${latest.timeSlot}.`,
                  branch: latest.branch,
                });
              }
            }
          }
        }, currentApps);
      };
      startManagerAppointmentsStream();
    }

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [cloudConnected, role, enqueuePendingGestorBookings]);

  const syncWithCloudNow = async () => {
    return await syncAllLocalToCloud(appointments, services, staff, config);
  };

  const connectCloudWithCredentials = async (creds: FirebaseCredentials) => {
    await saveStoredFirebaseConfig(creds);
    const success = await initFirebaseCloud();
    if (success) {
      await syncAllLocalToCloud(appointments, services, staff, config);
      await refreshData();
    }
    return success;
  };

  const createAppointment = async (
    branch: SalonBranch,
    clientName: string,
    clientPhone: string,
    selectedServices: Service[],
    staffMember: StaffMember,
    date: string,
    timeSlot: string,
    notes?: string,
    experienceSelection?: BookingExperienceSelection,
    paymentOptions?: {
      depositPercent?: 50 | 100;
      paymentStatus?: Appointment['paymentStatus'];
      zoneSelections?: Record<string, ServiceZoneOption[]>;
    }
  ): Promise<Appointment> => {
    const basePrice = selectedServices.reduce((acc, s) => acc + s.price, 0);
    const zonePriceSupp = paymentOptions?.zoneSelections
      ? Object.values(paymentOptions.zoneSelections).reduce(
          (sum, zs) => sum + zs.reduce((zSum, z) => zSum + (z.priceSupplement || 0), 0),
          0
        )
      : 0;
    const zoneDurSupp = paymentOptions?.zoneSelections
      ? Object.values(paymentOptions.zoneSelections).reduce(
          (sum, zs) => sum + zs.reduce((zSum, z) => zSum + (z.durationSupplement || 0), 0),
          0
        )
      : 0;
    const totalPrice = basePrice + (experienceSelection?.priceSupplement || 0) + zonePriceSupp;
    const totalDuration = selectedServices.reduce((acc, s) => acc + s.durationMinutes, 0) + zoneDurSupp;
    const joinedNames = selectedServices.map(s => s.name).join(' + ');
    const primaryId = selectedServices[0]?.id || 'custom';

    const isCoupleExperience =
      !!experienceSelection || selectedServices.some(isServiceCrossBranchBlocking);

    const mainId = await generateNextSimpleAppointmentId(appointments);
    const oppositeBranch: SalonBranch = branch === 'barber' ? 'beauty' : 'barber';
    const oppositeStaffPool = staff.filter(s => s.branch === oppositeBranch);
    const hasRestaurantExp =
      !!experienceSelection || selectedServices.some(s => Boolean(s.experienceConfig?.enabled));
    const freePartnerStaff = isCoupleExperience
      ? getFreeStaffForInterval(oppositeStaffPool, timeSlot, totalDuration, date, appointments, new Date(), hasRestaurantExp)[0]
      : undefined;
    const partnerId = freePartnerStaff ? `${mainId}-partner` : undefined;

    const additionalBlockedStaffIds = Array.from(
      new Set(
        selectedServices
          .flatMap(s => s.additionalBlockedStaffIds || [])
          .filter(id => id && id !== staffMember.id)
      )
    );
    const blockedServiceIds = Array.from(
      new Set(selectedServices.flatMap(s => s.blockedServiceIds || []).filter(Boolean))
    );

    const newBooking: Appointment = {
      id: mainId,
      branch,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      serviceId: primaryId,
      serviceName: joinedNames,
      servicePrice: totalPrice,
      serviceDuration: totalDuration,
      servicesList: selectedServices,
      ...(paymentOptions?.zoneSelections && Object.keys(paymentOptions.zoneSelections).length > 0
        ? { selectedZonesMap: paymentOptions.zoneSelections }
        : {}),
      experienceSelection: experienceSelection || undefined,
      experiencePaymentStatus: isCoupleExperience ? 'pending' : undefined,
      linkedAppointmentId: partnerId,
      staffId: staffMember.id,
      staffName: staffMember.name,
      additionalBlockedStaffIds:
        additionalBlockedStaffIds.length > 0 ? additionalBlockedStaffIds : undefined,
      blockedServiceIds: blockedServiceIds.length > 0 ? blockedServiceIds : undefined,
      date,
      timeSlot,
      status: 'confirmed',
      createdAt: new Date().toISOString(),
      notes: notes || '',
      reminderEnabled: true,
      reminderNotified: false,
      ...(paymentOptions?.depositPercent ? { depositPercent: paymentOptions.depositPercent } : {}),
      ...(paymentOptions?.paymentStatus ? { paymentStatus: paymentOptions.paymentStatus } : {}),
    };

    locallyCreatedIdsRef.current.add(mainId);
    ownSessionBookingsRef.current.set(mainId, newBooking);
    if (partnerId) {
      locallyCreatedIdsRef.current.add(partnerId);
    }

    let updated = await addAppointment(newBooking);
    await cloudSaveAppointment(newBooking);
    const updatedOwn = await saveClientOwnBooking(newBooking);
    setClientOwnBookings(updatedOwn);

    // Se for uma Experiência a 2, bloqueia autenticamente uma vaga no ramo oposto no mesmo dia e horário
    if (isCoupleExperience && freePartnerStaff && partnerId) {
      const partnerBooking: Appointment = {
        id: partnerId,
        branch: oppositeBranch,
        clientName: `${clientName.trim()} (Acompanhante • Exp. a 2)`,
        clientPhone: clientPhone.trim(),
        serviceId: primaryId,
        serviceName: `${joinedNames} (Reserva Casal)`,
        servicePrice: 0, // Preço contabilizado na marcação principal para não duplicar receita
        serviceDuration: totalDuration,
        servicesList: selectedServices,
        experienceSelection: experienceSelection || undefined,
        experiencePaymentStatus: 'pending',
        linkedAppointmentId: mainId,
        isExperiencePartnerSlot: true,
        staffId: freePartnerStaff.id,
        staffName: freePartnerStaff.name,
        date,
        timeSlot,
        status: 'confirmed',
        createdAt: new Date().toISOString(),
        notes: `Bloqueio automático Experiência a 2 (${branch === 'barber' ? 'Masculino' : 'Feminino'} ➔ ${oppositeBranch === 'barber' ? 'Masculino' : 'Feminino'}). ${notes || ''}`.trim(),
        reminderEnabled: false,
        reminderNotified: false,
        ...(paymentOptions?.depositPercent ? { depositPercent: paymentOptions.depositPercent } : {}),
        ...(paymentOptions?.paymentStatus ? { paymentStatus: paymentOptions.paymentStatus } : {}),
      };
      updated = await addAppointment(partnerBooking);
      await cloudSaveAppointment(partnerBooking);
      enqueuePendingGestorBookings([newBooking, partnerBooking]);
    } else {
      enqueuePendingGestorBookings([newBooking]);
    }

    setAppointments(updated);

    // Always schedule notification 2 hours before the appointment
    const shopName = branch === 'barber' ? config.barberShopName : config.beautyShopName;
    scheduleTwoHourReminder(newBooking, shopName).catch(err => {
      console.warn('Could not auto-schedule 2h reminder:', err);
    });

    return newBooking;
  };

  const recordClientOwnBooking = useCallback(async (booking: Appointment) => {
    ownSessionBookingsRef.current.set(booking.id, booking);
    const updatedOwn = await saveClientOwnBooking(booking);
    setClientOwnBookings(updatedOwn);
  }, []);

  const rescheduleAppointmentAsGestor = async (
    appointmentId: string,
    params: { date: string; timeSlot: string; staffId?: string }
  ): Promise<{ ok: boolean; error?: string; warning?: string }> => {
    const target = appointments.find(a => a.id === appointmentId);
    if (!target) {
      return { ok: false, error: 'Marcação não encontrada.' };
    }
    if (target.status !== 'confirmed') {
      return { ok: false, error: 'Apenas marcações confirmadas podem ser remarcadas.' };
    }

    const nextStaffId = params.staffId || target.staffId;
    const nextStaff = staff.find(s => s.id === nextStaffId);
    const nextStaffName = nextStaff?.name || target.staffName;

    if (
      target.date === params.date &&
      target.timeSlot === params.timeSlot &&
      target.staffId === nextStaffId
    ) {
      return { ok: false, error: 'Selecione uma nova data, hora ou profissional.' };
    }

    const linkedId = target.linkedAppointmentId;
    const partnerApp = linkedId ? appointments.find(a => a.id === linkedId) : undefined;
    const otherAppointments = appointments.filter(
      a => a.id !== target.id && (!linkedId || a.id !== linkedId)
    );

    const nowIso = new Date().toISOString();
    const updatedMain: Appointment = {
      ...target,
      date: params.date,
      timeSlot: params.timeSlot,
      staffId: nextStaffId,
      staffName: nextStaffName,
      rescheduleCount: Number(target.rescheduleCount || 0) + 1,
      rescheduledAt: nowIso,
      rescheduledBy: 'gestor',
      rescheduledFrom: {
        date: target.date,
        timeSlot: target.timeSlot,
        staffId: target.staffId,
        staffName: target.staffName,
      },
      reminderNotified: false,
    };

    let updatedPartner: Appointment | null = null;
    let warning: string | undefined;

    if (partnerApp && partnerApp.status === 'confirmed') {
      const partnerBranchStaff = staff.filter(s => s.branch === partnerApp.branch);
      const hasRestaurantExp = Boolean(partnerApp.experienceSelection);
      const freePartnerStaffList = getFreeStaffForInterval(
        partnerBranchStaff,
        params.timeSlot,
        partnerApp.serviceDuration || target.serviceDuration,
        params.date,
        otherAppointments,
        new Date(),
        hasRestaurantExp
      );

      const preferredPartner =
        freePartnerStaffList.find(s => s.id === partnerApp.staffId) || freePartnerStaffList[0];

      if (!preferredPartner) {
        return {
          ok: false,
          error: `Sem profissional livre no ramo ${partnerApp.branch === 'barber' ? 'Barber' : 'Beauty'} para a Experiência a 2 nesse horário. Escolha outro horário.`,
        };
      }

      if (preferredPartner.id !== partnerApp.staffId) {
        warning = `Profissional parceiro atualizado para ${preferredPartner.name} na Experiência a 2.`;
      }

      updatedPartner = {
        ...partnerApp,
        date: params.date,
        timeSlot: params.timeSlot,
        staffId: preferredPartner.id,
        staffName: preferredPartner.name,
        rescheduleCount: Number(partnerApp.rescheduleCount || 0) + 1,
        rescheduledAt: nowIso,
        rescheduledBy: 'gestor',
        rescheduledFrom: {
          date: partnerApp.date,
          timeSlot: partnerApp.timeSlot,
          staffId: partnerApp.staffId,
          staffName: partnerApp.staffName,
        },
      };
    }

    const savedToCloud = await cloudRescheduleAppointmentAtomic(updatedMain, updatedPartner);
    if (!savedToCloud && cloudConnected) {
      return { ok: false, error: 'Erro ao gravar a remarcação na nuvem. Tente novamente.' };
    }

    const updatedList = appointments.map(a => {
      if (a.id === updatedMain.id) return updatedMain;
      if (updatedPartner && a.id === updatedPartner.id) return updatedPartner;
      return a;
    });
    await saveAppointments(updatedList);
    setAppointments(updatedList);

    if (ownSessionBookingsRef.current.has(updatedMain.id)) {
      ownSessionBookingsRef.current.set(updatedMain.id, updatedMain);
    }

    return { ok: true, warning };
  };

  const updateAppointmentStatus = async (id: string, status: Appointment['status']) => {
    const targetItem = appointments.find(a => a.id === id);
    const linkedId = targetItem?.linkedAppointmentId;

    const completedTimestamp = status === 'completed' ? new Date().toISOString() : undefined;

    const updated = appointments.map(app => {
      if (app.id === id || (linkedId && app.id === linkedId)) {
        return {
          ...app,
          status,
          completedAt: status === 'completed' ? (app.completedAt || completedTimestamp) : undefined,
        };
      }
      return app;
    });
    await saveAppointments(updated);
    setAppointments(updated);

    const changedMain = updated.find(a => a.id === id);
    if (changedMain) {
      if (ownSessionBookingsRef.current.has(id)) {
        ownSessionBookingsRef.current.set(id, changedMain);
      }
      await cloudSaveAppointment(changedMain);
    }
    if (linkedId) {
      const changedPartner = updated.find(a => a.id === linkedId);
      if (changedPartner) {
        if (ownSessionBookingsRef.current.has(linkedId)) {
          ownSessionBookingsRef.current.set(linkedId, changedPartner);
        }
        await cloudSaveAppointment(changedPartner);
      }
    }
  };

  const updateAppointmentPaymentStatus = async (
    id: string,
    paymentStatus: 'pending' | 'client_reported_paid' | 'paid'
  ) => {
    const targetItem = appointments.find(a => a.id === id);
    const linkedId = targetItem?.linkedAppointmentId;
    const reportedAt =
      paymentStatus === 'client_reported_paid' ? new Date().toISOString() : undefined;

    const updated = appointments.map(app => {
      if (app.id === id || (linkedId && app.id === linkedId)) {
        return {
          ...app,
          experiencePaymentStatus: paymentStatus,
          ...(reportedAt ? { paymentReportedAt: reportedAt } : {}),
        };
      }
      return app;
    });
    await saveAppointments(updated);
    setAppointments(updated);

    const changedMain = updated.find(a => a.id === id);
    if (changedMain) {
      if (ownSessionBookingsRef.current.has(id)) {
        ownSessionBookingsRef.current.set(id, changedMain);
      }
      await cloudSaveAppointment(changedMain);
    }
    if (linkedId) {
      const changedPartner = updated.find(a => a.id === linkedId);
      if (changedPartner) {
        if (ownSessionBookingsRef.current.has(linkedId)) {
          ownSessionBookingsRef.current.set(linkedId, changedPartner);
        }
        await cloudSaveAppointment(changedPartner);
      }
    }
  };

  const updateAppointmentStripeFields = async (
    id: string,
    fields: Partial<
      Pick<
        Appointment,
        | 'paymentStatus'
        | 'amountPaid'
        | 'depositPercent'
        | 'stripeSessionId'
        | 'stripePaymentIntentId'
        | 'paidAt'
      >
    >
  ) => {
    const targetItem = appointments.find(a => a.id === id);
    const linkedId = targetItem?.linkedAppointmentId;

    const updated = appointments.map(app => {
      if (app.id === id) {
        return { ...app, ...fields };
      }
      if (linkedId && app.id === linkedId) {
        return {
          ...app,
          ...(fields.paymentStatus ? { paymentStatus: fields.paymentStatus } : {}),
          ...(fields.depositPercent ? { depositPercent: fields.depositPercent } : {}),
          ...(fields.stripeSessionId ? { stripeSessionId: fields.stripeSessionId } : {}),
          ...(fields.stripePaymentIntentId ? { stripePaymentIntentId: fields.stripePaymentIntentId } : {}),
          ...(fields.paidAt ? { paidAt: fields.paidAt } : {}),
        };
      }
      return app;
    });

    await saveAppointments(updated);
    setAppointments(updated);

    const changedMain = updated.find(a => a.id === id);
    if (changedMain) {
      if (ownSessionBookingsRef.current.has(id)) {
        ownSessionBookingsRef.current.set(id, changedMain);
      }
      await cloudSaveAppointment(changedMain);
    }
    if (linkedId) {
      const changedPartner = updated.find(a => a.id === linkedId);
      if (changedPartner) {
        if (ownSessionBookingsRef.current.has(linkedId)) {
          ownSessionBookingsRef.current.set(linkedId, changedPartner);
        }
        await cloudSaveAppointment(changedPartner);
      }
    }
  };

  const updateAppointmentDetailsAsGestor = async (
    id: string,
    updates: Partial<
      Pick<
        Appointment,
        | 'clientName'
        | 'clientPhone'
        | 'serviceId'
        | 'serviceName'
        | 'servicePrice'
        | 'serviceDuration'
        | 'staffId'
        | 'staffName'
        | 'date'
        | 'timeSlot'
        | 'status'
        | 'paymentStatus'
        | 'amountPaid'
        | 'notes'
      >
    >
  ): Promise<boolean> => {
    const targetItem = appointments.find(a => a.id === id);
    if (!targetItem) return false;
    const linkedId = targetItem.linkedAppointmentId;
    const completedTimestamp =
      updates.status === 'completed'
        ? targetItem.completedAt || new Date().toISOString()
        : updates.status
        ? undefined
        : targetItem.completedAt;

    const updatedMain: Appointment = {
      ...targetItem,
      ...updates,
      completedAt: completedTimestamp,
    };

    const partnerItem = linkedId ? appointments.find(a => a.id === linkedId) : undefined;
    const updatedPartner: Appointment | undefined = partnerItem
      ? {
          ...partnerItem,
          ...(updates.date ? { date: updates.date } : {}),
          ...(updates.timeSlot ? { timeSlot: updates.timeSlot } : {}),
          ...(typeof updates.serviceDuration === 'number'
            ? { serviceDuration: updates.serviceDuration }
            : {}),
          ...(updates.status
            ? {
                status: updates.status,
                completedAt: updates.status === 'completed' ? completedTimestamp : undefined,
              }
            : {}),
          ...(updates.paymentStatus ? { paymentStatus: updates.paymentStatus } : {}),
        }
      : undefined;

    const updatedList = appointments.map(app => {
      if (app.id === id) return updatedMain;
      if (updatedPartner && app.id === updatedPartner.id) return updatedPartner;
      return app;
    });

    await saveAppointments(updatedList);
    setAppointments(updatedList);

    if (ownSessionBookingsRef.current.has(id)) {
      ownSessionBookingsRef.current.set(id, updatedMain);
    }
    const okMain = await cloudSaveAppointment(updatedMain);
    if (updatedPartner) {
      if (ownSessionBookingsRef.current.has(updatedPartner.id)) {
        ownSessionBookingsRef.current.set(updatedPartner.id, updatedPartner);
      }
      await cloudSaveAppointment(updatedPartner);
    }
    return okMain || !cloudConnected;
  };

  const ensureActiveGestorAuth = async (): Promise<void> => {
    const r = roleRef.current;
    if (r === 'admin' || r === 'gestor_barber' || r === 'gestor_beauty') {
      const fallbackPin =
        r === 'admin'
          ? config.pins?.adminPin
          : r === 'gestor_barber'
          ? config.pins?.gestorBarberPin
          : config.pins?.gestorBeautyPin;
      await ensureManagerFirebaseAuth(r, fallbackPin, config.paymentApiBaseUrl);
    }
  };

  const deleteAppointmentAsGestor = async (id: string): Promise<boolean> => {
    const targetItem = appointments.find(a => a.id === id);
    const linkedId = targetItem?.linkedAppointmentId;

    await ensureActiveGestorAuth();
    if (cloudConnected) {
      const okCloud = await cloudDeleteAppointment(id, linkedId, config.paymentApiBaseUrl);
      if (!okCloud) {
        return false;
      }
    }

    const updatedList = appointments.filter(
      a => a.id !== id && (!linkedId || a.id !== linkedId)
    );
    await saveAppointments(updatedList);
    setAppointments(updatedList);
    ownSessionBookingsRef.current.delete(id);
    if (linkedId) {
      ownSessionBookingsRef.current.delete(linkedId);
    }
    if (targetItem) {
      dismissGestorBookingAlert(targetItem.branch, id);
    }

    return true;
  };

  const deleteClientAppointmentsAsGestor = async (appointmentIds: string[]): Promise<boolean> => {
    const baseIds = Array.from(new Set(appointmentIds.filter(Boolean)));
    if (baseIds.length === 0) return true;

    const allTargetIds = new Set<string>(baseIds);
    for (const id of baseIds) {
      const found = appointments.find(a => a.id === id);
      if (found?.linkedAppointmentId) {
        allTargetIds.add(found.linkedAppointmentId);
      }
    }
    const targetArray = Array.from(allTargetIds);

    await ensureActiveGestorAuth();
    if (cloudConnected) {
      const okCloud = await cloudDeleteAppointmentsBatch(targetArray, config.paymentApiBaseUrl);
      if (!okCloud) {
        return false;
      }
    }

    const updatedList = appointments.filter(a => !allTargetIds.has(a.id));
    await saveAppointments(updatedList);
    setAppointments(updatedList);
    for (const targetId of allTargetIds) {
      ownSessionBookingsRef.current.delete(targetId);
      const found = appointments.find(a => a.id === targetId);
      if (found) {
        dismissGestorBookingAlert(found.branch, targetId);
      }
    }

    return true;
  };

  const updateAppointmentReminder = async (id: string, reminderEnabled: boolean) => {
    const updated = appointments.map(app => (app.id === id ? { ...app, reminderEnabled } : app));
    await saveAppointments(updated);
    setAppointments(updated);

    const changedItem = updated.find(a => a.id === id);
    if (changedItem) {
      await cloudSaveAppointment(changedItem);
    }
  };

  const addStaffNoteForClient = async (noteData: Omit<ClientHistoryNote, 'id' | 'createdAt'>) => {
    const newNote: ClientHistoryNote = {
      ...noteData,
      id: `hist-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    const updated = await saveClientHistoryNote(newNote);
    setClientHistory(updated);
  };

  const addService = async (newService: Omit<Service, 'id'>): Promise<Service> => {
    const created: Service = { ...newService, id: `serv-${Date.now()}` };
    const updated = [...services, created];
    await saveServices(updated);
    setServices(updated);
    await cloudSaveService(created);
    return created;
  };

  const updateService = async (updatedService: Service) => {
    const updated = services.map(s => (s.id === updatedService.id ? updatedService : s));
    await saveServices(updated);
    setServices(updated);
    await cloudSaveService(updatedService);
  };

  const deleteService = async (id: string) => {
    await trackDeletedServiceId(id);
    const updated = services.filter(s => s.id !== id);
    await saveServices(updated);
    setServices(updated);
    await cloudDeleteService(id);
  };

  const renameCategory = async (branch: SalonBranch, oldCategory: string, newCategory: string) => {
    const trimmedOld = oldCategory.trim();
    const trimmedNew = newCategory.trim();
    if (!trimmedNew || trimmedOld.toLowerCase() === trimmedNew.toLowerCase()) return;
    const updated = services.map(s => {
      if (s.branch === branch && s.category.toLowerCase() === trimmedOld.toLowerCase()) {
        const renamed = { ...s, category: trimmedNew };
        cloudSaveService(renamed);
        return renamed;
      }
      return s;
    });
    await saveServices(updated);
    setServices(updated);
  };

  const deleteCategory = async (branch: SalonBranch, categoryToDelete: string, fallbackCategory: string = 'Geral') => {
    const trimmedDelete = categoryToDelete.trim();
    const updated = services.map(s => {
      if (s.branch === branch && s.category.toLowerCase() === trimmedDelete.toLowerCase()) {
        const modified = { ...s, category: fallbackCategory };
        cloudSaveService(modified);
        return modified;
      }
      return s;
    });
    await saveServices(updated);
    setServices(updated);
  };

  const generateUniqueStaffPin = (branch: SalonBranch, currentStaff: StaffMember[]): string => {
    const existingPins = new Set(currentStaff.map(s => s.pin).filter(Boolean));
    const base = branch === 'barber' ? 1000 : 2000;
    for (let i = 1; i <= 999; i++) {
      const candidate = String(base + i);
      if (!existingPins.has(candidate)) {
        return candidate;
      }
    }
    return String(Math.floor(1000 + Math.random() * 9000));
  };

  const addStaffMember = async (newStaff: Omit<StaffMember, 'id'>): Promise<StaffMember> => {
    const pin = newStaff.pin?.trim() || generateUniqueStaffPin(newStaff.branch, staff);
    const created: StaffMember = { ...newStaff, pin, id: `staff-${Date.now()}` };
    const updated = [...staff, created];
    await saveStaff(updated);
    setStaff(updated);
    await cloudSaveStaffMember(created);
    return created;
  };

  const deleteStaffMember = async (id: string) => {
    const updated = staff.filter(s => s.id !== id);
    if (currentStaffId === id) {
      setCurrentStaffId(null);
    }
    await saveStaff(updated);
    setStaff(updated);
    await cloudDeleteStaffMember(id);
  };

  const updateStaffWorkingHours = async (id: string, workingHours: { start: string; end: string; lunchStart?: string; lunchEnd?: string }) => {
    const updated = staff.map(s => (s.id === id ? { ...s, workingHours } : s));
    await saveStaff(updated);
    setStaff(updated);
    const changed = updated.find(s => s.id === id);
    if (changed) {
      await cloudSaveStaffMember(changed);
    }
  };

  const updateStaffMember = async (updatedMember: StaffMember): Promise<boolean> => {
    const updated = staff.map(s => (s.id === updatedMember.id ? updatedMember : s));
    await saveStaff(updated);
    setStaff(updated);
    return await cloudSaveStaffMember(updatedMember);
  };

  const updateConfig = async (newConfig: BusinessConfig) => {
    await saveBusinessConfig(newConfig);
    setConfig(newConfig);
    await cloudSaveConfig(newConfig);
  };

  const resetFinances = async (scope: 'all' | 'barber' | 'beauty') => {
    const nowIso = new Date().toISOString();
    const nextConfig: BusinessConfig = {
      ...config,
      ...(scope === 'all'
        ? {
            financialResetAtAll: nowIso,
            financialResetAtBarber: nowIso,
            financialResetAtBeauty: nowIso,
          }
        : scope === 'barber'
        ? { financialResetAtBarber: nowIso }
        : { financialResetAtBeauty: nowIso }),
    };
    await updateConfig(nextConfig);
  };

  return (
    <AppContext.Provider
      value={{
        role,
        setRole,
        activeBranch,
        setActiveBranch,
        currentStaffId,
        setCurrentStaffId,
        currentStaffMember,
        generateStaffPin: (b: SalonBranch) => generateUniqueStaffPin(b, staff),
        services,
        staff,
        appointments,
        clientOwnBookings,
        recordClientOwnBooking,
        clientHistory,
        config,
        cloudConnected,
        cloudProjectId,
        syncWithCloudNow,
        connectCloudWithCredentials,
        createAppointment,
        updateAppointmentStatus,
        updateAppointmentDetailsAsGestor,
        deleteAppointmentAsGestor,
        deleteClientAppointmentsAsGestor,
        rescheduleAppointmentAsGestor,
        updateAppointmentPaymentStatus,
        updateAppointmentStripeFields,
        updateAppointmentReminder,
        addStaffNoteForClient,
        activeNotification,
        dismissNotification,
        pendingGestorBookings,
        dismissGestorBookingAlert,
        markAllGestorBookingsSeen,
        addService,
        updateService,
        deleteService,
        renameCategory,
        deleteCategory,
        updateStaffWorkingHours,
        updateStaffMember,
        addStaffMember,
        deleteStaffMember,
        updateConfig,
        resetFinances,
        refreshData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
};
