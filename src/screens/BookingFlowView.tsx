import React, { useState, useMemo, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Animated, Easing, Platform, Alert, Linking } from 'react-native';
import { Service, StaffMember, Appointment, BookingExperienceSelection, ServiceZoneOption } from '../types';
import { useApp } from '../context/AppContext';
import { Theme } from '../constants/theme';
import { ServiceCard } from '../components/ServiceCard';
import { StaffCard } from '../components/StaffCard';
import { TimeSlotPicker } from '../components/TimeSlotPicker';
import { BookingModal, IfthenpayMethod } from '../components/BookingModal';
import { BookingSuccessModal } from '../components/BookingSuccessModal';
import { ExperienceSelectorModal } from '../components/ExperienceSelectorModal';
import { PrivacyPolicyModal } from '../components/PrivacyPolicyModal';
import { SalonInfoModal } from '../components/SalonInfoModal';
import { ClientRescheduleModal } from '../components/ClientRescheduleModal';
import {
  isIfthenpayConfigured,
  requestMbWayPayment,
  requestIfthenpayCardPayment,
  openIfthenpayCardUrl,
} from '../services/ifthenpayService';
import {
  getFreeStaffForInterval,
  getOccupiedSlots,
  isSalonOpenDay,
  isCoupleExperienceOpenDay,
  isCoupleExperienceValidSlot,
  isDateAllowedForServices,
  isSlotAllowedForServices,
  isServiceCrossBranchBlocking,
  isServiceRequiresAllStaff,
  getServiceSharedResource,
  getInitialBookingDateForServices,
  ALL_WORKING_SLOTS,
  getInitialBookingDate,
} from '../utils/scheduleHelper';

const showNotice = (message: string) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message);
  } else {
    Alert.alert('Atenção', message);
  }
};

interface BookingFlowViewProps {
  onBackToHome: () => void;
}

type BookingStep = 1 | 2;

export const BookingFlowView: React.FC<BookingFlowViewProps> = ({ onBackToHome }) => {
  const { activeBranch, services, staff, appointments, config, createAppointment } = useApp();
  const ifthenpayReady = isIfthenpayConfigured(config);
  const onlinePaymentReady = ifthenpayReady;

  const isBarber = activeBranch === 'barber';
  const accentColor = isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.accent;

  // Fluxo de agendamento em 2 passos integrados:
  // 1: Serviços -> 2: Profissional & Horário integrado
  const [currentStep, setCurrentStep] = useState<BookingStep>(1);

  // Fade in de entrada suave e sereno
  const [enterFadeAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(enterFadeAnim, {
      toValue: 1,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enterFadeAnim]);

  // Filter services by branch
  const branchServices = useMemo(() => {
    return services.filter(s => s.branch === activeBranch);
  }, [services, activeBranch]);

  // Separate regular services and extras
  const extraServices = useMemo(() => {
    return branchServices.filter(s => s.category.toLowerCase() === 'extras');
  }, [branchServices]);

  const regularServices = useMemo(() => {
    const nonExtras = branchServices.filter(s => s.category.toLowerCase() !== 'extras');
    // Colocar os serviços "Signature" sempre em primeiro lugar quando o cliente entra
    return [...nonExtras].sort((a, b) => {
      const aIsSig = a.category.trim().toLowerCase() === 'signature' ? 0 : 1;
      const bIsSig = b.category.trim().toLowerCase() === 'signature' ? 0 : 1;
      return aIsSig - bIsSig;
    });
  }, [branchServices]);

  // Categories list (Signature em 1.º lugar, seguido de Cortes/Cabelo, Barba e restantes, e TODOS em último)
  const categories = useMemo(() => {
    const set = new Set<string>();
    regularServices.forEach(s => set.add(s.category));
    const allCats = Array.from(set);
    const signatureCat = allCats.find(c => c.trim().toLowerCase() === 'signature');
    const others = allCats
      .filter(c => c.trim().toLowerCase() !== 'signature')
      .sort((a, b) => {
        const getPriority = (cat: string) => {
          const lower = cat.trim().toLowerCase();
          if (lower.includes('corte') || lower.includes('cabelo')) return 1;
          if (lower.includes('barba')) return 2;
          return 3;
        };
        return getPriority(a) - getPriority(b);
      });
    return signatureCat ? [signatureCat, ...others, 'TODOS'] : [...others, 'TODOS'];
  }, [regularServices]);

  const defaultBranchCategory = useMemo(() => {
    if (activeBranch === 'barber') {
      return categories.find(c => /^cortes$/i.test(c)) || categories.find(c => /corte/i.test(c)) || categories[0] || 'TODOS';
    }
    return categories.find(c => /^manicure$/i.test(c)) || categories.find(c => /manicure/i.test(c)) || categories[0] || 'TODOS';
  }, [activeBranch, categories]);

  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const effectiveCategory = categories.includes(selectedCategory)
    ? selectedCategory
    : defaultBranchCategory;
  const [selectedServices, setSelectedServices] = useState<Service[]>([]);

  // Staff selection state:
  // Can be a specific staff member OR "sem preferência"
  const branchStaff = useMemo(() => {
    return staff.filter(s => s.branch === activeBranch);
  }, [staff, activeBranch]);

  const eligibleBranchStaff = useMemo(() => {
    if (selectedServices.length === 0) return branchStaff;

    const normalizeText = (txt: string) =>
      txt
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    const matchesServiceSpecialty = (member: StaffMember, service: Service): boolean => {
      if (!member.specialties || member.specialties.length === 0) return false;
      const catNorm = normalizeText(service.category);
      const nameNorm = normalizeText(service.name);
      const catTokens = catNorm.split(/[\s/,-]+/).filter(t => t.length >= 4);

      return member.specialties.some(spec => {
        const specNorm = normalizeText(spec);
        if (!specNorm) return false;
        if (catNorm.includes(specNorm) || specNorm.includes(catNorm)) return true;
        if (nameNorm.includes(specNorm)) return true;
        return catTokens.some(token => specNorm.includes(token) || token.includes(specNorm.slice(0, 4)));
      });
    };

    // 1. Restrição explícita configurada pelo Gestor no serviço (allowedStaffIds)
    const restrictedServices = selectedServices.filter(
      s => Array.isArray(s.allowedStaffIds) && s.allowedStaffIds.length > 0
    );

    let candidates = branchStaff;
    if (restrictedServices.length > 0) {
      const intersected = branchStaff.filter(member =>
        restrictedServices.every(s => s.allowedStaffIds!.includes(member.id))
      );
      if (intersected.length > 0) {
        candidates = intersected;
      } else {
        const unionIds = new Set(restrictedServices.flatMap(s => s.allowedStaffIds!));
        const union = branchStaff.filter(member => unionIds.has(member.id));
        if (union.length > 0) candidates = union;
      }
    }

    // 2. Filtragem por especialidade do colaborador (apenas para serviços principais sem allowedStaffIds explícito)
    const primaryOpenServices = selectedServices.filter(
      s =>
        s.category.toLowerCase() !== 'extras' &&
        (!s.allowedStaffIds || s.allowedStaffIds.length === 0)
    );

    if (primaryOpenServices.length > 0 && restrictedServices.length === 0) {
      const specialtyFiltered = candidates.filter(member =>
        primaryOpenServices.every(service => {
          const anyStaffHasSpec = candidates.some(m => matchesServiceSpecialty(m, service));
          if (!anyStaffHasSpec) return true;
          return matchesServiceSpecialty(member, service);
        })
      );
      if (specialtyFiltered.length > 0) {
        candidates = specialtyFiltered;
      }
    }

    return candidates;
  }, [branchStaff, selectedServices]);

  const oppositeBranchStaff = useMemo(() => {
    return staff.filter(s => s.branch !== activeBranch);
  }, [staff, activeBranch]);

  const isCoupleExperienceSelected = useMemo(() => {
    return selectedServices.some(s => s.experienceConfig?.enabled);
  }, [selectedServices]);

  const requiresAllBranchStaff = useMemo(() => {
    return selectedServices.some(isServiceRequiresAllStaff);
  }, [selectedServices]);

  const requiresOppositeBranchLock = useMemo(() => {
    return isCoupleExperienceSelected || selectedServices.some(isServiceCrossBranchBlocking);
  }, [isCoupleExperienceSelected, selectedServices]);

  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);
  const [isNoPreference, setIsNoPreference] = useState<boolean>(false);

  // Dates & Time
  const [selectedDate, setSelectedDate] = useState<string>(() => getInitialBookingDate());
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<string>('');

  // Experiências especiais (Restaurante & Menu) e Zonas / Mini-Zonas
  const [experienceSelections, setExperienceSelections] = useState<Record<string, BookingExperienceSelection>>({});
  const [zoneSelections, setZoneSelections] = useState<Record<string, ServiceZoneOption[]>>({});
  const [activeExpModalService, setActiveExpModalService] = useState<Service | null>(null);
  const [prevBranch, setPrevBranch] = useState(activeBranch);
  const [prevCoupleExp, setPrevCoupleExp] = useState(isCoupleExperienceSelected);

  if (activeBranch !== prevBranch) {
    setPrevBranch(activeBranch);
    setSelectedServices([]);
    setSelectedStaff(null);
    setIsNoPreference(false);
    setSelectedTimeSlot('');
    setExperienceSelections({});
    setZoneSelections({});
  }

  if (isCoupleExperienceSelected !== prevCoupleExp) {
    setPrevCoupleExp(isCoupleExperienceSelected);
    if (isCoupleExperienceSelected && !isCoupleExperienceOpenDay(selectedDate)) {
      setSelectedDate(getInitialBookingDateForServices(selectedServices, new Date(), true));
      setSelectedTimeSlot('');
    }
  }

  // Toggle service selection
  const handleToggleService = (service: Service) => {
    setSelectedServices(prev => {
      const exists = prev.some(s => s.id === service.id);
      let nextServices: Service[];
      if (exists) {
        // Limpar escolha de experiência ou zonas se for desselecionado
        if (service.experienceConfig?.enabled) {
          setExperienceSelections(curr => {
            const next = { ...curr };
            delete next[service.id];
            return next;
          });
        }
        if (service.zoneConfig?.enabled) {
          setZoneSelections(curr => {
            const next = { ...curr };
            delete next[service.id];
            return next;
          });
        }
        if (service.compatibleExtraIds && service.compatibleExtraIds.length > 0) {
          nextServices = prev.filter(s => s.id !== service.id && !service.compatibleExtraIds!.includes(s.id));
        } else {
          nextServices = prev.filter(s => s.id !== service.id);
        }
      } else {
        // Ao selecionar uma experiência exclusiva, abre automaticamente a aba inline logo abaixo do cartão
        nextServices = [...prev, service];
      }

      // Se os serviços selecionados têm horários personalizados e a data atual não é permitida, avança para a próxima data válida
      if (nextServices.length > 0 && !isDateAllowedForServices(selectedDate, nextServices)) {
        const nextCouple = nextServices.some(s => s.experienceConfig?.enabled);
        const nextValid = getInitialBookingDateForServices(nextServices, new Date(), nextCouple);
        if (nextValid !== selectedDate) {
          setSelectedDate(nextValid);
          setSelectedTimeSlot('');
        }
      }

      return nextServices;
    });
  };

  const handleToggleZone = (service: Service, zone: ServiceZoneOption) => {
    const allowMultiple = Boolean(service.zoneConfig?.allowMultiple);
    setZoneSelections(prev => {
      const current = prev[service.id] || [];
      const exists = current.some(z => z.id === zone.id);
      if (allowMultiple) {
        const next = exists ? current.filter(z => z.id !== zone.id) : [...current, zone];
        return { ...prev, [service.id]: next };
      }
      return { ...prev, [service.id]: exists ? [] : [zone] };
    });
  };

  const totalPrice = useMemo(() => {
    const base = selectedServices.reduce((sum, s) => sum + s.price, 0);
    const expSupp = Object.values(experienceSelections).reduce(
      (sum, sel) => sum + (sel.priceSupplement || 0),
      0
    );
    const zoneSupp = Object.values(zoneSelections).reduce(
      (sum, zones) => sum + zones.reduce((zSum, z) => zSum + (z.priceSupplement || 0), 0),
      0
    );
    return base + expSupp + zoneSupp;
  }, [selectedServices, experienceSelections, zoneSelections]);

  const totalDuration = useMemo(() => {
    const base = selectedServices.reduce((sum, s) => sum + s.durationMinutes, 0);
    const zoneDur = Object.values(zoneSelections).reduce(
      (sum, zones) => sum + zones.reduce((zSum, z) => zSum + (z.durationSupplement || 0), 0),
      0
    );
    return base + zoneDur;
  }, [selectedServices, zoneSelections]);

  // Modals
  const [bookingModalVisible, setBookingModalVisible] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState<Appointment | null>(null);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);
  const [infoModalVisible, setInfoModalVisible] = useState(false);
  const [cancelModalVisible, setCancelModalVisible] = useState(false);

  const [sortMode, setSortMode] = useState<'default' | 'popular' | 'priceAsc' | 'priceDesc'>('priceAsc');

  // Popularidade = n.o de marcacoes (nao canceladas) em que o servico aparece
  const popularityById = useMemo(() => {
    const counts: Record<string, number> = {};
    appointments.forEach(a => {
      if (a.status === 'cancelled' || a.isExperiencePartnerSlot) return;
      const ids = a.servicesList && a.servicesList.length > 0 ? a.servicesList.map(s => s.id) : [a.serviceId];
      ids.forEach(id => {
        counts[id] = (counts[id] || 0) + 1;
      });
    });
    return counts;
  }, [appointments]);

  const filteredServices = useMemo(() => {
    const base =
      effectiveCategory === 'TODOS'
        ? regularServices
        : regularServices.filter(s => s.category === effectiveCategory);
    if (sortMode === 'default') return base;
    const sorted = [...base];
    if (sortMode === 'priceAsc') sorted.sort((a, b) => a.price - b.price);
    else if (sortMode === 'priceDesc') sorted.sort((a, b) => b.price - a.price);
    else sorted.sort((a, b) => (popularityById[b.id] || 0) - (popularityById[a.id] || 0));
    return sorted;
  }, [regularServices, effectiveCategory, sortMode, popularityById]);

  // Check if a specific slot is available for a staff member or whole team (considering gabinete, equipa completa e ramo oposto)
  const checkSlotAvailability = (targetStaff: StaffMember | null, noPref: boolean, slot: string): boolean => {
    if (!isSalonOpenDay(selectedDate) || !slot) return false;
    if (!isDateAllowedForServices(selectedDate, selectedServices) || !isSlotAllowedForServices(slot, selectedServices)) {
      return false;
    }
    if (isCoupleExperienceSelected) {
      if (!isCoupleExperienceOpenDay(selectedDate) || !isCoupleExperienceValidSlot(slot)) {
        return false;
      }
    }

    const occupied = getOccupiedSlots({
      date: selectedDate,
      durationMinutes: totalDuration,
      staffMember: targetStaff,
      isNoPreference: noPref,
      branchStaff: eligibleBranchStaff,
      appointments,
      refDate: new Date(),
      requiresPartnerAvailability: isCoupleExperienceSelected,
      oppositeBranchStaff,
      allStaff: staff,
      selectedServices,
      allServices: services,
    });

    return !occupied.has(slot);
  };

  const getUnavailableSlotMessage = (targetStaff: StaffMember | null, noPref: boolean, slot: string): string => {
    if (!isDateAllowedForServices(selectedDate, selectedServices)) {
      return 'Um dos serviços selecionados apenas está disponível em dias específicos. Por favor escolha uma data disponível no calendário.';
    }
    if (slot && !isSlotAllowedForServices(slot, selectedServices)) {
      return 'Um dos serviços selecionados não está disponível neste horário. Por favor escolha outra hora disponível.';
    }
    if (isCoupleExperienceSelected) {
      if (!isCoupleExperienceOpenDay(selectedDate)) {
        return 'A Grand Romance Experience apenas está disponível às Quartas, Quintas e Sextas-feiras.';
      }
      if (!isCoupleExperienceValidSlot(slot)) {
        return 'A Grand Romance Experience apenas está disponível a partir das 18:00.';
      }
    }
    if (requiresOppositeBranchLock) {
      const oppositeFree = getFreeStaffForInterval(
        oppositeBranchStaff,
        slot,
        totalDuration,
        selectedDate,
        appointments,
        new Date(),
        isCoupleExperienceSelected
      );
      if (oppositeFree.length === 0) {
        return isBarber
          ? `Horário Feminino (Beauty) bloqueado/ocupado às ${slot}. Como a experiência é a 2, por favor escolha outro horário.`
          : `Horário Masculino (Barber) bloqueado/ocupado às ${slot}. Como a experiência é a 2, por favor escolha outro horário.`;
      }
    }
    if (requiresAllBranchStaff) {
      return `Este serviço ocupa toda a equipa disponível em simultâneo, e nem todos os profissionais estão livres às ${slot}.`;
    }
    if (selectedServices.some(s => Boolean(getServiceSharedResource(s)))) {
      return `O gabinete/sala necessária para este serviço já se encontra ocupada às ${slot}. Por favor escolha outro horário.`;
    }
    return 'O horário pretendido está indisponível ou já se encontra ocupado. Por favor escolha outra vaga.';
  };

  // Check if a staff member or team has AT LEAST ONE available slot on selectedDate
  const hasAnyAvailableSlot = (targetStaff: StaffMember | null, noPref: boolean): boolean => {
    if (!isSalonOpenDay(selectedDate)) return false;
    if (isCoupleExperienceSelected && !isCoupleExperienceOpenDay(selectedDate)) return false;
    return ALL_WORKING_SLOTS.some(slot => checkSlotAvailability(targetStaff, noPref, slot));
  };

  const goToStep2 = () => {
    if (selectedServices.length === 0) return;
    // Se apenas 1 colaborador é elegível (ex: Experiência ou serviço restrito), pré-seleciona e bloqueia automaticamente
    if (eligibleBranchStaff.length === 1) {
      setSelectedStaff(eligibleBranchStaff[0]);
      setIsNoPreference(false);
      setSelectedTimeSlot('');
      setCurrentStep(2);
      return;
    }

    // Aplica pré-seleção de especialista configurada no serviço (se ainda não houver escolha manual ou ao avançar)
    const serviceWithStaff = selectedServices.find(s => Boolean(s.defaultStaffId));
    if (serviceWithStaff?.defaultStaffId === 'no_preference') {
      setIsNoPreference(true);
      setSelectedStaff(null);
      setSelectedTimeSlot('');
    } else if (serviceWithStaff?.defaultStaffId) {
      const matched = eligibleBranchStaff.find(m => m.id === serviceWithStaff.defaultStaffId);
      if (matched) {
        setSelectedStaff(matched);
        setIsNoPreference(false);
        setSelectedTimeSlot('');
      }
    } else if (selectedStaff && !eligibleBranchStaff.some(m => m.id === selectedStaff.id)) {
      setSelectedStaff(null);
      setSelectedTimeSlot('');
    }
    setCurrentStep(2);
  };

  // Determine effective staff for checkout based on accumulated duration
  const getEffectiveStaff = (): StaffMember => {
    if (!isNoPreference && selectedStaff) {
      return selectedStaff;
    }
    const freeList = getFreeStaffForInterval(
      eligibleBranchStaff,
      selectedTimeSlot,
      totalDuration,
      selectedDate,
      appointments,
      new Date(),
      isCoupleExperienceSelected
    );
    return freeList[0] || eligibleBranchStaff[0] || branchStaff[0];
  };

  const handleOpenCheckout = (staffTarget?: StaffMember | null, noPref?: boolean) => {
    if (selectedServices.length === 0) {
      showNotice('Por favor, selecione pelo menos um serviço.');
      return;
    }
    const unchosenExp = selectedServices.find(
      s => s.experienceConfig?.enabled && !experienceSelections[s.id]
    );
    if (unchosenExp) {
      const rCount = unchosenExp.experienceConfig?.restaurants?.length || 1;
      showNotice(`Para a experiência "${unchosenExp.name}", é obrigatório escolher 1 de ${rCount} restaurante(s) parceiro(s) e o menu.`);
      setActiveExpModalService(unchosenExp);
      return;
    }
    const unchosenZone = selectedServices.find(
      s => s.zoneConfig?.enabled && s.zoneConfig.zones.length > 0 && (!zoneSelections[s.id] || zoneSelections[s.id].length === 0)
    );
    if (unchosenZone) {
      showNotice(`Para o serviço "${unchosenZone.name}", selecione primeiro a(s) zona(s) pretendida(s) abaixo do cartão.`);
      return;
    }
    const checkNoPref = noPref ?? isNoPreference;
    const checkStaff = staffTarget ?? selectedStaff;
    if (!checkStaff && !checkNoPref) {
      showNotice('Por favor, selecione um profissional para consultar e confirmar o horário.');
      return;
    }
    if (!isSalonOpenDay(selectedDate) || (isCoupleExperienceSelected && !isCoupleExperienceOpenDay(selectedDate))) {
      showNotice(
        isCoupleExperienceSelected
          ? 'A Grand Romance Experience apenas está disponível às Quartas, Quintas e Sextas-feiras.'
          : 'O salão encontra-se encerrado na data selecionada. Por favor escolha um dia de Terça a Sábado.'
      );
      return;
    }
    if (!selectedTimeSlot) {
      showNotice('Por favor, selecione uma vaga de horário disponível.');
      return;
    }
    const isFree = checkSlotAvailability(checkStaff, checkNoPref, selectedTimeSlot);
    if (!isFree) {
      showNotice(getUnavailableSlotMessage(checkStaff, checkNoPref, selectedTimeSlot));
      return;
    }
    setBookingModalVisible(true);
  };

  const handleConfirmBooking = async (
    clientName: string,
    clientPhone: string,
    notes?: string,
    depositPercent: 50 | 100 = 50,
    paymentMethod: IfthenpayMethod = 'mbway'
  ) => {
    const effectiveStaff = getEffectiveStaff();
    if (selectedServices.length === 0 || !effectiveStaff) return;

    if (!isSalonOpenDay(selectedDate) || !selectedTimeSlot) {
      showNotice('Por favor selecione uma data e horário válidos.');
      return;
    }

    const isFree = checkSlotAvailability(effectiveStaff, isNoPreference, selectedTimeSlot);
    if (!isFree) {
      showNotice(getUnavailableSlotMessage(effectiveStaff, isNoPreference, selectedTimeSlot));
      return;
    }

    const expService = selectedServices.find(s => s.experienceConfig?.enabled);
    const expSelection = expService ? experienceSelections[expService.id] : undefined;

    const isSignature =
      Boolean(expSelection) ||
      selectedServices.some(
        s => (s.category || '').toLowerCase().includes('signature') || Boolean(s.experienceConfig?.enabled)
      );
    const enforcedDepositPercent: 50 | 100 = isSignature ? 100 : 50;

    const zonesText = Object.entries(zoneSelections)
      .filter(([, zs]) => zs.length > 0)
      .map(([servId, zs]) => {
        const sName = selectedServices.find(s => s.id === servId)?.name || 'Zonas';
        return `📍 ${sName}: ${zs.map(z => z.name).join(', ')}`;
      })
      .join(' | ');

    const noteParts = [notes?.trim(), zonesText, isNoPreference ? '(Sem preferência de profissional)' : ''].filter(Boolean);
    const bookingNotes = noteParts.length > 0 ? noteParts.join(' | ') : undefined;

    const ifthenpayActive = isIfthenpayConfigured(config) && totalPrice > 0;

    const created = await createAppointment(
      activeBranch,
      clientName,
      clientPhone,
      selectedServices,
      effectiveStaff,
      selectedDate,
      selectedTimeSlot,
      bookingNotes,
      expSelection,
      ifthenpayActive
        ? { depositPercent: enforcedDepositPercent, paymentStatus: 'pending', zoneSelections }
        : { depositPercent: enforcedDepositPercent, zoneSelections }
    );

    // Dispara automaticamente o pedido de pagamento Ifthenpay escolhido (MB WAY ou Cartão)
    if (ifthenpayActive && config.ifthenpayApiBaseUrl) {
      try {
        if (paymentMethod === 'ccard') {
          const cardRes = await requestIfthenpayCardPayment(config.ifthenpayApiBaseUrl, {
            appointmentId: created.id,
            depositPercent: enforcedDepositPercent,
          });
          await openIfthenpayCardUrl(cardRes.paymentUrl);
        } else {
          await requestMbWayPayment(config.ifthenpayApiBaseUrl, {
            appointmentId: created.id,
            depositPercent: enforcedDepositPercent,
          });
        }
      } catch (err) {
        console.warn('[BookingFlowView] Erro ao iniciar pagamento automático Ifthenpay:', err);
      }
    }

    setBookingModalVisible(false);

    if (Platform.OS === 'web') {
      setConfirmedBooking(created);
    } else {
      // Aguarda transição de saída do modal anterior no iOS/Android antes de abrir o ecrã de estado/pagamento
      setTimeout(() => setConfirmedBooking(created), 250);
    }
  };

  return (
    <Animated.View
      style={[
        styles.container,
        isBarber ? styles.bgBarber : styles.bgBeauty,
        { opacity: enterFadeAnim },
      ]}
    >
      {/* Step Indicator Bar (2 passos apenas) */}
      <View style={[styles.stepBar, isBarber ? styles.stepBarBarber : styles.stepBarBeauty]}>
        <TouchableOpacity
          style={[styles.stepTab, currentStep === 1 && { borderBottomColor: accentColor, borderBottomWidth: 2 }]}
          onPress={() => setCurrentStep(1)}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.stepTabText,
              { color: currentStep === 1 ? accentColor : isBarber ? '#71717A' : '#9CA3AF' },
            ]}
          >
            {currentStep > 1 ? '✓ ' : ''}1. Serviços
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.stepTab,
            currentStep === 2 && { borderBottomColor: accentColor, borderBottomWidth: 2 },
          ]}
          onPress={() => {
            if (selectedServices.length > 0) goToStep2();
          }}
          disabled={selectedServices.length === 0}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.stepTabText,
              {
                color:
                  currentStep === 2
                    ? accentColor
                    : selectedServices.length > 0
                    ? isBarber
                      ? '#D1D5DB'
                      : '#374151'
                    : isBarber
                    ? '#52525B'
                    : '#D1D5DB',
              },
            ]}
          >
            2. Profissional & Horário
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={true}
      >
        {/* ============================================================ */}
        {/* STEP 1: SERVIÇOS (1 ou mais) */}
        {/* ============================================================ */}
        {currentStep === 1 && (
          <View>
            <View style={styles.sectionTitleRow}>
              <View>
                <TouchableOpacity onPress={onBackToHome} style={{ marginBottom: 4 }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: accentColor }}>← Voltar ao Início</Text>
                </TouchableOpacity>
                <Text style={[styles.stepHeader, { color: isBarber ? '#F3F4F6' : '#111827' }]}>
                  1. Selecione os Serviços
                </Text>
              </View>
              {selectedServices.length > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    setSelectedServices([]);
                    setExperienceSelections({});
                  }}
                >
                  <Text style={styles.clearText}>Limpar ({selectedServices.length})</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Selected Services Counter Bar */}
            {selectedServices.length > 0 && (
              <View style={styles.selectedSectionContainer}>
                <View style={[styles.summaryPill, { backgroundColor: isBarber ? '#272730' : '#F7F2E7' }]}>
                  <Text
                    style={[
                      styles.summaryPillText,
                      { color: isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.accent },
                    ]}
                  >
                    {selectedServices.length}{' '}
                    {selectedServices.length === 1 ? 'Serviço Selecionado' : 'Serviços Selecionados'}:{' '}
                    <Text style={{ fontWeight: '900' }}>{totalPrice.toFixed(2)} €</Text> ({totalDuration} min)
                  </Text>
                </View>
              </View>
            )}

            {/* Category Tabs */}
            <ScrollView horizontal showsHorizontalScrollIndicator={true} style={styles.categoryScroll}>
              {categories.map(cat => {
                const isCatSelected = effectiveCategory === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    style={[
                      styles.categoryTab,
                      isBarber ? styles.categoryTabBarber : styles.categoryTabBeauty,
                      isCatSelected && { backgroundColor: accentColor, borderColor: accentColor },
                    ]}
                    onPress={() => setSelectedCategory(cat)}
                  >
                    <Text
                      style={[
                        styles.categoryTabText,
                        { color: isCatSelected ? '#111' : isBarber ? '#D1D5DB' : '#374151' },
                      ]}
                    >
                      {cat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Ordenar servicos */}
            <View style={styles.sortRow}>
              <Text style={[styles.sortLabel, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}>Ordenar:</Text>
              {([
                { id: 'popular', label: 'Popularidade' },
                { id: 'priceAsc', label: 'Preço ↑' },
                { id: 'priceDesc', label: 'Preço ↓' },
              ] as const).map(opt => {
                const active = sortMode === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    style={[
                      styles.sortPill,
                      isBarber ? styles.categoryTabBarber : styles.categoryTabBeauty,
                      active && { backgroundColor: accentColor, borderColor: accentColor },
                    ]}
                    onPress={() => setSortMode(active ? 'default' : opt.id)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.sortPillText,
                        { color: active ? '#111' : isBarber ? '#D1D5DB' : '#374151' },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {/* Service Cards List com extras específicos compatíveis */}
            {filteredServices.map(service => {
              const isSelected = selectedServices.some(s => s.id === service.id);
              let compatibleExtras: Service[] = [];
              if (Array.isArray(service.compatibleExtraIds)) {
                if (service.compatibleExtraIds.length > 0) {
                  compatibleExtras = extraServices.filter(e => service.compatibleExtraIds!.includes(e.id));
                }
              } else {
                if (service.branch === 'beauty') {
                  const cat = service.category.toLowerCase();
                  if (cat.includes('manicure') || cat.includes('pedicure') || cat.includes('unhas')) {
                    compatibleExtras = extraServices.filter(e => e.id === 'be-ext3' || e.id === 'be-ext5');
                  } else if (cat.includes('head-spa')) {
                    compatibleExtras = extraServices.filter(e => e.id === 'be-ext1' || e.id === 'be-ext2');
                  } else if (cat.includes('tratamento')) {
                    compatibleExtras = extraServices.filter(e => e.id === 'be-ext1' || e.id === 'be-ext2' || e.id === 'be-ext4');
                  } else {
                    compatibleExtras = extraServices;
                  }
                } else {
                  compatibleExtras = extraServices;
                }
              }
              const selectedExtrasForThisCard = selectedServices.filter(s =>
                compatibleExtras.some(e => e.id === s.id)
              );

              return (
                <ServiceCard
                  key={service.id}
                  service={service}
                  branch={activeBranch}
                  isSelected={isSelected}
                  onToggleSelect={handleToggleService}
                  availableExtras={compatibleExtras}
                  selectedExtras={selectedExtrasForThisCard}
                  onToggleExtra={handleToggleService}
                  selectedZones={zoneSelections[service.id] || []}
                  onToggleZone={handleToggleZone}
                  experienceSelection={experienceSelections[service.id]}
                  onOpenExperienceSelector={setActiveExpModalService}
                  onSelectExperienceSelection={sel =>
                    setExperienceSelections(prev => ({
                      ...prev,
                      [sel.serviceId]: sel,
                    }))
                  }
                  onClearExperienceSelection={serviceId =>
                    setExperienceSelections(prev => {
                      const next = { ...prev };
                      delete next[serviceId];
                      return next;
                    })
                  }
                />
              );
            })}

            {/* Button to proceed to Step 2 */}
            <TouchableOpacity
              style={[
                styles.proceedBtn,
                { backgroundColor: selectedServices.length > 0 ? accentColor : '#4B5563' },
              ]}
              onPress={() => {
                if (selectedServices.length === 0) return;
                // Verificar se alguma experiência exclusiva selecionada ainda não escolheu restaurante e menu
                const unchosenExp = selectedServices.find(
                  s => s.experienceConfig?.enabled && !experienceSelections[s.id]
                );
                if (unchosenExp) {
                  const rCount = unchosenExp.experienceConfig?.restaurants?.length || 1;
                  showNotice(`Para a experiência "${unchosenExp.name}", é obrigatório escolher 1 de ${rCount} restaurante(s) parceiro(s) e o menu antes de continuar.`);
                  setActiveExpModalService(unchosenExp);
                  return;
                }
                const unchosenZone = selectedServices.find(
                  s => s.zoneConfig?.enabled && s.zoneConfig.zones.length > 0 && (!zoneSelections[s.id] || zoneSelections[s.id].length === 0)
                );
                if (unchosenZone) {
                  showNotice(`Para o serviço "${unchosenZone.name}", selecione primeiro a(s) zona(s) pretendida(s) na lista abaixo do cartão.`);
                  return;
                }
                goToStep2();
              }}
              disabled={selectedServices.length === 0}
              activeOpacity={0.8}
            >
              <Text style={styles.proceedBtnText}>
                {selectedServices.length > 0
                  ? `Continuar para Escolha do Profissional & Horário • ${totalPrice.toFixed(2)} €`
                  : 'Selecione 1 ou mais Serviços para Continuar'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ============================================================ */}
        {/* STEP 2: PROFISSIONAL & HORÁRIO (COMO OS EXTRAS) */}
        {/* ============================================================ */}
        {currentStep === 2 && (
          <View>
            <View style={styles.sectionTitleRow}>
              <View>
                <TouchableOpacity onPress={() => setCurrentStep(1)} style={{ marginBottom: 4 }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: accentColor }}>← Alterar Serviços</Text>
                </TouchableOpacity>
                <Text style={[styles.stepHeader, { color: isBarber ? '#F3F4F6' : '#111827' }]}>
                  2. Profissional & Horário
                </Text>
              </View>
            </View>

            <Text style={[styles.stepSubHint, { color: isBarber ? '#9CA3AF' : '#6B7280' }]}>
              Selecione o profissional pretendido. O seu horário abre diretamente no cartão para escolher o dia e a vaga disponível.
            </Text>

            {/* Current Summary Banner */}
            <View
              style={[
                styles.bookingSummaryBanner,
                isBarber ? styles.summaryBannerBarber : styles.summaryBannerBeauty,
              ]}
            >
              <View style={styles.summaryBannerRow}>
                <Text style={[styles.summaryBannerLabel, { color: accentColor }]}>SERVIÇOS ({selectedServices.length}):</Text>
                <Text
                  style={[styles.summaryBannerValue, { color: isBarber ? '#FFFFFF' : '#111827' }]}
                  numberOfLines={1}
                >
                  {selectedServices.map(s => s.name).join(' + ')}
                </Text>
              </View>

              <View style={styles.summaryBannerRow}>
                <Text style={[styles.summaryBannerLabel, { color: accentColor }]}>TOTAL:</Text>
                <Text style={[styles.summaryBannerValue, { color: isBarber ? '#FFFFFF' : '#111827' }]}>
                  {totalPrice.toFixed(2)} € • {totalDuration} min acumulados
                </Text>
              </View>

              {Object.keys(experienceSelections).length > 0 && (
                <View style={[styles.summaryBannerRow, { marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: isBarber ? '#2D2D3A' : '#E6D7B8' }]}>
                  <Text style={[styles.summaryBannerLabel, { color: accentColor }]}>EXPERIÊNCIA:</Text>
                  <Text
                    style={[styles.summaryBannerValue, { color: accentColor }]}
                    numberOfLines={2}
                  >
                    🍽️ {Object.values(experienceSelections).map(e => `${e.restaurantName} • ${e.menuName}`).join(' | ')}
                  </Text>
                </View>
              )}
            </View>

            {/* Opção 1: Sem preferência (apenas quando há mais de 1 especialista elegível) */}
            {eligibleBranchStaff.length > 1 && (() => {
              const isSlotAvailable = checkSlotAvailability(null, true, selectedTimeSlot);
              const hasSlots = hasAnyAvailableSlot(null, true);

              return (
                <StaffCard
                  isNoPreference={true}
                  branch={activeBranch}
                  isSelected={isNoPreference}
                  selectedDate={selectedDate}
                  onSelect={() => {
                    if (isNoPreference) {
                      setIsNoPreference(false);
                      setSelectedTimeSlot('');
                    } else {
                      setIsNoPreference(true);
                      setSelectedStaff(null);
                      setSelectedTimeSlot('');
                    }
                  }}
                  selectedScheduleLabel={isNoPreference && isSlotAvailable ? `${selectedDate} às ${selectedTimeSlot}` : undefined}
                  scheduleNode={
                    <View>
                      <TimeSlotPicker
                        branch={activeBranch}
                        selectedDate={selectedDate}
                        onSelectDate={d => {
                          setSelectedDate(d);
                          setSelectedTimeSlot('');
                        }}
                        selectedTimeSlot={selectedTimeSlot}
                        onSelectTimeSlot={ts => setSelectedTimeSlot(ts)}
                        staffMember={null}
                        isNoPreference={true}
                        branchStaff={eligibleBranchStaff}
                        appointments={appointments}
                        durationMinutes={totalDuration}
                        requiresPartnerAvailability={isCoupleExperienceSelected}
                        oppositeBranchStaff={oppositeBranchStaff}
                        allStaff={staff}
                        selectedServices={selectedServices}
                        allServices={services}
                      />

                      {/* Proceed to checkout button */}
                      <TouchableOpacity
                        style={[
                          styles.proceedBtn,
                          {
                            backgroundColor: isSlotAvailable ? accentColor : isBarber ? '#22222B' : '#E5E7EB',
                            borderColor: isSlotAvailable ? accentColor : isBarber ? '#353545' : '#D1D5DB',
                            borderWidth: 1,
                            opacity: isSlotAvailable ? 1 : 0.65,
                          },
                        ]}
                        disabled={!isSlotAvailable}
                        onPress={() => handleOpenCheckout(null, true)}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.proceedBtnText,
                            {
                              color: isSlotAvailable
                                ? (isBarber ? '#111827' : '#FFFFFF')
                                : (isBarber ? '#9CA3AF' : '#6B7280'),
                            },
                          ]}
                        >
                          {!isSalonOpenDay(selectedDate)
                            ? 'Salão Encerrado nesta Data'
                            : !hasSlots
                            ? 'Agenda Completa • Sem Vagas Disponíveis'
                            : !selectedTimeSlot
                            ? 'Selecione uma Vaga Disponível Acima'
                            : `Finalizar Marcação • ${selectedDate} às ${selectedTimeSlot} (${totalPrice.toFixed(2)} €)`}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  }
                />
              );
            })()}

            {/* Opção 2..N: Membros elegíveis da equipa (filtrados por especialidade e restrições do serviço) */}
            {eligibleBranchStaff.map(s => {
              const isSelected = !isNoPreference && selectedStaff?.id === s.id;
              const isSlotAvailable = checkSlotAvailability(s, false, selectedTimeSlot);
              const hasSlots = hasAnyAvailableSlot(s, false);

              return (
                <StaffCard
                  key={s.id}
                  staff={s}
                  branch={activeBranch}
                  isSelected={isSelected}
                  selectedDate={selectedDate}
                  onSelect={() => {
                    if (eligibleBranchStaff.length === 1) return;
                    if (isSelected) {
                      setSelectedStaff(null);
                      setSelectedTimeSlot('');
                    } else {
                      setSelectedStaff(s);
                      setIsNoPreference(false);
                      setSelectedTimeSlot('');
                    }
                  }}
                  selectedScheduleLabel={isSelected && isSlotAvailable ? `${selectedDate} às ${selectedTimeSlot}` : undefined}
                  scheduleNode={
                    <View>
                      <TimeSlotPicker
                        branch={activeBranch}
                        selectedDate={selectedDate}
                        onSelectDate={d => {
                          setSelectedDate(d);
                          setSelectedTimeSlot('');
                        }}
                        selectedTimeSlot={selectedTimeSlot}
                        onSelectTimeSlot={ts => setSelectedTimeSlot(ts)}
                        staffMember={s}
                        isNoPreference={false}
                        branchStaff={eligibleBranchStaff}
                        appointments={appointments}
                        durationMinutes={totalDuration}
                        requiresPartnerAvailability={isCoupleExperienceSelected}
                        oppositeBranchStaff={oppositeBranchStaff}
                        allStaff={staff}
                        selectedServices={selectedServices}
                        allServices={services}
                      />

                      {/* Proceed to checkout button */}
                      <TouchableOpacity
                        style={[
                          styles.proceedBtn,
                          {
                            backgroundColor: isSlotAvailable ? accentColor : isBarber ? '#22222B' : '#E5E7EB',
                            borderColor: isSlotAvailable ? accentColor : isBarber ? '#353545' : '#D1D5DB',
                            borderWidth: 1,
                            opacity: isSlotAvailable ? 1 : 0.65,
                          },
                        ]}
                        disabled={!isSlotAvailable}
                        onPress={() => handleOpenCheckout(s, false)}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.proceedBtnText,
                            {
                              color: isSlotAvailable
                                ? (isBarber ? '#111827' : '#FFFFFF')
                                : (isBarber ? '#9CA3AF' : '#6B7280'),
                            },
                          ]}
                        >
                          {!isSalonOpenDay(selectedDate)
                            ? 'Salão Encerrado nesta Data'
                            : !hasSlots
                            ? 'Agenda Completa • Sem Vagas Disponíveis'
                            : !selectedTimeSlot
                            ? 'Selecione uma Vaga Disponível Acima'
                            : `Finalizar Marcação com ${s.name} • ${selectedDate} às ${selectedTimeSlot} (${totalPrice.toFixed(2)} €)`}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  }
                />
              );
            })}
          </View>
        )}

        {/* Link direto para Política de Privacidade & Condições de Cancelamento */}
        <View style={styles.legalFooterContainer}>
          <TouchableOpacity
            style={[
              styles.legalFooterBtn,
              {
                borderColor: isBarber ? '#2E2E3E' : '#E5DCBA',
                backgroundColor: isBarber ? '#15151C' : '#F3EFE6',
              },
            ]}
            onPress={() => setInfoModalVisible(true)}
            activeOpacity={0.8}
          >
            <Text style={[styles.legalFooterBtnText, { color: accentColor }]}>
              📍 Informações
            </Text>
            <Text style={[styles.legalFooterSubText, { color: isBarber ? '#9CA3AF' : '#6B7280' }]}>
              Morada, Horário &amp; Legal
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Booking Modal */}
      <BookingModal
        visible={bookingModalVisible}
        onClose={() => setBookingModalVisible(false)}
        branch={activeBranch}
        selectedServices={selectedServices}
        staff={getEffectiveStaff()}
        isNoPreference={isNoPreference}
        date={selectedDate}
        timeSlot={selectedTimeSlot}
        experienceSelection={
          selectedServices.find(s => s.experienceConfig?.enabled)
            ? experienceSelections[selectedServices.find(s => s.experienceConfig?.enabled)!.id]
            : undefined
        }
        zoneSelections={zoneSelections}
        stripeEnabled={onlinePaymentReady}
        onConfirmBooking={handleConfirmBooking}
      />

      {/* Experience Selector Modal */}
      <ExperienceSelectorModal
        visible={!!activeExpModalService}
        service={activeExpModalService}
        branch={activeBranch}
        currentSelection={activeExpModalService ? experienceSelections[activeExpModalService.id] : undefined}
        onConfirm={(selection) => {
          setExperienceSelections(prev => ({
            ...prev,
            [selection.serviceId]: selection,
          }));
          setActiveExpModalService(null);
        }}
        onClose={() => setActiveExpModalService(null)}
      />

      {/* Success Modal */}
      <BookingSuccessModal
        visible={!!confirmedBooking}
        appointment={confirmedBooking}
        onClose={() => {
          setConfirmedBooking(null);
          setCurrentStep(1);
          setSelectedCategory('Signature');
          setSelectedServices([]);
          setSelectedStaff(null);
          setIsNoPreference(false);
          setSelectedTimeSlot('');
          setExperienceSelections({});
          onBackToHome();
        }}
      />

      {/* Privacy & Cancellation Modal */}
      <PrivacyPolicyModal
        visible={privacyModalVisible}
        onClose={() => setPrivacyModalVisible(false)}
      />

      <SalonInfoModal
        visible={infoModalVisible}
        branch={activeBranch}
        config={config}
        onClose={() => setInfoModalVisible(false)}
      />

      <ClientRescheduleModal
        visible={cancelModalVisible}
        mode="cancel"
        onClose={() => setCancelModalVisible(false)}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
  },
  bgBarber: {
    backgroundColor: '#0D0D11',
  },
  bgBeauty: {
    backgroundColor: '#FAF7F2',
  },
  /* Step Bar */
  stepBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  stepBarBarber: {
    backgroundColor: '#141419',
    borderBottomColor: '#272730',
  },
  stepBarBeauty: {
    backgroundColor: '#FAF7F0',
    borderBottomColor: '#E6D7B8',
  },
  stepTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  stepTabText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  scrollContent: {
    padding: 13,
    paddingBottom: 34,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  stepHeader: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  stepSubHint: {
    fontSize: 11.5,
    marginBottom: 10,
    lineHeight: 16,
  },
  clearText: {
    color: '#EF4444',
    fontSize: 11.5,
    fontWeight: '700',
  },
  selectedSectionContainer: {
    marginBottom: 12,
  },
  summaryPill: {
    padding: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  summaryPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  sortLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginRight: 2,
  },
  sortPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
  },
  sortPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  categoryScroll: {
    marginBottom: 10,
  },
  categoryTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 18,
    marginRight: 7,
    borderWidth: 1,
  },
  categoryTabBarber: {
    backgroundColor: '#1C1C22',
    borderColor: '#3F3F46',
  },
  categoryTabBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E6D7B8',
  },
  categoryTabText: {
    fontSize: 11,
    fontWeight: '800',
  },
  /* Booking Summary Banner */
  bookingSummaryBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
    borderWidth: 1,
  },
  summaryBannerBarber: {
    backgroundColor: '#1A1A22',
    borderColor: '#2D2D3A',
  },
  summaryBannerBeauty: {
    backgroundColor: '#FAF7F0',
    borderColor: '#E6D7B8',
  },
  summaryBannerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 2,
  },
  summaryBannerLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  summaryBannerValue: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
    marginLeft: 10,
  },
  proceedBtn: {
    marginTop: 16,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 4,
  },
  proceedBtnText: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '900',
  },
  legalFooterContainer: {
    marginTop: 22,
    marginBottom: 8,
  },
  legalFooterBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  legalFooterBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  legalFooterSubText: {
    fontSize: 10,
    marginTop: 2,
    textAlign: 'center',
  },
});
