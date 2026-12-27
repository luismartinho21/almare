import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { Appointment } from '../types';
import { useApp } from '../context/AppContext';
import { TimeSlotPicker } from './TimeSlotPicker';
import {
  lookupClientAppointment,
  rescheduleClientAppointment,
  evaluateLocalClientEligibility,
  ClientLookupResult,
} from '../services/rescheduleService';
import { requestIfthenpayRefund } from '../services/ifthenpayService';
import {
  formatDatePT,
  formatWhatsAppPhone,
  cancelScheduledReminder,
  scheduleTwoHourReminder,
  getAppointmentDateTime,
} from '../utils/reminderHelper';
import { getTodayDateString } from '../utils/scheduleHelper';

interface ClientRescheduleModalProps {
  visible: boolean;
  onClose: () => void;
  mode?: 'reschedule' | 'cancel';
}

export const ClientRescheduleModal: React.FC<ClientRescheduleModalProps> = ({
  visible,
  onClose,
  mode = 'reschedule',
}) => {
  const isCancelMode = mode === 'cancel';
  const {
    appointments,
    clientOwnBookings,
    recordClientOwnBooking,
    staff,
    services,
    config,
  } = useApp();

  const [refInput, setRefInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [loadingSave, setLoadingSave] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [lookupResult, setLookupResult] = useState<ClientLookupResult | null>(null);
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString());
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<string>('');
  const [successAppointment, setSuccessAppointment] = useState<Appointment | null>(null);
  const [cancelSuccessMsg, setCancelSuccessMsg] = useState<string | null>(null);
  const [reminderInfo, setReminderInfo] = useState<string | null>(null);

  const [openedAt] = useState(() => Date.now());

  // Marcações futuras guardadas neste telemóvel
  const futureLocalBookings = useMemo(() => {
    return clientOwnBookings
      .filter(b => {
        if (!b || b.status !== 'confirmed' || b.isExperiencePartnerSlot) return false;
        const appTime = getAppointmentDateTime(b.date, b.timeSlot).getTime();
        return appTime > openedAt;
      })
      .sort((a, b) => (a.date + a.timeSlot).localeCompare(b.date + b.timeSlot));
  }, [clientOwnBookings, openedAt]);

  const handleClose = () => {
    if (loadingLookup || loadingSave) return;
    setErrorMsg(null);
    setLookupResult(null);
    setSuccessAppointment(null);
    setReminderInfo(null);
    setSelectedTimeSlot('');
    onClose();
  };

  const openAppointmentForReschedule = (res: ClientLookupResult) => {
    if (!res.ok || !res.appointment) {
      setErrorMsg(res.error || 'Marcação não encontrada.');
      setLookupResult(null);
      return;
    }
    setLookupResult(res);
    setRefInput(res.appointment.id);
    setPhoneInput(res.appointment.clientPhone);
    setSelectedServiceId(res.appointment.serviceId);
    setSelectedStaffId(res.appointment.staffId);
    setSelectedDate(res.appointment.date);
    setSelectedTimeSlot('');
  };

  const handleOpenLocalBooking = (booking: Appointment) => {
    setErrorMsg(null);
    setSuccessAppointment(null);
    const res = evaluateLocalClientEligibility(booking);
    openAppointmentForReschedule(res);
  };

  const runLookup = async (appointmentId: string, clientPhone: string) => {
    setErrorMsg(null);
    setSuccessAppointment(null);
    setLoadingLookup(true);
    try {
      const res = await lookupClientAppointment(
        appointmentId,
        clientPhone,
        config.paymentApiBaseUrl,
        clientOwnBookings
      );
      openAppointmentForReschedule(res);
    } finally {
      setLoadingLookup(false);
    }
  };

  const handleManualLookup = () => {
    if (!refInput.trim() || !phoneInput.trim()) {
      setErrorMsg('Preencha a referência da marcação e o número de telemóvel.');
      return;
    }
    runLookup(refInput, phoneInput);
  };

  const activeApp = lookupResult?.appointment || null;
  const isBarber = activeApp ? activeApp.branch === 'barber' : true;
  const accentColor = isBarber ? '#D4AF37' : '#B8860B';

  const branchStaff = useMemo(() => {
    if (!activeApp) return [];
    return staff.filter(s => s.branch === activeApp.branch && s.status !== 'inactive');
  }, [staff, activeApp]);

  const branchServices = useMemo(() => {
    if (!activeApp) return [];
    return services.filter(s => s.branch === activeApp.branch && s.category !== 'Extras');
  }, [services, activeApp]);

  const oppositeBranchStaff = useMemo(() => {
    if (!activeApp) return [];
    const opp = activeApp.branch === 'barber' ? 'beauty' : 'barber';
    return staff.filter(s => s.branch === opp);
  }, [staff, activeApp]);

  const staffMember = useMemo(() => {
    if (!activeApp) return null;
    const targetStaffId = selectedStaffId || activeApp.staffId;
    return staff.find(s => s.id === targetStaffId) || null;
  }, [staff, activeApp, selectedStaffId]);

  const selectedServiceObj = useMemo(() => {
    if (!activeApp) return null;
    if (selectedServiceId && selectedServiceId !== activeApp.serviceId) {
      return branchServices.find(s => s.id === selectedServiceId) || null;
    }
    return branchServices.find(s => s.id === activeApp.serviceId) || null;
  }, [activeApp, selectedServiceId, branchServices]);

  const effectiveDuration = selectedServiceObj
    ? selectedServiceObj.durationMinutes
    : activeApp?.serviceDuration || 30;
  const effectivePrice = selectedServiceObj
    ? selectedServiceObj.price
    : activeApp?.servicePrice || 0;
  const effectiveServiceName = selectedServiceObj
    ? selectedServiceObj.name
    : activeApp?.serviceName || '';

  const matchedServices = useMemo(() => {
    if (!activeApp) return [];
    if (selectedServiceObj) return [selectedServiceObj];
    if (activeApp.servicesList && activeApp.servicesList.length > 0) {
      return activeApp.servicesList;
    }
    return [];
  }, [activeApp, selectedServiceObj]);

  // Exclui a própria marcação (e parceira) dos slots ocupados para não se auto-bloquear
  const filteredAppointments = useMemo(() => {
    if (!activeApp) return appointments;
    return appointments.filter(
      a => a.id !== activeApp.id && (!activeApp.linkedAppointmentId || a.id !== activeApp.linkedAppointmentId)
    );
  }, [appointments, activeApp]);

  const requiresPartnerAvailability = Boolean(
    activeApp?.linkedAppointmentId || activeApp?.experienceSelection
  );

  const openSalonWhatsApp = (app: Appointment) => {
    const salonPhone = app.branch === 'barber' ? config.barberPhone : config.beautyPhone;
    const salonName = app.branch === 'barber' ? config.barberShopName : config.beautyShopName;
    const digits = formatWhatsAppPhone(salonPhone);
    const text = encodeURIComponent(
      `Olá ${salonName}! Gostaria de pedir ajuda para remarcar a minha marcação (Ref: ${app.id}) de ${formatDatePT(app.date)} às ${app.timeSlot} (${app.serviceName}). Obrigado!`
    );
    Linking.openURL(`https://wa.me/${digits}?text=${text}`);
  };

  const handleCancelAndRefundClient = async () => {
    if (!activeApp) return;
    setErrorMsg(null);
    setLoadingSave(true);
    try {
      const res = await requestIfthenpayRefund(
        {
          appointmentId: activeApp.id,
          clientPhone: activeApp.clientPhone,
        },
        config.ifthenpayApiBaseUrl
      );
      if (!res.ok) {
        setErrorMsg(res.error || 'Não foi possível cancelar/reembolsar automaticamente.');
        return;
      }
      await cancelScheduledReminder(activeApp.id);
      await recordClientOwnBooking({
        ...activeApp,
        status: 'cancelled',
        ...(res.refunded ? { paymentStatus: 'refunded' } : {}),
      });
      setCancelSuccessMsg(
        res.refunded
          ? `Marcação cancelada e reembolso automático de ${res.amountRefunded.toFixed(2)} € enviado para o mesmo método de pagamento!`
          : 'Marcação cancelada com sucesso e vaga libertada na agenda.'
      );
      setLookupResult(null);
    } finally {
      setLoadingSave(false);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!activeApp || !selectedDate || !selectedTimeSlot) {
      setErrorMsg('Por favor, selecione uma nova data e hora livre.');
      return;
    }
    const nextStaffId = selectedStaffId || activeApp.staffId;
    const nextStaffName = staffMember?.name || activeApp.staffName;
    const nextServiceId = selectedServiceObj?.id || activeApp.serviceId;
    const isUnchanged =
      selectedDate === activeApp.date &&
      selectedTimeSlot === activeApp.timeSlot &&
      nextStaffId === activeApp.staffId &&
      nextServiceId === activeApp.serviceId;

    if (isUnchanged) {
      setErrorMsg('Altere a data, hora, profissional ou serviço antes de confirmar.');
      return;
    }

    setErrorMsg(null);
    setLoadingSave(true);
    try {
      const res = await rescheduleClientAppointment(
        {
          appointment: activeApp,
          newDate: selectedDate,
          newTimeSlot: selectedTimeSlot,
          newStaffId: nextStaffId,
          newStaffName: nextStaffName,
          newServiceId: nextServiceId,
          newServiceName: effectiveServiceName,
          newServicePrice: effectivePrice,
          newServiceDuration: effectiveDuration,
        },
        config.paymentApiBaseUrl
      );

      if (!res.ok || !res.appointment) {
        setErrorMsg(res.error || 'Não foi possível concluir a remarcação.');
        return;
      }

      const updatedApp = res.appointment;
      await recordClientOwnBooking(updatedApp);

      // Reagendar lembrete local/nativo automaticamente
      await cancelScheduledReminder(updatedApp.id);
      const shopName =
        updatedApp.branch === 'barber' ? config.barberShopName : config.beautyShopName;
      const remRes = await scheduleTwoHourReminder(updatedApp, shopName).catch(() => null);
      if (remRes?.message) {
        setReminderInfo(remRes.message);
      }

      setSuccessAppointment(updatedApp);
      setLookupResult(null);
    } finally {
      setLoadingSave(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

        <View style={[styles.card, !isBarber && activeApp ? styles.cardBeauty : styles.cardDark]}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, !isBarber && activeApp && { color: '#111827' }]}>
                {isCancelMode ? '❌ Cancelar Marcação' : '📅 Remarcar Marcação'}
              </Text>
              <Text style={[styles.subtitle, !isBarber && activeApp && { color: '#6B7280' }]}>
                {isCancelMode
                  ? 'Consulte a sua marcação (reembolso até 24h antes)'
                  : 'Altere a data ou hora com ≥ 24h de antecedência'}
              </Text>
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.closeIconBtn} disabled={loadingSave}>
              <Text style={styles.closeIconText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={{ flex: 1, minHeight: 0 }}
            nestedScrollEnabled
            showsVerticalScrollIndicator={true}
            contentContainerStyle={styles.scrollContent}
          >
            {/* ESTADO 3B: CANCELAMENTO & REEMBOLSO CONCLUÍDO */}
            {cancelSuccessMsg ? (
              <View style={styles.successBox}>
                <Text style={styles.successIcon}>✅</Text>
                <Text style={styles.successTitle}>Marcação Cancelada</Text>
                <Text style={styles.successDetails}>{cancelSuccessMsg}</Text>
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#D4AF37', marginTop: 16 }]}
                  onPress={() => {
                    setCancelSuccessMsg(null);
                    handleClose();
                  }}
                >
                  <Text style={[styles.primaryBtnText, { color: '#111827' }]}>Concluir</Text>
                </TouchableOpacity>
              </View>
            ) : successAppointment ? (
              <View style={styles.successBox}>
                <Text style={styles.successIcon}>✅</Text>
                <Text style={styles.successTitle}>Marcação Remarcada!</Text>
                <Text style={styles.successDetails}>
                  {successAppointment.serviceName} com {successAppointment.staffName}
                </Text>
                <View style={styles.newSlotPill}>
                  <Text style={styles.newSlotText}>
                    📅 {formatDatePT(successAppointment.date)} às {successAppointment.timeSlot}
                  </Text>
                </View>
                {(successAppointment.paymentStatus === 'deposit_paid' ||
                  successAppointment.paymentStatus === 'paid') && (
                  <Text style={styles.paymentPreservedText}>
                    💳 O seu pagamento/sinal já efetuado foi mantido automaticamente para o novo horário.
                  </Text>
                )}
                {reminderInfo ? (
                  <Text style={styles.reminderNoteText}>⏰ {reminderInfo}</Text>
                ) : null}
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#D4AF37', marginTop: 16 }]}
                  onPress={handleClose}
                >
                  <Text style={[styles.primaryBtnText, { color: '#111827' }]}>Concluir</Text>
                </TouchableOpacity>
              </View>
            ) : !activeApp ? (
              /* ESTADO 1: LISTA LOCAL + PROCURA POR REFERÊNCIA E TELEMÓVEL */
              <>
                {futureLocalBookings.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <Text style={styles.sectionLabel}>AS SUAS MARCAÇÕES NESTE TELEMÓVEL</Text>
                    {futureLocalBookings.map(booking => (
                      <TouchableOpacity
                        key={booking.id}
                        style={styles.localBookingCard}
                        onPress={() => handleOpenLocalBooking(booking)}
                        disabled={loadingLookup}
                        activeOpacity={0.8}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.localBookingTitle}>
                            {booking.branch === 'barber' ? '💈' : '✨'} {booking.serviceName}
                          </Text>
                          <Text style={styles.localBookingMeta}>
                            📅 {formatDatePT(booking.date)} às {booking.timeSlot} • {booking.staffName}
                          </Text>
                          <Text style={styles.localBookingRef}>Ref: {booking.id}</Text>
                        </View>
                        <Text style={styles.localBookingAction}>
                          {isCancelMode ? 'Selecionar ›' : 'Remarcar ›'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                <View style={styles.sectionBlock}>
                  <Text style={styles.sectionLabel}>LOCALIZAR POR REFERÊNCIA + TELEMÓVEL</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Referência da marcação (ex: ALM-0001)"
                    placeholderTextColor="#71717A"
                    value={refInput}
                    onChangeText={setRefInput}
                    autoCapitalize="none"
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Número de telemóvel usado na marcação"
                    placeholderTextColor="#71717A"
                    value={phoneInput}
                    onChangeText={setPhoneInput}
                    keyboardType="phone-pad"
                  />

                  {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: '#D4AF37' }]}
                    onPress={handleManualLookup}
                    disabled={loadingLookup}
                    activeOpacity={0.85}
                  >
                    {loadingLookup ? (
                      <ActivityIndicator color="#111827" size="small" />
                    ) : (
                      <Text style={[styles.primaryBtnText, { color: '#111827' }]}>
                        Procurar Marcação
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              /* ESTADO 2: DETALHE DA MARCAÇÃO + ELEGIBILIDADE / TIMESLOTPICKER */
              <>
                <View style={[styles.summaryBox, !isBarber && styles.summaryBoxBeauty]}>
                  <Text style={[styles.summaryTitle, !isBarber && { color: '#111827' }]}>
                    {activeApp.serviceName}
                  </Text>
                  <Text style={[styles.summaryMeta, !isBarber && { color: '#4B5563' }]}>
                    Atual: {formatDatePT(activeApp.date)} às {activeApp.timeSlot} • {activeApp.staffName}
                  </Text>
                  <Text style={[styles.summaryRef, !isBarber && { color: '#6B7280' }]}>
                    Ref: {activeApp.id}
                  </Text>
                  {(activeApp.paymentStatus === 'deposit_paid' || activeApp.paymentStatus === 'paid') && (
                    <Text style={styles.paymentPreservedBadge}>
                      💳 Sinal/Pagamento preservado ao remarcar
                    </Text>
                  )}
                </View>

                {!lookupResult?.canReschedule ? (
                  <View style={styles.blockedBox}>
                    <Text style={styles.blockedTitle}>
                      {lookupResult?.blockReason === 'under_24h'
                        ? '⏰ Menos de 24 horas de antecedência'
                        : lookupResult?.blockReason === 'limit_reached'
                        ? 'ℹ️ Limite de remarcação automática atingido'
                        : 'ℹ️ Marcação indisponível para remarcação'}
                    </Text>
                    <Text style={styles.blockedText}>
                      {lookupResult?.blockReason === 'under_24h'
                        ? 'A remarcação e o reembolso automáticos só estão disponíveis até 24 horas antes da marcação. Fale diretamente connosco no WhatsApp para verificarmos disponibilidade.'
                        : lookupResult?.blockReason === 'limit_reached'
                        ? 'Cada marcação permite 1 remarcação automática pelo cliente. Para nova alteração de horário contacte o salão pelo WhatsApp, ou se preferir pode cancelar abaixo (com reembolso automático se faltarem ≥ 24h).'
                        : 'Esta marcação já foi cancelada ou concluída.'}
                    </Text>
                    {activeApp.status === 'confirmed' && (lookupResult?.hoursRemaining ?? 0) >= 24 && (
                      <TouchableOpacity
                        style={[
                          styles.primaryBtn,
                          { backgroundColor: '#DC2626', marginTop: 12 },
                        ]}
                        onPress={handleCancelAndRefundClient}
                        disabled={loadingSave}
                        activeOpacity={0.85}
                      >
                        {loadingSave ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <Text style={styles.primaryBtnText}>
                            {activeApp.paymentStatus === 'paid' || activeApp.paymentStatus === 'deposit_paid'
                              ? `❌ Cancelar & Reembolsar Automaticamente (${(activeApp.amountPaid || activeApp.servicePrice * 0.5).toFixed(2)} €)`
                              : '❌ Cancelar Marcação'}
                          </Text>
                        )}
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: '#16A34A', marginTop: 10 }]}
                      onPress={() => openSalonWhatsApp(activeApp)}
                    >
                      <Text style={styles.primaryBtnText}>💬 Contactar Salão via WhatsApp</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <>
                    {/* Alteração opcional de Serviço */}
                    {branchServices.length > 0 && (
                      <View style={{ marginBottom: 10 }}>
                        <Text style={[styles.sectionLabel, { color: accentColor }]}>
                          ALTERAR SERVIÇO (OPCIONAL)
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                          {branchServices.map(serv => {
                            const isSelected = (selectedServiceId || activeApp.serviceId) === serv.id;
                            return (
                              <TouchableOpacity
                                key={serv.id}
                                style={[
                                  styles.optionChip,
                                  !isBarber && styles.optionChipBeauty,
                                  isSelected && { backgroundColor: accentColor, borderColor: accentColor },
                                ]}
                                onPress={() => setSelectedServiceId(serv.id)}
                              >
                                <Text
                                  style={[
                                    styles.optionChipText,
                                    !isBarber && { color: '#1F2937' },
                                    isSelected && { color: '#111827', fontWeight: '900' },
                                  ]}
                                >
                                  {serv.name} • {serv.price.toFixed(2)} €
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                        {effectivePrice !== activeApp.servicePrice && (
                          <Text style={styles.priceDiffNote}>
                            💶 Novo valor: {effectivePrice.toFixed(2)} € (sem novo pagamento online — qualquer diferença é acertada no salão).
                          </Text>
                        )}
                      </View>
                    )}

                    {/* Alteração opcional de Profissional */}
                    {branchStaff.length > 1 && (
                      <View style={{ marginBottom: 10 }}>
                        <Text style={[styles.sectionLabel, { color: accentColor }]}>
                          ALTERAR PROFISSIONAL (OPCIONAL)
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                          {branchStaff.map(member => {
                            const isSelected = (selectedStaffId || activeApp.staffId) === member.id;
                            return (
                              <TouchableOpacity
                                key={member.id}
                                style={[
                                  styles.optionChip,
                                  !isBarber && styles.optionChipBeauty,
                                  isSelected && { backgroundColor: accentColor, borderColor: accentColor },
                                ]}
                                onPress={() => setSelectedStaffId(member.id)}
                              >
                                <Text
                                  style={[
                                    styles.optionChipText,
                                    !isBarber && { color: '#1F2937' },
                                    isSelected && { color: '#111827', fontWeight: '900' },
                                  ]}
                                >
                                  {member.name}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      </View>
                    )}

                    <TimeSlotPicker
                      branch={activeApp.branch}
                      selectedDate={selectedDate}
                      onSelectDate={setSelectedDate}
                      selectedTimeSlot={selectedTimeSlot}
                      onSelectTimeSlot={setSelectedTimeSlot}
                      staffMember={staffMember}
                      isNoPreference={false}
                      branchStaff={branchStaff}
                      appointments={filteredAppointments}
                      durationMinutes={effectiveDuration}
                      requiresPartnerAvailability={requiresPartnerAvailability}
                      oppositeBranchStaff={oppositeBranchStaff}
                      allStaff={staff}
                      selectedServices={matchedServices}
                      allServices={services}
                    />

                    {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

                    <TouchableOpacity
                      style={[
                        styles.primaryBtn,
                        {
                          backgroundColor: selectedTimeSlot ? accentColor : '#52525B',
                          marginTop: 8,
                        },
                      ]}
                      onPress={handleConfirmReschedule}
                      disabled={loadingSave || !selectedTimeSlot}
                      activeOpacity={0.85}
                    >
                      {loadingSave ? (
                        <ActivityIndicator color="#111827" size="small" />
                      ) : (
                        <Text style={[styles.primaryBtnText, { color: '#111827' }]}>
                          Confirmar Nova Data ({formatDatePT(selectedDate)} {selectedTimeSlot || '--:--'})
                        </Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.primaryBtn,
                        { backgroundColor: '#DC2626', marginTop: 10 },
                      ]}
                      onPress={handleCancelAndRefundClient}
                      disabled={loadingSave}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.primaryBtnText}>
                        {activeApp.paymentStatus === 'paid' || activeApp.paymentStatus === 'deposit_paid'
                          ? `❌ Cancelar & Reembolsar Automaticamente (${(activeApp.amountPaid || activeApp.servicePrice * 0.5).toFixed(2)} €)`
                          : '❌ Cancelar Marcação'}
                      </Text>
                    </TouchableOpacity>
                  </>
                )}

                <TouchableOpacity
                  style={styles.backLinkBtn}
                  onPress={() => {
                    setLookupResult(null);
                    setErrorMsg(null);
                  }}
                  disabled={loadingSave}
                >
                  <Text style={[styles.backLinkText, !isBarber && { color: '#4B5563' }]}>
                    ← Procurar outra marcação
                  </Text>
                </TouchableOpacity>
              </>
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
    backgroundColor: '#14141A',
  },
  card: {
    flex: 1,
    width: '100%',
    height: '100%',
    borderRadius: 0,
    paddingHorizontal: 18,
    paddingTop: 44,
    paddingBottom: 20,
    borderWidth: 0,
  },
  cardDark: {
    backgroundColor: '#14141A',
    borderColor: 'rgba(212, 175, 55, 0.35)',
  },
  cardBeauty: {
    backgroundColor: '#FAF7F2',
    borderColor: '#DFD2C0',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    color: '#F9FAFB',
    fontSize: 17,
    fontWeight: '900',
  },
  subtitle: {
    color: '#A1A1AA',
    fontSize: 11.5,
    marginTop: 2,
  },
  closeIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIconText: {
    color: '#D4D4D8',
    fontSize: 14,
    fontWeight: '800',
  },
  scrollContent: {
    paddingBottom: 12,
  },
  sectionBlock: {
    marginBottom: 16,
  },
  sectionLabel: {
    color: '#D4AF37',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  localBookingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E1E26',
    borderWidth: 1,
    borderColor: '#2E2E3A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  localBookingTitle: {
    color: '#F9FAFB',
    fontSize: 13,
    fontWeight: '800',
  },
  localBookingMeta: {
    color: '#D4D4D8',
    fontSize: 11.5,
    marginTop: 2,
  },
  localBookingRef: {
    color: '#71717A',
    fontSize: 10,
    marginTop: 2,
  },
  localBookingAction: {
    color: '#D4AF37',
    fontSize: 12,
    fontWeight: '800',
    marginLeft: 8,
  },
  input: {
    backgroundColor: '#1E1E26',
    borderWidth: 1,
    borderColor: '#323240',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#F9FAFB',
    fontSize: 13,
    marginBottom: 10,
  },
  primaryBtn: {
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  errorText: {
    color: '#F87171',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 10,
  },
  summaryBox: {
    backgroundColor: '#1C1C24',
    borderWidth: 1,
    borderColor: '#2E2E3A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  summaryBoxBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5DCBA',
  },
  summaryTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  summaryMeta: {
    color: '#D4D4D8',
    fontSize: 12,
    marginTop: 3,
  },
  summaryRef: {
    color: '#71717A',
    fontSize: 10.5,
    marginTop: 2,
  },
  paymentPreservedBadge: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '800',
    marginTop: 6,
  },
  blockedBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
    borderRadius: 12,
    padding: 14,
    marginVertical: 8,
  },
  blockedTitle: {
    color: '#F87171',
    fontSize: 13.5,
    fontWeight: '900',
    marginBottom: 6,
  },
  blockedText: {
    color: '#E4E4E7',
    fontSize: 12,
    lineHeight: 18,
  },
  backLinkBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    marginTop: 4,
  },
  backLinkText: {
    color: '#A1A1AA',
    fontSize: 12,
    fontWeight: '700',
  },
  successBox: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  successIcon: {
    fontSize: 38,
    marginBottom: 8,
  },
  successTitle: {
    color: '#10B981',
    fontSize: 18,
    fontWeight: '900',
  },
  successDetails: {
    color: '#E4E4E7',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
  },
  newSlotPill: {
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
    borderWidth: 1,
    borderColor: '#D4AF37',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 12,
  },
  newSlotText: {
    color: '#FDE68A',
    fontSize: 14,
    fontWeight: '900',
  },
  paymentPreservedText: {
    color: '#34D399',
    fontSize: 11.5,
    textAlign: 'center',
    marginTop: 10,
  },
  reminderNoteText: {
    color: '#A1A1AA',
    fontSize: 11.5,
    textAlign: 'center',
    marginTop: 6,
  },
  optionChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#323240',
    backgroundColor: '#1E1E26',
    marginRight: 8,
  },
  optionChipBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5DCBA',
  },
  optionChipText: {
    color: '#E4E4E7',
    fontSize: 11.5,
    fontWeight: '700',
  },
  priceDiffNote: {
    color: '#FDE68A',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 6,
  },
});
