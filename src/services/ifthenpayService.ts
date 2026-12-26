import { Linking, Platform } from 'react-native';
import { BusinessConfig } from '../types';
import { getFirebaseIdToken } from './firebaseService';

export interface MbWayRequestResponse {
  orderId: string;
  requestId: string;
  amountToPay: number;
  depositPercent: 50 | 100;
}

export interface CcardRequestResponse {
  orderId: string;
  requestId: string;
  paymentUrl: string;
  amountToPay: number;
  depositPercent: 50 | 100;
}

/** Ifthenpay (MB WAY + Cartão) só fica disponível quando ativado em Admin e com URL do servidor. */
export const isIfthenpayConfigured = (config?: BusinessConfig | null): boolean =>
  Boolean(config?.ifthenpayEnabled && config?.ifthenpayApiBaseUrl && config.ifthenpayApiBaseUrl.trim());

const PAYMENT_REQUEST_TIMEOUT_MS = 20000;

const fetchWithTimeout = async (
  url: string,
  options: RequestInit,
  timeoutMs = PAYMENT_REQUEST_TIMEOUT_MS
): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Tempo de espera esgotado ao contactar o servidor de pagamentos. Tente novamente.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Pede o pagamento MB WAY. O servidor lê o telemóvel e o valor da marcação no Firestore
 * (nunca confia no que o cliente envia). O cliente aprova na app MB WAY e o callback
 * da Ifthenpay atualiza `paymentStatus` em tempo real.
 */
export const requestMbWayPayment = async (
  apiBaseUrl: string,
  params: { appointmentId: string; depositPercent: 50 | 100 }
): Promise<MbWayRequestResponse> => {
  const cleanBase = apiBaseUrl.trim().replace(/\/+$/, '');
  const response = await fetchWithTimeout(`${cleanBase}/mbway-request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.orderId) {
    throw new Error(data?.error || 'Não foi possível enviar o pedido MB WAY.');
  }
  return {
    orderId: data.orderId,
    requestId: data.requestId || '',
    amountToPay: Number(data.amountToPay || 0),
    depositPercent: data.depositPercent === 100 ? 100 : 50,
  };
};

/**
 * Inicializa o pagamento por Cartão (Visa/Mastercard) na Ifthenpay e devolve o URL seguro.
 */
export const requestIfthenpayCardPayment = async (
  apiBaseUrl: string,
  params: { appointmentId: string; depositPercent: 50 | 100 }
): Promise<CcardRequestResponse> => {
  const cleanBase = apiBaseUrl.trim().replace(/\/+$/, '');
  const response = await fetchWithTimeout(`${cleanBase}/ccard-request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.paymentUrl) {
    throw new Error(data?.error || 'Não foi possível iniciar o pagamento por cartão.');
  }
  return {
    orderId: data.orderId || '',
    requestId: data.requestId || '',
    paymentUrl: data.paymentUrl,
    amountToPay: Number(data.amountToPay || 0),
    depositPercent: data.depositPercent === 100 ? 100 : 50,
  };
};

export const openIfthenpayCardUrl = async (paymentUrl: string): Promise<void> => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.location.href = paymentUrl;
    return;
  }
  await Linking.openURL(paymentUrl);
};

export interface IfthenpayRefundResult {
  ok: boolean;
  cancelled: boolean;
  refunded: boolean;
  amountRefunded: number;
  error?: string;
}

const DEFAULT_IFTHENPAY_URL = 'https://europe-west1-almare-553e8.cloudfunctions.net/ifthenpayApi';

/**
 * Cancela a marcação e devolve automaticamente o valor pago para o mesmo método (MB WAY ou Cartão)
 * via API de Reembolsos v2 da Ifthenpay.
 */
export const requestIfthenpayRefund = async (
  params: {
    appointmentId: string;
    clientPhone?: string;
    overrideWindow?: boolean;
  },
  apiBaseUrl?: string
): Promise<IfthenpayRefundResult> => {
  const cleanBase = (apiBaseUrl && apiBaseUrl.trim() ? apiBaseUrl : DEFAULT_IFTHENPAY_URL).replace(/\/+$/, '');
  const idToken = await getFirebaseIdToken().catch(() => null);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const response = await fetchWithTimeout(`${cleanBase}/refund`, {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.ok) {
    return {
      ok: false,
      cancelled: false,
      refunded: false,
      amountRefunded: 0,
      error: data?.error || 'Não foi possível processar o reembolso automático.',
    };
  }
  return {
    ok: true,
    cancelled: Boolean(data.cancelled),
    refunded: Boolean(data.refunded),
    amountRefunded: Number(data.amountRefunded || 0),
  };
};
