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
  Linking,
  ActivityIndicator,
} from 'react-native';
import { Appointment, AppointmentStatus, StripePaymentStatus } from '../types';
import { useApp } from '../context/AppContext';
import { formatDatePT, formatWhatsAppPhone } from '../utils/reminderHelper';

interface GestorAppointmentDetailModalProps {
  visible: boolean;
  appointment: Appointment | null;
  variant: 'dark' | 'beauty';
  initialEditing?: boolean;
  initialConfirmRemove?: boolean;
  onClose: () => void;
  onOpenReschedule?: (appointment: Appointment) => void;
  onOpenCancelRefund?: (appointment: Appointment) => void;
}

export const GestorAppointmentDetailModal: React.FC<
  GestorAppointmentDetailModalProps
> = ({
  visible,
  appointment,
  variant,
  initialEditing = false,
  initialConfirmRemove = false,
  onClose,
  onOpenReschedule,
  onOpenCancelRefund,
}) => {
  const {
    appointments,
    staff,
    services,
    updateAppointmentDetailsAsGestor,
    deleteAppointmentAsGestor,
  } = useApp();

  const liveApp = useMemo(() => {
    if (!appointment) return null;
    return appointments.find(a => a.id === appointment.id) || appointment;
  }, [appointments, appointment]);

  const isBeauty = variant === 'beauty';
  const accent = isBeauty ? '#B8860B' : '#D4AF37';

  const [isEditing, setIsEditing] = useState(Boolean(initialEditing));
  const [confirmRemove, setConfirmRemove] = useState(Boolean(initialConfirmRemove));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Campos editáveis
  const [clientName, setClientName] = useState(liveApp?.clientName || '');
  const [clientPhone, setClientPhone] = useState(liveApp?.clientPhone || '');
  const [serviceId, setServiceId] = useState(liveApp?.serviceId || '');
  const [serviceName, setServiceName] = useState(liveApp?.serviceName || '');
  const [servicePrice, setServicePrice] = useState(String(liveApp?.servicePrice ?? 0));
  const [serviceDuration, setServiceDuration] = useState(String(liveApp?.serviceDuration ?? 30));
  const [staffId, setStaffId] = useState(liveApp?.staffId || '');
  const [staffName, setStaffName] = useState(liveApp?.staffName || '');
  const [date, setDate] = useState(liveApp?.date || '');
  const [timeSlot, setTimeSlot] = useState(liveApp?.timeSlot || '');
  const [status, setStatus] = useState<AppointmentStatus>(liveApp?.status || 'confirmed');
  const [paymentStatus, setPaymentStatus] = useState<StripePaymentStatus>(
    liveApp?.paymentStatus || 'pending'
  );
  const [amountPaid, setAmountPaid] = useState(
    typeof liveApp?.amountPaid === 'number' ? String(liveApp.amountPaid) : '0'
  );
  const [notes, setNotes] = useState(liveApp?.notes || '');

  const [prevSyncKey, setPrevSyncKey] = useState('');
  const syncKey = `${visible ? '1' : '0'}-${liveApp?.id || 'none'}-${initialEditing ? '1' : '0'}-${
    initialConfirmRemove ? '1' : '0'
  }`;
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    if (visible && liveApp) {
      setIsEditing(Boolean(initialEditing));
      setConfirmRemove(Boolean(initialConfirmRemove));
      setErrorMsg(null);
      setSuccessMsg(null);
      setClientName(liveApp.clientName || '');
      setClientPhone(liveApp.clientPhone || '');
      setServiceId(liveApp.serviceId || '');
      setServiceName(liveApp.serviceName || '');
      setServicePrice(String(liveApp.servicePrice ?? 0));
      setServiceDuration(String(liveApp.serviceDuration ?? 30));
      setStaffId(liveApp.staffId || '');
      setStaffName(liveApp.staffName || '');
      setDate(liveApp.date || '');
      setTimeSlot(liveApp.timeSlot || '');
      setStatus(liveApp.status || 'confirmed');
      setPaymentStatus(liveApp.paymentStatus || 'pending');
      setAmountPaid(
        typeof liveApp.amountPaid === 'number' ? String(liveApp.amountPaid) : '0'
      );
      setNotes(liveApp.notes || '');
    }
  }

  const branchStaff = useMemo(() => {
    if (!liveApp) return [];
    return staff.filter(s => s.branch === liveApp.branch);
  }, [staff, liveApp]);

  const branchServices = useMemo(() => {
    if (!liveApp) return [];
    return services.filter(
      s => s.branch === liveApp.branch && s.category.toLowerCase() !== 'extras'
    );
  }, [services, liveApp]);

  if (!liveApp) return null;

  const totalVal = Number(liveApp.servicePrice || 0);
  const paidVal =
    liveApp.paymentStatus === 'paid'
      ? typeof liveApp.amountPaid === 'number' && liveApp.amountPaid > 0
        ? liveApp.amountPaid
        : totalVal
      : liveApp.paymentStatus === 'deposit_paid'
      ? typeof liveApp.amountPaid === 'number' && liveApp.amountPaid > 0
        ? liveApp.amountPaid
        : Number((totalVal * 0.5).toFixed(2))
      : 0;
  const remainingSalonVal =
    liveApp.paymentStatus === 'refunded'
      ? 0
      : Math.max(0, Number((totalVal - paidVal).toFixed(2)));

  const handleSaveEdits = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!clientName.trim()) {
      setErrorMsg('O nome do cliente é obrigatório.');
      return;
    }
    if (!clientPhone.trim() || clientPhone.trim().length < 3) {
      setErrorMsg('Indique um número de telemóvel válido.');
      return;
    }
    if (!serviceName.trim()) {
      setErrorMsg('O nome do serviço é obrigatório.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      setErrorMsg('A data deve estar no formato AAAA-MM-DD (ex: 2026-12-28).');
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(timeSlot.trim())) {
      setErrorMsg('A hora deve estar no formato HH:MM (ex: 10:30).');
      return;
    }

    const parsedPrice = parseFloat(servicePrice.replace(',', '.'));
    const parsedDur = parseInt(serviceDuration, 10);
    const parsedPaid = parseFloat(amountPaid.replace(',', '.'));

    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setErrorMsg('O valor total do serviço é inválido.');
      return;
    }
    if (!Number.isFinite(parsedDur) || parsedDur <= 0) {
      setErrorMsg('A duração em minutos deve ser maior que 0.');
      return;
    }

    setSaving(true);
    try {
      await updateAppointmentDetailsAsGestor(liveApp.id, {
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        serviceId: serviceId.trim() || liveApp.serviceId,
        serviceName: serviceName.trim(),
        servicePrice: Number(parsedPrice.toFixed(2)),
        serviceDuration: parsedDur,
        staffId: staffId || liveApp.staffId,
        staffName: staffName.trim() || liveApp.staffName,
        date: date.trim(),
        timeSlot: timeSlot.trim(),
        status,
        paymentStatus,
        amountPaid:
          Number.isFinite(parsedPaid) && parsedPaid >= 0
            ? Number(parsedPaid.toFixed(2))
            : 0,
        notes: notes.trim(),
      });
      setIsEditing(false);
      setSuccessMsg('✓ Marcação e valores atualizados com sucesso!');
    } catch {
      setErrorMsg('Não foi possível guardar as alterações. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const ok = await deleteAppointmentAsGestor(liveApp.id);
      if (!ok) {
        setErrorMsg('Não foi possível apagar na nuvem. Verifique a ligação à internet e tente novamente.');
        return;
      }
      setConfirmRemove(false);
      onClose();
    } catch {
      setErrorMsg('Não foi possível remover a marcação.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenWhatsApp = () => {
    const clean = formatWhatsAppPhone(liveApp.clientPhone);
    const shop = liveApp.branch === 'barber' ? 'Almare Barber' : 'Almare Beauty';
    const msg = encodeURIComponent(
      `Olá ${liveApp.clientName}! Contacto da ${shop} sobre a sua marcação (${liveApp.serviceName}) no dia ${formatDatePT(liveApp.date)} às ${liveApp.timeSlot}.`
    );
    Linking.openURL(`https://wa.me/${clean}?text=${msg}`);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => !saving && onClose()}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => !saving && onClose()}
        />

        <View style={[styles.card, isBeauty ? styles.cardBeauty : styles.cardDark]}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.refLabel, { color: accent }]}>
                REF #{liveApp.id} • {liveApp.branch === 'barber' ? 'BARBER' : 'BEAUTY'}
              </Text>
              <Text style={[styles.title, isBeauty && { color: '#111827' }]}>
                {isEditing ? '✏️ Editar Marcação & Valores' : '📋 Detalhes da Marcação'}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.closeIconBtn, isBeauty && { backgroundColor: '#EFE8DC' }]}
              onPress={onClose}
              disabled={saving}
            >
              <Text style={[styles.closeIconText, isBeauty && { color: '#1F2937' }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={true}
            nestedScrollEnabled={true}
            keyboardShouldPersistTaps="handled"
          >
            {successMsg ? (
              <View style={styles.successBanner}>
                <Text style={styles.successBannerText}>{successMsg}</Text>
              </View>
            ) : null}

            {errorMsg ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>⚠️ {errorMsg}</Text>
              </View>
            ) : null}

            {!isEditing ? (
              <>
                {/* 1. RESUMO DE VALORES & PAGAMENTO */}
                <View
                  style={[
                    styles.financeBox,
                    isBeauty ? styles.financeBoxBeauty : styles.financeBoxDark,
                  ]}
                >
                  <Text style={[styles.sectionEyebrow, { color: accent }]}>
                    💶 VALORES & ESTADO DE PAGAMENTO
                  </Text>

                  <View style={styles.valuesGrid}>
                    <View style={[styles.valCol, isBeauty && styles.valColBeauty]}>
                      <Text style={[styles.valLabel, isBeauty && { color: '#6B7280' }]}>
                        VALOR TOTAL
                      </Text>
                      <Text style={[styles.valNumber, { color: accent }]}>
                        {totalVal.toFixed(2)} €
                      </Text>
                    </View>

                    <View style={[styles.valCol, isBeauty && styles.valColBeauty]}>
                      <Text style={[styles.valLabel, isBeauty && { color: '#6B7280' }]}>
                        PAGO ONLINE
                      </Text>
                      <Text style={[styles.valNumber, { color: '#10B981' }]}>
                        {paidVal.toFixed(2)} €
                      </Text>
                    </View>

                    <View style={[styles.valCol, isBeauty && styles.valColBeauty]}>
                      <Text style={[styles.valLabel, isBeauty && { color: '#6B7280' }]}>
                        FALTA NO SALÃO
                      </Text>
                      <Text
                        style={[
                          styles.valNumber,
                          { color: remainingSalonVal > 0 ? '#F59E0B' : '#10B981' },
                        ]}
                      >
                        {remainingSalonVal.toFixed(2)} €
                      </Text>
                    </View>
                  </View>

                  <View style={styles.paymentMetaRow}>
                    <Text style={[styles.metaLine, isBeauty && { color: '#374151' }]}>
                      Estado Pagamento:{' '}
                      <Text style={{ fontWeight: '800', color: accent }}>
                        {liveApp.paymentStatus === 'paid'
                          ? '✅ Pago 100%'
                          : liveApp.paymentStatus === 'deposit_paid'
                          ? '💳 Sinal 50% Pago'
                          : liveApp.paymentStatus === 'refunded'
                          ? '↺ Reembolsado'
                          : '⏳ Pendente / Presencial'}
                      </Text>
                    </Text>
                    {liveApp.paymentProvider ? (
                      <Text style={[styles.metaSmall, isBeauty && { color: '#6B7280' }]}>
                        Via: {liveApp.paymentProvider.toUpperCase()}
                        {liveApp.ifthenpayOrderId ? ` • Pedido #${liveApp.ifthenpayOrderId}` : ''}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {/* 2. DADOS COMPLETOS DO CLIENTE & ATENDIMENTO */}
                <View
                  style={[
                    styles.infoBox,
                    isBeauty ? styles.infoBoxBeauty : styles.infoBoxDark,
                  ]}
                >
                  <Text style={[styles.sectionEyebrow, { color: accent }]}>
                    👤 DADOS DO CLIENTE & SERVIÇO
                  </Text>

                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Cliente:</Text>
                    <Text style={[styles.detailVal, isBeauty && { color: '#111827' }]}>
                      {liveApp.clientName}
                    </Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Telemóvel:</Text>
                    <Text style={[styles.detailVal, isBeauty && { color: '#111827' }]}>
                      {liveApp.clientPhone}
                    </Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Data & Hora:</Text>
                    <Text style={[styles.detailVal, { color: accent }]}>
                      {formatDatePT(liveApp.date)} às {liveApp.timeSlot}
                    </Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Profissional:</Text>
                    <Text style={[styles.detailVal, isBeauty && { color: '#111827' }]}>
                      {liveApp.staffName}
                    </Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Serviço(s):</Text>
                    <Text style={[styles.detailVal, isBeauty && { color: '#111827' }]}>
                      {liveApp.serviceName} ({liveApp.serviceDuration} min)
                    </Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Estado Agenda:</Text>
                    <Text
                      style={[
                        styles.detailVal,
                        {
                          color:
                            liveApp.status === 'completed'
                              ? '#3B82F6'
                              : liveApp.status === 'cancelled'
                              ? '#EF4444'
                              : '#10B981',
                        },
                      ]}
                    >
                      {liveApp.status === 'completed'
                        ? '✓ Concluído'
                        : liveApp.status === 'cancelled'
                        ? '✕ Cancelado'
                        : '● Confirmado'}
                    </Text>
                  </View>

                  {liveApp.experienceSelection ? (
                    <View style={styles.detailRow}>
                      <Text style={styles.detailKey}>Experiência:</Text>
                      <Text style={[styles.detailVal, { color: accent }]}>
                        🍽️ {liveApp.experienceSelection.restaurantName} •{' '}
                        {liveApp.experienceSelection.menuName}
                      </Text>
                    </View>
                  ) : null}

                  {liveApp.notes ? (
                    <View style={styles.notesWrap}>
                      <Text style={styles.detailKey}>Notas / Observações:</Text>
                      <Text style={[styles.notesVal, isBeauty && { color: '#374151' }]}>
                        {liveApp.notes}
                      </Text>
                    </View>
                  ) : null}

                  {liveApp.rescheduledFrom ? (
                    <Text style={styles.rescheduleInfo}>
                      ↻ Remarcada de {liveApp.rescheduledFrom.date} às{' '}
                      {liveApp.rescheduledFrom.timeSlot}
                      {liveApp.rescheduledBy === 'client' ? ' (pelo cliente)' : ' (pelo gestor)'}
                    </Text>
                  ) : null}
                </View>

                {/* 3. BOTÕES DE AÇÃO: EDITAR CAMPOS, WHATSAPP, REMARCAR, CANCELAR, REMOVER */}
                <View style={styles.actionsSection}>
                  <TouchableOpacity
                    style={[styles.primaryActionBtn, { backgroundColor: accent }]}
                    onPress={() => {
                      setSuccessMsg(null);
                      setIsEditing(true);
                    }}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.primaryActionDarkText}>
                      ✏️ Editar Campos & Valores
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.secondaryRow}>
                    <TouchableOpacity
                      style={[styles.secBtn, { borderColor: '#10B981' }]}
                      onPress={handleOpenWhatsApp}
                    >
                      <Text style={[styles.secBtnText, { color: '#10B981' }]}>
                        💬 WhatsApp
                      </Text>
                    </TouchableOpacity>

                    {onOpenReschedule && liveApp.status === 'confirmed' && (
                      <TouchableOpacity
                        style={[styles.secBtn, { borderColor: accent }]}
                        onPress={() => {
                          const target = liveApp;
                          onClose();
                          onOpenReschedule(target);
                        }}
                      >
                        <Text style={[styles.secBtnText, { color: accent }]}>
                          📅 Remarcar Vaga
                        </Text>
                      </TouchableOpacity>
                    )}

                    {onOpenCancelRefund && liveApp.status !== 'cancelled' && (
                      <TouchableOpacity
                        style={[styles.secBtn, { borderColor: '#F59E0B' }]}
                        onPress={() => {
                          const target = liveApp;
                          onClose();
                          onOpenCancelRefund(target);
                        }}
                      >
                        <Text style={[styles.secBtnText, { color: '#F59E0B' }]}>
                          ↺ Cancelar / Reembolso
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {!confirmRemove ? (
                    <TouchableOpacity
                      style={styles.removeTriggerBtn}
                      onPress={() => setConfirmRemove(true)}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.removeTriggerText}>
                        🗑️ Remover Marcação Definitivamente
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.confirmRemoveBox}>
                      <Text style={styles.confirmRemoveTitle}>
                        Tem a certeza que pretende remover esta marcação?
                      </Text>
                      <Text style={styles.confirmRemoveSub}>
                        A marcação ({liveApp.id}) e a respetiva vaga serão apagadas da agenda e da base de dados.
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                        <TouchableOpacity
                          style={[styles.secBtn, { flex: 1, borderColor: '#71717A' }]}
                          onPress={() => setConfirmRemove(false)}
                          disabled={saving}
                        >
                          <Text
                            style={[
                              styles.secBtnText,
                              { color: isBeauty ? '#374151' : '#E4E4E7' },
                            ]}
                          >
                            Não, Voltar
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.primaryActionBtn,
                            { flex: 1, backgroundColor: '#DC2626', marginBottom: 0 },
                          ]}
                          onPress={handleConfirmDelete}
                          disabled={saving}
                        >
                          {saving ? (
                            <ActivityIndicator color="#FFF" size="small" />
                          ) : (
                            <Text style={[styles.primaryActionDarkText, { color: '#FFF' }]}>
                              Sim, Remover
                            </Text>
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              </>
            ) : (
              /* MODO EDIÇÃO DE TODOS OS CAMPOS E VALORES */
              <View style={styles.editForm}>
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                    Nome do Cliente *
                  </Text>
                  <TextInput
                    style={[styles.input, isBeauty && styles.inputBeauty]}
                    value={clientName}
                    onChangeText={setClientName}
                    placeholder="Nome do cliente"
                    placeholderTextColor="#71717A"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                    Telemóvel *
                  </Text>
                  <TextInput
                    style={[styles.input, isBeauty && styles.inputBeauty]}
                    value={clientPhone}
                    onChangeText={setClientPhone}
                    keyboardType="phone-pad"
                    placeholder="Telemóvel"
                    placeholderTextColor="#71717A"
                  />
                </View>

                {/* Escolha rápida de Serviço ou texto personalizado */}
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                    Serviço(s) *
                  </Text>
                  {branchServices.length > 0 && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={true}
                      style={{ marginBottom: 6 }}
                    >
                      {branchServices.map(sv => {
                        const active = serviceId === sv.id && serviceName === sv.name;
                        return (
                          <TouchableOpacity
                            key={sv.id}
                            style={[
                              styles.chip,
                              isBeauty && styles.chipBeauty,
                              active && { backgroundColor: accent, borderColor: accent },
                            ]}
                            onPress={() => {
                              setServiceId(sv.id);
                              setServiceName(sv.name);
                              setServicePrice(String(sv.price));
                              setServiceDuration(String(sv.durationMinutes));
                            }}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                isBeauty && { color: '#1F2937' },
                                active && { color: '#111827', fontWeight: '900' },
                              ]}
                            >
                              {sv.name} ({sv.price}€)
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}
                  <TextInput
                    style={[styles.input, isBeauty && styles.inputBeauty]}
                    value={serviceName}
                    onChangeText={setServiceName}
                    placeholder="Nome do serviço"
                    placeholderTextColor="#71717A"
                  />
                </View>

                {/* Valor Total & Duração */}
                <View style={styles.rowTwo}>
                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                      Valor Total (€) *
                    </Text>
                    <TextInput
                      style={[styles.input, isBeauty && styles.inputBeauty]}
                      value={servicePrice}
                      onChangeText={setServicePrice}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor="#71717A"
                    />
                  </View>

                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                      Duração (min) *
                    </Text>
                    <TextInput
                      style={[styles.input, isBeauty && styles.inputBeauty]}
                      value={serviceDuration}
                      onChangeText={setServiceDuration}
                      keyboardType="number-pad"
                      placeholder="30"
                      placeholderTextColor="#71717A"
                    />
                  </View>
                </View>

                {/* Data e Hora */}
                <View style={styles.rowTwo}>
                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                      Data (AAAA-MM-DD) *
                    </Text>
                    <TextInput
                      style={[styles.input, isBeauty && styles.inputBeauty]}
                      value={date}
                      onChangeText={setDate}
                      placeholder="2026-12-28"
                      placeholderTextColor="#71717A"
                    />
                  </View>

                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                      Hora (HH:MM) *
                    </Text>
                    <TextInput
                      style={[styles.input, isBeauty && styles.inputBeauty]}
                      value={timeSlot}
                      onChangeText={setTimeSlot}
                      placeholder="10:30"
                      placeholderTextColor="#71717A"
                    />
                  </View>
                </View>

                {/* Profissional */}
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                    Profissional
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                    {branchStaff.map(st => {
                      const active = staffId === st.id;
                      return (
                        <TouchableOpacity
                          key={st.id}
                          style={[
                            styles.chip,
                            isBeauty && styles.chipBeauty,
                            active && { backgroundColor: accent, borderColor: accent },
                          ]}
                          onPress={() => {
                            setStaffId(st.id);
                            setStaffName(st.name);
                          }}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              isBeauty && { color: '#1F2937' },
                              active && { color: '#111827', fontWeight: '900' },
                            ]}
                          >
                            {st.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Estado da Marcação */}
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                    Estado da Marcação
                  </Text>
                  <View style={styles.pillsWrap}>
                    {(
                      [
                        { id: 'confirmed', label: 'Confirmado' },
                        { id: 'completed', label: 'Concluído' },
                        { id: 'cancelled', label: 'Cancelado' },
                      ] as const
                    ).map(opt => {
                      const active = status === opt.id;
                      return (
                        <TouchableOpacity
                          key={opt.id}
                          style={[
                            styles.chip,
                            isBeauty && styles.chipBeauty,
                            active && { backgroundColor: accent, borderColor: accent },
                          ]}
                          onPress={() => setStatus(opt.id)}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              isBeauty && { color: '#1F2937' },
                              active && { color: '#111827', fontWeight: '900' },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Estado do Pagamento & Valor Pago */}
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                    Estado do Pagamento & Valor Já Pago (€)
                  </Text>
                  <View style={styles.pillsWrap}>
                    {(
                      [
                        { id: 'pending', label: 'Pendente' },
                        { id: 'deposit_paid', label: 'Sinal Pago' },
                        { id: 'paid', label: 'Pago 100%' },
                        { id: 'refunded', label: 'Reembolsado' },
                      ] as const
                    ).map(opt => {
                      const active = paymentStatus === opt.id;
                      return (
                        <TouchableOpacity
                          key={opt.id}
                          style={[
                            styles.chip,
                            isBeauty && styles.chipBeauty,
                            active && { backgroundColor: accent, borderColor: accent },
                          ]}
                          onPress={() => {
                            setPaymentStatus(opt.id);
                            const p = parseFloat(servicePrice.replace(',', '.')) || 0;
                            if (opt.id === 'paid') setAmountPaid(String(p));
                            else if (opt.id === 'deposit_paid')
                              setAmountPaid(String(Number((p * 0.5).toFixed(2))));
                            else if (opt.id === 'pending') setAmountPaid('0');
                          }}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              isBeauty && { color: '#1F2937' },
                              active && { color: '#111827', fontWeight: '900' },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <TextInput
                    style={[styles.input, isBeauty && styles.inputBeauty, { marginTop: 6 }]}
                    value={amountPaid}
                    onChangeText={setAmountPaid}
                    keyboardType="decimal-pad"
                    placeholder="Valor já pago (€)"
                    placeholderTextColor="#71717A"
                  />
                </View>

                {/* Notas */}
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, isBeauty && { color: '#374151' }]}>
                    Notas / Observações
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      isBeauty && styles.inputBeauty,
                      { minHeight: 62, textAlignVertical: 'top' },
                    ]}
                    multiline
                    value={notes}
                    onChangeText={setNotes}
                    placeholder="Observações da marcação..."
                    placeholderTextColor="#71717A"
                  />
                </View>

                <TouchableOpacity
                  style={[styles.primaryActionBtn, { backgroundColor: '#10B981' }]}
                  onPress={handleSaveEdits}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFF" size="small" />
                  ) : (
                    <Text style={[styles.primaryActionDarkText, { color: '#FFF' }]}>
                      ✓ Guardar Alterações
                    </Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.secBtn, { borderColor: '#71717A' }]}
                  onPress={() => {
                    setIsEditing(false);
                    setErrorMsg(null);
                  }}
                  disabled={saving}
                >
                  <Text
                    style={[
                      styles.secBtnText,
                      { color: isBeauty ? '#374151' : '#E4E4E7' },
                    ]}
                  >
                    Cancelar Edição
                  </Text>
                </TouchableOpacity>
              </View>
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
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 500,
    maxHeight: '90%',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    flexShrink: 1,
    overflow: 'hidden',
  },
  cardDark: {
    backgroundColor: '#16161E',
    borderColor: '#2E2E3E',
  },
  cardBeauty: {
    backgroundColor: '#FAF7F2',
    borderColor: '#E5DCBA',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  refLabel: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 17,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 2,
  },
  closeIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#272734',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIconText: {
    color: '#E5E7EB',
    fontSize: 13,
    fontWeight: '800',
  },
  scrollArea: {
    flexShrink: 1,
    minHeight: 0,
  },
  scrollContent: {
    paddingBottom: 10,
  },
  successBanner: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  successBannerText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  errorBanner: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  errorBannerText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  financeBox: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  financeBoxDark: {
    backgroundColor: '#1E1E28',
    borderColor: 'rgba(212, 175, 55, 0.4)',
  },
  financeBoxBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5DCBA',
  },
  sectionEyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  valuesGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  valCol: {
    flex: 1,
    backgroundColor: '#14141C',
    borderRadius: 10,
    padding: 9,
    alignItems: 'center',
  },
  valColBeauty: {
    backgroundColor: '#FAF6EE',
  },
  valLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#9CA3AF',
    marginBottom: 3,
  },
  valNumber: {
    fontSize: 14,
    fontWeight: '900',
  },
  paymentMetaRow: {
    marginTop: 9,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128,128,128,0.18)',
  },
  metaLine: {
    fontSize: 12,
    color: '#E4E4E7',
  },
  metaSmall: {
    fontSize: 10.5,
    color: '#A1A1AA',
    marginTop: 2,
  },
  infoBox: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  infoBoxDark: {
    backgroundColor: '#1C1C24',
    borderColor: '#2C2C3A',
  },
  infoBoxBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5DCBA',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128,128,128,0.12)',
    gap: 10,
  },
  detailKey: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#9CA3AF',
  },
  detailVal: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#F4F4F5',
    flex: 1,
    textAlign: 'right',
  },
  notesWrap: {
    marginTop: 8,
  },
  notesVal: {
    fontSize: 12,
    color: '#D4D4D8',
    marginTop: 3,
    lineHeight: 17,
  },
  rescheduleInfo: {
    fontSize: 11,
    fontWeight: '700',
    color: '#F59E0B',
    marginTop: 8,
  },
  actionsSection: {
    marginTop: 2,
  },
  primaryActionBtn: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  primaryActionDarkText: {
    color: '#111827',
    fontSize: 13,
    fontWeight: '900',
  },
  secondaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  secBtn: {
    flex: 1,
    minWidth: 110,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  removeTriggerBtn: {
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    alignItems: 'center',
  },
  removeTriggerText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '800',
  },
  confirmRemoveBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EF4444',
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  confirmRemoveTitle: {
    color: '#EF4444',
    fontSize: 12.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  confirmRemoveSub: {
    color: '#9CA3AF',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 4,
  },
  editForm: {
    gap: 2,
  },
  fieldGroup: {
    marginBottom: 10,
  },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#E4E4E7',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#22222C',
    borderWidth: 1,
    borderColor: '#383848',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 8,
    color: '#FFFFFF',
    fontSize: 13,
  },
  inputBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DFD2C0',
    color: '#111827',
  },
  rowTwo: {
    flexDirection: 'row',
    gap: 8,
  },
  pillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#383848',
    backgroundColor: '#22222C',
    marginRight: 6,
  },
  chipBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DFD2C0',
  },
  chipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#E4E4E7',
  },
});
