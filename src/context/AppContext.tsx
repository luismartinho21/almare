import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  SalonBranch,
  UserRole,
  Service,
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
import { scheduleTwoHourReminder, checkAndTriggerDueReminders } from '../utils/reminderHelper';
import { getFreeStaffForInterval } from '../utils/scheduleHelper';
import {
  initFirebaseCloud,
  subscribeToCloudAppointments,
  subscribeToCloudServices,
  subscribeToCloudStaff,
  subscribeToCloudConfig,
  cloudSaveAppointment,
  cloudSaveService,
  cloudDeleteService,
  cloudSaveStaffMember,
  cloudDeleteStaffMember,
  cloudSaveConfig,
  syncAllLocalToCloud,
  onCloudStatusChange,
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
    experienceSelection?: BookingExperienceSelection
  ) => Promise<Appointment>;

  updateAppointmentStatus: (id: string, status: Appointment['status']) => Promise<void>;
  updateAppointmentPaymentStatus: (
    id: string,
    paymentStatus: 'pending' | 'client_reported_paid' | 'paid'
  ) => Promise<void>;
  updateAppointmentReminder: (id: string, reminderEnabled: boolean) => Promise<void>;
  addStaffNoteForClient: (note: Omit<ClientHistoryNote, 'id' | 'createdAt'>) => Promise<void>;
  
  // In-app notifications
  activeNotification: { title: string; message: string; branch: SalonBranch } | null;
  dismissNotification: () => void;
  
  // Staff management & personal profile
  currentStaffId: string | null;
  setCurrentStaffId: (id: string | null) => void;
  currentStaffMember: StaffMember | null;
  generateStaffPin: (branch: SalonBranch) => string;
  updateStaffWorkingHours: (id: string, workingHours: { start: string; end: string; lunchStart?: string; lunchEnd?: string }) => Promise<void>;
  updateStaffMember: (updatedMember: StaffMember) => Promise<void>;
  addStaffMember: (newStaff: Omit<StaffMember, 'id'>) => Promise<StaffMember>;
  deleteStaffMember: (id: string) => Promise<void>;
  addService: (newService: Omit<Service, 'id'>) => Promise<Service>;
  updateService: (updatedService: Service) => Promise<void>;
  deleteService: (id: string) => Promise<void>;
  renameCategory: (branch: SalonBranch, oldCategory: string, newCategory: string) => Promise<void>;
  deleteCategory: (branch: SalonBranch, categoryToDelete: string, fallbackCategory?: string) => Promise<void>;
  updateConfig: (newConfig: BusinessConfig) => Promise<void>;
  refreshData: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [role, setRole] = useState<UserRole>('client');
  const [activeBranch, setActiveBranch] = useState<SalonBranch>('barber');
  const [currentStaffId, setCurrentStaffId] = useState<string | null>(null);

  const [services, setServices] = useState<Service[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clientHistory, setClientHistory] = useState<ClientHistoryNote[]>([]);
  const [config, setConfig] = useState<BusinessConfig>(INITIAL_BUSINESS_CONFIG);

  // Cloud Realtime State
  const [cloudConnected, setCloudConnected] = useState<boolean>(false);
  const [cloudProjectId, setCloudProjectId] = useState<string>('');
  const roleRef = useRef<UserRole>(role);
  const locallyCreatedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    roleRef.current = role;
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

    // Real-time Cloud Listeners cleanup refs
    let unsubApps: (() => void) | null = null;
    let unsubServs: (() => void) | null = null;
    let unsubStaff: (() => void) | null = null;
    let unsubConf: (() => void) | null = null;
    let isSubscribed = false;

    const cleanupCloudListeners = () => {
      if (unsubApps) {
        unsubApps();
        unsubApps = null;
      }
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
      const currentApps = await loadAppointments();
      const currentServs = await loadServices();
      const currentStaff = await loadStaff();
      const currentConf = await loadBusinessConfig();

      unsubApps = subscribeToCloudAppointments((items, newlyAdded, paymentReported) => {
        if (!active) return;
        setAppointments(items);

        // 1. Notificação prioritária ao Gestor quando o cliente indica que pagou a Experiência
        if (paymentReported && paymentReported.length > 0 && roleRef.current !== 'client') {
          const mainReported = paymentReported.find(a => !a.isExperiencePartnerSlot) || paymentReported[0];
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
          const remoteNew = newlyAdded.filter(
            a => !locallyCreatedIdsRef.current.has(a.id) && !a.isExperiencePartnerSlot
          );
          const latest = remoteNew[0] || (roleRef.current !== 'client' ? newlyAdded[0] : undefined);
          if (latest) {
            const branchLabel = latest.branch === 'barber' ? 'Barber' : 'Beauty';
            const isExpPending = Boolean(
              latest.experienceSelection && latest.experiencePaymentStatus === 'pending'
            );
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
      }, currentApps);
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
      loadAppointments(),
      loadServices(),
      loadStaff(),
      loadClientHistory(),
      loadBusinessConfig(),
    ]).then(([loadedApps, loadedServs, loadedStaff, loadedHist, loadedConf]) => {
      if (!active) return;
      setAppointments(loadedApps);
      setServices(loadedServs);
      setStaff(loadedStaff);
      setClientHistory(loadedHist);
      setConfig(loadedConf);
      initFirebaseCloud();
    });

    // Check for any due reminders (2 hours before appointments)
    const runReminderCheck = async () => {
      await checkAndTriggerDueReminders(rem => {
        const branchLabel = rem.branch === 'barber' ? 'Barber' : 'Beauty';
        setActiveNotification({
          title: `⏰ Lembrete Almare ${branchLabel}`,
          message: `Olá ${rem.clientName}! A sua marcação para ${rem.serviceName} com ${rem.staffName} é hoje às ${rem.timeSlot} (daqui a 2 horas).`,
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
    experienceSelection?: BookingExperienceSelection
  ): Promise<Appointment> => {
    const basePrice = selectedServices.reduce((acc, s) => acc + s.price, 0);
    const totalPrice = basePrice + (experienceSelection?.priceSupplement || 0);
    const totalDuration = selectedServices.reduce((acc, s) => acc + s.durationMinutes, 0);
    const joinedNames = selectedServices.map(s => s.name).join(' + ');
    const primaryId = selectedServices[0]?.id || 'custom';

    const isCoupleExperience =
      !!experienceSelection || selectedServices.some(s => s.experienceConfig?.enabled);

    const mainId = `app-${Date.now()}`;
    const oppositeBranch: SalonBranch = branch === 'barber' ? 'beauty' : 'barber';
    const oppositeStaffPool = staff.filter(s => s.branch === oppositeBranch);
    const freePartnerStaff = isCoupleExperience
      ? getFreeStaffForInterval(oppositeStaffPool, timeSlot, totalDuration, date, appointments, new Date(), true)[0]
      : undefined;
    const partnerId = freePartnerStaff ? `${mainId}-partner` : undefined;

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
      experienceSelection: experienceSelection || undefined,
      experiencePaymentStatus: isCoupleExperience ? 'pending' : undefined,
      linkedAppointmentId: partnerId,
      staffId: staffMember.id,
      staffName: staffMember.name,
      date,
      timeSlot,
      status: 'confirmed',
      createdAt: new Date().toISOString(),
      notes: notes || '',
      reminderEnabled: true,
      reminderNotified: false,
    };

    locallyCreatedIdsRef.current.add(mainId);
    if (partnerId) {
      locallyCreatedIdsRef.current.add(partnerId);
    }

    let updated = await addAppointment(newBooking);
    await cloudSaveAppointment(newBooking);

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
      };
      updated = await addAppointment(partnerBooking);
      await cloudSaveAppointment(partnerBooking);
    }

    setAppointments(updated);

    // Always schedule notification 2 hours before the appointment
    const shopName = branch === 'barber' ? config.barberShopName : config.beautyShopName;
    scheduleTwoHourReminder(newBooking, shopName).catch(err => {
      console.warn('Could not auto-schedule 2h reminder:', err);
    });

    return newBooking;
  };

  const updateAppointmentStatus = async (id: string, status: Appointment['status']) => {
    const targetItem = appointments.find(a => a.id === id);
    const linkedId = targetItem?.linkedAppointmentId;

    const updated = appointments.map(app => {
      if (app.id === id || (linkedId && app.id === linkedId)) {
        return { ...app, status };
      }
      return app;
    });
    await saveAppointments(updated);
    setAppointments(updated);

    const changedMain = updated.find(a => a.id === id);
    if (changedMain) {
      await cloudSaveAppointment(changedMain);
    }
    if (linkedId) {
      const changedPartner = updated.find(a => a.id === linkedId);
      if (changedPartner) {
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
      await cloudSaveAppointment(changedMain);
    }
    if (linkedId) {
      const changedPartner = updated.find(a => a.id === linkedId);
      if (changedPartner) {
        await cloudSaveAppointment(changedPartner);
      }
    }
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

  const updateStaffMember = async (updatedMember: StaffMember) => {
    const updated = staff.map(s => (s.id === updatedMember.id ? updatedMember : s));
    await saveStaff(updated);
    setStaff(updated);
    await cloudSaveStaffMember(updatedMember);
  };

  const updateConfig = async (newConfig: BusinessConfig) => {
    await saveBusinessConfig(newConfig);
    setConfig(newConfig);
    await cloudSaveConfig(newConfig);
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
        clientHistory,
        config,
        cloudConnected,
        cloudProjectId,
        syncWithCloudNow,
        connectCloudWithCredentials,
        createAppointment,
        updateAppointmentStatus,
        updateAppointmentPaymentStatus,
        updateAppointmentReminder,
        addStaffNoteForClient,
        activeNotification,
        dismissNotification,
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
