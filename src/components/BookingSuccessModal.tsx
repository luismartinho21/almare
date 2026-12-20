import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  Pressable,
  Linking,
  ScrollView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Appointment } from '../types';
import { useApp } from '../context/AppContext';
import { Theme } from '../constants/theme';
import { subscribeToSingleAppointment } from '../services/firebaseService';
import {
  calculateDepositBreakdown,
} from '../services/stripeService';
import {
  isIfthenpayConfigured,
  requestMbWayPayment,
  requestIfthenpayCardPayment,
  openIfthenpayCardUrl,
} from '../services/ifthenpayService';
import {
  REMINDER_LEAD_OPTIONS,
  getReminderDateTime,
  getDefaultReminderMinutes,
  formatLeadTimeLabel,
  formatTimeUntilAppointment,
  formatTimeHHMM,
  formatDatePT,
  addToDeviceCalendar,
  openGoogleCalendar,
  scheduleReminder,
  cancelScheduledReminder,
  formatWhatsAppPhone,
} from '../utils/reminderHelper';

interface BookingSuccessModalProps {
  visible: boolean;
  appointment: Appointment | null;
  onClose: () => void;
}

export const BookingSuccessModal: React.FC<BookingSuccessModalProps> = ({
  visible,
  appointment,
  onClose,
}) => {
  const { config, appointments, cloudConnected, updateAppointmentReminder, updateAppointmentPaymentStatus } = useApp();
  const [reminderOverride, setReminderOverride] = useState<{
    appointmentId: string;
    active: boolean;
    minutes: number;
  } | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [showCalendarMenu, setShowCalendarMenu] = useState<boolean>(false);
  const [copiedPaymentField, setCopiedPaymentField] = useState<'iban' | 'nib' | 'entity' | 'ref' | null>(null);
  const [markingPaidLoading, setMarkingPaidLoading] = useState<boolean>(false);
  const [cloudLiveAppointment, setCloudLiveAppointment] = useState<Appointment | null>(null);
  const [stripeError, setStripeError] = useState<string | null>(null);
  const [mbWayLoading, setMbWayLoading] = useState<boolean>(false);
  const [mbWaySent, setMbWaySent] = useState<boolean>(false);
  const [ccardLoading, setCcardLoading] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(600);

  // Subscrição em tempo real ao documento específico no Firestore (modo Gestor/Staff)
  useEffect(() => {
    if (!visible || !appointment?.id || !cloudConnected) {
      return;
    }
    const unsub = subscribeToSingleAppointment(appointment.id, docData => {
      if (docData) {
        setCloudLiveAppointment(docData);
      }
    });
    return () => {
      if (unsub) unsub();
    };
  }, [visible, appointment?.id, cloudConnected]);

  // Polling seguro ao servidor (sem PII) para confirmar pagamento em tempo real no Modo Cliente (RGPD)
  useEffect(() => {
    if (!visible || !appointment?.id || !config.ifthenpayApiBaseUrl) return;
    const currentStatus = (cloudLiveAppointment || appointment).paymentStatus;
    if (currentStatus === 'paid' || currentStatus === 'deposit_paid') return;

    const base = config.ifthenpayApiBaseUrl.trim().replace(/\/+$/, '');
    let active = true;

    const checkStatus = async () => {
      try {
        const res = await fetch(
          `${base}/payment-status?appointmentId=${encodeURIComponent(appointment.id)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (
          active &&
          data?.ok &&
          (data.paymentStatus === 'paid' || data.paymentStatus === 'deposit_paid')
        ) {
          setCloudLiveAppointment(prev => ({
            ...(prev || appointment),
            paymentStatus: data.paymentStatus,
            amountPaid: typeof data.amountPaid === 'number' ? data.amountPaid : prev?.amountPaid,
            depositPercent: data.depositPercent || prev?.depositPercent,
            paidAt: data.paidAt || prev?.paidAt,
          }));
        }
      } catch {
        // ignore transient network errors
      }
    };

    checkStatus();
    const timer = setInterval(checkStatus, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [visible, appointment, cloudLiveAppointment, config.ifthenpayApiBaseUrl]);

  // Temporizador de 10 minutos para concluir o pré-pagamento (cancela e liberta vaga se expirar)
  useEffect(() => {
    if (!visible || !appointment?.id || !config.ifthenpayEnabled) return;
    const currentStatus = (cloudLiveAppointment || appointment).paymentStatus;
    if (currentStatus === 'paid' || currentStatus === 'deposit_paid') return;

    const createdMs = appointment.createdAt ? new Date(appointment.createdAt).getTime() : Date.now();
    const deadlineMs = (Number.isFinite(createdMs) ? createdMs : Date.now()) + 10 * 60 * 1000;
    let cancelled = false;

    const tick = () => {
      const remaining = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0 && !cancelled) {
        cancelled = true;
        const base = (config.ifthenpayApiBaseUrl || 'https://europe-west1-almare-553e8.cloudfunctions.net/ifthenpayApi')
          .trim()
          .replace(/\/+$/, '');
        fetch(`${base}/cancel-unpaid`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appointmentId: appointment.id }),
        }).catch(() => {});
        onClose();
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [visible, appointment, cloudLiveAppointment, config.ifthenpayEnabled, config.ifthenpayApiBaseUrl, onClose]);

  if (!appointment) return null;

  // Sincroniza estado de pagamento em tempo real da marcação (Firestore direto > lista local > prop inicial)
  const matchingCloudApp =
    cloudLiveAppointment && cloudLiveAppointment.id === appointment.id
      ? cloudLiveAppointment
      : null;
  const liveAppointment =
    matchingCloudApp ||
    appointments.find(a => a.id === appointment.id) ||
    appointment;
  const isExperience = Boolean(liveAppointment.experienceSelection);
  const paymentStatus = liveAppointment.experiencePaymentStatus || (isExperience ? 'pending' : undefined);
  const isClientMarkedPaid = paymentStatus === 'client_reported_paid' || paymentStatus === 'paid';

  // Estado do pré-pagamento online MB WAY (50% / 100%)
  const stripeStatus = liveAppointment.paymentStatus;
  const ifthenpayReady = isIfthenpayConfigured(config);
  const onlineReady = ifthenpayReady;
  const showStripeCard = Boolean(stripeStatus) || onlineReady;
  const chosenDepositPercent: 50 | 100 = liveAppointment.depositPercent === 100 ? 100 : 50;
  const depositCalc = calculateDepositBreakdown(liveAppointment.servicePrice, chosenDepositPercent);
  const amountPaidOnline =
    typeof liveAppointment.amountPaid === 'number' ? liveAppointment.amountPaid : 0;
  const remainingAfterOnline = Math.max(0, liveAppointment.servicePrice - amountPaidOnline);
  const isStripePaid = stripeStatus === 'paid' || stripeStatus === 'deposit_paid';
  const isStripePending = (stripeStatus === 'pending' || (!stripeStatus && onlineReady)) && liveAppointment.servicePrice > 0;
  const isAwaitingPayment = isStripePending || (isExperience && !isClientMarkedPaid);

  const handlePayWithIfthenpayCard = async () => {
    if (!config.ifthenpayApiBaseUrl) return;
    setStripeError(null);
    setCcardLoading(true);
    try {
      const res = await requestIfthenpayCardPayment(config.ifthenpayApiBaseUrl, {
        appointmentId: liveAppointment.id,
        depositPercent: chosenDepositPercent,
      });
      await openIfthenpayCardUrl(res.paymentUrl);
    } catch (err: unknown) {
      setStripeError(err instanceof Error ? err.message : 'Erro ao iniciar pagamento por cartão.');
    } finally {
      setCcardLoading(false);
    }
  };

  const handlePayWithMbWay = async () => {
    if (!config.ifthenpayApiBaseUrl) return;
    setStripeError(null);
    setMbWayLoading(true);
    try {
      await requestMbWayPayment(config.ifthenpayApiBaseUrl, {
        appointmentId: liveAppointment.id,
        depositPercent: chosenDepositPercent,
      });
      setMbWaySent(true);
    } catch (err: unknown) {
      setStripeError(err instanceof Error ? err.message : 'Erro ao enviar pedido MB WAY.');
    } finally {
      setMbWayLoading(false);
    }
  };

  const isBarber = liveAppointment.branch === 'barber';
  const shopName = isBarber ? config.barberShopName : config.beautyShopName;
  const shopAddress = isBarber ? config.barberAddress : config.beautyAddress;
  const shopPhone = isBarber ? config.barberPhone : config.beautyPhone;
  const accentColor = isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.badge;

  const ibanNumber = (config.ibanNumber || '').trim();
  const nibNumber = (config.nibNumber || '').trim();
  const multibancoEntity = (config.multibancoEntity || '').trim();
  const multibancoReference = (config.multibancoReference || '').trim();
  const paymentHolder = (config.paymentHolder || 'Almare — Barbearia & Estética').trim();
  const hasBankTransfer = Boolean(ibanNumber || nibNumber);
  const hasMultibanco = Boolean(multibancoEntity && multibancoReference);

  const now = new Date();
  const defaultReminderMinutes = getDefaultReminderMinutes(liveAppointment.date, liveAppointment.timeSlot, now);
  const hasOverride = reminderOverride && reminderOverride.appointmentId === liveAppointment.id;
  const reminderMinutes = hasOverride ? reminderOverride.minutes : (defaultReminderMinutes ?? 15);
  const reminderActive = hasOverride ? reminderOverride.active : defaultReminderMinutes !== null;
  const reminderDateObj = getReminderDateTime(liveAppointment.date, liveAppointment.timeSlot, reminderMinutes);
  const reminderTimeStr = formatTimeHHMM(reminderDateObj);
  const reminderDateStr = formatDatePT(
    `${reminderDateObj.getFullYear()}-${String(reminderDateObj.getMonth() + 1).padStart(2, '0')}-${String(reminderDateObj.getDate()).padStart(2, '0')}`
  );
  const appointmentDatePT = formatDatePT(liveAppointment.date);
  const validLeadOptions = REMINDER_LEAD_OPTIONS.filter(
    opt => getReminderDateTime(liveAppointment.date, liveAppointment.timeSlot, opt.minutes).getTime() > now.getTime()
  );
  const isSelectedLeadValid = reminderDateObj.getTime() > now.getTime();
  const activeLeadLabel = formatLeadTimeLabel(reminderMinutes);
  const timeUntilText = formatTimeUntilAppointment(liveAppointment.date, liveAppointment.timeSlot, now);

  const handleCopyText = async (value: string, field: 'iban' | 'nib' | 'entity' | 'ref') => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(value.replace(/\s+/g, ''));
      }
      setCopiedPaymentField(field);
      setTimeout(() => setCopiedPaymentField(null), 3000);
    } catch {
      setCopiedPaymentField(field);
      setTimeout(() => setCopiedPaymentField(null), 3000);
    }
  };

  const handleClientMarkAsPaid = async () => {
    setMarkingPaidLoading(true);
    try {
      await updateAppointmentPaymentStatus(liveAppointment.id, 'client_reported_paid');
    } finally {
      setMarkingPaidLoading(false);
    }
  };

  const handleSendExperienceProofWhatsApp = () => {
    const restName = liveAppointment.experienceSelection?.restaurantName || 'Restaurante Parceiro';
    const menuName = liveAppointment.experienceSelection?.menuName || 'Menu Selecionado';
    const msg = encodeURIComponent(
      `Olá ${shopName}! ✨ Fiz a reserva da ${liveAppointment.serviceName} para o dia ${appointmentDatePT} às ${liveAppointment.timeSlot} em nome de ${liveAppointment.clientName} (Restaurante: ${restName} • ${menuName}).\n\nEnvio por aqui o comprovativo de pagamento por NIB/IBAN ou Entidade/Referência (${liveAppointment.servicePrice.toFixed(2)} €) para validação final.`
    );
    const cleanPhone = formatWhatsAppPhone(shopPhone);
    Linking.openURL(`https://wa.me/${cleanPhone}?text=${msg}`);
  };

  const handleOpenWhatsApp = () => {
    const msg = encodeURIComponent(
      `Olá ${shopName}! Fiz uma marcação para ${appointment.serviceName} no dia ${appointment.date} às ${appointment.timeSlot} em nome de ${appointment.clientName}.`
    );
    const cleanPhone = formatWhatsAppPhone(shopPhone);
    Linking.openURL(`https://wa.me/${cleanPhone}?text=${msg}`);
  };

  const handleSelectReminderMinutes = async (minutes: number) => {
    setReminderOverride({ appointmentId: liveAppointment.id, active: true, minutes });
    try {
      await updateAppointmentReminder(liveAppointment.id, true);
      const res = await scheduleReminder(liveAppointment, shopName, minutes);
      setFeedbackMsg(res.success ? `✓ ${res.message}` : res.message);
    } catch {
      setFeedbackMsg('Erro ao atualizar lembrete.');
    }
  };

  const handleToggleReminder = async () => {
    try {
      const nextState = !reminderActive;
      if (nextState && !isSelectedLeadValid) {
        const best = getDefaultReminderMinutes(liveAppointment.date, liveAppointment.timeSlot);
        if (best === null) {
          setFeedbackMsg(`A sua marcação é ${timeUntilText} — já está quase na hora!`);
          return;
        }
        await handleSelectReminderMinutes(best);
        return;
      }

      setReminderOverride({ appointmentId: liveAppointment.id, active: nextState, minutes: reminderMinutes });
      await updateAppointmentReminder(liveAppointment.id, nextState);

      if (nextState) {
        const res = await scheduleReminder(liveAppointment, shopName, reminderMinutes);
        setFeedbackMsg(res.success ? `✓ ${res.message}` : res.message);
      } else {
        await cancelScheduledReminder(liveAppointment.id);
        setFeedbackMsg('Lembrete automático desativado.');
      }
    } catch {
      setFeedbackMsg('Erro ao atualizar lembrete.');
    }
  };

  const handleAddDeviceCalendar = () => {
    const mins = isSelectedLeadValid ? reminderMinutes : 15;
    const ok = addToDeviceCalendar(liveAppointment, shopName, shopAddress, mins);
    if (ok) {
      setFeedbackMsg(`✓ Ficheiro de calendário com alarme ${formatLeadTimeLabel(mins)} antes pronto!`);
      setShowCalendarMenu(false);
    }
  };

  const handleOpenGoogleCalendar = () => {
    const mins = isSelectedLeadValid ? reminderMinutes : 15;
    openGoogleCalendar(liveAppointment, shopName, shopAddress, mins);
    setFeedbackMsg(`✓ Google Calendar aberto para a marcação.`);
    setShowCalendarMenu(false);
  };

  const handleCancelUnpaidAndClose = async () => {
    if (appointment?.id) {
      const base = (
        config.ifthenpayApiBaseUrl ||
        'https://europe-west1-almare-553e8.cloudfunctions.net/ifthenpayApi'
      )
        .trim()
        .replace(/\/+$/, '');
      await fetch(`${base}/cancel-unpaid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointmentId: appointment.id }),
      }).catch(() => {});
    }
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={isStripePending && ifthenpayReady ? handleCancelUnpaidAndClose : onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={isStripePending && ifthenpayReady ? undefined : onClose}
        />
        <View
          style={[
            styles.card,
            isBarber ? styles.cardBarber : styles.cardBeauty,
          ]}
        >
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollInner}
            showsVerticalScrollIndicator={true}
            nestedScrollEnabled={true}
            keyboardShouldPersistTaps="handled"
          >
            <View
              style={[
                styles.iconCircle,
                isAwaitingPayment && { backgroundColor: '#F59E0B' },
              ]}
            >
              <Text style={styles.checkIcon}>
                {isAwaitingPayment ? '⏳' : '✓'}
              </Text>
            </View>

            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 4,
                borderRadius: 20,
                backgroundColor: isAwaitingPayment
                  ? (isBarber ? '#2B2112' : '#FEF3C7')
                  : (isBarber ? '#2B2515' : '#FEF3C7'),
                borderWidth: 1,
                borderColor: isAwaitingPayment ? '#F59E0B' : accentColor,
                marginBottom: 8,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '900',
                  color: isAwaitingPayment ? '#F59E0B' : accentColor,
                  letterSpacing: 0.5,
                }}
              >
                {isStripePending
                  ? `⏳ A AGUARDAR PAGAMENTO (${chosenDepositPercent}% OBRIGATÓRIO)`
                  : isStripePaid
                  ? '✅ PAGAMENTO CONFIRMADO • MARCAÇÃO GARANTIDA'
                  : isExperience
                  ? isClientMarkedPaid
                    ? '✅ PAGAMENTO INDICADO • ENVIADO AO GESTOR'
                    : '⏳ PRÉ-RESERVA PENDENTE DE PAGAMENTO'
                  : '🎉 PARABÉNS! MARCAÇÃO EFETUADA'}
              </Text>
            </View>

            <Text style={[styles.title, isBarber ? styles.titleBarber : styles.titleBeauty]}>
              {isStripePending
                ? 'Aguarda Confirmação de Pagamento'
                : isStripePaid
                ? 'Marcação Confirmada e Paga!'
                : isExperience
                ? isClientMarkedPaid
                  ? 'Confirmação Enviada ao Gestor!'
                  : 'Marcação Pendente de Pagamento'
                : 'Marcação Efetuada com Sucesso!'}
            </Text>
            <Text style={{ fontSize: 13, fontWeight: '800', color: accentColor, textAlign: 'center', marginBottom: 6 }}>
              {isStripePending
                ? `✨ ${liveAppointment.clientName}, aprove o pedido na app MB WAY ou conclua o pagamento por Cartão abaixo.`
                : isExperience && isClientMarkedPaid && !isStripePaid
                ? `✨ Obrigado ${liveAppointment.clientName}! O gestor já recebeu a confirmação da marcação e do pagamento.`
                : `✨ Parabéns ${liveAppointment.clientName}, aguardamos a sua visita!`}
            </Text>
            <Text style={[styles.subTitle, isBarber ? styles.subTitleBarber : styles.subTitleBeauty]}>
              O horário de <Text style={[styles.boldText, { color: accentColor }]}>{liveAppointment.timeSlot}</Text> no dia{' '}
              <Text style={[styles.boldText, { color: accentColor }]}>{appointmentDatePT}</Text>{' '}
              {isAwaitingPayment ? 'fica confirmado automaticamente assim que o pagamento for concluído.' : 'ficou reservado.'}
            </Text>

            {/* Appointment Ticket */}
            <View
              style={[
                styles.ticketBox,
                isBarber ? styles.ticketBoxBarber : styles.ticketBoxBeauty,
              ]}
            >
              <View style={styles.ticketHeader}>
                <Text style={[styles.ticketRef, { color: accentColor }]}>
                  REF: #{appointment.id.toUpperCase()}
                </Text>
                <Text style={[styles.ticketShop, isBarber ? styles.ticketShopBarber : styles.ticketShopBeauty]}>
                  {shopName}
                </Text>
              </View>

              <View style={[styles.divider, isBarber ? styles.dividerBarber : styles.dividerBeauty]} />

              <View style={styles.ticketRow}>
                <Text style={styles.label}>Cliente:</Text>
                <Text style={[styles.value, isBarber ? styles.valueBarber : styles.valueBeauty]}>
                  {appointment.clientName} ({appointment.clientPhone})
                </Text>
              </View>

              <View style={styles.ticketRow}>
                <Text style={styles.label}>Serviço:</Text>
                <Text style={[styles.value, isBarber ? styles.valueBarber : styles.valueBeauty]}>
                  {appointment.serviceName} - {appointment.servicePrice} €
                </Text>
              </View>

              {appointment.experienceSelection && (
                <View style={[styles.ticketRow, { alignItems: 'flex-start' }]}>
                  <Text style={[styles.label, { color: accentColor }]}>🍽️ Experiência:</Text>
                  <View style={{ flex: 1, alignItems: 'flex-end' }}>
                    <Text style={[styles.value, isBarber ? styles.valueBarber : styles.valueBeauty, { color: accentColor, fontWeight: '800', textAlign: 'right' }]}>
                      {appointment.experienceSelection.restaurantName}
                    </Text>
                    <Text style={[styles.valueSmall, isBarber ? styles.valueSmallBarber : styles.valueSmallBeauty, { textAlign: 'right', marginTop: 2 }]}>
                      Menu: {appointment.experienceSelection.menuName}
                    </Text>
                  </View>
                </View>
              )}

              <View style={styles.ticketRow}>
                <Text style={styles.label}>Profissional:</Text>
                <Text style={[styles.value, isBarber ? styles.valueBarber : styles.valueBeauty]}>
                  {appointment.staffName}
                </Text>
              </View>

              <View style={styles.ticketRow}>
                <Text style={styles.label}>Localização:</Text>
                <Text style={[styles.valueSmall, isBarber ? styles.valueSmallBarber : styles.valueSmallBeauty]}>
                  {shopAddress}
                </Text>
              </View>

              <View style={styles.ticketRow}>
                <Text style={styles.label}>Pagamento:</Text>
                <Text style={[styles.valueSmall, isBarber ? styles.valueSmallBarber : styles.valueSmallBeauty]}>
                  {chosenDepositPercent === 100
                    ? `Obrigatório 100% (${depositCalc.amountNow.toFixed(2)} €) — Signature`
                    : `Obrigatório 50% (${depositCalc.amountNow.toFixed(2)} €) no agendamento`}
                </Text>
              </View>

              <View style={styles.ticketRow}>
                <Text style={styles.label}>Cancelamento:</Text>
                <Text style={[styles.valueSmall, isBarber ? styles.valueSmallBarber : styles.valueSmallBeauty]}>
                  Até 24h antes c/ reembolso (após prazo, não reembolsado)
                </Text>
              </View>
            </View>

            {/* ESTADO DO PRÉ-PAGAMENTO STRIPE EM TEMPO REAL (FIRESTORE) */}
            {showStripeCard && liveAppointment.servicePrice > 0 && (
              <View
                style={[
                  styles.reminderCard,
                  {
                    backgroundColor: isStripePaid
                      ? isBarber
                        ? '#10261D'
                        : '#ECFDF5'
                      : stripeStatus === 'refunded'
                      ? isBarber
                        ? '#231D2B'
                        : '#F3E8FF'
                      : isBarber
                      ? '#251E12'
                      : '#FFFBEB',
                    borderColor: isStripePaid
                      ? '#10B981'
                      : stripeStatus === 'refunded'
                      ? '#A855F7'
                      : '#F59E0B',
                    borderWidth: 1.5,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.reminderCardTitle,
                    {
                      color: isStripePaid
                        ? '#10B981'
                        : stripeStatus === 'refunded'
                        ? '#A855F7'
                        : '#F59E0B',
                    },
                  ]}
                >
                  {stripeStatus === 'paid'
                    ? `✅ PAGO 100% (${(amountPaidOnline || liveAppointment.servicePrice).toFixed(2)} €)`
                    : stripeStatus === 'deposit_paid'
                    ? `✅ SINAL 50% PAGO (${amountPaidOnline.toFixed(2)} €)`
                    : stripeStatus === 'refunded'
                    ? '↺ REEMBOLSADO'
                    : '⏳ A AGUARDAR PAGAMENTO ONLINE'}
                </Text>

                <Text
                  style={[
                    styles.reminderCardSub,
                    isBarber ? styles.reminderCardSubBarber : styles.reminderCardSubBeauty,
                    { lineHeight: 16, marginTop: 4 },
                  ]}
                >
                  {stripeStatus === 'paid'
                    ? 'O valor total foi liquidado online com sucesso. Não tem nada a pagar no salão.'
                    : stripeStatus === 'deposit_paid'
                    ? `Sinal confirmado via Ifthenpay! Restante a pagar presencialmente no salão: ${remainingAfterOnline.toFixed(2)} €.`
                    : stripeStatus === 'refunded'
                    ? 'O valor pago online foi reembolsado para o seu método de pagamento original.'
                    : `Pagamento obrigatório: ${chosenDepositPercent}% (${depositCalc.amountNow.toFixed(2)} €)${
                        chosenDepositPercent === 50
                          ? ` • Restantes ${depositCalc.remainingAtSalon.toFixed(2)} € no salão.`
                          : ' • Total online (Signature).'
                      } O estado avança automaticamente assim que concluir o pagamento.`}
                </Text>

                {stripeError ? (
                  <Text style={{ color: '#EF4444', fontSize: 11, fontWeight: '700', marginTop: 6 }}>
                    {stripeError}
                  </Text>
                ) : null}

                {isStripePending && ifthenpayReady && (
                  <>
                    <View
                      style={{
                        backgroundColor: 'rgba(245, 158, 11, 0.15)',
                        borderColor: '#F59E0B',
                        borderWidth: 1,
                        borderRadius: 10,
                        paddingVertical: 8,
                        paddingHorizontal: 10,
                        marginTop: 10,
                      }}
                    >
                      <Text style={{ color: isBarber ? '#FDE68A' : '#92400E', fontSize: 12, fontWeight: '800', textAlign: 'center' }}>
                        ⏳ Tem {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:{String(secondsLeft % 60).padStart(2, '0')} para concluir o pagamento. Após 10 minutos a reserva é cancelada automaticamente.
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={{
                        marginTop: 10,
                        backgroundColor: '#D3001C',
                        paddingVertical: 11,
                        paddingHorizontal: 14,
                        borderRadius: 10,
                        alignItems: 'center',
                      }}
                      onPress={handlePayWithMbWay}
                      disabled={mbWayLoading || mbWaySent}
                      activeOpacity={0.85}
                    >
                      {mbWayLoading ? (
                        <ActivityIndicator color="#FFFFFF" size="small" />
                      ) : (
                        <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' }}>
                          📱 {mbWaySent ? 'Pedido enviado' : 'Pagar por MB WAY'} ({depositCalc.amountNow.toFixed(2)} €)
                        </Text>
                      )}
                    </TouchableOpacity>
                    {mbWaySent && (
                      <Text style={{ color: '#10B981', fontSize: 11, fontWeight: '700', marginTop: 6, textAlign: 'center' }}>
                        Aprove o pagamento na app MB WAY do número {liveAppointment.clientPhone}. O estado atualiza sozinho.
                      </Text>
                    )}

                    <TouchableOpacity
                      style={{
                        marginTop: 8,
                        backgroundColor: '#1D4ED8',
                        paddingVertical: 11,
                        paddingHorizontal: 14,
                        borderRadius: 10,
                        alignItems: 'center',
                      }}
                      onPress={handlePayWithIfthenpayCard}
                      disabled={ccardLoading || mbWayLoading}
                      activeOpacity={0.85}
                    >
                      {ccardLoading ? (
                        <ActivityIndicator color="#FFFFFF" size="small" />
                      ) : (
                        <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' }}>
                          💳 Pagar com Cartão ({depositCalc.amountNow.toFixed(2)} €)
                        </Text>
                      )}
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}

            {/* CONCIERGE VIP PAYMENT CARD FOR EXPERIENCES (NIB/IBAN OU ENTIDADE & REFERÊNCIA) */}
            {liveAppointment.experienceSelection && !isStripePaid && (
              <View
                style={[
                  styles.reminderCard,
                  {
                    backgroundColor: isClientMarkedPaid
                      ? (isBarber ? '#12241B' : '#ECFDF5')
                      : (isBarber ? '#221E14' : '#FFF9EB'),
                    borderColor: isClientMarkedPaid ? '#10B981' : accentColor,
                    borderWidth: 1.5,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.reminderCardTitle,
                    { color: isClientMarkedPaid ? '#10B981' : accentColor },
                  ]}
                >
                  {isClientMarkedPaid
                    ? '✅ PAGAMENTO INDICADO PELO CLIENTE'
                    : '💳 PRÉ-PAGAMENTO (MÍN. 50% NO AGENDAMENTO • ATÉ 24H ANTES)'}
                </Text>

                {isClientMarkedPaid ? (
                  <Text
                    style={[
                      styles.reminderCardSub,
                      isBarber ? styles.reminderCardSubBarber : styles.reminderCardSubBeauty,
                      { lineHeight: 16, marginTop: 4 },
                    ]}
                  >
                    O gestor já recebeu a notificação em tempo real da sua marcação e indicação de pagamento para o restaurante{' '}
                    <Text style={{ fontWeight: '800', color: '#10B981' }}>
                      {liveAppointment.experienceSelection.restaurantName}
                    </Text>
                    . Se desejar, pode também enviar o comprovativo por WhatsApp abaixo.
                  </Text>
                ) : (
                  <Text
                    style={[
                      styles.reminderCardSub,
                      isBarber ? styles.reminderCardSubBarber : styles.reminderCardSubBeauty,
                      { lineHeight: 16, marginTop: 4 },
                    ]}
                  >
                    A marcação fica <Text style={{ fontWeight: '900', color: '#F59E0B' }}>pendente</Text> até efetuar o pagamento de{' '}
                    <Text style={{ fontWeight: '900', color: accentColor }}>
                      {liveAppointment.servicePrice.toFixed(2)} €
                    </Text>{' '}
                    e clicar em <Text style={{ fontWeight: '800' }}>&quot;Já Efetuei o Pagamento&quot;</Text> para o gestor receber a confirmação:
                  </Text>
                )}

                {/* Titular */}
                <Text
                  style={{
                    fontSize: 10.5,
                    fontWeight: '700',
                    color: isBarber ? '#A1A1AA' : '#6B7280',
                    marginTop: 8,
                  }}
                >
                  Titular: <Text style={{ color: isBarber ? '#FFF' : '#111827', fontWeight: '800' }}>{paymentHolder}</Text>
                </Text>

                {/* IBAN Row */}
                {ibanNumber ? (
                  <View
                    style={{
                      marginTop: 8,
                      padding: 10,
                      borderRadius: 10,
                      backgroundColor: isBarber ? '#16161C' : '#FFFFFF',
                      borderWidth: 1,
                      borderColor: isBarber ? '#353545' : '#E6D5AC',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: accentColor }}>
                        🏦 IBAN (TRANSFERÊNCIA BANCÁRIA)
                      </Text>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '900',
                          color: isBarber ? '#FFFFFF' : '#111827',
                          marginTop: 2,
                        }}
                      >
                        {ibanNumber}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={{
                        backgroundColor: copiedPaymentField === 'iban' ? '#10B981' : accentColor,
                        paddingHorizontal: 10,
                        paddingVertical: 7,
                        borderRadius: 8,
                      }}
                      onPress={() => handleCopyText(ibanNumber, 'iban')}
                      activeOpacity={0.8}
                    >
                      <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#0D0D11' }}>
                        {copiedPaymentField === 'iban' ? '✓ Copiado!' : '📋 Copiar IBAN'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {/* NIB Row */}
                {nibNumber ? (
                  <View
                    style={{
                      marginTop: 8,
                      padding: 10,
                      borderRadius: 10,
                      backgroundColor: isBarber ? '#16161C' : '#FFFFFF',
                      borderWidth: 1,
                      borderColor: isBarber ? '#353545' : '#E6D5AC',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: accentColor }}>
                        🔢 NIB
                      </Text>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '900',
                          color: isBarber ? '#FFFFFF' : '#111827',
                          marginTop: 2,
                        }}
                      >
                        {nibNumber}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={{
                        backgroundColor: copiedPaymentField === 'nib' ? '#10B981' : accentColor,
                        paddingHorizontal: 10,
                        paddingVertical: 7,
                        borderRadius: 8,
                      }}
                      onPress={() => handleCopyText(nibNumber, 'nib')}
                      activeOpacity={0.8}
                    >
                      <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#0D0D11' }}>
                        {copiedPaymentField === 'nib' ? '✓ Copiado!' : '📋 Copiar NIB'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {/* Entidade & Referência Multibanco */}
                {hasMultibanco ? (
                  <View
                    style={{
                      marginTop: 8,
                      padding: 10,
                      borderRadius: 10,
                      backgroundColor: isBarber ? '#16161C' : '#FFFFFF',
                      borderWidth: 1,
                      borderColor: isBarber ? '#353545' : '#E6D5AC',
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: accentColor, marginBottom: 6 }}>
                      🏧 MULTIBANCO (ENTIDADE E REFERÊNCIA)
                    </Text>

                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                      <View>
                        <Text style={{ fontSize: 10, color: isBarber ? '#A1A1AA' : '#6B7280' }}>Entidade</Text>
                        <Text style={{ fontSize: 14, fontWeight: '900', color: isBarber ? '#FFF' : '#111827' }}>
                          {multibancoEntity}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={{
                          backgroundColor: copiedPaymentField === 'entity' ? '#10B981' : accentColor,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 7,
                        }}
                        onPress={() => handleCopyText(multibancoEntity, 'entity')}
                        activeOpacity={0.8}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '900', color: '#0D0D11' }}>
                          {copiedPaymentField === 'entity' ? '✓ Copiado!' : '📋 Copiar Entidade'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View>
                        <Text style={{ fontSize: 10, color: isBarber ? '#A1A1AA' : '#6B7280' }}>Referência</Text>
                        <Text style={{ fontSize: 14, fontWeight: '900', color: isBarber ? '#FFF' : '#111827' }}>
                          {multibancoReference}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={{
                          backgroundColor: copiedPaymentField === 'ref' ? '#10B981' : accentColor,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 7,
                        }}
                        onPress={() => handleCopyText(multibancoReference, 'ref')}
                        activeOpacity={0.8}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '900', color: '#0D0D11' }}>
                          {copiedPaymentField === 'ref' ? '✓ Copiado!' : '📋 Copiar Referência'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}

                {!hasBankTransfer && !hasMultibanco ? (
                  <View
                    style={{
                      marginTop: 8,
                      padding: 10,
                      borderRadius: 10,
                      backgroundColor: isBarber ? '#16161C' : '#FFFFFF',
                      borderWidth: 1,
                      borderColor: isBarber ? '#353545' : '#E6D5AC',
                    }}
                  >
                    <Text style={{ fontSize: 11, color: isBarber ? '#D4D4D8' : '#374151', lineHeight: 16 }}>
                      Solicite o NIB/IBAN ou Entidade &amp; Referência diretamente no botão WhatsApp abaixo e depois clique em <Text style={{ fontWeight: '800' }}>&quot;Já Efetuei o Pagamento&quot;</Text>.
                    </Text>
                  </View>
                ) : null}

                {/* Botão Principal do Cliente: Indicar como Pago */}
                {!isClientMarkedPaid && (
                  <TouchableOpacity
                    style={{
                      marginTop: 12,
                      backgroundColor: '#10B981',
                      paddingVertical: 12,
                      paddingHorizontal: 12,
                      borderRadius: 10,
                      alignItems: 'center',
                    }}
                    onPress={handleClientMarkAsPaid}
                    disabled={markingPaidLoading}
                    activeOpacity={0.85}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' }}>
                      {markingPaidLoading
                        ? 'A enviar confirmação ao gestor...'
                        : '✅ Já Efetuei o Pagamento (Confirmar ao Gestor)'}
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={{
                    marginTop: 8,
                    backgroundColor: '#25D366',
                    paddingVertical: 9,
                    paddingHorizontal: 12,
                    borderRadius: 10,
                    alignItems: 'center',
                  }}
                  onPress={handleSendExperienceProofWhatsApp}
                  activeOpacity={0.85}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' }}>
                    💬 Enviar Comprovativo por WhatsApp
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* REMINDER & NOTIFICATION BOX */}
            <View
              style={[
                styles.reminderCard,
                isBarber ? styles.reminderCardBarber : styles.reminderCardBeauty,
              ]}
            >
              <View style={styles.reminderCardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.reminderCardTitle, { color: accentColor }]}>
                    LEMBRETE DA MARCAÇÃO
                  </Text>
                  <Text style={[styles.reminderCardSub, isBarber ? styles.reminderCardSubBarber : styles.reminderCardSubBeauty]}>
                    {validLeadOptions.length === 0 ? (
                      <>
                        A sua marcação é <Text style={{ fontWeight: '800' }}>{timeUntilText}</Text> — já está quase na hora!
                      </>
                    ) : reminderActive && isSelectedLeadValid ? (
                      <>
                        Notificação automática às <Text style={{ fontWeight: '800' }}>{reminderTimeStr}</Text> do dia {reminderDateStr} ({activeLeadLabel} antes).
                      </>
                    ) : (
                      <>Escolha com quanto tempo de antecedência quer ser avisado:</>
                    )}
                  </Text>
                </View>
              </View>

              {/* Seletor de antecedência configurável */}
              {validLeadOptions.length > 0 && (
                <View style={styles.leadOptionsRow}>
                  {REMINDER_LEAD_OPTIONS.map(opt => {
                    const isAvailable =
                      getReminderDateTime(liveAppointment.date, liveAppointment.timeSlot, opt.minutes).getTime() >
                      now.getTime();
                    const isSelected = reminderActive && reminderMinutes === opt.minutes && isAvailable;
                    return (
                      <TouchableOpacity
                        key={opt.minutes}
                        style={[
                          styles.leadChip,
                          isBarber ? styles.leadChipBarber : styles.leadChipBeauty,
                          isSelected && {
                            backgroundColor: accentColor,
                            borderColor: accentColor,
                          },
                          !isAvailable && styles.leadChipDisabled,
                        ]}
                        onPress={() => isAvailable && handleSelectReminderMinutes(opt.minutes)}
                        disabled={!isAvailable}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.leadChipText,
                            isBarber ? styles.leadChipTextBarber : styles.leadChipTextBeauty,
                            isSelected && { color: '#0D0D11', fontWeight: '900' },
                            !isAvailable && { opacity: 0.4 },
                          ]}
                        >
                          {opt.shortLabel}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* Toggle reminder button */}
              {validLeadOptions.length > 0 && (
                <TouchableOpacity
                  style={[
                    styles.reminderToggleBtn,
                    reminderActive && isSelectedLeadValid
                      ? (isBarber ? styles.reminderToggleBtnActiveBarber : styles.reminderToggleBtnActiveBeauty)
                      : styles.reminderToggleBtnInactive,
                  ]}
                  onPress={handleToggleReminder}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.reminderToggleBtnText,
                      reminderActive && isSelectedLeadValid
                        ? { color: '#0D0D11' }
                        : { color: isBarber ? '#9CA3AF' : '#6B7280' },
                    ]}
                  >
                    {reminderActive && isSelectedLeadValid
                      ? `Notificação Ativada (${activeLeadLabel} antes • ${reminderTimeStr})`
                      : 'Ativar Notificação de Lembrete'}
                  </Text>
                </TouchableOpacity>
              )}

              {/* Add to Calendar / Reminders button */}
              <View style={styles.calendarActionWrapper}>
                <TouchableOpacity
                  style={[
                    styles.calendarBtn,
                    isBarber ? styles.calendarBtnBarber : styles.calendarBtnBeauty,
                  ]}
                  onPress={() => setShowCalendarMenu(prev => !prev)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.calendarBtnText, { color: isBarber ? '#F8FAFC' : '#1F2937' }]}>
                    Adicionar aos Lembretes / Calendário {showCalendarMenu ? '▲' : '▼'}
                  </Text>
                </TouchableOpacity>

                {showCalendarMenu && (
                  <View
                    style={[
                      styles.calendarDropdown,
                      isBarber ? styles.calendarDropdownBarber : styles.calendarDropdownBeauty,
                    ]}
                  >
                    <TouchableOpacity
                      style={styles.dropdownOption}
                      onPress={handleAddDeviceCalendar}
                    >
                      <Text style={[styles.dropdownOptionText, isBarber ? styles.dropdownTextBarber : styles.dropdownTextBeauty]}>
                        Calendário do Telemóvel (Apple / Android / .ics)
                      </Text>
                      <Text style={styles.dropdownOptionHint}>
                        Inclui alarme programado {activeLeadLabel} antes
                      </Text>
                    </TouchableOpacity>

                    <View style={[styles.dropdownDivider, isBarber ? styles.dividerBarber : styles.dividerBeauty]} />

                    <TouchableOpacity
                      style={styles.dropdownOption}
                      onPress={handleOpenGoogleCalendar}
                    >
                      <Text style={[styles.dropdownOptionText, isBarber ? styles.dropdownTextBarber : styles.dropdownTextBeauty]}>
                        Google Calendar
                      </Text>
                      <Text style={styles.dropdownOptionHint}>
                        Abre diretamente no Google Agenda
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {feedbackMsg && (
                <View style={styles.feedbackBox}>
                  <Text style={styles.feedbackText}>{feedbackMsg}</Text>
                </View>
              )}
            </View>

            {/* WhatsApp Contact */}
            <TouchableOpacity style={styles.whatsappBtn} onPress={handleOpenWhatsApp} activeOpacity={0.85}>
              <Text style={styles.whatsappBtnText}>Contactar Salão via WhatsApp</Text>
            </TouchableOpacity>

            {/* Done / Cancel Unpaid Button */}
            {isStripePending && ifthenpayReady ? (
              <TouchableOpacity
                style={[styles.doneBtn, { backgroundColor: '#DC2626' }]}
                onPress={handleCancelUnpaidAndClose}
                activeOpacity={0.85}
              >
                <Text style={[styles.doneBtnText, { color: '#FFFFFF' }]}>
                  ❌ Cancelar Reserva &amp; Voltar
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[
                  styles.doneBtn,
                  { backgroundColor: accentColor },
                ]}
                onPress={onClose}
                activeOpacity={0.85}
              >
                <Text style={styles.doneBtnText}>✓ Concluído</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    borderRadius: 24,
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  cardBarber: {
    backgroundColor: '#18181E',
    borderColor: '#D4AF37',
  },
  cardBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E6D5AC',
  },
  scrollView: {
    width: '100%',
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollInner: {
    alignItems: 'center',
    padding: 20,
    paddingBottom: 24,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  checkIcon: {
    color: '#FFF',
    fontSize: 30,
    fontWeight: '900',
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    marginBottom: 4,
    textAlign: 'center',
  },
  titleBarber: {
    color: '#FFFFFF',
  },
  titleBeauty: {
    color: '#1F2937',
  },
  subTitle: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 18,
    paddingHorizontal: 10,
  },
  subTitleBarber: {
    color: '#A1A1AA',
  },
  subTitleBeauty: {
    color: '#6B7280',
  },
  boldText: {
    fontWeight: '800',
  },
  ticketBox: {
    borderRadius: 14,
    padding: 14,
    width: '100%',
    marginBottom: 14,
  },
  ticketBoxBarber: {
    backgroundColor: '#27272F',
  },
  ticketBoxBeauty: {
    backgroundColor: '#FFFDF5',
    borderWidth: 1,
    borderColor: '#F3E8C8',
  },
  ticketHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ticketRef: {
    fontSize: 11,
    fontWeight: '800',
  },
  ticketShop: {
    fontSize: 12,
    fontWeight: '700',
  },
  ticketShopBarber: {
    color: '#E5E7EB',
  },
  ticketShopBeauty: {
    color: '#374151',
  },
  divider: {
    height: 1,
    marginVertical: 8,
  },
  dividerBarber: {
    backgroundColor: '#3F3F4A',
  },
  dividerBeauty: {
    backgroundColor: '#E5E7EB',
  },
  ticketRow: {
    marginBottom: 6,
  },
  label: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '600',
  },
  value: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 1,
  },
  valueBarber: {
    color: '#F9FAFB',
  },
  valueBeauty: {
    color: '#111827',
  },
  valueSmall: {
    fontSize: 12,
    marginTop: 1,
  },
  valueSmallBarber: {
    color: '#D1D5DB',
  },
  valueSmallBeauty: {
    color: '#4B5563',
  },

  /* Reminder Card */
  reminderCard: {
    width: '100%',
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
  },
  reminderCardBarber: {
    backgroundColor: '#202029',
    borderColor: '#3D3418',
  },
  reminderCardBeauty: {
    backgroundColor: '#FFF8F0',
    borderColor: '#F3D299',
  },
  reminderCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  reminderCardIcon: {
    fontSize: 22,
    marginRight: 10,
  },
  reminderCardTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  reminderCardSub: {
    fontSize: 11,
    marginTop: 2,
  },
  reminderCardSubBarber: {
    color: '#CBD5E1',
  },
  reminderCardSubBeauty: {
    color: '#4B5563',
  },
  leadOptionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  leadChip: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  leadChipBarber: {
    backgroundColor: '#16161C',
    borderColor: '#3F3F4A',
  },
  leadChipBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5D5B5',
  },
  leadChipDisabled: {
    opacity: 0.45,
  },
  leadChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  leadChipTextBarber: {
    color: '#E5E7EB',
  },
  leadChipTextBeauty: {
    color: '#374151',
  },
  reminderToggleBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 8,
  },
  reminderToggleBtnActiveBarber: {
    backgroundColor: '#D4AF37',
  },
  reminderToggleBtnActiveBeauty: {
    backgroundColor: '#E6C065',
  },
  reminderToggleBtnInactive: {
    backgroundColor: '#374151',
  },
  reminderToggleBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },

  /* Calendar Actions */
  calendarActionWrapper: {
    width: '100%',
  },
  calendarBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  calendarBtnBarber: {
    backgroundColor: '#272733',
    borderColor: '#D4AF37',
  },
  calendarBtnBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D4AF37',
  },
  calendarBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  calendarDropdown: {
    marginTop: 6,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
  },
  calendarDropdownBarber: {
    backgroundColor: '#1E1E28',
    borderColor: '#3F3F4A',
  },
  calendarDropdownBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5E7EB',
  },
  dropdownOption: {
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  dropdownOptionText: {
    fontSize: 12,
    fontWeight: '800',
  },
  dropdownTextBarber: {
    color: '#F4F4F5',
  },
  dropdownTextBeauty: {
    color: '#1F2937',
  },
  dropdownOptionHint: {
    fontSize: 10,
    color: '#9CA3AF',
    marginTop: 2,
  },
  dropdownDivider: {
    height: 1,
    marginVertical: 4,
  },

  feedbackBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderColor: '#10B981',
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginTop: 8,
    alignItems: 'center',
  },
  feedbackText: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },

  whatsappBtn: {
    backgroundColor: '#25D366',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
    marginBottom: 10,
  },
  whatsappBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  doneBtn: {
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
  },
  doneBtnText: {
    color: '#0D0D11',
    fontSize: 14,
    fontWeight: '900',
  },
});
