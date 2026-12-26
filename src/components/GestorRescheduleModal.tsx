import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Appointment } from '../types';
import { useApp } from '../context/AppContext';
import { TimeSlotPicker } from './TimeSlotPicker';
import { formatDatePT } from '../utils/reminderHelper';

interface GestorRescheduleModalProps {
  visible: boolean;
  appointment: Appointment | null;
  variant: 'dark' | 'beauty';
  onClose: () => void;
}

export const GestorRescheduleModal: React.FC<GestorRescheduleModalProps> = ({
  visible,
  appointment,
  variant,
  onClose,
}) => {
  const { appointments, staff, services, rescheduleAppointmentAsGestor } = useApp();

  const [selectedDate, setSelectedDate] = useState<string>(() => appointment?.date || '');
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<string>(() => appointment?.timeSlot || '');
  const [selectedStaffId, setSelectedStaffId] = useState<string>(() => appointment?.staffId || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isBeauty = variant === 'beauty';
  const accentColor = isBeauty ? '#B8860B' : '#D4AF37';

  const branchStaff = useMemo(() => {
    if (!appointment) return [];
    return staff.filter(s => s.branch === appointment.branch && s.status !== 'inactive');
  }, [staff, appointment]);

  const oppositeBranchStaff = useMemo(() => {
    if (!appointment) return [];
    const opp = appointment.branch === 'barber' ? 'beauty' : 'barber';
    return staff.filter(s => s.branch === opp);
  }, [staff, appointment]);

  const activeStaffMember = useMemo(() => {
    return staff.find(s => s.id === selectedStaffId) || null;
  }, [staff, selectedStaffId]);

  const matchedServices = useMemo(() => {
    if (!appointment) return [];
    if (appointment.servicesList && appointment.servicesList.length > 0) {
      return appointment.servicesList;
    }
    const found = services.find(s => s.id === appointment.serviceId);
    return found ? [found] : [];
  }, [appointment, services]);

  // Exclui a própria marcação (e parceira) para não auto-bloquear a vaga atual
  const filteredAppointments = useMemo(() => {
    if (!appointment) return appointments;
    return appointments.filter(
      a =>
        a.id !== appointment.id &&
        (!appointment.linkedAppointmentId || a.id !== appointment.linkedAppointmentId)
    );
  }, [appointments, appointment]);

  if (!appointment) return null;

  const requiresPartnerAvailability = Boolean(
    appointment.linkedAppointmentId || appointment.experienceSelection
  );

  const handleClose = () => {
    if (saving) return;
    setErrorMsg(null);
    onClose();
  };

  const handleConfirm = async () => {
    if (!selectedDate || !selectedTimeSlot) {
      setErrorMsg('Selecione uma data e um horário livre.');
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      const res = await rescheduleAppointmentAsGestor(appointment.id, {
        date: selectedDate,
        timeSlot: selectedTimeSlot,
        staffId: selectedStaffId || appointment.staffId,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Não foi possível remarcar.');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

        <View style={[styles.card, isBeauty ? styles.cardBeauty : styles.cardDark]}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, isBeauty && { color: '#111827' }]}>
                📅 Remarcar (Gestor)
              </Text>
              <Text style={[styles.subTitle, isBeauty && { color: '#4B5563' }]}>
                {appointment.clientName} • {appointment.serviceName}
              </Text>
              <Text style={[styles.metaText, isBeauty && { color: '#6B7280' }]}>
                Atual: {formatDatePT(appointment.date)} às {appointment.timeSlot} ({appointment.staffName})
              </Text>
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.closeIconBtn} disabled={saving}>
              <Text style={[styles.closeIconText, isBeauty && { color: '#374151' }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={{ flex: 1, minHeight: 0 }}
            nestedScrollEnabled
            showsVerticalScrollIndicator={true}
            contentContainerStyle={styles.scrollContent}
          >
            {/* Seletor opcional de profissional */}
            {branchStaff.length > 1 && (
              <View style={styles.staffSection}>
                <Text style={[styles.sectionLabel, { color: accentColor }]}>
                  PROFISSIONAL (OPCIONAL)
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                  {branchStaff.map(member => {
                    const isSelected = member.id === selectedStaffId;
                    return (
                      <TouchableOpacity
                        key={member.id}
                        style={[
                          styles.staffChip,
                          isBeauty ? styles.staffChipBeauty : styles.staffChipDark,
                          isSelected && { backgroundColor: accentColor, borderColor: accentColor },
                        ]}
                        onPress={() => setSelectedStaffId(member.id)}
                      >
                        <Text
                          style={[
                            styles.staffChipText,
                            isBeauty && { color: '#1F2937' },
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
              branch={appointment.branch}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              selectedTimeSlot={selectedTimeSlot}
              onSelectTimeSlot={setSelectedTimeSlot}
              staffMember={activeStaffMember}
              isNoPreference={false}
              branchStaff={branchStaff}
              appointments={filteredAppointments}
              durationMinutes={appointment.serviceDuration || 30}
              requiresPartnerAvailability={requiresPartnerAvailability}
              oppositeBranchStaff={oppositeBranchStaff}
              allStaff={staff}
              selectedServices={matchedServices}
              allServices={services}
            />

            {(appointment.paymentStatus === 'deposit_paid' ||
              appointment.paymentStatus === 'paid') && (
              <Text style={styles.paymentNote}>
                💳 O pagamento/sinal já registado mantém-se intacto para o novo horário.
              </Text>
            )}

            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

            <TouchableOpacity
              style={[
                styles.confirmBtn,
                { backgroundColor: selectedTimeSlot ? accentColor : '#71717A' },
              ]}
              onPress={handleConfirm}
              disabled={saving || !selectedTimeSlot}
              activeOpacity={0.85}
            >
              {saving ? (
                <ActivityIndicator color="#111827" size="small" />
              ) : (
                <Text style={styles.confirmBtnText}>
                  Confirmar Remarcação ({formatDatePT(selectedDate)} {selectedTimeSlot || '--:--'})
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.cancelBtn, isBeauty && styles.cancelBtnBeauty]}
              onPress={handleClose}
              disabled={saving}
            >
              <Text style={[styles.cancelBtnText, isBeauty && { color: '#374151' }]}>Voltar</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: '#18181F',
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
    backgroundColor: '#18181F',
    borderColor: '#2E2E3B',
  },
  cardBeauty: {
    backgroundColor: '#FAF7F2',
    borderColor: '#DFD2C0',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  title: {
    fontSize: 17,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  subTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#E4E4E7',
    marginTop: 2,
  },
  metaText: {
    fontSize: 11,
    color: '#A1A1AA',
    marginTop: 2,
  },
  closeIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(128,128,128,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIconText: {
    color: '#E5E7EB',
    fontSize: 13,
    fontWeight: '800',
  },
  scrollContent: {
    paddingBottom: 10,
  },
  staffSection: {
    marginBottom: 10,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  staffChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    marginRight: 8,
  },
  staffChipDark: {
    backgroundColor: '#23232D',
    borderColor: '#363646',
  },
  staffChipBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5DCBA',
  },
  staffChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#E4E4E7',
  },
  paymentNote: {
    color: '#10B981',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
    marginVertical: 6,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginVertical: 6,
  },
  confirmBtn: {
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  confirmBtnText: {
    color: '#111827',
    fontSize: 12.5,
    fontWeight: '900',
  },
  cancelBtn: {
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#27272F',
    marginTop: 8,
  },
  cancelBtnBeauty: {
    backgroundColor: '#EDE6DB',
  },
  cancelBtnText: {
    color: '#E5E7EB',
    fontSize: 12.5,
    fontWeight: '700',
  },
});
