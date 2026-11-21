import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
} from 'react-native';
import { ServiceScheduleConfig, StaffMember } from '../types';
import {
  ALL_WORKING_SLOTS,
  formatServiceScheduleSummary,
  getOffsetDateString,
} from '../utils/scheduleHelper';

interface ServiceScheduleEditorProps {
  value?: ServiceScheduleConfig;
  onChange: (next: ServiceScheduleConfig | undefined) => void;
  variant?: 'dark' | 'light';
  accentColor?: string;
  staffList?: StaffMember[];
  defaultStaffId?: string;
  onChangeDefaultStaffId?: (staffId: string | undefined) => void;
  allowedStaffIds?: string[];
  onChangeAllowedStaffIds?: (staffIds: string[] | undefined) => void;
}

const WEEKDAYS = [
  { id: 2, label: 'Ter' },
  { id: 3, label: 'Qua' },
  { id: 4, label: 'Qui' },
  { id: 5, label: 'Sex' },
  { id: 6, label: 'Sáb' },
];

const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export const ServiceScheduleEditor: React.FC<ServiceScheduleEditorProps> = ({
  value,
  onChange,
  variant = 'dark',
  accentColor = '#D4AF37',
  staffList = [],
  defaultStaffId,
  onChangeDefaultStaffId,
  allowedStaffIds,
  onChangeAllowedStaffIds,
}) => {
  const isDark = variant === 'dark';
  const enabled = Boolean(value?.enabled);
  const mode = value?.mode || 'weekly';
  const weekdays = value?.weekdays || [];
  const monthDays = value?.monthDays || [];
  const specificDates = value?.specificDates || [];
  const allowedSlots = value?.allowedSlots || [];

  const [dateInput, setDateInput] = useState(() => getOffsetDateString(1));
  const [dateError, setDateError] = useState('');

  const update = (patch: Partial<ServiceScheduleConfig>) => {
    onChange({
      enabled: true,
      mode,
      weekdays,
      monthDays,
      specificDates,
      allowedSlots,
      ...patch,
    });
  };

  const handleToggleEnabled = () => {
    if (enabled) {
      onChange(undefined);
    } else {
      onChange({
        enabled: true,
        mode: 'weekly',
        weekdays: [2, 3, 4, 5, 6],
        monthDays: [],
        specificDates: [],
        allowedSlots: [],
      });
    }
  };

  const toggleWeekday = (dayId: number) => {
    const next = weekdays.includes(dayId)
      ? weekdays.filter(d => d !== dayId)
      : [...weekdays, dayId].sort((a, b) => a - b);
    update({ weekdays: next });
  };

  const toggleMonthDay = (dayNum: number) => {
    const next = monthDays.includes(dayNum)
      ? monthDays.filter(d => d !== dayNum)
      : [...monthDays, dayNum].sort((a, b) => a - b);
    update({ monthDays: next });
  };

  const handleAddSpecificDate = () => {
    const raw = dateInput.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      setDateError('Use o formato AAAA-MM-DD (ex: 2026-12-05)');
      return;
    }
    const parsed = new Date(raw + 'T12:00:00');
    if (Number.isNaN(parsed.getTime())) {
      setDateError('Data inválida.');
      return;
    }
    setDateError('');
    if (!specificDates.includes(raw)) {
      update({ specificDates: [...specificDates, raw].sort() });
    }
  };

  const removeSpecificDate = (d: string) => {
    update({ specificDates: specificDates.filter(x => x !== d) });
  };

  const toggleSlot = (slot: string) => {
    const next = allowedSlots.includes(slot)
      ? allowedSlots.filter(s => s !== slot)
      : [...allowedSlots, slot].sort();
    update({ allowedSlots: next });
  };

  const summary = enabled ? formatServiceScheduleSummary(value) : '';

  const boxBg = isDark ? '#181820' : '#F9F6EE';
  const boxBorder = isDark ? '#2E2E3E' : '#E5DEC9';
  const titleColor = isDark ? '#F3F4F6' : '#1F2937';
  const subColor = isDark ? '#9CA3AF' : '#6B7280';
  const chipBg = isDark ? '#242430' : '#FFFFFF';
  const chipBorder = isDark ? '#353545' : '#D6CFC0';
  const chipText = isDark ? '#D1D5DB' : '#374151';

  return (
    <View style={[styles.wrapper, { backgroundColor: boxBg, borderColor: enabled ? accentColor : boxBorder }]}>
      <TouchableOpacity
        style={styles.toggleRow}
        onPress={handleToggleEnabled}
        activeOpacity={0.75}
      >
        <View style={{ flex: 1, marginRight: 10 }}>
          <Text style={[styles.toggleTitle, { color: titleColor }]}>
            📅 Horários Específicos deste Serviço
          </Text>
          <Text style={[styles.toggleSub, { color: subColor }]}>
            Ative para definir se este serviço só existe em certos dias da semana, dias do mês ou horas específicas.
          </Text>
        </View>
        <View
          style={[
            styles.switchTrack,
            { backgroundColor: enabled ? accentColor : isDark ? '#323242' : '#D1D5DB' },
          ]}
        >
          <View style={[styles.switchThumb, enabled && styles.switchThumbOn]} />
        </View>
      </TouchableOpacity>

      {enabled && (
        <View style={styles.body}>
          {/* Modo: Semanal / Mensal / Datas Específicas */}
          <Text style={[styles.sectionLabel, { color: subColor }]}>FREQUÊNCIA / DIAS</Text>
          <View style={styles.modeRow}>
            {(
              [
                { id: 'weekly', label: 'Semanal' },
                { id: 'monthly', label: 'Mensal' },
                { id: 'specific_dates', label: 'Datas Exatas' },
              ] as const
            ).map(m => {
              const active = mode === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  style={[
                    styles.modeBtn,
                    { backgroundColor: active ? accentColor : chipBg, borderColor: active ? accentColor : chipBorder },
                  ]}
                  onPress={() => update({ mode: m.id })}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modeBtnText, { color: active ? '#111' : chipText }]}>
                    {m.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {mode === 'weekly' && (
            <View style={styles.subBlock}>
              <Text style={[styles.hintText, { color: subColor }]}>
                Escolha os dias da semana em que este serviço está disponível:
              </Text>
              <View style={styles.pillsRow}>
                {WEEKDAYS.map(d => {
                  const active = weekdays.includes(d.id);
                  return (
                    <TouchableOpacity
                      key={d.id}
                      style={[
                        styles.dayPill,
                        { backgroundColor: active ? accentColor : chipBg, borderColor: active ? accentColor : chipBorder },
                      ]}
                      onPress={() => toggleWeekday(d.id)}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.dayPillText, { color: active ? '#111' : chipText }]}>
                        {d.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {mode === 'monthly' && (
            <View style={styles.subBlock}>
              <Text style={[styles.hintText, { color: subColor }]}>
                Toque nos dias do mês em que o serviço abre (repete todos os meses):
              </Text>
              <View style={styles.monthGrid}>
                {MONTH_DAYS.map(dayNum => {
                  const active = monthDays.includes(dayNum);
                  return (
                    <TouchableOpacity
                      key={dayNum}
                      style={[
                        styles.monthDayBtn,
                        { backgroundColor: active ? accentColor : chipBg, borderColor: active ? accentColor : chipBorder },
                      ]}
                      onPress={() => toggleMonthDay(dayNum)}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.monthDayText, { color: active ? '#111' : chipText }]}>
                        {dayNum}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {mode === 'specific_dates' && (
            <View style={styles.subBlock}>
              <Text style={[styles.hintText, { color: subColor }]}>
                Adicione as datas exatas (formato AAAA-MM-DD):
              </Text>
              <View style={styles.dateAddRow}>
                <TextInput
                  style={[
                    styles.dateInput,
                    { backgroundColor: chipBg, borderColor: chipBorder, color: titleColor },
                  ]}
                  value={dateInput}
                  onChangeText={t => {
                    setDateInput(t);
                    if (dateError) setDateError('');
                  }}
                  placeholder="2026-12-05"
                  placeholderTextColor={subColor}
                />
                <TouchableOpacity
                  style={[styles.addDateBtn, { backgroundColor: accentColor }]}
                  onPress={handleAddSpecificDate}
                  activeOpacity={0.8}
                >
                  <Text style={styles.addDateBtnText}>+ Adicionar</Text>
                </TouchableOpacity>
              </View>
              {dateError ? <Text style={styles.errorText}>{dateError}</Text> : null}
              <View style={styles.pillsRow}>
                {specificDates.length === 0 ? (
                  <Text style={[styles.hintText, { color: subColor, fontStyle: 'italic' }]}>
                    Nenhuma data adicionada ainda.
                  </Text>
                ) : (
                  specificDates.map(d => (
                    <TouchableOpacity
                      key={d}
                      style={[styles.dateChip, { backgroundColor: chipBg, borderColor: accentColor }]}
                      onPress={() => removeSpecificDate(d)}
                    >
                      <Text style={[styles.dateChipText, { color: titleColor }]}>{d} ✕</Text>
                    </TouchableOpacity>
                  ))
                )}
              </View>
            </View>
          )}

          {/* Horários específicos (opcional) */}
          <View style={styles.slotsHeaderRow}>
            <Text style={[styles.sectionLabel, { color: subColor, marginBottom: 0 }]}>
              HORÁRIOS PERMITIDOS
            </Text>
            <TouchableOpacity
              onPress={() => update({ allowedSlots: [] })}
              activeOpacity={0.75}
            >
              <Text style={[styles.clearSlotsText, { color: allowedSlots.length === 0 ? accentColor : subColor }]}>
                {allowedSlots.length === 0 ? '✓ Todos os horários' : 'Usar todos'}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.hintText, { color: subColor }]}>
            Toque nas horas específicas ou deixe sem seleção para permitir todo o horário do salão:
          </Text>
          <View style={styles.slotsGrid}>
            {ALL_WORKING_SLOTS.map(slot => {
              const active = allowedSlots.includes(slot);
              return (
                <TouchableOpacity
                  key={slot}
                  style={[
                    styles.slotPill,
                    { backgroundColor: active ? accentColor : chipBg, borderColor: active ? accentColor : chipBorder },
                  ]}
                  onPress={() => toggleSlot(slot)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.slotPillText, { color: active ? '#111' : chipText }]}>
                    {slot}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {summary ? (
            <View style={[styles.summaryBox, { backgroundColor: isDark ? '#252117' : '#F7EFE0', borderColor: accentColor }]}>
              <Text style={[styles.summaryText, { color: isDark ? '#FDE68A' : '#785610' }]}>
                📅 {summary}
              </Text>
            </View>
          ) : null}
        </View>
      )}

      {/* Restrição de Especialistas Autorizados para este Serviço */}
      {onChangeAllowedStaffIds && (
        <View style={[styles.staffSection, { borderTopColor: isDark ? 'rgba(156,163,175,0.18)' : 'rgba(156,163,175,0.28)' }]}>
          <Text style={[styles.sectionLabel, { color: subColor }]}>
            🔒 QUEM PODE REALIZAR ESTE SERVIÇO?
          </Text>
          <Text style={[styles.hintText, { color: subColor }]}>
            Escolha se qualquer especialista da área pode atender ou restrinja apenas a colaboradores específicos (ideal para Experiências e serviços técnicos):
          </Text>
          <View style={styles.pillsRow}>
            <TouchableOpacity
              style={[
                styles.dayPill,
                {
                  backgroundColor: !allowedStaffIds || allowedStaffIds.length === 0 ? accentColor : chipBg,
                  borderColor: !allowedStaffIds || allowedStaffIds.length === 0 ? accentColor : chipBorder,
                },
              ]}
              onPress={() => onChangeAllowedStaffIds(undefined)}
              activeOpacity={0.75}
            >
              <Text style={[styles.dayPillText, { color: !allowedStaffIds || allowedStaffIds.length === 0 ? '#111' : chipText }]}>
                Qualquer especialista da área
              </Text>
            </TouchableOpacity>

            {staffList.map(member => {
              const isAllowed = Boolean(allowedStaffIds?.includes(member.id));
              return (
                <TouchableOpacity
                  key={`allow-${member.id}`}
                  style={[
                    styles.dayPill,
                    {
                      backgroundColor: isAllowed ? accentColor : chipBg,
                      borderColor: isAllowed ? accentColor : chipBorder,
                    },
                  ]}
                  onPress={() => {
                    const current = allowedStaffIds || [];
                    const next = isAllowed
                      ? current.filter(id => id !== member.id)
                      : [...current, member.id];
                    onChangeAllowedStaffIds(next.length > 0 ? next : undefined);
                    if (next.length === 1 && onChangeDefaultStaffId) {
                      onChangeDefaultStaffId(next[0]);
                    }
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.dayPillText, { color: isAllowed ? '#111' : chipText }]}>
                    {isAllowed ? '✓ ' : ''}{member.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* Pré-seleção de Especialista para este Serviço */}
      {onChangeDefaultStaffId && (
        <View style={[styles.staffSection, { borderTopColor: isDark ? 'rgba(156,163,175,0.18)' : 'rgba(156,163,175,0.28)' }]}>
          <Text style={[styles.sectionLabel, { color: subColor }]}>
            👤 ESPECIALISTA PRÉ-SELECIONADO (OPCIONAL)
          </Text>
          <Text style={[styles.hintText, { color: subColor }]}>
            Defina se este serviço abre automaticamente com um especialista específico ou em &quot;Sem preferência&quot;:
          </Text>
          <View style={styles.pillsRow}>
            <TouchableOpacity
              style={[
                styles.dayPill,
                {
                  backgroundColor: !defaultStaffId ? accentColor : chipBg,
                  borderColor: !defaultStaffId ? accentColor : chipBorder,
                },
              ]}
              onPress={() => onChangeDefaultStaffId(undefined)}
              activeOpacity={0.75}
            >
              <Text style={[styles.dayPillText, { color: !defaultStaffId ? '#111' : chipText }]}>
                Cliente escolhe
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.dayPill,
                {
                  backgroundColor: defaultStaffId === 'no_preference' ? accentColor : chipBg,
                  borderColor: defaultStaffId === 'no_preference' ? accentColor : chipBorder,
                },
              ]}
              onPress={() => onChangeDefaultStaffId('no_preference')}
              activeOpacity={0.75}
            >
              <Text style={[styles.dayPillText, { color: defaultStaffId === 'no_preference' ? '#111' : chipText }]}>
                Sem preferência
              </Text>
            </TouchableOpacity>

            {staffList.map(member => {
              const active = defaultStaffId === member.id;
              return (
                <TouchableOpacity
                  key={member.id}
                  style={[
                    styles.dayPill,
                    {
                      backgroundColor: active ? accentColor : chipBg,
                      borderColor: active ? accentColor : chipBorder,
                    },
                  ]}
                  onPress={() => onChangeDefaultStaffId(member.id)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.dayPillText, { color: active ? '#111' : chipText }]}>
                    {member.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  toggleTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  toggleSub: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  switchTrack: {
    width: 44,
    height: 24,
    borderRadius: 12,
    padding: 2,
    justifyContent: 'center',
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFF',
  },
  switchThumbOn: {
    alignSelf: 'flex-end',
  },
  body: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(156,163,175,0.2)',
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  modeBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  subBlock: {
    marginBottom: 12,
  },
  hintText: {
    fontSize: 11,
    marginBottom: 6,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dayPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  dayPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  monthDayBtn: {
    width: 34,
    height: 30,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthDayText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  dateAddRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  dateInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
  },
  addDateBtn: {
    paddingHorizontal: 12,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addDateBtnText: {
    color: '#111',
    fontSize: 12,
    fontWeight: '800',
  },
  errorText: {
    color: '#EF4444',
    fontSize: 11,
    marginBottom: 6,
  },
  dateChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  dateChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  slotsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  clearSlotsText: {
    fontSize: 11,
    fontWeight: '800',
  },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  slotPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
    borderWidth: 1,
  },
  slotPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  summaryBox: {
    marginTop: 10,
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  summaryText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  staffSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
  },
});
