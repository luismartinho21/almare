import { Request, Response } from 'express';
import { Firestore } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';

const CLIENT_RESCHEDULE_MIN_HOURS = 24;
const CLIENT_MAX_RESCHEDULES = 1;

interface ServerAppointmentDoc {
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
  date: string;
  timeSlot: string;
  status: 'confirmed' | 'completed' | 'cancelled';
  linkedAppointmentId?: string;
  isExperiencePartnerSlot?: boolean;
  experienceSelection?: {
    restaurantName?: string;
    menuName?: string;
    priceSupplement?: number;
  };
  experiencePaymentStatus?: 'pending' | 'client_reported_paid' | 'paid';
  amountPaid?: number;
  depositPercent?: 50 | 100;
  paymentStatus?: 'pending' | 'deposit_paid' | 'paid' | 'refunded';
  paymentProvider?: 'stripe' | 'ifthenpay';
  rescheduleCount?: number;
  rescheduledAt?: string;
  rescheduledBy?: 'client' | 'gestor';
  rescheduledFrom?: {
    date: string;
    timeSlot: string;
    staffId?: string;
    staffName?: string;
  };
}

interface ServerBookedSlotDoc {
  id: string;
  branch: 'barber' | 'beauty';
  staffId: string;
  date: string;
  timeSlot: string;
  serviceDuration: number;
  status: 'confirmed' | 'completed' | 'cancelled';
}

const normalizePhoneDigits = (phone: string): string => {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^00/, '');
  if (digits.startsWith('351') && digits.length > 9) {
    return digits.slice(3);
  }
  return digits;
};

const timeToMinutes = (hhmm: string): number => {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
};

const intervalsOverlap = (startA: number, durA: number, startB: number, durB: number): boolean => {
  return startA < startB + durB && startB < startA + durA;
};

const getHoursUntilAppointmentLisbon = (dateStr: string, timeSlot: string): number => {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  const [hh, mm] = String(timeSlot || '').split(':').map(Number);
  if (!y || !m || !d || !Number.isFinite(hh) || !Number.isFinite(mm)) {
    return -1;
  }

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

const toSafeClientAppointment = (app: ServerAppointmentDoc) => ({
  id: app.id,
  branch: app.branch,
  clientName: app.clientName,
  clientPhone: app.clientPhone,
  serviceId: app.serviceId,
  serviceName: app.serviceName,
  servicePrice: app.servicePrice,
  serviceDuration: app.serviceDuration,
  staffId: app.staffId,
  staffName: app.staffName,
  date: app.date,
  timeSlot: app.timeSlot,
  status: app.status,
  linkedAppointmentId: app.linkedAppointmentId,
  isExperiencePartnerSlot: app.isExperiencePartnerSlot,
  experienceSelection: app.experienceSelection,
  experiencePaymentStatus: app.experiencePaymentStatus,
  amountPaid: app.amountPaid,
  depositPercent: app.depositPercent,
  paymentStatus: app.paymentStatus,
  paymentProvider: app.paymentProvider,
  rescheduleCount: app.rescheduleCount || 0,
  rescheduledAt: app.rescheduledAt,
  rescheduledBy: app.rescheduledBy,
  rescheduledFrom: app.rescheduledFrom,
});

const evaluateClientEligibility = (app: ServerAppointmentDoc) => {
  const hoursRemaining = getHoursUntilAppointmentLisbon(app.date, app.timeSlot);
  const rescheduleCount = Number(app.rescheduleCount || 0);

  if (app.status !== 'confirmed') {
    return {
      hoursRemaining,
      canReschedule: false,
      blockReason: app.status === 'cancelled' ? 'cancelled' : 'completed',
    };
  }
  if (hoursRemaining < CLIENT_RESCHEDULE_MIN_HOURS) {
    return {
      hoursRemaining,
      canReschedule: false,
      blockReason: 'under_24h',
    };
  }
  if (rescheduleCount >= CLIENT_MAX_RESCHEDULES) {
    return {
      hoursRemaining,
      canReschedule: false,
      blockReason: 'limit_reached',
    };
  }

  return {
    hoursRemaining,
    canReschedule: true,
    blockReason: null,
  };
};

class HttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const createClientLookupHandler = (db: Firestore) => {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      const { appointmentId, clientPhone } = req.body || {};
      const rawId = typeof appointmentId === 'string' ? appointmentId.trim() : '';
      const cleanId = /^alm-\d+$/i.test(rawId) ? rawId.toUpperCase() : rawId;
      const cleanPhone = normalizePhoneDigits(typeof clientPhone === 'string' ? clientPhone : '');

      if (!cleanId || cleanPhone.length < 7) {
        res.status(400).json({ error: 'Indique a referência da marcação e o número de telemóvel.' });
        return;
      }

      const snap = await db.collection('appointments').doc(cleanId).get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Marcação não encontrada ou número de telemóvel incorreto.' });
        return;
      }

      const app = snap.data() as ServerAppointmentDoc;
      if (normalizePhoneDigits(app.clientPhone) !== cleanPhone) {
        res.status(404).json({ error: 'Marcação não encontrada ou número de telemóvel incorreto.' });
        return;
      }

      const eligibility = evaluateClientEligibility(app);
      res.status(200).json({
        ok: true,
        appointment: toSafeClientAppointment(app),
        hoursRemaining: Number(eligibility.hoursRemaining.toFixed(2)),
        canReschedule: eligibility.canReschedule,
        blockReason: eligibility.blockReason,
      });
    } catch (err) {
      logger.error('[client-lookup-appointment] Error:', err);
      res.status(500).json({ error: 'Erro interno ao consultar a marcação.' });
    }
  };
};

export const createClientRescheduleHandler = (db: Firestore) => {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      const {
        appointmentId,
        clientPhone,
        newDate,
        newTimeSlot,
        newStaffId,
        newStaffName,
        newServiceId,
        newServiceName,
        newServicePrice,
        newServiceDuration,
      } = req.body || {};
      const rawId = typeof appointmentId === 'string' ? appointmentId.trim() : '';
      const cleanId = /^alm-\d+$/i.test(rawId) ? rawId.toUpperCase() : rawId;
      const cleanPhone = normalizePhoneDigits(typeof clientPhone === 'string' ? clientPhone : '');
      const targetDate = typeof newDate === 'string' ? newDate.trim() : '';
      const targetSlot = typeof newTimeSlot === 'string' ? newTimeSlot.trim() : '';

      if (!cleanId || cleanPhone.length < 7) {
        res.status(400).json({ error: 'Referência da marcação e telemóvel são obrigatórios.' });
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate) || !/^\d{2}:\d{2}$/.test(targetSlot)) {
        res.status(400).json({ error: 'Nova data ou hora inválida.' });
        return;
      }

      const newStartMins = timeToMinutes(targetSlot);
      if (newStartMins < 0) {
        res.status(400).json({ error: 'Hora selecionada inválida.' });
        return;
      }
      if (getHoursUntilAppointmentLisbon(targetDate, targetSlot) <= 0) {
        res.status(400).json({ error: 'Não é possível remarcar para uma data ou hora já passada.' });
        return;
      }

      const updatedSafe = await db.runTransaction(async tx => {
        const appRef = db.collection('appointments').doc(cleanId);
        const appSnap = await tx.get(appRef);
        if (!appSnap.exists) {
          throw new HttpError(404, 'Marcação não encontrada ou número de telemóvel incorreto.');
        }

        const app = appSnap.data() as ServerAppointmentDoc;
        if (normalizePhoneDigits(app.clientPhone) !== cleanPhone) {
          throw new HttpError(404, 'Marcação não encontrada ou número de telemóvel incorreto.');
        }

        const eligibility = evaluateClientEligibility(app);
        if (!eligibility.canReschedule) {
          if (eligibility.blockReason === 'under_24h') {
            throw new HttpError(
              403,
              'A remarcação automática só está disponível com pelo menos 24 horas de antecedência. Contacte o salão por WhatsApp.',
              'under_24h'
            );
          }
          if (eligibility.blockReason === 'limit_reached') {
            throw new HttpError(
              403,
              'Já utilizou a remarcação automática para esta marcação. Para nova alteração, contacte o salão por WhatsApp.',
              'limit_reached'
            );
          }
          throw new HttpError(400, 'Esta marcação já não se encontra ativa para remarcação.');
        }

        const targetStaffId =
          typeof newStaffId === 'string' && newStaffId.trim() ? newStaffId.trim() : app.staffId;
        const targetStaffName =
          typeof newStaffName === 'string' && newStaffName.trim()
            ? newStaffName.trim()
            : app.staffName;
        const targetServiceId =
          typeof newServiceId === 'string' && newServiceId.trim()
            ? newServiceId.trim()
            : app.serviceId;
        const targetServiceName =
          typeof newServiceName === 'string' && newServiceName.trim()
            ? newServiceName.trim()
            : app.serviceName;
        const targetServicePrice =
          typeof newServicePrice === 'number' && Number.isFinite(newServicePrice) && newServicePrice >= 0
            ? newServicePrice
            : app.servicePrice;
        const duration =
          typeof newServiceDuration === 'number' &&
          Number.isFinite(newServiceDuration) &&
          newServiceDuration > 0
            ? newServiceDuration
            : Number(app.serviceDuration) || 30;

        if (
          app.date === targetDate &&
          app.timeSlot === targetSlot &&
          app.staffId === targetStaffId &&
          app.serviceId === targetServiceId
        ) {
          throw new HttpError(400, 'Escolha uma data, hora, profissional ou serviço diferente do atual.');
        }

        const linkedId = app.linkedAppointmentId;
        const partnerRef = linkedId ? db.collection('appointments').doc(linkedId) : null;
        const partnerSnap = partnerRef ? await tx.get(partnerRef) : null;
        const partnerApp = partnerSnap?.exists ? (partnerSnap.data() as ServerAppointmentDoc) : null;

        // Lê todos os bookedSlots do dia de destino dentro da transação para impedir dupla marcação
        const daySlotsQuery = db.collection('bookedSlots').where('date', '==', targetDate);
        const daySlotsSnap = await tx.get(daySlotsQuery);
        const activeDaySlots: ServerBookedSlotDoc[] = [];
        daySlotsSnap.forEach(docSnap => {
          const s = docSnap.data() as ServerBookedSlotDoc;
          if (!s || s.status !== 'confirmed') return;
          if (s.id === app.id || (linkedId && s.id === linkedId)) return;
          activeDaySlots.push(s);
        });

        const hasConflict = (staffId: string) =>
          activeDaySlots.some(s => {
            if (s.staffId !== staffId) return false;
            const sStart = timeToMinutes(s.timeSlot);
            const sDur = Number(s.serviceDuration) || 30;
            return sStart >= 0 && intervalsOverlap(newStartMins, duration, sStart, sDur);
          });

        if (hasConflict(targetStaffId)) {
          throw new HttpError(
            409,
            'Esse horário acabou de ser ocupado. Por favor, selecione outro horário livre.',
            'slot_conflict'
          );
        }

        let resolvedPartnerStaffId = partnerApp?.staffId;
        let resolvedPartnerStaffName = partnerApp?.staffName;

        if (partnerApp && partnerApp.status === 'confirmed') {
          if (hasConflict(partnerApp.staffId)) {
            // Tenta encontrar outro colaborador ativo no ramo parceiro livre nesse horário
            const partnerStaffSnap = await tx.get(
              db.collection('staff').where('branch', '==', partnerApp.branch)
            );
            let freePartner: { id: string; name: string } | null = null;
            partnerStaffSnap.forEach(stDoc => {
              if (freePartner) return;
              const st = stDoc.data() as {
                id?: string;
                name?: string;
                status?: string;
                unavailableDates?: string[];
              };
              const stId = st.id || stDoc.id;
              if (st.status && st.status !== 'active') return;
              if (Array.isArray(st.unavailableDates) && st.unavailableDates.includes(targetDate)) return;
              if (!hasConflict(stId)) {
                freePartner = { id: stId, name: st.name || 'Profissional' };
              }
            });

            if (!freePartner) {
              throw new HttpError(
                409,
                'Não há profissional livre no ramo parceiro para esta Experiência a 2 nesse horário. Por favor, escolha outro horário.',
                'partner_conflict'
              );
            }
            resolvedPartnerStaffId = (freePartner as { id: string; name: string }).id;
            resolvedPartnerStaffName = (freePartner as { id: string; name: string }).name;
          }
        }

        const nowIso = new Date().toISOString();
        const nextCount = Number(app.rescheduleCount || 0) + 1;
        const rescheduledFrom = {
          date: app.date,
          timeSlot: app.timeSlot,
          staffId: app.staffId,
          staffName: app.staffName,
        };

        // Atualiza a marcação principal preservando intactos todos os campos de pagamento
        const mainUpdate = {
          date: targetDate,
          timeSlot: targetSlot,
          staffId: targetStaffId,
          staffName: targetStaffName,
          serviceId: targetServiceId,
          serviceName: targetServiceName,
          servicePrice: targetServicePrice,
          serviceDuration: duration,
          rescheduleCount: nextCount,
          rescheduledAt: nowIso,
          rescheduledBy: 'client' as const,
          rescheduledFrom,
          reminderNotified: false,
        };
        tx.set(appRef, mainUpdate, { merge: true });

        // Atualiza o bookedSlot correspondente (liberta o antigo e bloqueia o novo atomicamente)
        const mainSlotRef = db.collection('bookedSlots').doc(app.id);
        tx.set(mainSlotRef, {
          id: app.id,
          branch: app.branch,
          staffId: targetStaffId,
          date: targetDate,
          timeSlot: targetSlot,
          serviceDuration: duration,
          status: app.status,
        });

        // Se for Experiência a 2, atualiza também a marcação parceira e o respetivo bookedSlot
        if (partnerRef && partnerApp && partnerApp.status === 'confirmed' && resolvedPartnerStaffId) {
          tx.set(
            partnerRef,
            {
              date: targetDate,
              timeSlot: targetSlot,
              staffId: resolvedPartnerStaffId,
              staffName: resolvedPartnerStaffName || partnerApp.staffName,
              rescheduleCount: Number(partnerApp.rescheduleCount || 0) + 1,
              rescheduledAt: nowIso,
              rescheduledBy: 'client' as const,
              rescheduledFrom: {
                date: partnerApp.date,
                timeSlot: partnerApp.timeSlot,
                staffId: partnerApp.staffId,
                staffName: partnerApp.staffName,
              },
            },
            { merge: true }
          );

          tx.set(db.collection('bookedSlots').doc(partnerApp.id), {
            id: partnerApp.id,
            branch: partnerApp.branch,
            staffId: resolvedPartnerStaffId,
            date: targetDate,
            timeSlot: targetSlot,
            serviceDuration: Number(partnerApp.serviceDuration) || duration,
            status: partnerApp.status,
          });
        }

        return toSafeClientAppointment({
          ...app,
          ...mainUpdate,
        });
      });

      res.status(200).json({
        ok: true,
        appointment: updatedSafe,
      });
    } catch (err: unknown) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      logger.error('[client-reschedule-appointment] Error:', err);
      res.status(500).json({ error: 'Erro interno ao remarcar a marcação.' });
    }
  };
};
