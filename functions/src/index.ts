import { onRequest } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import express, { Request, Response } from 'express';
import cors from 'cors';
import Stripe from 'stripe';
import {
  getAllowedOrigins,
  verifyAuthToken,
  verifyPinAgainstFirestore,
  checkPinRateLimit,
  recordPinFailure,
  clearPinFailures,
  computeServerAppointmentPrice,
} from './security';
import {
  createClientLookupHandler,
  createClientRescheduleHandler,
} from './reschedule';

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore();

const REGION = 'europe-west1';
const DEFAULT_APP_BASE_URL = 'https://almarebarberbeauty.online';
const DEFAULT_REFUND_WINDOW_HOURS = 24;

type RequestWithRawBody = Request & { rawBody?: Buffer };

interface AppointmentDoc {
  id: string;
  branch: 'barber' | 'beauty';
  clientName: string;
  clientPhone: string;
  serviceId: string;
  serviceName: string;
  servicePrice: number;
  serviceDuration: number;
  staffId: string;
  staffName: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // HH:MM
  status: 'confirmed' | 'completed' | 'cancelled';
  linkedAppointmentId?: string;
  experienceSelection?: {
    restaurantName?: string;
    menuName?: string;
    priceSupplement?: number;
  };
  experiencePaymentStatus?: 'pending' | 'client_reported_paid' | 'paid';
  amountPaid?: number;
  depositPercent?: 50 | 100;
  paymentStatus?: 'pending' | 'deposit_paid' | 'paid' | 'refunded';
  stripeSessionId?: string;
  stripePaymentIntentId?: string;
  paidAt?: string;
}

const getStripeClient = (): Stripe => {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY não está configurada no ambiente do servidor.');
  }
  return new Stripe(secretKey);
};

const getRefundWindowHours = (): number => {
  const parsed = Number(process.env.REFUND_WINDOW_HOURS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_REFUND_WINDOW_HOURS;
};

/**
 * Calcula as horas restantes até à marcação no fuso horário de Portugal (Europe/Lisbon).
 */
const getHoursUntilAppointment = (dateStr: string, timeSlot: string): number => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeSlot.split(':').map(Number);
  if (!y || !m || !d || !Number.isFinite(hh) || !Number.isFinite(mm)) {
    return -1;
  }

  // Constrói a data/hora local de Lisboa usando Intl para lidar com hora de verão/inverno
  const now = new Date();
  const lisbonParts = new Intl.DateTimeFormat('en-GB', {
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

  const nowLisbonMs = Date.UTC(
    lisbonParts.year,
    (lisbonParts.month || 1) - 1,
    lisbonParts.day || 1,
    lisbonParts.hour || 0,
    lisbonParts.minute || 0,
    lisbonParts.second || 0
  );

  const appointmentMs = Date.UTC(y, m - 1, d, hh, mm, 0);
  return (appointmentMs - nowLisbonMs) / (1000 * 60 * 60);
};

const sanitizeRedirectUrl = (candidate: unknown, fallback: string): string => {
  if (typeof candidate !== 'string' || !candidate.trim()) return fallback;
  try {
    const parsed = new URL(candidate.trim());
    const allowedOrigins = new Set<string>([
      ...getAllowedOrigins(),
      new URL(DEFAULT_APP_BASE_URL).origin,
    ]);
    if (process.env.APP_BASE_URL) {
      try {
        allowedOrigins.add(new URL(process.env.APP_BASE_URL).origin);
      } catch {
        // ignore invalid env
      }
    }
    const isLocalDev =
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (allowedOrigins.has(parsed.origin) || isLocalDev) {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
};

// =============================================================================
// 1. POST /create-checkout-session
// =============================================================================
const handleCreateCheckoutSession = async (req: Request, res: Response): Promise<void> => {
  try {
    const { appointmentId, depositPercent: rawPercent, successUrl, cancelUrl } = req.body || {};

    if (!appointmentId || typeof appointmentId !== 'string') {
      res.status(400).json({ error: 'appointmentId é obrigatório.' });
      return;
    }

    // Regra de negócio: mínimo obrigatório de 50% (apenas 50 ou 100 permitidos)
    const depositPercent: 50 | 100 = Number(rawPercent) === 100 ? 100 : 50;

    const appRef = db.collection('appointments').doc(appointmentId);
    const appSnap = await appRef.get();
    if (!appSnap.exists) {
      res.status(404).json({ error: 'Marcação não encontrada no Firestore.' });
      return;
    }

    const appointment = appSnap.data() as AppointmentDoc;
    if (appointment.status === 'cancelled') {
      res.status(400).json({ error: 'Esta marcação já foi cancelada.' });
      return;
    }
    if (appointment.paymentStatus === 'paid') {
      res.status(400).json({ error: 'Esta marcação já se encontra totalmente paga.' });
      return;
    }

    // Cálculo seguro no servidor a partir do catálogo oficial `services` (nunca confia no preço enviado pelo cliente)
    const totalPrice = await computeServerAppointmentPrice(db, appointment);
    if (!Number.isFinite(totalPrice) || totalPrice <= 0) {
      res.status(400).json({ error: 'Valor da marcação inválido ou serviço não encontrado no catálogo.' });
      return;
    }

    const amountToPayCents = Math.round(totalPrice * (depositPercent / 100) * 100);
    if (amountToPayCents < 50) {
      res.status(400).json({ error: 'Valor mínimo para pagamento Stripe é 0,50 €.' });
      return;
    }

    const baseUrl = (process.env.APP_BASE_URL || DEFAULT_APP_BASE_URL).replace(/\/+$/, '');
    const defaultSuccess = `${baseUrl}/?stripe_status=success&appointmentId=${encodeURIComponent(appointmentId)}`;
    const defaultCancel = `${baseUrl}/?stripe_status=cancelled&appointmentId=${encodeURIComponent(appointmentId)}`;

    const resolvedSuccessUrl = sanitizeRedirectUrl(successUrl, defaultSuccess);
    const resolvedCancelUrl = sanitizeRedirectUrl(cancelUrl, defaultCancel);

    const branchLabel = appointment.branch === 'barber' ? 'Almare Barber' : 'Almare Beauty';
    const paymentLabel =
      depositPercent === 100
        ? `Pagamento 100% — ${appointment.serviceName}`
        : `Sinal 50% — ${appointment.serviceName}`;

    const remainingAtSalon = Math.max(0, totalPrice - amountToPayCents / 100);
    const descriptionParts = [
      `${branchLabel} • ${appointment.date} às ${appointment.timeSlot}`,
      `Profissional: ${appointment.staffName}`,
      depositPercent === 50
        ? `Restante no salão: ${remainingAtSalon.toFixed(2)} €`
        : 'Total liquidado online',
      'Cancelamento c/ reembolso até 24h antes.',
    ];

    const stripe = getStripeClient();

    // Cartão (inclui Apple Pay & Google Pay automaticamente no Stripe Checkout) + Multibanco (EUR)
    const paymentMethodTypes: Stripe.Checkout.SessionCreateParams.PaymentMethodType[] = [
      'card',
      'multibanco',
    ];

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      currency: 'eur',
      payment_method_types: paymentMethodTypes,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'eur',
            unit_amount: amountToPayCents,
            product_data: {
              name: paymentLabel.slice(0, 120),
              description: descriptionParts.join(' | ').slice(0, 250),
            },
          },
        },
      ],
      metadata: {
        appointmentId,
        branch: appointment.branch,
        depositPercent: String(depositPercent),
        totalPrice: totalPrice.toFixed(2),
        amountToPay: (amountToPayCents / 100).toFixed(2),
      },
      payment_intent_data: {
        metadata: {
          appointmentId,
          branch: appointment.branch,
          depositPercent: String(depositPercent),
        },
      },
      success_url: resolvedSuccessUrl,
      cancel_url: resolvedCancelUrl,
      locale: 'pt',
    });

    // Guarda o sessionId e a percentagem escolhida no Firestore
    const updatePayload = {
      depositPercent,
      paymentStatus: appointment.paymentStatus || 'pending',
      stripeSessionId: session.id,
    };
    await appRef.set(updatePayload, { merge: true });

    if (appointment.linkedAppointmentId) {
      await db
        .collection('appointments')
        .doc(appointment.linkedAppointmentId)
        .set(updatePayload, { merge: true });
    }

    res.status(200).json({
      checkoutUrl: session.url,
      sessionId: session.id,
      amountToPay: amountToPayCents / 100,
      depositPercent,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao criar sessão Stripe Checkout.';
    logger.error('[create-checkout-session] Error:', err);
    res.status(500).json({ error: message });
  }
};

// =============================================================================
// 2. POST /stripe-webhook
// =============================================================================
const markAppointmentAsPaid = async (session: Stripe.Checkout.Session): Promise<void> => {
  const appointmentId = session.metadata?.appointmentId;
  if (!appointmentId) {
    logger.warn('[stripe-webhook] Session sem metadata.appointmentId:', session.id);
    return;
  }

  const depositPercent: 50 | 100 = Number(session.metadata?.depositPercent) === 100 ? 100 : 50;
  const amountPaid = Number(((session.amount_total || 0) / 100).toFixed(2));
  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || undefined;

  const appRef = db.collection('appointments').doc(appointmentId);
  const appSnap = await appRef.get();
  if (!appSnap.exists) {
    logger.warn('[stripe-webhook] Marcação não encontrada no Firestore:', appointmentId);
    return;
  }

  const existing = appSnap.data() as AppointmentDoc;
  const nextPaymentStatus: 'deposit_paid' | 'paid' =
    depositPercent === 100 || amountPaid >= (existing.servicePrice || 0) - 0.01
      ? 'paid'
      : 'deposit_paid';

  const updateFields: Partial<AppointmentDoc> = {
    paymentStatus: nextPaymentStatus,
    depositPercent,
    amountPaid,
    stripeSessionId: session.id,
    ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
    paidAt: new Date().toISOString(),
    ...(existing.experienceSelection ? { experiencePaymentStatus: 'paid' } : {}),
  };

  await appRef.set(updateFields, { merge: true });

  if (existing.linkedAppointmentId) {
    await db
      .collection('appointments')
      .doc(existing.linkedAppointmentId)
      .set(
        {
          paymentStatus: nextPaymentStatus,
          depositPercent,
          stripeSessionId: session.id,
          ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
          paidAt: updateFields.paidAt,
          ...(existing.experienceSelection ? { experiencePaymentStatus: 'paid' } : {}),
        },
        { merge: true }
      );
  }

  logger.info('[stripe-webhook] Marcação atualizada como paga:', {
    appointmentId,
    nextPaymentStatus,
    amountPaid,
  });
};

const handleStripeWebhook = async (req: RequestWithRawBody, res: Response): Promise<void> => {
  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!sig || typeof sig !== 'string') {
    res.status(400).send('Cabeçalho stripe-signature em falta.');
    return;
  }
  if (!webhookSecret) {
    logger.error('[stripe-webhook] STRIPE_WEBHOOK_SECRET não configurado.');
    res.status(500).send('Webhook secret não configurado no servidor.');
    return;
  }

  const rawBody = req.rawBody;
  if (!rawBody) {
    res.status(400).send('Raw body em falta para validação de assinatura Stripe.');
    return;
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripeClient();
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Assinatura inválida';
    logger.error('[stripe-webhook] Falha na verificação da assinatura:', msg);
    res.status(400).send(`Webhook Error: ${msg}`);
    return;
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.payment_status === 'paid') {
          await markAppointmentAsPaid(session);
        } else {
          // Pagamentos assíncronos (ex: Multibanco) ficam pendentes até async_payment_succeeded
          const appointmentId = session.metadata?.appointmentId;
          if (appointmentId) {
            const paymentIntentId =
              typeof session.payment_intent === 'string'
                ? session.payment_intent
                : session.payment_intent?.id;
            await db
              .collection('appointments')
              .doc(appointmentId)
              .set(
                {
                  paymentStatus: 'pending',
                  stripeSessionId: session.id,
                  ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
                },
                { merge: true }
              );
          }
        }
        break;
      }

      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session;
        await markAppointmentAsPaid(session);
        break;
      }

      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        const paymentIntentId =
          typeof charge.payment_intent === 'string'
            ? charge.payment_intent
            : charge.payment_intent?.id;
        if (paymentIntentId) {
          const snap = await db
            .collection('appointments')
            .where('stripePaymentIntentId', '==', paymentIntentId)
            .get();
          for (const docSnap of snap.docs) {
            await docSnap.ref.set({ paymentStatus: 'refunded' }, { merge: true });
          }
        }
        break;
      }

      default:
        logger.info(`[stripe-webhook] Evento ignorado: ${event.type}`);
    }

    res.status(200).json({ received: true });
  } catch (err: unknown) {
    logger.error('[stripe-webhook] Erro ao processar evento:', err);
    res.status(500).json({ error: 'Erro interno ao processar webhook Stripe.' });
  }
};

// =============================================================================
// 3. POST /refund-deposit (Ação do Gestor — Política 25h + Override Explícito)
// =============================================================================
const handleRefundDeposit = async (req: Request, res: Response): Promise<void> => {
  try {
    // Autenticação obrigatória de Gestor ou Administrador (Firebase ID Token)
    const authResult = await verifyAuthToken(req, ['admin', 'gestor_barber', 'gestor_beauty']);
    if (!authResult.ok) {
      res.status(authResult.status).json({ refunded: false, error: authResult.error });
      return;
    }

    const { appointmentId, overrideWindow, reason } = req.body || {};

    if (!appointmentId || typeof appointmentId !== 'string') {
      res.status(400).json({ error: 'appointmentId é obrigatório.' });
      return;
    }

    const appRef = db.collection('appointments').doc(appointmentId);
    const appSnap = await appRef.get();
    if (!appSnap.exists) {
      res.status(404).json({ error: 'Marcação não encontrada.' });
      return;
    }

    const appointment = appSnap.data() as AppointmentDoc;
    if (appointment.paymentStatus === 'refunded') {
      res.status(400).json({ error: 'Este pagamento já foi reembolsado anteriormente.' });
      return;
    }

    if (
      (appointment.paymentStatus !== 'deposit_paid' && appointment.paymentStatus !== 'paid') ||
      !appointment.stripePaymentIntentId
    ) {
      res.status(400).json({
        error: 'Esta marcação não tem um pagamento Stripe confirmado elegível para reembolso.',
      });
      return;
    }

    const windowHours = getRefundWindowHours();
    const hoursRemaining = getHoursUntilAppointment(appointment.date, appointment.timeSlot);
    const isEligible = hoursRemaining >= windowHours;

    if (!isEligible && !overrideWindow) {
      res.status(400).json({
        refunded: false,
        eligible: false,
        hoursRemaining: Number(hoursRemaining.toFixed(1)),
        windowHours,
        error: `Cancelamento fora do prazo (${Math.max(0, hoursRemaining).toFixed(1)}h restantes; mínimo exigido: ${windowHours}h). Não é elegível para reembolso automático.`,
      });
      return;
    }

    const stripe = getStripeClient();
    const refund = await stripe.refunds.create({
      payment_intent: appointment.stripePaymentIntentId,
      reason: 'requested_by_customer',
      metadata: {
        appointmentId,
        overrideWindow: String(Boolean(overrideWindow)),
        managerReason: typeof reason === 'string' ? reason.slice(0, 200) : '',
      },
    });

    const amountRefunded = Number(((refund.amount || 0) / 100).toFixed(2));

    await Promise.all([
      appRef.set(
        {
          paymentStatus: 'refunded',
          status: 'cancelled',
        },
        { merge: true }
      ),
      db
        .collection('bookedSlots')
        .doc(appointmentId)
        .set({ status: 'cancelled' }, { merge: true }),
    ]);

    if (appointment.linkedAppointmentId) {
      await Promise.all([
        db
          .collection('appointments')
          .doc(appointment.linkedAppointmentId)
          .set(
            {
              paymentStatus: 'refunded',
              status: 'cancelled',
            },
            { merge: true }
          ),
        db
          .collection('bookedSlots')
          .doc(appointment.linkedAppointmentId)
          .set({ status: 'cancelled' }, { merge: true }),
      ]);
    }

    res.status(200).json({
      refunded: true,
      refundId: refund.id,
      amountRefunded,
      hoursRemaining: Number(hoursRemaining.toFixed(1)),
      overrideUsed: Boolean(!isEligible && overrideWindow),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao executar reembolso Stripe.';
    logger.error('[refund-deposit] Error:', err);
    res.status(500).json({ refunded: false, error: message });
  }
};

// =============================================================================
// 4. POST /verify-pin — Validação segura de PIN no servidor + Firebase Custom Token
// =============================================================================
const handleVerifyPin = async (req: Request, res: Response): Promise<void> => {
  try {
    const rateCheck = checkPinRateLimit(req);
    if (!rateCheck.allowed) {
      res.status(429).json({
        error: `Demasiadas tentativas incorretas. Tente novamente dentro de ${Math.ceil((rateCheck.retryAfterSec || 60) / 60)} minutos.`,
      });
      return;
    }

    const { pin } = req.body || {};
    if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin.trim())) {
      recordPinFailure(req);
      res.status(400).json({ error: 'PIN inválido.' });
      return;
    }

    const verified = await verifyPinAgainstFirestore(db, pin.trim());
    if (!verified) {
      recordPinFailure(req);
      res.status(401).json({ error: 'PIN incorreto.' });
      return;
    }

    clearPinFailures(req);

    const uid = verified.staffId ? `staff_${verified.staffId}` : `role_${verified.role}`;
    const customToken = await getAuth().createCustomToken(uid, {
      role: verified.role,
      ...(verified.branch ? { branch: verified.branch } : {}),
      ...(verified.staffId ? { staffId: verified.staffId } : {}),
    });

    res.status(200).json({
      customToken,
      role: verified.role,
      branch: verified.branch || null,
      staffId: verified.staffId || null,
      displayName: verified.displayName || null,
    });
  } catch (err: unknown) {
    logger.error('[verify-pin] Error:', err);
    res.status(500).json({ error: 'Erro interno ao validar PIN.' });
  }
};

// =============================================================================
// 5. POST /gestor-delete-appointments — Eliminação física garantida (Admin SDK)
//    Suporta eliminação de 1 marcação ou todas as marcações de um cliente na App & Web
// =============================================================================
const handleGestorDeleteAppointments = async (req: Request, res: Response): Promise<void> => {
  try {
    const authRes = await verifyAuthToken(req, ['admin', 'gestor_barber', 'gestor_beauty']);
    if (!authRes.ok) {
      res.status(authRes.status).json({ ok: false, error: authRes.error });
      return;
    }

    const rawIds = req.body?.appointmentIds;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      res.status(400).json({ ok: false, error: 'appointmentIds é obrigatório.' });
      return;
    }

    const cleanIds = Array.from(
      new Set(
        rawIds
          .filter((x: unknown): x is string => typeof x === 'string')
          .map(x => x.trim())
          .filter(x => x.length > 0 && x.length <= 150)
      )
    ).slice(0, 200);

    if (cleanIds.length === 0) {
      res.status(400).json({ ok: false, error: 'Nenhum ID válido fornecido.' });
      return;
    }

    // Descobre eventuais vagas parceiras (linkedAppointmentId) antes de apagar
    const allTargetIds = new Set<string>(cleanIds);
    const refs = cleanIds.map(id => db.collection('appointments').doc(id));
    const snaps = await db.getAll(...refs);
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data() as AppointmentDoc;
      if (data.linkedAppointmentId && typeof data.linkedAppointmentId === 'string') {
        allTargetIds.add(data.linkedAppointmentId);
      }
    }

    const batch = db.batch();
    for (const targetId of allTargetIds) {
      batch.delete(db.collection('appointments').doc(targetId));
      batch.delete(db.collection('bookedSlots').doc(targetId));
    }
    await batch.commit();

    res.status(200).json({
      ok: true,
      deletedCount: allTargetIds.size,
      deletedIds: Array.from(allTargetIds),
    });
  } catch (err: unknown) {
    logger.error('[gestor-delete-appointments] Error:', err);
    res.status(500).json({ ok: false, error: 'Erro interno ao remover marcações.' });
  }
};

// =============================================================================
// EXPRESS ROUTER UNIFICADO + EXPORTAÇÃO CLOUD FUNCTIONS V2
// Base URL em produção:
//   https://europe-west1-almare-553e8.cloudfunctions.net/stripeApi
// Rotas:
//   POST /create-checkout-session
//   POST /stripe-webhook
//   POST /refund-deposit
//   POST /verify-pin
// =============================================================================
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

// Webhook precisa do rawBody intacto (registado antes de express.json)
app.post('/stripe-webhook', handleStripeWebhook);

app.use(express.json());

app.get('/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'almare-stripe-api',
    mode: process.env.STRIPE_SECRET_KEY?.startsWith('sk_live_') ? 'live' : 'test',
  });
});

app.post('/create-checkout-session', handleCreateCheckoutSession);
app.post('/refund-deposit', handleRefundDeposit);
app.post('/verify-pin', handleVerifyPin);
app.post('/gestor-delete-appointments', handleGestorDeleteAppointments);
app.post('/client-lookup-appointment', createClientLookupHandler(db));
app.post('/client-reschedule-appointment', createClientRescheduleHandler(db));

export const stripeApi = onRequest(
  {
    region: REGION,
    cors: false,
    maxInstances: 10,
  },
  app
);

export { analyzeHaircut } from './haircutAnalysis';
export { ifthenpayApi, expireUnpaidAppointments } from './ifthenpay';
