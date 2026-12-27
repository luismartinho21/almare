import { Appointment } from '../types';
import { cloudRescheduleAppointmentAtomic } from './firebaseService';

const DEFAULT_API_BASE_URL = 'https://europe-west1-almare-553e8.cloudfunctions.net/stripeApi';

const resolveBaseUrl = (apiBaseUrl?: string): string => {
  const raw = apiBaseUrl && apiBaseUrl.trim() ? apiBaseUrl : DEFAULT_API_BASE_URL;
  return raw.replace(/\/+$/, '');
};

export interface ClientLookupResult {
  ok: boolean;
  appointment?: Appointment;
  hoursRemaining?: number;
  canReschedule?: boolean;
  blockReason?: 'under_24h' | 'limit_reached' | 'cancelled' | 'completed' | null;
  error?: string;
}

export interface ClientRescheduleResult {
  ok: boolean;
  appointment?: Appointment;
  error?: string;
  code?: string;
}

const normalizeAppointmentId = (id: string): string => {
  const trimmed = id.trim();
  return /^alm-\d+$/i.test(trimmed) ? trimmed.toUpperCase() : trimmed;
};

const normalizePhoneDigits = (phone: string): string => {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^00/, '');
  if (digits.startsWith('351') && digits.length > 9) {
    return digits.slice(3);
  }
  return digits;
};

export const evaluateLocalClientEligibility = (app: Appointment): ClientLookupResult => {
  const [y, m, d] = String(app.date || '').split('-').map(Number);
  const [hh, mm] = String(app.timeSlot || '').split(':').map(Number);
  const appTime = new Date(y || 2000, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0).getTime();
  const hoursRemaining = (appTime - Date.now()) / (1000 * 60 * 60);
  const rescheduleCount = Number(app.rescheduleCount || 0);

  if (app.status !== 'confirmed') {
    return {
      ok: true,
      appointment: app,
      hoursRemaining,
      canReschedule: false,
      blockReason: app.status === 'cancelled' ? 'cancelled' : 'completed',
    };
  }
  if (hoursRemaining < 24) {
    return {
      ok: true,
      appointment: app,
      hoursRemaining,
      canReschedule: false,
      blockReason: 'under_24h',
    };
  }
  if (rescheduleCount >= 1) {
    return {
      ok: true,
      appointment: app,
      hoursRemaining,
      canReschedule: false,
      blockReason: 'limit_reached',
    };
  }
  return {
    ok: true,
    appointment: app,
    hoursRemaining,
    canReschedule: true,
    blockReason: null,
  };
};

export const lookupClientAppointment = async (
  appointmentId: string,
  clientPhone: string,
  apiBaseUrl?: string,
  localBookings?: Appointment[]
): Promise<ClientLookupResult> => {
  const cleanId = normalizeAppointmentId(appointmentId);
  const cleanPhone = normalizePhoneDigits(clientPhone);

  // 1. Verifica primeiro se a marcação existe nas marcações locais deste telemóvel
  if (localBookings && localBookings.length > 0) {
    const localMatch = localBookings.find(
      b =>
        normalizeAppointmentId(b.id) === cleanId &&
        (!cleanPhone || normalizePhoneDigits(b.clientPhone) === cleanPhone)
    );
    if (localMatch) {
      return evaluateLocalClientEligibility(localMatch);
    }
  }

  // 2. Caso contrário, tenta via Cloud Function segura
  const base = resolveBaseUrl(apiBaseUrl);
  try {
    const response = await fetch(`${base}/client-lookup-appointment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appointmentId: cleanId,
        clientPhone: clientPhone.trim(),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || 'Não foi possível localizar a marcação. Verifique a referência e o telemóvel.',
      };
    }
    return {
      ok: true,
      appointment: data.appointment as Appointment,
      hoursRemaining: typeof data.hoursRemaining === 'number' ? data.hoursRemaining : undefined,
      canReschedule: Boolean(data.canReschedule),
      blockReason: data.blockReason ?? null,
    };
  } catch {
    return {
      ok: false,
      error: 'Sem ligação ao servidor. Verifique a sua ligação à internet e tente novamente.',
    };
  }
};

export const rescheduleClientAppointment = async (
  params: {
    appointment: Appointment;
    newDate: string;
    newTimeSlot: string;
    newStaffId?: string;
    newStaffName?: string;
    newServiceId?: string;
    newServiceName?: string;
    newServicePrice?: number;
    newServiceDuration?: number;
  },
  apiBaseUrl?: string
): Promise<ClientRescheduleResult> => {
  const { appointment, newDate, newTimeSlot } = params;
  const nowIso = new Date().toISOString();

  const updatedApp: Appointment = {
    ...appointment,
    date: newDate,
    timeSlot: newTimeSlot,
    staffId: params.newStaffId || appointment.staffId,
    staffName: params.newStaffName || appointment.staffName,
    serviceId: params.newServiceId || appointment.serviceId,
    serviceName: params.newServiceName || appointment.serviceName,
    servicePrice:
      typeof params.newServicePrice === 'number' ? params.newServicePrice : appointment.servicePrice,
    serviceDuration:
      typeof params.newServiceDuration === 'number'
        ? params.newServiceDuration
        : appointment.serviceDuration,
    rescheduleCount: Number(appointment.rescheduleCount || 0) + 1,
    rescheduledAt: nowIso,
    rescheduledBy: 'client',
    rescheduledFrom: {
      date: appointment.date,
      timeSlot: appointment.timeSlot,
      staffId: appointment.staffId,
      staffName: appointment.staffName,
    },
    reminderNotified: false,
  };

  // 1. Primário: Cloud Function transacional segura (valida telemóvel, conflitos e move parceiro Experiência a 2)
  const base = resolveBaseUrl(apiBaseUrl);
  try {
    const response = await fetch(`${base}/client-reschedule-appointment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appointmentId: normalizeAppointmentId(appointment.id),
        clientPhone: appointment.clientPhone.trim(),
        newDate,
        newTimeSlot,
        newStaffId: params.newStaffId,
        newStaffName: params.newStaffName,
        newServiceId: params.newServiceId,
        newServiceName: params.newServiceName,
        newServicePrice: params.newServicePrice,
        newServiceDuration: params.newServiceDuration,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data?.ok) {
      return {
        ok: true,
        appointment: data.appointment as Appointment,
      };
    }
    if (response.status >= 400 && response.status < 500) {
      return {
        ok: false,
        error: data?.error || 'Não foi possível remarcar a marcação.',
        code: data?.code,
      };
    }
  } catch {
    // Fallback offline/direto apenas se o servidor não responder
  }

  // 2. Fallback: atualização atómica direta no Firestore (validada pelas firestore.rules)
  const savedAtomic = await cloudRescheduleAppointmentAtomic(updatedApp, null);
  if (savedAtomic) {
    return { ok: true, appointment: updatedApp };
  }

  return {
    ok: false,
    error: 'Sem ligação ao servidor. Verifique a sua ligação à internet e tente novamente.',
  };
};
