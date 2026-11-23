import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Appointment, SalonBranch } from '../types';
import { Theme } from '../constants/theme';
import { formatDatePT } from '../utils/reminderHelper';

interface GestorNewBookingBannerProps {
  branch: SalonBranch;
  pendingBookings: Appointment[];
  onOpenAppointment: (appointment: Appointment) => void;
  onContactWhatsApp: (appointment: Appointment) => void;
  onDismissOne: (appointmentId: string) => void;
  onDismissAll: () => void;
}

export const GestorNewBookingBanner: React.FC<GestorNewBookingBannerProps> = ({
  branch,
  pendingBookings,
  onOpenAppointment,
  onContactWhatsApp,
  onDismissOne,
  onDismissAll,
}) => {
  if (!pendingBookings || pendingBookings.length === 0) {
    return null;
  }

  const latest = pendingBookings[0];
  const count = pendingBookings.length;
  const isBarber = branch === 'barber';
  const datePT = formatDatePT(latest.date);

  return (
    <View
      style={[
        styles.container,
        isBarber ? styles.containerBarber : styles.containerBeauty,
      ]}
    >
      {/* Top Row: Badge + Dismiss */}
      <View style={styles.topRow}>
        <View style={styles.badgeRow}>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>
              🔔 {count === 1 ? '1 NOVA MARCAÇÃO' : `${count} NOVAS MARCAÇÕES`}
            </Text>
          </View>
          <View
            style={[
              styles.slotPill,
              isBarber ? styles.slotPillBarber : styles.slotPillBeauty,
            ]}
          >
            <Text
              style={[
                styles.slotPillText,
                isBarber ? styles.slotPillTextBarber : styles.slotPillTextBeauty,
              ]}
            >
              {datePT} • {latest.timeSlot}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={() => onDismissOne(latest.id)}
          style={[
            styles.closeBtn,
            isBarber ? styles.closeBtnBarber : styles.closeBtnBeauty,
          ]}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Dispensar alerta"
        >
          <Text style={[styles.closeBtnText, !isBarber && { color: '#6B7280' }]}>✕</Text>
        </TouchableOpacity>
      </View>

      {/* Main Details */}
      <Text
        style={[
          styles.clientTitle,
          isBarber ? styles.textLight : styles.textDark,
        ]}
        numberOfLines={1}
      >
        {latest.clientName}
      </Text>

      <Text
        style={[
          styles.serviceSubtitle,
          isBarber ? styles.subtextBarber : styles.subtextBeauty,
        ]}
        numberOfLines={2}
      >
        {latest.serviceName} • {latest.staffName}
        {latest.servicePrice > 0 ? ` • ${latest.servicePrice.toFixed(2)} €` : ''}
      </Text>

      {/* Quick Actions */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[
            styles.primaryBtn,
            isBarber ? styles.primaryBtnBarber : styles.primaryBtnBeauty,
          ]}
          onPress={() => onOpenAppointment(latest)}
          activeOpacity={0.8}
        >
          <Text style={styles.primaryBtnText}>📅 Abrir Marcação</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.whatsappBtn}
          onPress={() => onContactWhatsApp(latest)}
          activeOpacity={0.8}
        >
          <Text style={styles.whatsappBtnText}>💬 WhatsApp</Text>
        </TouchableOpacity>
      </View>

      {/* Extra pending count footer */}
      {count > 1 && (
        <View style={styles.footerRow}>
          <Text
            style={[
              styles.moreText,
              isBarber ? styles.subtextBarber : styles.subtextBeauty,
            ]}
          >
            + {count - 1} outra{count - 1 > 1 ? 's' : ''} marcação pendente{count - 1 > 1 ? 's' : ''}
          </Text>
          <TouchableOpacity onPress={onDismissAll} activeOpacity={0.7}>
            <Text
              style={[
                styles.markAllText,
                { color: isBarber ? Theme.colors.barber.accent : '#996515' },
              ]}
            >
              Marcar todas vistas
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 14,
    marginTop: 10,
    marginBottom: 4,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 4,
  },
  containerBarber: {
    backgroundColor: '#1E1A12',
    borderColor: '#D4AF37',
  },
  containerBeauty: {
    backgroundColor: '#FFF9EC',
    borderColor: '#D4AF37',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
    marginRight: 8,
  },
  countBadge: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  countBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  slotPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  slotPillBarber: {
    backgroundColor: 'rgba(212, 175, 55, 0.14)',
    borderColor: 'rgba(212, 175, 55, 0.45)',
  },
  slotPillBeauty: {
    backgroundColor: '#F3E5AB',
    borderColor: '#D4AF37',
  },
  slotPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  slotPillTextBarber: {
    color: '#F5E08C',
  },
  slotPillTextBeauty: {
    color: '#78500B',
  },
  closeBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnBarber: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  closeBtnBeauty: {
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  closeBtnText: {
    color: '#D4D4D8',
    fontSize: 11,
    fontWeight: '800',
  },
  clientTitle: {
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 2,
  },
  textLight: {
    color: '#FFFFFF',
  },
  textDark: {
    color: '#111827',
  },
  serviceSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    marginBottom: 10,
  },
  subtextBarber: {
    color: '#CBD5E1',
  },
  subtextBeauty: {
    color: '#4B5563',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryBtn: {
    flex: 1.2,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnBarber: {
    backgroundColor: Theme.colors.barber.accent,
  },
  primaryBtnBeauty: {
    backgroundColor: '#D4AF37',
  },
  primaryBtnText: {
    color: '#0D0D11',
    fontSize: 12,
    fontWeight: '900',
  },
  whatsappBtn: {
    flex: 1,
    backgroundColor: '#10B981',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whatsappBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(212, 175, 55, 0.25)',
  },
  moreText: {
    fontSize: 11,
    fontWeight: '700',
  },
  markAllText: {
    fontSize: 11,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
});
