import { onRequest } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import crypto from 'crypto';
import express, { Request, Response } from 'express';
import cors from 'cors';
import { getAllowedOrigins, safeEqual, computeServerAppointmentPrice } from './security';

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore();
const REGION = 'europe-west1';
const MBWAY_ENDPOINT = 'https://api.ifthenpay.com/spg/payment/mbway';
const CCARD_INIT_BASE = 'https://api.ifthenpay.com/creditcard/init';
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

/** O orderId da Ifthenpay tem máx. 15 caracteres: 13 dígitos do id + 1 carácter da tentativa. */
const buildOrderId = (appointmentId: string, attempt: number): string => {
  const digits = appointmentId.replace(/\D/g, '').slice(-13);
  return `${digits}${attempt.toString(36)}`.slice(0, 15);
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
// HOOK DE NOTIFICAÇÃO AUTOMÁTICA (WHATSAPP BUSINESS CLOUD API / SMS)
// =============================================================================
const notifyPaymentConfirmed = async (
  appointment: AppointmentDoc,
  amount: number,
  nextStatus: 'deposit_paid' | 'paid'
): Promise<void> => {
  const waToken = process.env.WHATSAPP_CLOUD_TOKEN?.trim();
  const waPhoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const smsWebhookUrl = process.env.SMS_WEBHOOK_URL?.trim();

  if (!waToken && !smsWebhookUrl) {
    logger.info('[notify] WhatsApp/SMS ainda não configurado; notificação ignorada.', {
      id: appointment.id,
      nextStatus,
    });
    return;
  }

  const rawPhone = String(appointment.clientPhone || '').replace(/\D+/g, '');
  const toPhone = rawPhone.length === 9 ? `351${rawPhone}` : rawPhone;
  if (!toPhone) return;

  const summary =
    `Almare: Reserva ${appointment.id || ''} confirmada (${amount.toFixed(2)} €). ` +
    `${appointment.serviceName || 'Serviço'} — ${appointment.date || ''} às ${appointment.timeSlot || ''}.`;

  if (waToken && waPhoneNumberId) {
    try {
      const resp = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(waPhoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${waToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: toPhone,
            type: 'text',
            text: { body: summary },
          }),
        }
      );
      if (!resp.ok) {
        logger.warn('[notify] WhatsApp Cloud API falhou', { status: resp.status });
      }
    } catch (err) {
      logger.warn('[notify] Erro ao enviar WhatsApp Cloud API', err);
    }
  }

  if (smsWebhookUrl) {
    try {
      await fetch(smsWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: toPhone,
          message: summary,
          appointmentId: appointment.id,
          paymentStatus: nextStatus,
          amount,
        }),
      });
    } catch (err) {
      logger.warn('[notify] Erro ao enviar SMS webhook', err);
    }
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
    void notifyPaymentConfirmed(appointment, amount, nextStatus);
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
      void notifyPaymentConfirmed(appointment, amount, nextStatus);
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

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true, service: 'almare-ifthenpay-api' });
});
app.get('/payment-status', handlePaymentStatus);
app.post('/cancel-unpaid', handleCancelUnpaid);
app.post('/mbway-request', handleMbWayRequest);
app.post('/ccard-request', handleCcardRequest);
app.get('/ccard-return', handleCcardReturn);
app.get('/callback', handleCallback);

// Base URL: https://europe-west1-almare-553e8.cloudfunctions.net/ifthenpayApi
export const ifthenpayApi = onRequest({ region: REGION, cors: false, maxInstances: 10 }, app);
