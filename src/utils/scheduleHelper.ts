import { Appointment, Service, ServiceScheduleConfig, StaffMember } from '../types';

export const MORNING_SLOTS = ['09:30', '10:00', '10:30', '11:00', '11:30', '12:00'];
export const AFTERNOON_SLOTS = [
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
  '17:30',
  '18:00',
  '18:30',
];
export const ALL_WORKING_SLOTS = [...MORNING_SLOTS, ...AFTERNOON_SLOTS];

/**
 * Converte string de hora 'HH:MM' para número total de minutos desde a meia-noite.
 */
export const timeToMinutes = (timeStr: string): number => {
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/**
 * Converte minutos para string 'HH:MM'.
 */
export const minutesToTime = (mins: number): string => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Retorna a data de hoje formatada em 'YYYY-MM-DD' com base no fuso horário local.
 */
export const getTodayDateString = (refDate: Date = new Date()): string => {
  const yyyy = refDate.getFullYear();
  const mm = String(refDate.getMonth() + 1).padStart(2, '0');
  const dd = String(refDate.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

/**
 * Adiciona ou subtrai dias a uma data ('YYYY-MM-DD' ou hoje) no fuso horário local,
 * evitando desvios de fuso horário causados por toISOString() / UTC.
 */
export const getOffsetDateString = (offsetDays: number, baseDateStr?: string): string => {
  let d: Date;
  if (baseDateStr) {
    const [y, m, day] = baseDateStr.split('-').map(Number);
    d = new Date(y, (m || 1) - 1, day || 1, 12, 0, 0);
  } else {
    const now = new Date();
    d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  }
  d.setDate(d.getDate() + offsetDays);
  return getTodayDateString(d);
};

/**
 * Retorna a hora atual em minutos desde a meia-noite (hora local).
 */
export const getCurrentTimeMinutes = (refDate: Date = new Date()): number => {
  return refDate.getHours() * 60 + refDate.getMinutes();
};

/**
 * Verifica se um determinado horário ('HH:MM') numa determinada data ('YYYY-MM-DD')
 * já se encontra no passado em relação ao momento atual.
 */
export const isSlotInPast = (slot: string, date: string, refDate: Date = new Date()): boolean => {
  const todayStr = getTodayDateString(refDate);
  if (date < todayStr) return true;
  if (date > todayStr) return false;

  // No dia de hoje, qualquer horário que já começou ou passou é considerado no passado
  const currentMins = getCurrentTimeMinutes(refDate);
  const slotMins = timeToMinutes(slot);
  return slotMins <= currentMins;
};

/**
 * Retorna a data inicial ideal para o agendamento:
 * Se hoje ainda estiver aberto e com horários futuros por decorrer (antes das 18:30), retorna hoje.
 * Se hoje já tiver fechado ou for dia encerrado (Dom/Seg), retorna o próximo dia aberto.
 */
export const getInitialBookingDate = (refDate: Date = new Date(), isCoupleExperience: boolean = false): string => {
  const todayStr = getTodayDateString(refDate);
  const currentMins = getCurrentTimeMinutes(refDate);
  const lastSlotMins = timeToMinutes('18:30');
  const checkOpen = isCoupleExperience ? isCoupleExperienceOpenDay : isSalonOpenDay;

  if (checkOpen(todayStr) && currentMins < lastSlotMins) {
    return todayStr;
  }

  for (let i = 1; i <= 14; i++) {
    const next = new Date(refDate);
    next.setDate(refDate.getDate() + i);
    const nextStr = getTodayDateString(next);
    if (checkOpen(nextStr)) {
      return nextStr;
    }
  }

  return todayStr;
};

export type StaffShiftType = 'all_day' | 'morning_only' | 'afternoon_only' | 'off';

/**
 * Determina o tipo de turno de trabalho de um profissional (Apenas Manhã, Apenas Tarde, ou Dia Completo).
 */
export const getStaffShiftType = (staff: StaffMember): StaffShiftType => {
  const startMins = timeToMinutes(staff.workingHours?.start || '09:30');
  const endMins = timeToMinutes(staff.workingHours?.end || '19:00');
  const lunchStartMins = staff.workingHours?.lunchStart ? timeToMinutes(staff.workingHours.lunchStart) : 750;
  const lunchEndMins = staff.workingHours?.lunchEnd ? timeToMinutes(staff.workingHours.lunchEnd) : 840;

  const morningEnd = Math.min(endMins, lunchStartMins);
  const hasMorning = startMins < morningEnd;

  const afternoonStart = Math.max(startMins, lunchEndMins);
  const hasAfternoon = afternoonStart < endMins;

  if (hasMorning && hasAfternoon) return 'all_day';
  if (hasMorning && !hasAfternoon) return 'morning_only';
  if (!hasMorning && hasAfternoon) return 'afternoon_only';
  return 'off';
};

export interface StaffAbsenceInfo {
  isAbsent: boolean;
  type: 'leave' | 'vacation' | 'inactive' | 'none';
  label: string;
  reason?: string;
  periodText?: string;
  returnDate?: string;
}

/**
 * Devolve informações detalhadas de ausência (baixa médica, férias, motivo e tempo) para uma data.
 */
export const getStaffAbsenceInfoForDate = (
  staff: StaffMember,
  dateStr: string
): StaffAbsenceInfo => {
  const isDateUnavailable = !!(staff.unavailableDates && staff.unavailableDates.includes(dateStr));
  const hasSpecificDates = !!(staff.unavailableDates && staff.unavailableDates.length > 0);

  if (hasSpecificDates) {
    if (!isDateUnavailable) {
      return { isAbsent: false, type: 'none', label: 'Disponível' };
    }
  } else {
    if (staff.status !== 'inactive' && staff.status !== 'leave' && staff.status !== 'vacation') {
      return { isAbsent: false, type: 'none', label: 'Disponível' };
    }
  }

  const type = staff.status === 'inactive' ? 'inactive' : 'leave';
  const label = 'Indisponível';

  let periodText: string | undefined;
  let returnDate: string | undefined;

  if (hasSpecificDates) {
    const sorted = [...staff.unavailableDates!].sort();
    const start = sorted[0];
    const end = sorted[sorted.length - 1];
    const daysCount = sorted.length;

    const formatPt = (dStr: string) => {
      const parts = dStr.split('-');
      if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      return dStr;
    };

    periodText =
      daysCount === 1
        ? `Data: ${formatPt(start)} (1 dia)`
        : `De ${formatPt(start)} a ${formatPt(end)} (${daysCount} dias)`;

    try {
      const endDateObj = new Date(end + 'T00:00:00');
      endDateObj.setDate(endDateObj.getDate() + 1);
      const ry = endDateObj.getFullYear();
      const rm = String(endDateObj.getMonth() + 1).padStart(2, '0');
      const rd = String(endDateObj.getDate()).padStart(2, '0');
      returnDate = `${rd}/${rm}/${ry}`;
    } catch {
      // ignore
    }
  }

  return {
    isAbsent: true,
    type,
    label,
    periodText,
    returnDate,
  };
};

/**
 * O salão abre de Terça a Sábado (Fechado Domingo=0 e Segunda=1).
 */
export const isSalonOpenDay = (dateStr: string): boolean => {
  const d = new Date(dateStr + 'T00:00:00');
  const day = d.getDay();
  return day !== 0 && day !== 1;
};

/**
 * A Grand Romance Experience (Experiência a 2) apenas está disponível
 * às Quartas (3), Quintas (4) e Sextas (5).
 */
export const isCoupleExperienceOpenDay = (dateStr: string): boolean => {
  const d = new Date(dateStr + 'T00:00:00');
  const day = d.getDay();
  return day === 3 || day === 4 || day === 5;
};

/**
 * A Grand Romance Experience (Experiência a 2) apenas está disponível a partir das 18:00.
 */
export const isCoupleExperienceValidSlot = (slot: string): boolean => {
  return timeToMinutes(slot) >= timeToMinutes('18:00');
};

/**
 * Verifica se um serviço bloqueia o mesmo horário no outro ramo (Dual / Experiência a 2).
 */
export const isServiceCrossBranchBlocking = (service: Service): boolean => {
  if (service.blocksOppositeBranch === false) return false;
  return Boolean(
    service.blocksOppositeBranch ||
      service.experienceConfig?.enabled ||
      /\b(dual|romance|casal)\b/i.test(service.name)
  );
};

/**
 * Verifica se um serviço ocupa todos os colaboradores ativos do próprio ramo (ex: Gentleman & Junior).
 */
export const isServiceRequiresAllStaff = (service: Service): boolean => {
  if (service.requiresAllBranchStaff === false) return false;
  return Boolean(
    service.requiresAllBranchStaff ||
      /gentleman\s*(&|e|and)\s*junior|pai\s*(&|e|and)\s*filho/i.test(service.name)
  );
};

/**
 * Devolve o recurso/gabinete partilhado exigido por um serviço (ex: 'gabinete_beauty' para Pedicure e Estética Facial).
 */
export const getServiceSharedResource = (service: Service): string | undefined => {
  if (service.sharedResource === 'none') return undefined;
  if (service.sharedResource) return service.sharedResource;
  if (service.branch === 'beauty') {
    const catNorm = service.category
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (catNorm !== 'extras' && (catNorm.includes('pedicure') || catNorm.includes('estetica') || catNorm.includes('facial'))) {
      return 'gabinete_beauty';
    }
  }
  return undefined;
};

export const isAppointmentCrossBranchBlocking = (app: Appointment): boolean => {
  return Boolean(
    app.isExperiencePartnerSlot ||
      app.experienceSelection ||
      app.servicesList?.some(isServiceCrossBranchBlocking) ||
      /\b(dual|romance|casal)\b/i.test(app.serviceName)
  );
};

export const isAppointmentRequiresAllStaff = (app: Appointment): boolean => {
  return Boolean(
    app.servicesList?.some(isServiceRequiresAllStaff) ||
      /gentleman\s*(&|e|and)\s*junior|pai\s*(&|e|and)\s*filho/i.test(app.serviceName)
  );
};

export const getAppointmentSharedResources = (app: Appointment): string[] => {
  if (app.servicesList && app.servicesList.length > 0) {
    return Array.from(
      new Set(app.servicesList.map(getServiceSharedResource).filter(Boolean) as string[])
    );
  }
  if (app.branch === 'beauty' && /pedicure|est[eé]tica|facial/i.test(app.serviceName)) {
    return ['gabinete_beauty'];
  }
  return [];
};

/**
 * Devolve os IDs de colaboradores adicionais que também ficam bloqueados por este serviço.
 */
export const getServiceAdditionalBlockedStaffIds = (service: Service): string[] => {
  return Array.isArray(service.additionalBlockedStaffIds)
    ? service.additionalBlockedStaffIds.filter(Boolean)
    : [];
};

/**
 * Devolve todos os IDs de colaboradores adicionais bloqueados por uma marcação.
 */
export const getAppointmentAdditionalBlockedStaffIds = (app: Appointment): string[] => {
  const directIds = Array.isArray(app.additionalBlockedStaffIds)
    ? app.additionalBlockedStaffIds
    : [];
  const serviceIds = app.servicesList
    ? app.servicesList.flatMap(getServiceAdditionalBlockedStaffIds)
    : [];
  return Array.from(new Set([...directIds, ...serviceIds].filter(Boolean)));
};

/**
 * Devolve os IDs de outros serviços que este serviço bloqueia enquanto está a decorrer.
 */
export const getServiceBlockedServiceIds = (service: Service): string[] => {
  return Array.isArray(service.blockedServiceIds)
    ? service.blockedServiceIds.filter(Boolean)
    : [];
};

/**
 * Devolve todos os IDs de serviços presentes numa marcação.
 */
export const getAppointmentServiceIds = (app: Appointment): string[] => {
  if (app.servicesList && app.servicesList.length > 0) {
    return Array.from(new Set(app.servicesList.map(s => s.id).filter(Boolean)));
  }
  return app.serviceId ? [app.serviceId] : [];
};

/**
 * Devolve todos os IDs de serviços bloqueados por uma marcação existente
 * (combinando o registo na marcação, a lista de serviços da marcação e o catálogo atualizado).
 */
export const getAppointmentBlockedServiceIds = (
  app: Appointment,
  allServices: Service[] = []
): string[] => {
  const directIds = Array.isArray(app.blockedServiceIds) ? app.blockedServiceIds : [];
  const listIds = app.servicesList ? app.servicesList.flatMap(getServiceBlockedServiceIds) : [];
  const catalogById = new Map(allServices.map(s => [s.id, s]));
  const catalogIds = getAppointmentServiceIds(app).flatMap(id => {
    const found = catalogById.get(id);
    return found ? getServiceBlockedServiceIds(found) : [];
  });
  return Array.from(new Set([...directIds, ...listIds, ...catalogIds].filter(Boolean)));
};

/**
 * Verifica se um profissional está totalmente disponível durante o intervalo contínuo
 * exigido pelo serviço acumulado [slotStart, slotStart + durationMinutes].
 * 
 * Regras:
 * 1. O salão tem de estar aberto no dia.
 * 2. O profissional não pode estar de baixa, férias ou com ausência na data.
 * 3. O intervalo tem de caber integralmente no turno de trabalho (Manhã ou Tarde).
 * 4. Nenhuma marcação ativa ou concluída (status !== 'cancelled') do profissional pode colidir no tempo.
 */
export const isStaffAvailableForInterval = (
  staff: StaffMember,
  slot: string,
  durationMinutes: number,
  date: string,
  appointments: Appointment[],
  refDate: Date = new Date(),
  allowEveningExtension: boolean = false
): boolean => {
  if (!isSalonOpenDay(date)) return false;

  // Se o horário já passou em relação ao momento atual (no dia de hoje ou dias passados)
  if (isSlotInPast(slot, date, refDate)) {
    return false;
  }

  // Se o profissional estiver inativo
  if (staff.status === 'inactive') {
    return false;
  }

  // Se o profissional tiver datas específicas de ausência registadas (baixa médica, férias)
  if (staff.unavailableDates && staff.unavailableDates.length > 0) {
    if (staff.unavailableDates.includes(date)) {
      return false;
    }
  } else if (staff.status === 'leave' || staff.status === 'vacation') {
    // Ausência geral sem datas específicas delimitadas
    return false;
  }

  const duration = Math.max(durationMinutes || 30, 15);
  const slotStart = timeToMinutes(slot);
  const slotEnd = slotStart + duration;

  // Horários de trabalho do profissional e pausa de almoço
  const startMins = timeToMinutes(staff.workingHours?.start || '09:30');
  const endMins = timeToMinutes(staff.workingHours?.end || '19:00');
  const lunchStartMins = staff.workingHours?.lunchStart ? timeToMinutes(staff.workingHours.lunchStart) : 750;
  const lunchEndMins = staff.workingHours?.lunchEnd ? timeToMinutes(staff.workingHours.lunchEnd) : 840;

  // Turno da Manhã: desde startMins até ao fim da manhã (min entre endMins e lunchStartMins)
  const morningEnd = Math.min(endMins, lunchStartMins);
  const fitsMorning = startMins < morningEnd && slotStart >= startMins && slotEnd <= morningEnd;

  // Turno da Tarde: desde o início da tarde (max entre startMins e lunchEndMins) até endMins
  // Na Experiência a 2 a partir das 18:00, permite que a sessão se prolongue após as 19:00
  const afternoonStart = Math.max(startMins, lunchEndMins);
  const fitsAfternoon = allowEveningExtension
    ? afternoonStart < endMins && slotStart >= afternoonStart && slotStart < endMins
    : afternoonStart < endMins && slotStart >= afternoonStart && slotEnd <= endMins;

  if (!fitsMorning && !fitsAfternoon) {
    return false;
  }

  // Verificar colisão com qualquer marcação existente (confirmada ou concluída),
  // incluindo marcações que ocupam toda a equipa do ramo ou bloqueiam o ramo oposto (Dual / Casal)
  const hasConflict = appointments.some(app => {
    if (app.status === 'cancelled') return false;
    if (app.date !== date) return false;

    const appStart = timeToMinutes(app.timeSlot);
    const appDuration = Math.max(app.serviceDuration || 30, 15);
    const appEnd = appStart + appDuration;

    // Colisão ocorre se os dois intervalos se cruzam: [slotStart, slotEnd) ∩ [appStart, appEnd) ≠ ∅
    const overlaps = slotStart < appEnd && slotEnd > appStart;
    if (!overlaps) return false;

    if (app.staffId === staff.id) return true;
    if (getAppointmentAdditionalBlockedStaffIds(app).includes(staff.id)) return true;
    if (app.branch === staff.branch && isAppointmentRequiresAllStaff(app)) return true;
    if (app.branch !== staff.branch && isAppointmentCrossBranchBlocking(app)) return true;

    return false;
  });

  return !hasConflict;
};

/**
 * Devolve a lista de profissionais livres para o intervalo completo.
 */
export const getFreeStaffForInterval = (
  branchStaff: StaffMember[],
  slot: string,
  durationMinutes: number,
  date: string,
  appointments: Appointment[],
  refDate: Date = new Date(),
  allowEveningExtension: boolean = false
): StaffMember[] => {
  return branchStaff.filter(s =>
    isStaffAvailableForInterval(s, slot, durationMinutes, date, appointments, refDate, allowEveningExtension)
  );
};

/**
 * Devolve os slots em que o ramo oposto (Masculino/Feminino) não tem nenhum profissional livre
 * para atender a Experiência a 2 no mesmo horário.
 */
export const getPartnerBlockedSlots = ({
  date,
  durationMinutes,
  oppositeBranchStaff,
  appointments,
  refDate = new Date(),
}: {
  date: string;
  durationMinutes: number;
  oppositeBranchStaff: StaffMember[];
  appointments: Appointment[];
  refDate?: Date;
}): Set<string> => {
  const blockedSet = new Set<string>();
  if (!isCoupleExperienceOpenDay(date)) {
    ALL_WORKING_SLOTS.forEach(s => blockedSet.add(s));
    return blockedSet;
  }

  ALL_WORKING_SLOTS.forEach(slot => {
    if (!isCoupleExperienceValidSlot(slot)) {
      blockedSet.add(slot);
      return;
    }
    if (isSlotInPast(slot, date, refDate)) return;
    const freeOpposite = getFreeStaffForInterval(
      oppositeBranchStaff,
      slot,
      durationMinutes,
      date,
      appointments,
      refDate,
      true
    );
    if (freeOpposite.length === 0) {
      blockedSet.add(slot);
    }
  });

  return blockedSet;
};

/**
 * Calcula o conjunto de slots ocupados/bloqueados para a data e duração solicitadas.
 */
export const getOccupiedSlots = ({
  date,
  durationMinutes,
  staffMember,
  isNoPreference,
  branchStaff,
  appointments,
  refDate = new Date(),
  requiresPartnerAvailability = false,
  oppositeBranchStaff = [],
  allStaff,
  selectedServices = [],
  allServices = [],
}: {
  date: string;
  durationMinutes: number;
  staffMember?: StaffMember | null;
  isNoPreference: boolean;
  branchStaff: StaffMember[];
  appointments: Appointment[];
  refDate?: Date;
  requiresPartnerAvailability?: boolean;
  oppositeBranchStaff?: StaffMember[];
  allStaff?: StaffMember[];
  selectedServices?: Service[];
  allServices?: Service[];
}): Set<string> => {
  const occupiedSet = new Set<string>();

  if (!isSalonOpenDay(date) || (requiresPartnerAvailability && !isCoupleExperienceOpenDay(date))) {
    ALL_WORKING_SLOTS.forEach(slot => occupiedSet.add(slot));
    return occupiedSet;
  }

  const needsOppositeLock =
    requiresPartnerAvailability || selectedServices.some(isServiceCrossBranchBlocking);
  const needsAllStaff = selectedServices.some(isServiceRequiresAllStaff);
  const requiredResources = Array.from(
    new Set(selectedServices.map(getServiceSharedResource).filter(Boolean) as string[])
  );
  const requiredAdditionalStaffIds = Array.from(
    new Set(selectedServices.flatMap(getServiceAdditionalBlockedStaffIds))
  );
  const selectedServiceIds = new Set(selectedServices.map(s => s.id));
  const selectedBlockedServiceIds = new Set(
    selectedServices.flatMap(getServiceBlockedServiceIds)
  );
  const allKnownStaff = allStaff && allStaff.length > 0 ? allStaff : [...branchStaff, ...oppositeBranchStaff];
  const requiredAdditionalStaff = requiredAdditionalStaffIds
    .map(id => allKnownStaff.find(m => m.id === id))
    .filter((m): m is StaffMember => Boolean(m));
  const duration = Math.max(durationMinutes || 30, 15);
  const activeBranchPool = branchStaff.filter(m => m.status !== 'inactive');

  ALL_WORKING_SLOTS.forEach(slot => {
    if (requiresPartnerAvailability && !isCoupleExperienceValidSlot(slot)) {
      occupiedSet.add(slot);
      return;
    }

    // Horários no passado ficam automaticamente marcados como ocupados/indisponíveis
    if (isSlotInPast(slot, date, refDate)) {
      occupiedSet.add(slot);
      return;
    }

    const slotStart = timeToMinutes(slot);
    const slotEnd = slotStart + duration;

    // 1. Verificar se algum gabinete/recurso partilhado (ex: Gabinete Beauty) já está ocupado neste horário
    if (requiredResources.length > 0) {
      const resourceBusy = appointments.some(app => {
        if (app.status === 'cancelled' || app.date !== date) return false;
        const appStart = timeToMinutes(app.timeSlot);
        const appEnd = appStart + Math.max(app.serviceDuration || 30, 15);
        if (!(slotStart < appEnd && slotEnd > appStart)) return false;
        const appResources = getAppointmentSharedResources(app);
        return appResources.some(res => requiredResources.includes(res));
      });
      if (resourceBusy) {
        occupiedSet.add(slot);
        return;
      }
    }

    // 1b. Verificar se existe conflito de serviços bloqueados em simultâneo (bidirecional):
    // - Uma marcação existente bloqueia um dos serviços que o cliente quer marcar, OU
    // - Um dos serviços que o cliente quer marcar bloqueia um serviço que já está a decorrer nesse horário
    if (selectedServiceIds.size > 0) {
      const hasBlockedServiceConflict = appointments.some(app => {
        if (app.status === 'cancelled' || app.date !== date) return false;
        const appStart = timeToMinutes(app.timeSlot);
        const appEnd = appStart + Math.max(app.serviceDuration || 30, 15);
        if (!(slotStart < appEnd && slotEnd > appStart)) return false;

        const appBlocks = getAppointmentBlockedServiceIds(app, allServices);
        if (appBlocks.some(id => selectedServiceIds.has(id))) {
          return true;
        }

        if (selectedBlockedServiceIds.size > 0) {
          const appServiceIds = getAppointmentServiceIds(app);
          if (appServiceIds.some(id => selectedBlockedServiceIds.has(id))) {
            return true;
          }
        }

        return false;
      });
      if (hasBlockedServiceConflict) {
        occupiedSet.add(slot);
        return;
      }
    }

    // 2. Se o serviço exige TODOS os colaboradores ativos do ramo (ex: Gentleman & Junior)
    if (needsAllStaff) {
      if (activeBranchPool.length === 0) {
        occupiedSet.add(slot);
        return;
      }
      const allFree = activeBranchPool.every(member =>
        isStaffAvailableForInterval(
          member,
          slot,
          durationMinutes,
          date,
          appointments,
          refDate,
          requiresPartnerAvailability
        )
      );
      if (!allFree) {
        occupiedSet.add(slot);
        return;
      }
    } else if (isNoPreference) {
      // Sem preferência: ocupado se nenhum profissional estiver disponível para a duração acumulada
      const freeStaff = getFreeStaffForInterval(
        branchStaff,
        slot,
        durationMinutes,
        date,
        appointments,
        refDate,
        requiresPartnerAvailability
      );
      if (freeStaff.length === 0) {
        occupiedSet.add(slot);
        return;
      }
    } else if (staffMember) {
      // Profissional específico selecionado
      const available = isStaffAvailableForInterval(
        staffMember,
        slot,
        durationMinutes,
        date,
        appointments,
        refDate,
        requiresPartnerAvailability
      );
      if (!available) {
        occupiedSet.add(slot);
        return;
      }
    } else {
      const freeStaff = getFreeStaffForInterval(
        branchStaff,
        slot,
        durationMinutes,
        date,
        appointments,
        refDate,
        requiresPartnerAvailability
      );
      if (freeStaff.length === 0) {
        occupiedSet.add(slot);
        return;
      }
    }

    // 3. Se for Experiência a 2 ou Dual, exige disponibilidade simultânea no ramo oposto
    if (needsOppositeLock) {
      const freeOpposite = getFreeStaffForInterval(
        oppositeBranchStaff,
        slot,
        durationMinutes,
        date,
        appointments,
        refDate,
        requiresPartnerAvailability
      );
      if (freeOpposite.length === 0) {
        occupiedSet.add(slot);
        return;
      }
    }

    // 4. Se o serviço bloqueia colaboradores adicionais específicos (mesmo ramo ou ramo oposto),
    // todos eles têm de estar disponíveis neste intervalo
    if (requiredAdditionalStaff.length > 0) {
      const allAdditionalFree = requiredAdditionalStaff.every(member =>
        isStaffAvailableForInterval(
          member,
          slot,
          durationMinutes,
          date,
          appointments,
          refDate,
          requiresPartnerAvailability
        )
      );
      if (!allAdditionalFree) {
        occupiedSet.add(slot);
        return;
      }
    }
  });

  return occupiedSet;
};

const WEEKDAY_SHORT_PT: Record<number, string> = {
  0: 'Dom',
  1: 'Seg',
  2: 'Ter',
  3: 'Qua',
  4: 'Qui',
  5: 'Sex',
  6: 'Sáb',
};

/**
 * Verifica se uma data ('YYYY-MM-DD') é permitida pelo agendamento personalizado de um serviço.
 */
export const isDateAllowedByServiceSchedule = (
  dateStr: string,
  schedule?: ServiceScheduleConfig
): boolean => {
  if (!schedule || !schedule.enabled) return true;
  const d = new Date(dateStr + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return false;

  if (schedule.mode === 'weekly') {
    const days = schedule.weekdays || [];
    if (days.length === 0) return true;
    return days.includes(d.getDay());
  }
  if (schedule.mode === 'monthly') {
    const monthDays = schedule.monthDays || [];
    if (monthDays.length === 0) return true;
    return monthDays.includes(d.getDate());
  }
  if (schedule.mode === 'specific_dates') {
    const dates = schedule.specificDates || [];
    if (dates.length === 0) return false;
    return dates.includes(dateStr);
  }
  return true;
};

/**
 * Verifica se um horário ('HH:MM') é permitido pelo agendamento personalizado de um serviço.
 */
export const isSlotAllowedByServiceSchedule = (
  slot: string,
  schedule?: ServiceScheduleConfig
): boolean => {
  if (!schedule || !schedule.enabled) return true;
  const allowed = schedule.allowedSlots || [];
  if (allowed.length === 0) return true;
  return allowed.includes(slot);
};

/**
 * Verifica se uma data é permitida para TODOS os serviços selecionados.
 */
export const isDateAllowedForServices = (
  dateStr: string,
  selectedServices?: Service[]
): boolean => {
  if (!selectedServices || selectedServices.length === 0) return true;
  return selectedServices.every(s => isDateAllowedByServiceSchedule(dateStr, s.scheduleConfig));
};

/**
 * Verifica se um horário é permitido para TODOS os serviços selecionados.
 */
export const isSlotAllowedForServices = (
  slot: string,
  selectedServices?: Service[]
): boolean => {
  if (!selectedServices || selectedServices.length === 0) return true;
  return selectedServices.every(s => isSlotAllowedByServiceSchedule(slot, s.scheduleConfig));
};

/**
 * Indica se algum serviço selecionado tem horários/datas personalizados ativos.
 */
export const hasCustomServiceSchedule = (selectedServices?: Service[]): boolean => {
  if (!selectedServices || selectedServices.length === 0) return false;
  return selectedServices.some(s => Boolean(s.scheduleConfig?.enabled));
};

/**
 * Encontra a próxima data válida considerando o horário do salão, Experiência a 2 e
 * os horários personalizados dos serviços selecionados (até 60 dias à frente).
 */
export const getInitialBookingDateForServices = (
  selectedServices: Service[],
  refDate: Date = new Date(),
  isCoupleExperience: boolean = false
): string => {
  const todayStr = getTodayDateString(refDate);
  const currentMins = getCurrentTimeMinutes(refDate);
  const lastSlotMins = timeToMinutes('18:30');
  const checkOpen = isCoupleExperience ? isCoupleExperienceOpenDay : isSalonOpenDay;

  if (
    checkOpen(todayStr) &&
    currentMins < lastSlotMins &&
    isDateAllowedForServices(todayStr, selectedServices)
  ) {
    return todayStr;
  }

  for (let i = 1; i <= 60; i++) {
    const next = new Date(refDate);
    next.setDate(refDate.getDate() + i);
    const nextStr = getTodayDateString(next);
    if (checkOpen(nextStr) && isDateAllowedForServices(nextStr, selectedServices)) {
      return nextStr;
    }
  }

  return getInitialBookingDate(refDate, isCoupleExperience);
};

/**
 * Gera um resumo curto e legível do agendamento personalizado do serviço.
 */
export const formatServiceScheduleSummary = (schedule?: ServiceScheduleConfig): string => {
  if (!schedule || !schedule.enabled) return '';

  let daysPart = '';
  if (schedule.mode === 'weekly') {
    const days = [...(schedule.weekdays || [])].sort((a, b) => a - b);
    daysPart =
      days.length > 0
        ? `Semanal: ${days.map(d => WEEKDAY_SHORT_PT[d] || d).join(', ')}`
        : 'Semanal (todos os dias abertos)';
  } else if (schedule.mode === 'monthly') {
    const days = [...(schedule.monthDays || [])].sort((a, b) => a - b);
    daysPart =
      days.length > 0
        ? `Mensal: dia(s) ${days.join(', ')}`
        : 'Mensal (todos os dias)';
  } else if (schedule.mode === 'specific_dates') {
    const dates = [...(schedule.specificDates || [])].sort();
    const formatted = dates.slice(0, 3).map(d => {
      const [y, m, day] = d.split('-');
      return day && m ? `${day}/${m}` : d;
    });
    const extra = dates.length > 3 ? ` +${dates.length - 3}` : '';
    daysPart =
      dates.length > 0
        ? `Datas: ${formatted.join(', ')}${extra}`
        : 'Datas específicas (nenhuma definida)';
  }

  const slots = [...(schedule.allowedSlots || [])].sort();
  let slotsPart = 'Horário normal';
  if (slots.length > 0) {
    slotsPart =
      slots.length <= 4
        ? slots.join(', ')
        : `${slots.slice(0, 3).join(', ')} (+${slots.length - 3})`;
  }

  return `${daysPart} • ${slotsPart}`;
};
