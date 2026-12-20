import { Linking, Platform } from 'react-native';
import { Appointment, BusinessConfig } from '../types';
import { getFirebaseIdToken } from './firebaseService';

export const REFUND_WINDOW_HOURS = 24;
export const PENDING_STRIPE_APPOINTMENT_KEY = '@almare_pending_stripe_appointment_id';

export interface CheckoutSessionResponse {
  checkoutUrl: string;
  sessionId: string;
  amountToPay: number;
  depositPercent: 50 | 100;
}

export interface RefundDepositResponse {
  refunded: boolean;
  eligible?: boolean;
  refundId?: string;
  amountRefunded?: number;
  hoursRemaining?: number;
  windowHours?: number;
  overrideUsed?: boolean;
  error?: string;
}

/**
 * Verifica se a integração Stripe Checkout está ativa e com URL de backend configurada.
 */
export const isStripeCheckoutConfigured = (config?: BusinessConfig | null): boolean => {
  return Boolean(config?.stripeEnabled && config?.paymentApiBaseUrl && config.paymentApiBaseUrl.trim().length > 0);
};

/**
 * Calcula quantas horas faltam para a data/hora da marcação (em hora local).
 */
export const getHoursUntilAppointment = (
  dateStr: string,
  timeSlot: string,
  now: Date = new Date()
): number => {
  const [y, m, d] = (dateStr || '').split('-').map(Number);
  const [hh, mm] = (timeSlot || '').split(':').map(Number);
  if (!y || !m || !d || !Number.isFinite(hh) || !Number.isFinite(mm)) {
    return -1;
  }
  const target = new Date(y, m - 1, d, hh, mm, 0, 0);
  return (target.getTime() - now.getTime()) / (1000 * 60 * 60);
};

/**
 * Avalia a regra das 24 horas para cancelamento com reembolso total do valor pago.
 */
export const isRefundEligibleBy25hRule = (
  appointment: Pick<Appointment, 'date' | 'timeSlot'>,
  now: Date = new Date()
): { eligible: boolean; hoursRemaining: number } => {
  const hoursRemaining = getHoursUntilAppointment(appointment.date, appointment.timeSlot, now);
  return {
    eligible: hoursRemaining >= REFUND_WINDOW_HOURS,
    hoursRemaining,
  };
};

/**
 * Formata as horas restantes de forma amigável em Português.
 */
export const formatHoursRemainingPT = (hoursRemaining: number): string => {
  if (hoursRemaining <= 0) return 'Marcação já passou ou está a decorrer';
  if (hoursRemaining >= 48) {
    const days = Math.floor(hoursRemaining / 24);
    const remHours = Math.round(hoursRemaining % 24);
    return `${days}d ${remHours}h antes`;
  }
  const h = Math.floor(hoursRemaining);
  const m = Math.round((hoursRemaining - h) * 60);
  return `${h}h${m > 0 ? ` ${m}m` : ''} antes`;
};

/**
 * Calcula o valor a pagar agora e o valor restante a pagar no salão.
 */
export const calculateDepositBreakdown = (totalPrice: number, depositPercent: 50 | 100) => {
  const safeTotal = Math.max(0, Number(totalPrice) || 0);
  const amountNow = Number(((safeTotal * depositPercent) / 100).toFixed(2));
  const remainingAtSalon = Number(Math.max(0, safeTotal - amountNow).toFixed(2));
  return {
    totalPrice: safeTotal,
    amountNow,
    remainingAtSalon,
  };
};

/**
 * Gera URLs de retorno limpos após o Stripe Checkout (Web e Mobile).
 */
export const getDefaultReturnUrls = (appointmentId: string): { successUrl: string; cancelUrl: string } => {
  const encodedId = encodeURIComponent(appointmentId);
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    const base = `${window.location.origin}${window.location.pathname}`.replace(/\/+$/, '');
    return {
      successUrl: `${base}/?stripe_status=success&appointmentId=${encodedId}`,
      cancelUrl: `${base}/?stripe_status=cancelled&appointmentId=${encodedId}`,
    };
  }
  const prodBase = 'https://almarebarberbeauty.online';
  return {
    successUrl: `${prodBase}/?stripe_status=success&appointmentId=${encodedId}`,
    cancelUrl: `${prodBase}/?stripe_status=cancelled&appointmentId=${encodedId}`,
  };
};

/**
 * Chama POST /create-checkout-session no backend seguro.
 */
export const createStripeCheckoutSession = async (
  apiBaseUrl: string,
  params: {
    appointmentId: string;
    depositPercent: 50 | 100;
    successUrl?: string;
    cancelUrl?: string;
  }
): Promise<CheckoutSessionResponse> => {
  const cleanBase = apiBaseUrl.trim().replace(/\/+$/, '');
  const defaults = getDefaultReturnUrls(params.appointmentId);

  const response = await fetch(`${cleanBase}/create-checkout-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      appointmentId: params.appointmentId,
      depositPercent: params.depositPercent,
      successUrl: params.successUrl || defaults.successUrl,
      cancelUrl: params.cancelUrl || defaults.cancelUrl,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.checkoutUrl) {
    throw new Error(data?.error || 'Não foi possível iniciar a sessão de pagamento Stripe.');
  }

  return {
    checkoutUrl: data.checkoutUrl,
    sessionId: data.sessionId,
    amountToPay: Number(data.amountToPay || 0),
    depositPercent: data.depositPercent === 100 ? 100 : 50,
  };
};

/**
 * Chama POST /refund-deposit no backend seguro (ação do Gestor).
 */
export const requestStripeRefund = async (
  apiBaseUrl: string,
  params: {
    appointmentId: string;
    overrideWindow?: boolean;
    reason?: string;
  }
): Promise<RefundDepositResponse> => {
  const cleanBase = apiBaseUrl.trim().replace(/\/+$/, '');
  const idToken = await getFirebaseIdToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const response = await fetch(`${cleanBase}/refund-deposit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      appointmentId: params.appointmentId,
      overrideWindow: Boolean(params.overrideWindow),
      reason: params.reason || '',
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      refunded: false,
      eligible: data?.eligible,
      hoursRemaining: data?.hoursRemaining,
      windowHours: data?.windowHours,
      error: data?.error || 'Não foi possível processar o reembolso Stripe.',
    };
  }

  return {
    refunded: Boolean(data?.refunded),
    refundId: data?.refundId,
    amountRefunded: Number(data?.amountRefunded || 0),
    hoursRemaining: data?.hoursRemaining,
    overrideUsed: Boolean(data?.overrideUsed),
  };
};

/**
 * Abre o URL do Stripe Checkout (redirect na Web, Linking.openURL no Mobile).
 */
export const openStripeCheckoutUrl = async (checkoutUrl: string): Promise<void> => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.location.href = checkoutUrl;
    return;
  }
  await Linking.openURL(checkoutUrl);
};

/**
 * Devolve metadados de apresentação para o badge de pré-pagamento Stripe na Agenda/Modais.
 */
export const getStripePaymentBadgeInfo = (
  app: Appointment
): {
  label: string;
  shortLabel: string;
  remainingLabel?: string;
  tone: 'paid' | 'deposit_paid' | 'pending' | 'refunded';
} | null => {
  if (!app.paymentStatus) return null;
  const paid = typeof app.amountPaid === 'number' ? app.amountPaid : 0;
  const remaining = Math.max(0, (app.servicePrice || 0) - paid);

  if (app.paymentStatus === 'paid') {
    return {
      label: `✅ Pago 100% (${(paid || app.servicePrice).toFixed(2)} €)`,
      shortLabel: '✅ Pago 100%',
      tone: 'paid',
    };
  }
  if (app.paymentStatus === 'deposit_paid') {
    return {
      label: `💳 Sinal 50% Pago (${paid.toFixed(2)} €)`,
      shortLabel: '💳 Sinal 50% Pago',
      remainingLabel: `Resta ${remaining.toFixed(2)} € no salão`,
      tone: 'deposit_paid',
    };
  }
  if (app.paymentStatus === 'refunded') {
    return {
      label: '↺ Reembolsado',
      shortLabel: '↺ Reembolsado',
      tone: 'refunded',
    };
  }
  return {
    label: '⏳ Pagamento Pendente',
    shortLabel: '⏳ Pagamento Pendente',
    tone: 'pending',
  };
};
