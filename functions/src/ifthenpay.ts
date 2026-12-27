import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as logger from 'firebase-functions/logger';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import crypto from 'crypto';
import express, { Request, Response } from 'express';
import cors from 'cors';
import { getAllowedOrigins, safeEqual, computeServerAppointmentPrice, verifyAuthToken } from './security';

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore();
const REGION = 'europe-west1';
const MBWAY_ENDPOINT = 'https://api.ifthenpay.com/spg/payment/mbway';
const CCARD_INIT_BASE = 'https://api.ifthenpay.com/creditcard/init';
const REFUND_ENDPOINT = 'https://api.ifthenpay.com/v2/payments/refund';
const PUBLIC_API_BASE = 'https://europe-west1-almare-553e8.cloudfunctions.net/ifthenpayApi';

/**
 * Variáveis de ambiente (functions/.env) — ver .env.example:
 *   IFTHENPAY_MBWAY_KEY          -> mbWayKey atribuída pela Ifthenpay
 *   IFTHENPAY_ANTI_PHISHING_KEY  -> chave anti-phishing definida no Backoffice (validada no callback)
 *
 * Callback a configurar no Backoffice Ifthenpay (método GET):
 *   https://europe-west1-almare-553e8.cloudfunctions.net/ifthenpayApi/callback
 *     ?key=[ANTI_PHISHING_KEY]&orderId=[ORDER_ID]&amount=[AMOUNT]
 *     &requestId=[REQUEST_ID]&payment_datetime=[PAYMENT_DATETIME]
 */

interface AppointmentDoc {
  id: string;
  clientPhone: string;
  serviceId?: string;
  serviceName: string;
  servicePrice: number;
  date?: string;
  timeSlot?: string;
  servicesList?: Array<{ id?: string }>;
  status: 'confirmed' | 'completed' | 'cancelled';
  linkedAppointmentId?: string;
  experienceSelection?: {
    restaurantName?: string;
    menuName?: string;
    priceSupplement?: number;
  };
  paymentStatus?: 'pending' | 'deposit_paid' | 'paid' | 'refunded';
  ifthenpayOrderId?: string;
  ifthenpayRequestId?: string;
  ifthenpayCcardToken?: string;
  ifthenpayExpectedAmount?: number;
  ifthenpayAttempts?: number;
}

/**
 * Regra obrigatória Almare (validada no servidor):
 * - Serviços na categoria "Signature" (ou Experiências): 100% obrigatório no agendamento
 * - Todos os restantes serviços: 50% obrigatório no agendamento
 */
const resolveRequiredDepositPercent = async (appointment: AppointmentDoc): Promise<50 | 100> => {
  if (appointment.experienceSelection) return 100;
  const serviceIds: string[] = [];
  if (Array.isArray(appointment.servicesList) && appointment.servicesList.length > 0) {
    for (const s of appointment.servicesList) {
      if (s && typeof s.id === 'string' && s.id.trim()) serviceIds.push(s.id.trim());
    }
  } else if (appointment.serviceId && appointment.serviceId.trim()) {
    serviceIds.push(appointment.serviceId.trim());
  }

  for (const sid of serviceIds) {
    const snap = await db.collection('services').doc(sid).get();
    if (!snap.exists) continue;
    const sData = snap.data() as { category?: string; experienceConfig?: { enabled?: boolean } };
    const cat = String(sData.category || '').toLowerCase();
    if (cat.includes('signature') || sData.experienceConfig?.enabled) {
      return 100;
    }
  }

  if (String(appointment.serviceName || '').toLowerCase().includes('signature')) {
    return 100;
  }
  return 50;
};

/**
 * O orderId da Ifthenpay tem máx. 15 caracteres:
 * 6 dígitos do id + 6 caracteres de entropia temporal + tentativa -> zero colisões mesmo se a BD for limpa.
 */
const buildOrderId = (appointmentId: string, attempt: number): string => {
  const digits = appointmentId.replace(/\D/g, '').slice(-6) || '0';
  const entropy = Date.now().toString(36).slice(-6).toUpperCase();
  return `${digits}${entropy}${attempt.toString(36).toUpperCase()}`.slice(0, 15);
};

/** Converte para o formato exigido pela API: 351#912345678 */
const formatMobileNumber = (raw: string): string | null => {
  const digits = (raw || '').replace(/\D/g, '');
  const national = digits.startsWith('351') && digits.length === 12 ? digits.slice(3) : digits;
  if (!/^9\d{8}$/.test(national)) return null;
  return `351#${national}`;
};

// =============================================================================
// POST /mbway-request — envia o pedido de pagamento à app MB WAY do cliente
// =============================================================================
const handleMbWayRequest = async (req: Request, res: Response): Promise<void> => {
  try {
    const mbWayKey = process.env.IFTHENPAY_MBWAY_KEY?.trim();
    if (!mbWayKey) {
      res.status(500).json({ error: 'IFTHENPAY_MBWAY_KEY não está configurada no servidor.' });
      return;
    }

    const { appointmentId } = req.body || {};
    if (!appointmentId || typeof appointmentId !== 'string') {
      res.status(400).json({ error: 'appointmentId é obrigatório.' });
      return;
    }

    const appRef = db.collection('appointments').doc(appointmentId);
    const snap = await appRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Marcação não encontrada.' });
      return;
    }
    const appointment = snap.data() as AppointmentDoc;
    const depositPercent: 50 | 100 = await resolveRequiredDepositPercent(appointment);

    if (appointment.status === 'cancelled') {
      res.status(400).json({ error: 'Esta marcação já foi cancelada.' });
      return;
    }
    if (appointment.paymentStatus === 'paid' || appointment.paymentStatus === 'deposit_paid') {
      res.status(400).json({ error: 'Esta marcação já tem pagamento confirmado.' });
      return;
    }

    const mobileNumber = formatMobileNumber(appointment.clientPhone);
    if (!mobileNumber) {
      res.status(400).json({ error: 'Número de telemóvel inválido para MB WAY (9 dígitos, começa por 9).' });
      return;
    }

    // Valor calculado sempre no servidor a partir do catálogo oficial `services`
    const total = await computeServerAppointmentPrice(db, appointment);
    const amountCents = Math.round(total * (depositPercent / 100) * 100);
    if (!Number.isFinite(amountCents) || amountCents < 1) {
      res.status(400).json({ error: 'Valor da marcação inválido para pagamento.' });
      return;
    }
    const amount = (amountCents / 100).toFixed(2);

    const attempt = (appointment.ifthenpayAttempts || 0) + 1;
    const orderId = buildOrderId(appointmentId, attempt);

    const response = await fetch(MBWAY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mbWayKey,
        orderId,
        amount,
        mobileNumber,
        description: `Almare ${appointment.serviceName}`.slice(0, 100),
      }),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    logger.info('[ifthenpay] mbway-request resposta', { status: response.status, data });

    // Status "000" = pedido enviado com sucesso
    if (!response.ok || String(data.Status ?? data.status) !== '000') {
      res.status(502).json({
        error: String(data.Message ?? data.message ?? 'A Ifthenpay recusou o pedido MB WAY.'),
      });
      return;
    }

    const fields = {
      paymentStatus: 'pending' as const,
      paymentProvider: 'ifthenpay',
      depositPercent,
      ifthenpayOrderId: orderId,
      ifthenpayRequestId: String(data.RequestId ?? data.requestId ?? ''),
      ifthenpayExpectedAmount: Number(amount),
      ifthenpayAttempts: attempt,
    };
    await appRef.set(fields, { merge: true });
    if (appointment.linkedAppointmentId) {
      await db
        .collection('appointments')
        .doc(appointment.linkedAppointmentId)
        .set({ paymentStatus: 'pending', paymentProvider: 'ifthenpay', depositPercent }, { merge: true });
    }

    res.status(200).json({
      orderId,
      requestId: fields.ifthenpayRequestId,
      amountToPay: Number(amount),
      depositPercent,
    });
  } catch (err: unknown) {
    logger.error('[ifthenpay] mbway-request erro', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao pedir pagamento MB WAY.' });
  }
};

// =============================================================================
// GET /callback — a Ifthenpay avisa que o pagamento foi concluído
// =============================================================================
const handleCallback = async (req: Request, res: Response): Promise<void> => {
  try {
    const expectedKey = process.env.IFTHENPAY_ANTI_PHISHING_KEY?.trim();
    if (!expectedKey) {
      res.status(500).send('IFTHENPAY_ANTI_PHISHING_KEY não configurada.');
      return;
    }

    const key = String(req.query.key ?? '');
    const orderId = String(req.query.orderId ?? '');
    const amount = Number(String(req.query.amount ?? '').replace(',', '.'));

    if (!key || !safeEqual(key, expectedKey)) {
      logger.warn('[ifthenpay] callback com chave anti-phishing inválida');
      res.status(403).send('Forbidden');
      return;
    }
    if (!orderId || !Number.isFinite(amount)) {
      res.status(400).send('Parâmetros em falta.');
      return;
    }

    const query = await db
      .collection('appointments')
      .where('ifthenpayOrderId', '==', orderId)
      .limit(1)
      .get();
    if (query.empty) {
      logger.warn('[ifthenpay] callback sem marcação para orderId', orderId);
      res.status(404).send('Order not found');
      return;
    }

    const docSnap = query.docs[0];
    const appointment = docSnap.data() as AppointmentDoc;

    // Idempotente: se já está pago, responde OK sem reprocessar
    if (appointment.paymentStatus === 'deposit_paid' || appointment.paymentStatus === 'paid') {
      res.status(200).send('OK');
      return;
    }

    const expected = Number(appointment.ifthenpayExpectedAmount || 0);
    if (Math.abs(expected - amount) > 0.01) {
      logger.error('[ifthenpay] valor divergente', { orderId, expected, amount });
      res.status(409).send('Amount mismatch');
      return;
    }

    const total = Number(appointment.servicePrice || 0);
    const nextStatus: 'deposit_paid' | 'paid' = amount >= total - 0.01 ? 'paid' : 'deposit_paid';
    const paidAt = new Date().toISOString();

    const update = {
      paymentStatus: nextStatus,
      amountPaid: amount,
      paidAt,
      ...(appointment.experienceSelection ? { experiencePaymentStatus: 'paid' } : {}),
    };
    await docSnap.ref.set(update, { merge: true });

    if (appointment.linkedAppointmentId) {
      await db
        .collection('appointments')
        .doc(appointment.linkedAppointmentId)
        .set(
          {
            paymentStatus: nextStatus,
            paidAt,
            ...(appointment.experienceSelection ? { experiencePaymentStatus: 'paid' } : {}),
          },
          { merge: true }
        );
    }

    logger.info('[ifthenpay] pagamento confirmado', { orderId, nextStatus, amount });
    res.status(200).send('OK');
  } catch (err: unknown) {
    logger.error('[ifthenpay] callback erro', err);
    res.status(500).send('Internal error');
  }
};

const app = express();
const allowedOrigins = getAllowedOrigins();
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origem não autorizada pelo CORS.'));
      }
    },
    methods: ['GET', 'POST', 'OPTIONS'],
  })
);
app.use(express.json());

// =============================================================================
// POST /ccard-request — inicializa pagamento por Cartão (Visa/Mastercard) via Ifthenpay
// =============================================================================
const handleCcardRequest = async (req: Request, res: Response): Promise<void> => {
  try {
    const ccardKey = process.env.IFTHENPAY_CCARD_KEY?.trim();
    if (!ccardKey) {
      res.status(500).json({ error: 'IFTHENPAY_CCARD_KEY não está configurada no servidor.' });
      return;
    }

    const { appointmentId } = req.body || {};
    if (!appointmentId || typeof appointmentId !== 'string') {
      res.status(400).json({ error: 'appointmentId é obrigatório.' });
      return;
    }

    const appRef = db.collection('appointments').doc(appointmentId);
    const snap = await appRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Marcação não encontrada.' });
      return;
    }
    const appointment = snap.data() as AppointmentDoc;
    const depositPercent: 50 | 100 = await resolveRequiredDepositPercent(appointment);

    if (appointment.status === 'cancelled') {
      res.status(400).json({ error: 'Esta marcação já foi cancelada.' });
      return;
    }
    if (appointment.paymentStatus === 'paid' || appointment.paymentStatus === 'deposit_paid') {
      res.status(400).json({ error: 'Esta marcação já tem pagamento confirmado.' });
      return;
    }

    const total = await computeServerAppointmentPrice(db, appointment);
    const amountCents = Math.round(total * (depositPercent / 100) * 100);
    if (!Number.isFinite(amountCents) || amountCents < 1) {
      res.status(400).json({ error: 'Valor da marcação inválido para pagamento.' });
      return;
    }
    const amount = (amountCents / 100).toFixed(2);

    const attempt = (appointment.ifthenpayAttempts || 0) + 1;
    const orderId = buildOrderId(appointmentId, attempt);
    const ccardToken = crypto.randomBytes(16).toString('hex');

    const successUrl = `${PUBLIC_API_BASE}/ccard-return?status=success&token=${ccardToken}`;
    const errorUrl = `${PUBLIC_API_BASE}/ccard-return?status=error`;
    const cancelUrl = `${PUBLIC_API_BASE}/ccard-return?status=cancel`;

    const response = await fetch(`${CCARD_INIT_BASE}/${encodeURIComponent(ccardKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId,
        amount,
        successUrl,
        errorUrl,
        cancelUrl,
        language: 'pt',
      }),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    logger.info('[ifthenpay] ccard-request resposta', { status: response.status, data });

    const paymentUrl = String(data.PaymentUrl ?? data.paymentUrl ?? '');
    const requestId = String(data.RequestId ?? data.requestId ?? '');
    const apiStatus = String(data.Status ?? data.status ?? '');

    if (!response.ok || !paymentUrl || (apiStatus && apiStatus !== '0' && apiStatus !== '000')) {
      res.status(502).json({
        error: String(data.Message ?? data.message ?? 'A Ifthenpay não conseguiu iniciar o pagamento por cartão.'),
      });
      return;
    }

    const fields = {
      paymentStatus: 'pending' as const,
      paymentProvider: 'ifthenpay',
      depositPercent,
      ifthenpayOrderId: orderId,
      ifthenpayRequestId: requestId,
      ifthenpayCcardToken: ccardToken,
      ifthenpayExpectedAmount: Number(amount),
      ifthenpayAttempts: attempt,
    };
    await appRef.set(fields, { merge: true });
    if (appointment.linkedAppointmentId) {
      await db
        .collection('appointments')
        .doc(appointment.linkedAppointmentId)
        .set({ paymentStatus: 'pending', paymentProvider: 'ifthenpay', depositPercent }, { merge: true });
    }

    res.status(200).json({
      orderId,
      requestId,
      paymentUrl,
      amountToPay: Number(amount),
      depositPercent,
    });
  } catch (err: unknown) {
    logger.error('[ifthenpay] ccard-request erro', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao iniciar pagamento por cartão.' });
  }
};

// =============================================================================
// GET /ccard-return — retorno seguro do pagamento por Cartão Ifthenpay
// =============================================================================
const renderReturnPage = (title: string, subtitle: string, ok: boolean): string => `<!DOCTYPE html>
<html lang="pt"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title} — Almare</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0D0D11;color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:24px;}
.card{max-width:420px;width:100%;background:#18181E;border:1.5px solid ${ok ? '#10B981' : '#D4AF37'};border-radius:20px;padding:28px;text-align:center;}
.icon{font-size:44px;margin-bottom:10px;}h1{font-size:20px;margin:0 0 8px;}p{font-size:14px;color:#CBD5E1;line-height:1.5;margin:0 0 20px;}
a{display:inline-block;background:#D4AF37;color:#0D0D11;font-weight:800;text-decoration:none;padding:12px 22px;border-radius:10px;font-size:14px;}</style></head>
<body><div class="card"><div class="icon">${ok ? '✅' : 'ℹ️'}</div><h1>${title}</h1><p>${subtitle}</p>
<a href="https://almarebarberbeauty.online/">Voltar à Almare</a></div></body></html>`;

const handleCcardReturn = async (req: Request, res: Response): Promise<void> => {
  try {
    const status = String(req.query.status ?? '');
    if (status === 'cancel') {
      res.status(200).send(renderReturnPage('Pagamento Cancelado', 'O pagamento por cartão foi cancelado. Pode voltar à aplicação Almare e tentar novamente.', false));
      return;
    }
    if (status !== 'success') {
      res.status(200).send(renderReturnPage('Pagamento Não Concluído', 'Não foi possível concluir o pagamento por cartão. Pode tentar novamente na aplicação Almare.', false));
      return;
    }

    const token = String(req.query.token ?? '');
    const orderId = String(req.query.id ?? req.query.orderId ?? '');
    const requestId = String(req.query.requestId ?? '');
    const amount = Number(String(req.query.amount ?? '').replace(',', '.'));
    const sk = String(req.query.sk ?? '');

    if (!token || !orderId || !sk || !Number.isFinite(amount)) {
      res.status(400).send(renderReturnPage('Verificação Inválida', 'Dados de confirmação em falta. Volte à aplicação Almare para verificar o estado da marcação.', false));
      return;
    }

    // Validação criptográfica HMAC-SHA256 da assinatura `sk` enviada pela Ifthenpay (id + amount + requestId)
    const ccardKey = process.env.IFTHENPAY_CCARD_KEY?.trim();
    if (!ccardKey) {
      logger.error('[ifthenpay] ccard-return sem IFTHENPAY_CCARD_KEY configurada');
      res.status(500).send(renderReturnPage('Erro de Configuração', 'Chave de verificação indisponível no servidor.', false));
      return;
    }
    const rawAmountStr = String(req.query.amount ?? '');
    const expectedSkRaw = crypto
      .createHmac('sha256', ccardKey)
      .update(`${orderId}${rawAmountStr}${requestId}`)
      .digest('hex');
    const expectedSkFixed = crypto
      .createHmac('sha256', ccardKey)
      .update(`${orderId}${amount.toFixed(2)}${requestId}`)
      .digest('hex');
    const normalizedSk = sk.trim().toLowerCase();
    if (
      !safeEqual(normalizedSk, expectedSkRaw.toLowerCase()) &&
      !safeEqual(normalizedSk, expectedSkFixed.toLowerCase())
    ) {
      logger.warn('[ifthenpay] ccard-return assinatura HMAC sk inválida', { orderId });
      res.status(403).send(renderReturnPage('Assinatura Inválida', 'Não foi possível confirmar a assinatura criptográfica do pagamento.', false));
      return;
    }

    const query = await db
      .collection('appointments')
      .where('ifthenpayOrderId', '==', orderId)
      .limit(1)
      .get();

    if (query.empty) {
      res.status(404).send(renderReturnPage('Marcação Não Encontrada', 'Não encontrámos a marcação associada a este pagamento.', false));
      return;
    }

    const docSnap = query.docs[0];
    const appointment = docSnap.data() as AppointmentDoc;

    if (!appointment.ifthenpayCcardToken || !safeEqual(token, appointment.ifthenpayCcardToken)) {
      logger.warn('[ifthenpay] ccard-return token inválido', { orderId });
      res.status(403).send(renderReturnPage('Autorização Inválida', 'Não foi possível validar a autenticidade deste retorno.', false));
      return;
    }

    if (appointment.ifthenpayRequestId && requestId && !safeEqual(requestId, appointment.ifthenpayRequestId)) {
      logger.warn('[ifthenpay] ccard-return requestId divergente', { orderId });
      res.status(403).send(renderReturnPage('Verificação Inválida', 'Identificador de transação inválido.', false));
      return;
    }

    const expected = Number(appointment.ifthenpayExpectedAmount || 0);
    if (Math.abs(expected - amount) > 0.01) {
      logger.error('[ifthenpay] ccard-return valor divergente', { orderId, expected, amount });
      res.status(409).send(renderReturnPage('Valor Divergente', 'O valor pago não corresponde ao valor esperado.', false));
      return;
    }

    if (appointment.paymentStatus !== 'deposit_paid' && appointment.paymentStatus !== 'paid') {
      const total = Number(appointment.servicePrice || 0);
      const nextStatus: 'deposit_paid' | 'paid' = amount >= total - 0.01 ? 'paid' : 'deposit_paid';
      const paidAt = new Date().toISOString();

      await docSnap.ref.set(
        {
          paymentStatus: nextStatus,
          amountPaid: amount,
          paidAt,
          ...(appointment.experienceSelection ? { experiencePaymentStatus: 'paid' } : {}),
        },
        { merge: true }
      );

      if (appointment.linkedAppointmentId) {
        await db
          .collection('appointments')
          .doc(appointment.linkedAppointmentId)
          .set(
            {
              paymentStatus: nextStatus,
              paidAt,
              ...(appointment.experienceSelection ? { experiencePaymentStatus: 'paid' } : {}),
            },
            { merge: true }
          );
      }
      logger.info('[ifthenpay] pagamento cartão confirmado', { orderId, nextStatus, amount });
    }

    res
      .status(200)
      .send(
        renderReturnPage(
          'Pagamento Confirmado!',
          `O seu pagamento de ${amount.toFixed(2)} € foi confirmado com sucesso. Já pode fechar esta página e voltar à app Almare.`,
          true
        )
      );
  } catch (err: unknown) {
    logger.error('[ifthenpay] ccard-return erro', err);
    res.status(500).send(renderReturnPage('Erro Temporário', 'Ocorreu um erro ao processar o retorno. Contacte o salão caso o valor tenha sido debitado.', false));
  }
};

// =============================================================================
// 5. GET /payment-status?appointmentId=... (Estado anónimo sem PII para Modo Cliente)
// =============================================================================
const handlePaymentStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const appointmentId = String(req.query.appointmentId || '').trim();
    if (!appointmentId) {
      res.status(400).json({ error: 'appointmentId é obrigatório.' });
      return;
    }
    const snap = await db.collection('appointments').doc(appointmentId).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Marcação não encontrada.' });
      return;
    }
    const data = snap.data() as Record<string, unknown>;
    res.status(200).json({
      ok: true,
      paymentStatus: (data.paymentStatus as string) || 'pending',
      amountPaid: typeof data.amountPaid === 'number' ? data.amountPaid : 0,
      depositPercent: typeof data.depositPercent === 'number' ? data.depositPercent : 50,
      paidAt: (data.paidAt as string) || null,
    });
  } catch (err) {
    logger.error('[ifthenpay] payment-status erro', err);
    res.status(500).json({ error: 'Erro ao consultar estado do pagamento.' });
  }
};

// =============================================================================
// 6. POST /cancel-unpaid (Cancela reserva pendente se expirarem os 10 minutos)
// =============================================================================
const handleCancelUnpaid = async (req: Request, res: Response): Promise<void> => {
  try {
    const appointmentId = String(req.body?.appointmentId || '').trim();
    if (!appointmentId) {
      res.status(400).json({ error: 'appointmentId é obrigatório.' });
      return;
    }

    const appRef = db.collection('appointments').doc(appointmentId);
    const snap = await appRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Marcação não encontrada.' });
      return;
    }
    const data = snap.data() as Record<string, unknown>;
    if (data.paymentStatus === 'paid' || data.paymentStatus === 'deposit_paid') {
      res.status(200).json({ ok: true, cancelled: false, reason: 'already_paid' });
      return;
    }

    const batch = db.batch();
    batch.set(appRef, { status: 'cancelled', notes: `${String(data.notes || '')} [Cancelada automaticamente: tempo de pagamento de 10 min expirado]`.trim() }, { merge: true });
    batch.set(db.collection('bookedSlots').doc(appointmentId), { status: 'cancelled' }, { merge: true });

    if (typeof data.linkedAppointmentId === 'string' && data.linkedAppointmentId) {
      batch.set(db.collection('appointments').doc(data.linkedAppointmentId), { status: 'cancelled' }, { merge: true });
      batch.set(db.collection('bookedSlots').doc(data.linkedAppointmentId), { status: 'cancelled' }, { merge: true });
    }

    await batch.commit();
    res.status(200).json({ ok: true, cancelled: true });
  } catch (err) {
    logger.error('[ifthenpay] cancel-unpaid erro', err);
    res.status(500).json({ error: 'Erro ao cancelar marcação expirada.' });
  }
};

// =============================================================================
// 7. POST /refund (Reembolso automático Ifthenpay MB WAY / Cartão — Cliente ≥24h ou Gestor)
// =============================================================================
const getHoursUntilLisbon = (dateStr: string, timeSlot: string): number => {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  const [hh, mm] = String(timeSlot || '').split(':').map(Number);
  if (!y || !m || !d || !Number.isFinite(hh) || !Number.isFinite(mm)) return -1;
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .formatToParts(now)
    .reduce<Record<string, number>>((acc, p) => {
      if (p.type !== 'literal') acc[p.type] = Number(p.value);
      return acc;
    }, {});
  const nowMs = Date.UTC(
    parts.year,
    (parts.month || 1) - 1,
    parts.day || 1,
    parts.hour || 0,
    parts.minute || 0,
    parts.second || 0
  );
  return (Date.UTC(y, m - 1, d, hh, mm, 0) - nowMs) / (1000 * 60 * 60);
};

const normalizePhoneDigits = (phone: string): string => {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^00/, '');
  return digits.startsWith('351') && digits.length > 9 ? digits.slice(3) : digits;
};

const handleRefund = async (req: Request, res: Response): Promise<void> => {
  try {
    const { appointmentId, clientPhone, overrideWindow } = req.body || {};
    const cleanId = typeof appointmentId === 'string' ? appointmentId.trim() : '';
    if (!cleanId) {
      res.status(400).json({ error: 'appointmentId é obrigatório.' });
      return;
    }

    const appRef = db.collection('appointments').doc(cleanId);
    const snap = await appRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Marcação não encontrada.' });
      return;
    }
    const appData = snap.data() as Record<string, unknown>;
    if (appData.status === 'cancelled') {
      res.status(400).json({ error: 'Esta marcação já foi cancelada.' });
      return;
    }

    // Autenticação: Gestor/Admin via Bearer Token OU Cliente via clientPhone correspondente
    const authResult = await verifyAuthToken(req, ['admin', 'gestor_barber', 'gestor_beauty']).catch(() => null);
    const isManager = Boolean(authResult && authResult.ok);

    if (!isManager) {
      const providedPhone = normalizePhoneDigits(String(clientPhone || ''));
      const storedPhone = normalizePhoneDigits(String(appData.clientPhone || ''));
      if (!providedPhone || providedPhone !== storedPhone) {
        res.status(403).json({ error: 'Não autorizado: telemóvel não corresponde à marcação.' });
        return;
      }
    }

    const hoursRemaining = getHoursUntilLisbon(String(appData.date || ''), String(appData.timeSlot || ''));
    if (hoursRemaining < 24 && !(isManager && overrideWindow)) {
      res.status(403).json({
        error: 'Faltam menos de 24 horas para a marcação. Segundo a política Almare, o reembolso automático só está disponível até 24h antes.',
      });
      return;
    }

    const paymentStatus = String(appData.paymentStatus || 'pending');
    const isPaid = paymentStatus === 'paid' || paymentStatus === 'deposit_paid';
    const requestId = String(appData.ifthenpayRequestId || '').trim();
    const amountPaid = Number(appData.amountPaid || 0);

    let refunded = false;
    if (isPaid && requestId && amountPaid > 0) {
      const backofficeKey = process.env.IFTHENPAY_BACKOFFICE_KEY?.trim();
      if (!backofficeKey) {
        res.status(500).json({ error: 'IFTHENPAY_BACKOFFICE_KEY não está configurada no servidor.' });
        return;
      }

      const response = await fetch(REFUND_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          backofficekey: backofficeKey,
          requestId,
          amount: amountPaid.toFixed(2),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      logger.info('[ifthenpay] refund resposta', { status: response.status, data, appointmentId: cleanId });

      const code = Number(data.Code ?? data.code);
      if (!response.ok || code !== 1) {
        const msg =
          code === -1
            ? 'Saldo disponível na conta Ifthenpay temporariamente insuficiente para reembolso automático. Contacte o salão.'
            : String(data.Message ?? data.message ?? 'A Ifthenpay não conseguiu processar o reembolso automático.');
        res.status(502).json({ error: msg, code });
        return;
      }
      refunded = true;
    }

    const nowIso = new Date().toISOString();
    const batch = db.batch();
    batch.set(
      appRef,
      {
        status: 'cancelled',
        ...(refunded ? { paymentStatus: 'refunded', refundedAt: nowIso } : {}),
      },
      { merge: true }
    );
    batch.set(db.collection('bookedSlots').doc(cleanId), { status: 'cancelled' }, { merge: true });

    if (typeof appData.linkedAppointmentId === 'string' && appData.linkedAppointmentId) {
      batch.set(
        db.collection('appointments').doc(appData.linkedAppointmentId),
        {
          status: 'cancelled',
          ...(refunded ? { paymentStatus: 'refunded', refundedAt: nowIso } : {}),
        },
        { merge: true }
      );
      batch.set(
        db.collection('bookedSlots').doc(appData.linkedAppointmentId),
        { status: 'cancelled' },
        { merge: true }
      );
    }

    await batch.commit();
    res.status(200).json({
      ok: true,
      cancelled: true,
      refunded,
      amountRefunded: refunded ? amountPaid : 0,
    });
  } catch (err) {
    logger.error('[ifthenpay] refund erro', err);
    res.status(500).json({ error: 'Erro interno ao processar cancelamento/reembolso.' });
  }
};

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true, service: 'almare-ifthenpay-api' });
});
app.get('/payment-status', handlePaymentStatus);
app.post('/cancel-unpaid', handleCancelUnpaid);
app.post('/refund', handleRefund);
app.post('/mbway-request', handleMbWayRequest);
app.post('/ccard-request', handleCcardRequest);
app.get('/ccard-return', handleCcardReturn);
app.get('/callback', handleCallback);

// Base URL: https://europe-west1-almare-553e8.cloudfunctions.net/ifthenpayApi
export const ifthenpayApi = onRequest({ region: REGION, cors: false, maxInstances: 10 }, app);

/**
 * Limpeza automática no servidor (a cada 5 minutos):
 * Cancela reservas com pagamento online Ifthenpay `pending` há mais de 15 minutos
 * mesmo que o cliente tenha fechado o navegador/telemóvel antes do temporizador local terminar.
 */
export const expireUnpaidAppointments = onSchedule(
  {
    region: REGION,
    schedule: 'every 5 minutes',
    maxInstances: 1,
  },
  async () => {
    const cutoffIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const pendingSnap = await db
      .collection('appointments')
      .where('paymentStatus', '==', 'pending')
      .get();

    if (pendingSnap.empty) return;

    const batch = db.batch();
    let expiredCount = 0;

    for (const docSnap of pendingSnap.docs) {
      const data = docSnap.data() as Record<string, unknown>;
      if (data.status !== 'confirmed') continue;
      if (data.isExperiencePartnerSlot) continue;
      // Só expira reservas de pagamento imediato Ifthenpay (não expira pré-reservas NIB/IBAN Concierge 24h)
      if (data.paymentProvider !== 'ifthenpay' && !data.ifthenpayOrderId) continue;

      const createdAt = typeof data.createdAt === 'string' ? data.createdAt : '';
      if (!createdAt || createdAt > cutoffIso) continue;

      batch.set(
        docSnap.ref,
        {
          status: 'cancelled',
          notes: `${String(data.notes || '')} [Cancelada automaticamente: pagamento online não concluído em 15 min]`.trim(),
        },
        { merge: true }
      );
      batch.set(db.collection('bookedSlots').doc(docSnap.id), { status: 'cancelled' }, { merge: true });

      if (typeof data.linkedAppointmentId === 'string' && data.linkedAppointmentId) {
        batch.set(
          db.collection('appointments').doc(data.linkedAppointmentId),
          { status: 'cancelled' },
          { merge: true }
        );
        batch.set(
          db.collection('bookedSlots').doc(data.linkedAppointmentId),
          { status: 'cancelled' },
          { merge: true }
        );
      }
      expiredCount++;
    }

    if (expiredCount > 0) {
      await batch.commit();
      logger.info('[ifthenpay] Reservas expiradas limpas automaticamente', { expiredCount });
    }
  }
);
