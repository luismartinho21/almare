import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Modal,
  Pressable,
  Image,
} from 'react-native';
import { Appointment, SalonBranch, StaffMember } from '../types';

export type CalendarViewMode = 'day' | '3days' | 'week';

interface GestorAgendaCalendarProps {
  branch: SalonBranch;
  appointments: Appointment[];
  staff: StaffMember[];
  onReschedule?: (appointment: Appointment) => void;
  onComplete?: (appointment: Appointment) => void;
  onCancel?: (appointment: Appointment) => void;
  onSelectAppointment?: (appointment: Appointment) => void;
}

const START_HOUR = 9; // 09:00
const END_HOUR = 21; // 21:00
const HOUR_HEIGHT = 68; // px per hour
const TIME_COL_WIDTH = 48;

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const toDateKey = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const addDays = (d: Date, delta: number): Date => {
  const next = new Date(d);
  next.setDate(next.getDate() + delta);
  return next;
};

const parseTimeToMinutes = (timeSlot: string): number => {
  const [hStr, mStr] = (timeSlot || '09:00').split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return START_HOUR * 60;
  return h * 60 + m;
};

const formatShortDatePT = (d: Date): string =>
  `${WEEKDAYS_PT[d.getDay()]}, ${d.getDate()} ${MONTHS_PT[d.getMonth()]}`;

const STAFF_BLOCK_PALETTE = [
  { bg: '#2563EB', border: '#60A5FA', text: '#FFFFFF' }, // Blue
  { bg: '#B45309', border: '#F59E0B', text: '#FFFFFF' }, // Amber/Gold
  { bg: '#0F766E', border: '#2DD4BF', text: '#FFFFFF' }, // Teal
  { bg: '#6D28D9', border: '#A78BFA', text: '#FFFFFF' }, // Purple
  { bg: '#9F1239', border: '#FB7185', text: '#FFFFFF' }, // Rose
  { bg: '#3F6212', border: '#A3E635', text: '#FFFFFF' }, // Olive
];

export const GestorAgendaCalendar: React.FC<GestorAgendaCalendarProps> = ({
  branch,
  appointments,
  staff,
  onReschedule,
  onComplete,
  onCancel,
  onSelectAppointment,
}) => {
  const isBarber = branch === 'barber';
  const [viewMode, setViewMode] = useState<CalendarViewMode>('day');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [selectedStaffFilter, setSelectedStaffFilter] = useState<string>('all');
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [gridContainerWidth, setGridContainerWidth] = useState<number>(0);

  const colors = useMemo(
    () =>
      isBarber
        ? {
            bg: '#111116',
            card: '#18181F',
            border: '#2A2A35',
            gridLine: '#23232E',
            gridHalfLine: '#1B1B24',
            text: '#F8FAFC',
            subtext: '#9CA3AF',
            accent: '#D4AF37',
            accentBg: 'rgba(212, 175, 55, 0.16)',
            pillBg: '#1F1F28',
          }
        : {
            bg: '#FAF7F2',
            card: '#FFFFFF',
            border: '#E7DFD3',
            gridLine: '#ECE4D8',
            gridHalfLine: '#F4EFE7',
            text: '#1F2937',
            subtext: '#6B7280',
            accent: '#B8860B',
            accentBg: 'rgba(184, 134, 11, 0.12)',
            pillBg: '#F3EDE3',
          },
    [isBarber]
  );

  const activeStaff = useMemo(
    () => staff.filter(s => s.branch === branch),
    [staff, branch]
  );

  const staffColorMap = useMemo(() => {
    const map: Record<string, (typeof STAFF_BLOCK_PALETTE)[number]> = {};
    activeStaff.forEach((s, idx) => {
      map[s.id] = STAFF_BLOCK_PALETTE[idx % STAFF_BLOCK_PALETTE.length];
    });
    return map;
  }, [activeStaff]);

  const visibleDates = useMemo(() => {
    const count = viewMode === 'day' ? 1 : viewMode === '3days' ? 3 : 7;
    return Array.from({ length: count }, (_, idx) => addDays(anchorDate, idx));
  }, [anchorDate, viewMode]);

  const visibleDateKeys = useMemo(() => new Set(visibleDates.map(toDateKey)), [visibleDates]);

  const branchAppointments = useMemo(() => {
    return appointments.filter(a => {
      if (a.branch !== branch) return false;
      if (a.status === 'cancelled') return false;
      if (!visibleDateKeys.has(a.date)) return false;
      if (viewMode !== 'day' && selectedStaffFilter !== 'all' && a.staffId !== selectedStaffFilter) {
        return false;
      }
      return true;
    });
  }, [appointments, branch, visibleDateKeys, viewMode, selectedStaffFilter]);

  const hours = useMemo(
    () => Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i),
    []
  );

  const handleStepDate = (direction: -1 | 1) => {
    const step = viewMode === 'day' ? 1 : viewMode === '3days' ? 3 : 7;
    setAnchorDate(prev => addDays(prev, direction * step));
  };

  const rangeLabel = useMemo(() => {
    if (visibleDates.length === 1) {
      return formatShortDatePT(visibleDates[0]);
    }
    const first = visibleDates[0];
    const last = visibleDates[visibleDates.length - 1];
    return `${first.getDate()} ${MONTHS_PT[first.getMonth()]} – ${last.getDate()} ${MONTHS_PT[last.getMonth()]}`;
  }, [visibleDates]);

  const getBlockColors = (app: Appointment) => {
    if (app.status === 'completed') {
      return { bg: '#15803D', border: '#4ADE80', text: '#FFFFFF' };
    }
    if (app.experienceSelection) {
      return { bg: '#7E22CE', border: '#C084FC', text: '#FFFFFF' };
    }
    return staffColorMap[app.staffId] || STAFF_BLOCK_PALETTE[0];
  };

  const totalGridHeight = (END_HOUR - START_HOUR) * HOUR_HEIGHT;

  // Columns: in Day mode -> 1 column per staff member (Noona HQ style);
  // in 3-Day / Week mode -> 1 column per date.
  const columns = useMemo(() => {
    if (viewMode === 'day') {
      const dateKey = toDateKey(visibleDates[0]);
      const cols = activeStaff.map(member => ({
        key: member.id,
        title: member.name,
        subtitle: member.roleTitle,
        avatar: member.avatar,
        appointments: branchAppointments.filter(a => a.date === dateKey && a.staffId === member.id),
      }));
      // Fallback if there are appointments with a staffId not in activeStaff
      const knownIds = new Set(activeStaff.map(s => s.id));
      const unassigned = branchAppointments.filter(a => a.date === dateKey && !knownIds.has(a.staffId));
      if (unassigned.length > 0 || cols.length === 0) {
        cols.push({
          key: 'other',
          title: 'Equipa',
          subtitle: 'Geral',
          avatar: '',
          appointments: unassigned,
        });
      }
      return cols;
    }

    return visibleDates.map(d => {
      const key = toDateKey(d);
      const isToday = key === toDateKey(new Date());
      return {
        key,
        title: `${WEEKDAYS_PT[d.getDay()]} ${d.getDate()}`,
        subtitle: isToday ? 'Hoje' : MONTHS_PT[d.getMonth()],
        avatar: '',
        appointments: branchAppointments.filter(a => a.date === key),
      };
    });
  }, [viewMode, visibleDates, activeStaff, branchAppointments]);

  const minColWidth = viewMode === 'day' ? 156 : viewMode === '3days' ? 140 : 124;
  const colWidth = useMemo(() => {
    const colCount = Math.max(1, columns.length);
    const available = gridContainerWidth - TIME_COL_WIDTH - 2;
    if (available > colCount * minColWidth) {
      return Math.floor(available / colCount);
    }
    return minColWidth;
  }, [gridContainerWidth, columns.length, minColWidth]);

  return (
    <View
      style={[styles.container, { backgroundColor: colors.card, borderColor: colors.border }]}
      onLayout={e => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - gridContainerWidth) > 1) {
          setGridContainerWidth(w);
        }
      }}
    >
      {/* Top Toolbar: View Switcher + Date Nav */}
      <View style={[styles.toolbar, { borderBottomColor: colors.border }]}>
        <View style={styles.modeRow}>
          {(
            [
              { id: 'day', label: 'Dia' },
              { id: '3days', label: '3 Dias' },
              { id: 'week', label: 'Semana' },
            ] as const
          ).map(opt => {
            const active = viewMode === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor: active ? colors.accent : colors.pillBg,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
                onPress={() => setViewMode(opt.id)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.modeBtnText,
                    { color: active ? '#111116' : colors.text },
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.navRow}>
          <TouchableOpacity
            style={[styles.navArrowBtn, { backgroundColor: colors.pillBg, borderColor: colors.border }]}
            onPress={() => handleStepDate(-1)}
          >
            <Text style={[styles.navArrowText, { color: colors.text }]}>‹</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.todayBtn, { backgroundColor: colors.accentBg, borderColor: colors.accent }]}
            onPress={() => setAnchorDate(new Date())}
          >
            <Text style={[styles.todayBtnText, { color: colors.accent }]}>Hoje</Text>
          </TouchableOpacity>

          <Text style={[styles.rangeLabel, { color: colors.text }]} numberOfLines={1}>
            {rangeLabel}
          </Text>

          <TouchableOpacity
            style={[styles.navArrowBtn, { backgroundColor: colors.pillBg, borderColor: colors.border }]}
            onPress={() => handleStepDate(1)}
          >
            <Text style={[styles.navArrowText, { color: colors.text }]}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Staff Filter Bar (in 3-Day / Week modes) */}
        {viewMode !== 'day' && activeStaff.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={true}
            contentContainerStyle={styles.staffFilterRow}
          >
            <TouchableOpacity
              style={[
                styles.staffFilterChip,
                {
                  backgroundColor: selectedStaffFilter === 'all' ? colors.accent : colors.pillBg,
                  borderColor: selectedStaffFilter === 'all' ? colors.accent : colors.border,
                },
              ]}
              onPress={() => setSelectedStaffFilter('all')}
            >
              <Text
                style={[
                  styles.staffFilterText,
                  { color: selectedStaffFilter === 'all' ? '#111116' : colors.text },
                ]}
              >
                Todos ({branchAppointments.length})
              </Text>
            </TouchableOpacity>
            {activeStaff.map(member => {
              const active = selectedStaffFilter === member.id;
              return (
                <TouchableOpacity
                  key={member.id}
                  style={[
                    styles.staffFilterChip,
                    {
                      backgroundColor: active ? colors.accent : colors.pillBg,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                  onPress={() => setSelectedStaffFilter(member.id)}
                >
                  <Text
                    style={[
                      styles.staffFilterText,
                      { color: active ? '#111116' : colors.text },
                    ]}
                  >
                    {member.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Schedule Grid: Natural Horizontal Scroll (Hours + Days/Staff together, no trapped vertical scroll) */}
      <ScrollView horizontal showsHorizontalScrollIndicator={true}>
        <View>
          {/* Column Headers (Hora + Days / Staff) */}
          <View style={[styles.headerRow, { height: 52, borderBottomColor: colors.border }]}>
            <View style={{ width: TIME_COL_WIDTH, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={[styles.timeLabelText, { color: colors.accent, fontWeight: '800' }]}>
                Hora
              </Text>
            </View>
            {columns.map(col => (
              <View
                key={col.key}
                style={[
                  styles.colHeader,
                  { width: colWidth, borderLeftColor: colors.border },
                ]}
              >
                {col.avatar ? (
                  <Image source={{ uri: col.avatar }} style={styles.colAvatar} />
                ) : null}
                <View style={{ flex: 1 }}>
                  <Text style={[styles.colTitle, { color: colors.text }]} numberOfLines={1}>
                    {col.title}
                  </Text>
                  <Text style={[styles.colSubtitle, { color: colors.subtext }]} numberOfLines={1}>
                    {col.subtitle} • {col.appointments.length}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          {/* Time Rows + Columns */}
          <View style={{ flexDirection: 'row', height: totalGridHeight + 24 }}>
            <View style={{ width: TIME_COL_WIDTH, position: 'relative' }}>
              {hours.map(h => (
                <View
                  key={h}
                  style={[
                    styles.timeLabelCell,
                    { top: (h - START_HOUR) * HOUR_HEIGHT },
                  ]}
                >
                  <Text style={[styles.timeLabelText, { color: colors.subtext }]}>
                    {String(h).padStart(2, '0')}:00
                  </Text>
                </View>
              ))}
            </View>

            {columns.map(col => (
              <View
                key={col.key}
                style={[
                  styles.gridColumn,
                  {
                    width: colWidth,
                    height: totalGridHeight,
                    borderLeftColor: colors.border,
                  },
                ]}
              >
                {/* Hour & half-hour horizontal lines */}
                {hours.map(h => {
                  const top = (h - START_HOUR) * HOUR_HEIGHT;
                  return (
                    <React.Fragment key={h}>
                      <View
                        style={[
                          styles.hourLine,
                          { top, backgroundColor: colors.gridLine },
                        ]}
                      />
                      {h < END_HOUR && (
                        <View
                          style={[
                            styles.halfHourLine,
                            { top: top + HOUR_HEIGHT / 2, backgroundColor: colors.gridHalfLine },
                          ]}
                        />
                      )}
                    </React.Fragment>
                  );
                })}

                {/* Appointment Blocks */}
                {col.appointments.map(app => {
                  const startMin = parseTimeToMinutes(app.timeSlot);
                  const offsetMin = Math.max(0, startMin - START_HOUR * 60);
                  const duration = Math.max(20, app.serviceDuration || 30);
                  const top = (offsetMin / 60) * HOUR_HEIGHT;
                  const height = Math.max(28, (duration / 60) * HOUR_HEIGHT - 2);
                  const blockColors = getBlockColors(app);

                  return (
                    <TouchableOpacity
                      key={app.id}
                      style={[
                        styles.appointmentBlock,
                        {
                          top,
                          height,
                          backgroundColor: blockColors.bg,
                          borderLeftColor: blockColors.border,
                        },
                      ]}
                      onPress={() => {
                        if (onSelectAppointment) {
                          onSelectAppointment(app);
                        } else {
                          setSelectedAppointment(app);
                        }
                      }}
                      activeOpacity={0.85}
                    >
                      <Text
                        style={[styles.blockClient, { color: blockColors.text }]}
                        numberOfLines={1}
                      >
                        {app.clientName}
                      </Text>
                      <Text
                        style={[styles.blockMeta, { color: blockColors.text }]}
                        numberOfLines={1}
                      >
                        {app.timeSlot} ({duration}m)
                        {viewMode !== 'day' ? ` • ${app.staffName.split(' ')[0]}` : ''}
                      </Text>
                      {height >= 44 && (
                        <Text
                          style={[styles.blockService, { color: blockColors.text }]}
                          numberOfLines={1}
                        >
                          {app.serviceName}
                        </Text>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* Appointment Detail Modal */}
      <Modal
        visible={Boolean(selectedAppointment)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedAppointment(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedAppointment(null)} />
          {selectedAppointment && (
            <View
              style={[
                styles.modalCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: colors.accent }]}>
                {selectedAppointment.id} • {selectedAppointment.timeSlot}
              </Text>
              <Text style={[styles.modalClient, { color: colors.text }]}>
                {selectedAppointment.clientName}
              </Text>
              <Text style={[styles.modalDetail, { color: colors.subtext }]}>
                📞 {selectedAppointment.clientPhone}
              </Text>
              <Text style={[styles.modalDetail, { color: colors.text }]}>
                ✂️ {selectedAppointment.serviceName} ({selectedAppointment.serviceDuration} min)
              </Text>
              <Text style={[styles.modalDetail, { color: colors.subtext }]}>
                👤 {selectedAppointment.staffName} • 📅 {selectedAppointment.date}
              </Text>
              <Text style={[styles.modalDetail, { color: colors.accent, fontWeight: '700' }]}>
                💶 {selectedAppointment.servicePrice.toFixed(2)} € •{' '}
                {selectedAppointment.paymentStatus === 'paid'
                  ? 'Pago 100%'
                  : selectedAppointment.paymentStatus === 'deposit_paid'
                  ? 'Sinal Pago'
                  : 'Pagamento Pendente'}
              </Text>

              <View style={styles.modalActions}>
                {onReschedule && selectedAppointment.status === 'confirmed' && (
                  <TouchableOpacity
                    style={[styles.modalBtn, { backgroundColor: colors.accent }]}
                    onPress={() => {
                      const target = selectedAppointment;
                      setSelectedAppointment(null);
                      onReschedule(target);
                    }}
                  >
                    <Text style={styles.modalBtnDarkText}>📅 Remarcar</Text>
                  </TouchableOpacity>
                )}
                {onComplete && selectedAppointment.status === 'confirmed' && (
                  <TouchableOpacity
                    style={[styles.modalBtn, { backgroundColor: '#15803D' }]}
                    onPress={() => {
                      const target = selectedAppointment;
                      setSelectedAppointment(null);
                      onComplete(target);
                    }}
                  >
                    <Text style={styles.modalBtnLightText}>✓ Concluir</Text>
                  </TouchableOpacity>
                )}
                {onCancel && selectedAppointment.status === 'confirmed' && (
                  <TouchableOpacity
                    style={[styles.modalBtn, { backgroundColor: '#B91C1C' }]}
                    onPress={() => {
                      const target = selectedAppointment;
                      setSelectedAppointment(null);
                      onCancel(target);
                    }}
                  >
                    <Text style={styles.modalBtnLightText}>✕ Cancelar</Text>
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                style={[styles.closeBtn, { borderColor: colors.border }]}
                onPress={() => setSelectedAppointment(null)}
              >
                <Text style={[styles.closeBtnText, { color: colors.subtext }]}>Fechar</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 16,
  },
  toolbar: {
    padding: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  modeBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  navArrowBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowText: {
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
  todayBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  todayBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  rangeLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '700',
  },
  staffFilterRow: {
    flexDirection: 'row',
    gap: 6,
    paddingTop: 2,
  },
  staffFilterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
  },
  staffFilterText: {
    fontSize: 11,
    fontWeight: '700',
  },
  headerRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  colHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderLeftWidth: 1,
  },
  colAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  colTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  colSubtitle: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  timeLabelCell: {
    position: 'absolute',
    left: 4,
    right: 4,
    transform: [{ translateY: -7 }],
  },
  timeLabelText: {
    fontSize: 10,
    fontWeight: '600',
  },
  gridColumn: {
    position: 'relative',
    borderLeftWidth: 1,
  },
  hourLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
  },
  halfHourLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    opacity: 0.65,
  },
  appointmentBlock: {
    position: 'absolute',
    left: 3,
    right: 3,
    borderRadius: 7,
    borderLeftWidth: 4,
    paddingHorizontal: 6,
    paddingVertical: 3,
    overflow: 'hidden',
    elevation: 2,
  },
  blockClient: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  blockMeta: {
    fontSize: 10,
    fontWeight: '600',
    opacity: 0.92,
  },
  blockService: {
    fontSize: 10,
    fontWeight: '500',
    opacity: 0.88,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 8,
  },
  modalTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  modalClient: {
    fontSize: 18,
    fontWeight: '800',
  },
  modalDetail: {
    fontSize: 13,
  },
  modalActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  modalBtn: {
    flex: 1,
    minWidth: 95,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  modalBtnDarkText: {
    color: '#111116',
    fontSize: 12,
    fontWeight: '800',
  },
  modalBtnLightText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  closeBtn: {
    marginTop: 6,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  closeBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
