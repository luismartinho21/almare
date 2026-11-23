import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
} from 'react-native';
import { Service, ServiceScheduleConfig, StaffMember } from '../types';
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
  allStaffList?: StaffMember[];
  defaultStaffId?: string;
  onChangeDefaultStaffId?: (staffId: string | undefined) => void;
  allowedStaffIds?: string[];
  onChangeAllowedStaffIds?: (staffIds: string[] | undefined) => void;
  blocksOppositeBranch?: boolean;
  onChangeBlocksOppositeBranch?: (val: boolean) => void;
  requiresAllBranchStaff?: boolean;
  onChangeRequiresAllBranchStaff?: (val: boolean) => void;
  additionalBlockedStaffIds?: string[];
  onChangeAdditionalBlockedStaffIds?: (staffIds: string[] | undefined) => void;
  allServicesList?: Service[];
  currentServiceId?: string;
  blockedServiceIds?: string[];
  onChangeBlockedServiceIds?: (serviceIds: string[] | undefined) => void;
  sharedResource?: string;
  onChangeSharedResource?: (val: string | undefined) => void;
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
  allStaffList,
  defaultStaffId,
  onChangeDefaultStaffId,
  allowedStaffIds,
  onChangeAllowedStaffIds,
  blocksOppositeBranch = false,
  onChangeBlocksOppositeBranch,
  requiresAllBranchStaff = false,
  onChangeRequiresAllBranchStaff,
  additionalBlockedStaffIds,
  onChangeAdditionalBlockedStaffIds,
  allServicesList = [],
  currentServiceId,
  blockedServiceIds,
  onChangeBlockedServiceIds,
  sharedResource,
  onChangeSharedResource,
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
  const hasAnyExtraStaffBlocking = Boolean(
    blocksOppositeBranch ||
      requiresAllBranchStaff ||
      (additionalBlockedStaffIds && additionalBlockedStaffIds.length > 0)
  );
  const [extraStaffExpanded, setExtraStaffExpanded] = useState(hasAnyExtraStaffBlocking);
  const showExtraStaffOptions = extraStaffExpanded || hasAnyExtraStaffBlocking;
  const selectableAdditionalStaff = (allStaffList && allStaffList.length > 0 ? allStaffList : staffList).filter(
    m => m.status !== 'inactive'
  );
  const hasAnyBlockedServices = Boolean(
    blockedServiceIds && blockedServiceIds.length > 0
  );
  const [blockedServicesExpanded, setBlockedServicesExpanded] = useState(hasAnyBlockedServices);
  const showBlockedServicesOptions = blockedServicesExpanded || hasAnyBlockedServices;
  const selectableBlockedServices = allServicesList.filter(
    s => s.id !== currentServiceId && s.category.toLowerCase() !== 'extras'
  );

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

      {/* Seleção Unificada de Especialistas para este Serviço */}
      {(onChangeAllowedStaffIds || onChangeDefaultStaffId) && (
        <View style={[styles.staffSection, { borderTopColor: isDark ? 'rgba(156,163,175,0.18)' : 'rgba(156,163,175,0.28)' }]}>
          <Text style={[styles.sectionLabel, { color: subColor }]}>
            👤 QUEM PODE REALIZAR ESTE SERVIÇO?
          </Text>
          <Text style={[styles.hintText, { color: subColor }]}>
            Escolha se qualquer especialista da área pode atender, se abre logo em &quot;Sem preferência&quot;, ou selecione 1 ou mais colaboradores específicos (se escolher apenas 1, fica automaticamente pré-selecionado):
          </Text>
          {(() => {
            const effectiveSelectedIds =
              allowedStaffIds && allowedStaffIds.length > 0
                ? allowedStaffIds
                : defaultStaffId && defaultStaffId !== 'no_preference'
                ? [defaultStaffId]
                : [];
            const isAnySelected = effectiveSelectedIds.length === 0 && defaultStaffId !== 'no_preference';
            const isNoPrefSelected = effectiveSelectedIds.length === 0 && defaultStaffId === 'no_preference';

            return (
              <View style={styles.pillsRow}>
                <TouchableOpacity
                  style={[
                    styles.dayPill,
                    {
                      backgroundColor: isAnySelected ? accentColor : chipBg,
                      borderColor: isAnySelected ? accentColor : chipBorder,
                    },
                  ]}
                  onPress={() => {
                    onChangeAllowedStaffIds?.(undefined);
                    onChangeDefaultStaffId?.(undefined);
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.dayPillText, { color: isAnySelected ? '#111' : chipText }]}>
                    Qualquer especialista
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.dayPill,
                    {
                      backgroundColor: isNoPrefSelected ? accentColor : chipBg,
                      borderColor: isNoPrefSelected ? accentColor : chipBorder,
                    },
                  ]}
                  onPress={() => {
                    onChangeAllowedStaffIds?.(undefined);
                    onChangeDefaultStaffId?.('no_preference');
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.dayPillText, { color: isNoPrefSelected ? '#111' : chipText }]}>
                    Sem preferência
                  </Text>
                </TouchableOpacity>

                {staffList.map(member => {
                  const isAllowed = effectiveSelectedIds.includes(member.id);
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
                        const next = isAllowed
                          ? effectiveSelectedIds.filter(id => id !== member.id)
                          : [...effectiveSelectedIds, member.id];
                        onChangeAllowedStaffIds?.(next.length > 0 ? next : undefined);
                        onChangeDefaultStaffId?.(next.length === 1 ? next[0] : undefined);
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
            );
          })()}
        </View>
      )}

      {/* Pergunta direta: Este serviço ocupa/bloqueia mais algum funcionário? */}
      {(onChangeBlocksOppositeBranch ||
        onChangeRequiresAllBranchStaff ||
        onChangeAdditionalBlockedStaffIds ||
        onChangeSharedResource) && (
        <View style={[styles.staffSection, { borderTopColor: isDark ? 'rgba(156,163,175,0.18)' : 'rgba(156,163,175,0.28)' }]}>
          <Text style={[styles.sectionLabel, { color: subColor }]}>
            🛡️ ESTE SERVIÇO BLOQUEIA MAIS ALGUM FUNCIONÁRIO?
          </Text>
          <Text style={[styles.hintText, { color: subColor }]}>
            Indique se este serviço ocupa simultaneamente mais profissionais (ex.: 1 de cada ramo no Experience, os 2 barbeiros/esteticistas, ou colegas específicos):
          </Text>

          {(onChangeBlocksOppositeBranch ||
            onChangeRequiresAllBranchStaff ||
            onChangeAdditionalBlockedStaffIds) && (
            <View style={styles.modeRow}>
              <TouchableOpacity
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor: !showExtraStaffOptions ? accentColor : chipBg,
                    borderColor: !showExtraStaffOptions ? accentColor : chipBorder,
                  },
                ]}
                onPress={() => {
                  setExtraStaffExpanded(false);
                  onChangeBlocksOppositeBranch?.(false);
                  onChangeRequiresAllBranchStaff?.(false);
                  onChangeAdditionalBlockedStaffIds?.(undefined);
                }}
                activeOpacity={0.75}
              >
                <Text style={[styles.modeBtnText, { color: !showExtraStaffOptions ? '#111' : chipText }]}>
                  Não (Só 1)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor: showExtraStaffOptions ? accentColor : chipBg,
                    borderColor: showExtraStaffOptions ? accentColor : chipBorder,
                  },
                ]}
                onPress={() => setExtraStaffExpanded(true)}
                activeOpacity={0.75}
              >
                <Text style={[styles.modeBtnText, { color: showExtraStaffOptions ? '#111' : chipText }]}>
                  Sim (Bloqueia mais)
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {showExtraStaffOptions && (
            <View style={[styles.subBlock, { marginTop: 10 }]}>
              <Text style={[styles.hintText, { color: subColor }]}>
                Regras rápidas de equipa / ramo:
              </Text>
              <View style={styles.pillsRow}>
                {onChangeBlocksOppositeBranch && (
                  <TouchableOpacity
                    style={[
                      styles.dayPill,
                      {
                        backgroundColor: blocksOppositeBranch ? accentColor : chipBg,
                        borderColor: blocksOppositeBranch ? accentColor : chipBorder,
                      },
                    ]}
                    onPress={() => onChangeBlocksOppositeBranch(!blocksOppositeBranch)}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.dayPillText, { color: blocksOppositeBranch ? '#111' : chipText }]}>
                      {blocksOppositeBranch ? '✓ ' : ''}🤝 1 de cada lado (Barber + Beauty)
                    </Text>
                  </TouchableOpacity>
                )}

                {onChangeRequiresAllBranchStaff && (
                  <TouchableOpacity
                    style={[
                      styles.dayPill,
                      {
                        backgroundColor: requiresAllBranchStaff ? accentColor : chipBg,
                        borderColor: requiresAllBranchStaff ? accentColor : chipBorder,
                      },
                    ]}
                    onPress={() => onChangeRequiresAllBranchStaff(!requiresAllBranchStaff)}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.dayPillText, { color: requiresAllBranchStaff ? '#111' : chipText }]}>
                      {requiresAllBranchStaff ? '✓ ' : ''}👥 Os 2 / equipa do mesmo ramo
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {onChangeAdditionalBlockedStaffIds && selectableAdditionalStaff.length > 0 && (
                <View style={{ marginTop: 10 }}>
                  <Text style={[styles.hintText, { color: subColor }]}>
                    Ou selecione funcionário(s) específico(s) adicionais a bloquear automaticamente:
                  </Text>
                  <View style={styles.pillsRow}>
                    {selectableAdditionalStaff.map(member => {
                      const currentIds = additionalBlockedStaffIds || [];
                      const isBlocked = currentIds.includes(member.id);
                      const branchTag = member.branch === 'barber' ? 'Barber' : 'Beauty';
                      return (
                        <TouchableOpacity
                          key={`extra-block-${member.id}`}
                          style={[
                            styles.dayPill,
                            {
                              backgroundColor: isBlocked ? accentColor : chipBg,
                              borderColor: isBlocked ? accentColor : chipBorder,
                            },
                          ]}
                          onPress={() => {
                            const next = isBlocked
                              ? currentIds.filter(id => id !== member.id)
                              : [...currentIds, member.id];
                            onChangeAdditionalBlockedStaffIds(next.length > 0 ? next : undefined);
                          }}
                          activeOpacity={0.75}
                        >
                          <Text style={[styles.dayPillText, { color: isBlocked ? '#111' : chipText }]}>
                            {isBlocked ? '✓ ' : '+ '}{member.name} ({branchTag})
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>
          )}

          {onChangeSharedResource && (
            <View style={{ marginTop: 10 }}>
              <TouchableOpacity
                style={[
                  styles.dayPill,
                  {
                    alignSelf: 'flex-start',
                    backgroundColor: sharedResource === 'gabinete_beauty' ? accentColor : chipBg,
                    borderColor: sharedResource === 'gabinete_beauty' ? accentColor : chipBorder,
                  },
                ]}
                onPress={() =>
                  onChangeSharedResource(sharedResource === 'gabinete_beauty' ? undefined : 'gabinete_beauty')
                }
                activeOpacity={0.75}
              >
                <Text style={[styles.dayPillText, { color: sharedResource === 'gabinete_beauty' ? '#111' : chipText }]}>
                  {sharedResource === 'gabinete_beauty' ? '✓ ' : ''}🚪 Usa Gabinete Beauty (Pedicure / Facial)
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {/* Pergunta direta: Este serviço bloqueia outros serviços enquanto está a decorrer? */}
      {onChangeBlockedServiceIds && selectableBlockedServices.length > 0 && (
        <View style={[styles.staffSection, { borderTopColor: isDark ? 'rgba(156,163,175,0.18)' : 'rgba(156,163,175,0.28)' }]}>
          <Text style={[styles.sectionLabel, { color: subColor }]}>
            🚫 BLOQUEIA OUTROS SERVIÇOS EM SIMULTÂNEO?
          </Text>
          <Text style={[styles.hintText, { color: subColor }]}>
            Selecione os serviços que NÃO podem ser marcados ao mesmo tempo enquanto este serviço/experiência estiver a decorrer:
          </Text>

          <View style={styles.modeRow}>
            <TouchableOpacity
              style={[
                styles.modeBtn,
                {
                  backgroundColor: !showBlockedServicesOptions ? accentColor : chipBg,
                  borderColor: !showBlockedServicesOptions ? accentColor : chipBorder,
                },
              ]}
              onPress={() => {
                setBlockedServicesExpanded(false);
                onChangeBlockedServiceIds(undefined);
              }}
              activeOpacity={0.75}
            >
              <Text style={[styles.modeBtnText, { color: !showBlockedServicesOptions ? '#111' : chipText }]}>
                Não
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modeBtn,
                {
                  backgroundColor: showBlockedServicesOptions ? accentColor : chipBg,
                  borderColor: showBlockedServicesOptions ? accentColor : chipBorder,
                },
              ]}
              onPress={() => setBlockedServicesExpanded(true)}
              activeOpacity={0.75}
            >
              <Text style={[styles.modeBtnText, { color: showBlockedServicesOptions ? '#111' : chipText }]}>
                Sim (Bloquear serviços)
              </Text>
            </TouchableOpacity>
          </View>

          {showBlockedServicesOptions && (
            <View style={[styles.subBlock, { marginTop: 10 }]}>
              <Text style={[styles.hintText, { color: subColor }]}>
                Toque nos serviços que ficam bloqueados durante este horário (Barber e/ou Beauty):
              </Text>
              <View style={styles.pillsRow}>
                {selectableBlockedServices.map(serv => {
                  const currentIds = blockedServiceIds || [];
                  const isBlocked = currentIds.includes(serv.id);
                  const branchTag = serv.branch === 'barber' ? 'Barber' : 'Beauty';
                  return (
                    <TouchableOpacity
                      key={`block-serv-${serv.id}`}
                      style={[
                        styles.dayPill,
                        {
                          backgroundColor: isBlocked ? accentColor : chipBg,
                          borderColor: isBlocked ? accentColor : chipBorder,
                        },
                      ]}
                      onPress={() => {
                        const next = isBlocked
                          ? currentIds.filter(id => id !== serv.id)
                          : [...currentIds, serv.id];
                        onChangeBlockedServiceIds(next.length > 0 ? next : undefined);
                      }}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.dayPillText, { color: isBlocked ? '#111' : chipText }]}>
                        {isBlocked ? '🚫 ' : '+ '}{serv.name} ({branchTag})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}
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
