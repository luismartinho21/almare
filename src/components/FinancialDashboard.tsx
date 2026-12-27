import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  Modal,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { SalonBranch, Appointment } from '../types';
import { GestorAppointmentDetailModal } from './GestorAppointmentDetailModal';
import { Theme } from '../constants/theme';
import { getTodayDateString, getOffsetDateString } from '../utils/scheduleHelper';

export type RevenuePeriodFilter = 'all' | 'today' | 'week' | 'month';
export type RevenueBranchFilter = 'all' | 'barber' | 'beauty';
export type HistoryGroupMode = 'month' | 'week' | 'day';

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAY_NAMES_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const formatDateShortPt = (dateStr: string): string => {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatMonthLabelPt = (ym: string): string => {
  const [year, month] = ym.split('-').map(Number);
  const name = MONTH_NAMES_PT[(month || 1) - 1] || ym;
  return `${name} ${year || ''}`.trim();
};

const getWeekBucketInfo = (dateStr: string): { key: string; label: string } => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0);
  const dayOfWeek = dt.getDay(); // 0=Dom..6=Sáb
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const pad = (n: number) => String(n).padStart(2, '0');
  const key = `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
  const label = `Semana ${pad(monday.getDate())}/${pad(monday.getMonth() + 1)} – ${pad(sunday.getDate())}/${pad(sunday.getMonth() + 1)}/${sunday.getFullYear()}`;
  return { key, label };
};

const formatDayLabelPt = (dateStr: string, todayStr: string): string => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0);
  const wd = WEEKDAY_NAMES_PT[dt.getDay()] || '';
  const base = `${formatDateShortPt(dateStr)} (${wd})`;
  return dateStr === todayStr ? `${base} • Hoje` : base;
};

const parseTimestampMs = (iso?: string): number | null => {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
};

const formatResetDatePt = (iso: string): string => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} às ${hh}:${min}`;
};

interface FinancialDashboardProps {
  initialBranch?: RevenueBranchFilter;
  variant?: 'dark' | 'beauty';
  lockBranch?: boolean;
}

export const FinancialDashboard: React.FC<FinancialDashboardProps> = ({
  initialBranch = 'all',
  variant = 'dark',
  lockBranch = false,
}) => {
  const { appointments, config, resetFinances } = useApp();

  const [revenuePeriod, setRevenuePeriod] = useState<RevenuePeriodFilter>('month');
  const [revenueBranch, setRevenueBranch] = useState<RevenueBranchFilter>(initialBranch);
  const [revenueSearch, setRevenueSearch] = useState<string>('');
  const [historyMode, setHistoryMode] = useState<HistoryGroupMode>('month');
  const [expandedHistoryKey, setExpandedHistoryKey] = useState<string | null>(null);
  const [resetModalVisible, setResetModalVisible] = useState<boolean>(false);
  const [isResetting, setIsResetting] = useState<boolean>(false);
  const [detailTargetApp, setDetailTargetApp] = useState<Appointment | null>(null);
  const [detailInitialEdit, setDetailInitialEdit] = useState<boolean>(false);
  const [detailInitialRemove, setDetailInitialRemove] = useState<boolean>(false);

  // When branch is locked, force to initialBranch
  const activeBranch = lockBranch ? initialBranch : revenueBranch;

  const isBeauty = variant === 'beauty';
  const todayStr = useMemo(() => getTodayDateString(), []);
  const currentMonthStr = useMemo(() => todayStr.substring(0, 7), [todayStr]); // YYYY-MM

  // Active manual reset label for the currently viewed branch/scope (only if within current month)
  const activeManualResetIso = useMemo(() => {
    const candidates: (string | undefined)[] =
      activeBranch === 'barber'
        ? [config.financialResetAtAll, config.financialResetAtBarber]
        : activeBranch === 'beauty'
        ? [config.financialResetAtAll, config.financialResetAtBeauty]
        : [config.financialResetAtAll];

    let latestIso: string | null = null;
    let latestMs = -1;

    for (const c of candidates) {
      const ms = parseTimestampMs(c);
      if (ms !== null && c) {
        const d = new Date(ms);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (ym === currentMonthStr && ms > latestMs) {
          latestMs = ms;
          latestIso = c;
        }
      }
    }
    return latestIso;
  }, [
    activeBranch,
    config.financialResetAtAll,
    config.financialResetAtBarber,
    config.financialResetAtBeauty,
    currentMonthStr,
  ]);

  // 1. All completed appointments in the active monthly cycle (auto-resets on the 1st of every month + respects manual resets)
  const allCompletedAppointments = useMemo(() => {
    const allResetMs = parseTimestampMs(config.financialResetAtAll);
    const barberResetMs = parseTimestampMs(config.financialResetAtBarber);
    const beautyResetMs = parseTimestampMs(config.financialResetAtBeauty);

    return appointments
      .filter(a => {
        if (a.status !== 'completed') return false;

        // Automatic monthly reset at the start of each month (day 1)
        if (!a.date || !a.date.startsWith(currentMonthStr)) return false;

        // Manual reset cutoff for this branch
        const branchSpecificMs = a.branch === 'barber' ? barberResetMs : beautyResetMs;
        const effectiveResetMs =
          allResetMs !== null && branchSpecificMs !== null
            ? Math.max(allResetMs, branchSpecificMs)
            : allResetMs ?? branchSpecificMs;

        if (effectiveResetMs !== null) {
          const appCompletedMs =
            parseTimestampMs(a.completedAt) ??
            parseTimestampMs(a.createdAt) ??
            parseTimestampMs(`${a.date}T${a.timeSlot || '00:00'}`) ??
            0;
          if (appCompletedMs <= effectiveResetMs) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        const timeA = new Date(`${a.date}T${a.timeSlot || '00:00'}`).getTime();
        const timeB = new Date(`${b.date}T${b.timeSlot || '00:00'}`).getTime();
        return timeB - timeA;
      });
  }, [
    appointments,
    currentMonthStr,
    config.financialResetAtAll,
    config.financialResetAtBarber,
    config.financialResetAtBeauty,
  ]);

  const activeBranchCycleCount = useMemo(() => {
    if (activeBranch === 'all') return allCompletedAppointments.length;
    return allCompletedAppointments.filter(a => a.branch === activeBranch).length;
  }, [allCompletedAppointments, activeBranch]);

  const handleConfirmReset = async () => {
    if (isResetting) return;
    setIsResetting(true);
    try {
      await resetFinances(activeBranch);
      setResetModalVisible(false);
    } finally {
      setIsResetting(false);
    }
  };

  const resetScopeLabel =
    activeBranch === 'barber'
      ? 'Almare Barber'
      : activeBranch === 'beauty'
      ? 'Almare Beauty'
      : 'Todos os Salões (Barber + Beauty)';

  // 2. Filtered completed appointments based on period, branch, and search query
  const filteredCompletedAppointments = useMemo(() => {
    const currentMonthStr = todayStr.substring(0, 7); // YYYY-MM
    const sevenDaysAgoStr = getOffsetDateString(-7, todayStr);

    return allCompletedAppointments.filter(app => {
      // Branch filter
      if (activeBranch !== 'all' && app.branch !== activeBranch) return false;

      // Period filter
      if (revenuePeriod === 'today') {
        if (app.date !== todayStr) return false;
      } else if (revenuePeriod === 'week') {
        if (app.date < sevenDaysAgoStr || app.date > todayStr) return false;
      } else if (revenuePeriod === 'month') {
        if (!app.date.startsWith(currentMonthStr)) return false;
      }

      // Search filter
      if (revenueSearch.trim()) {
        const query = revenueSearch.toLowerCase().trim();
        const clientMatch = app.clientName.toLowerCase().includes(query);
        const phoneMatch = app.clientPhone.includes(query);
        const staffMatch = app.staffName.toLowerCase().includes(query);
        const serviceMatch = app.serviceName.toLowerCase().includes(query);
        if (!clientMatch && !phoneMatch && !staffMatch && !serviceMatch) {
          return false;
        }
      }

      return true;
    });
  }, [allCompletedAppointments, activeBranch, revenuePeriod, revenueSearch, todayStr]);

  // 3. Computed revenue metrics
  const revenueMetrics = useMemo(() => {
    const totalRevenue = filteredCompletedAppointments.reduce((sum, a) => sum + (a.servicePrice || 0), 0);
    const totalCount = filteredCompletedAppointments.length;
    const averageTicket = totalCount > 0 ? totalRevenue / totalCount : 0;

    const barberApps = filteredCompletedAppointments.filter(a => a.branch === 'barber');
    const beautyApps = filteredCompletedAppointments.filter(a => a.branch === 'beauty');

    const barberRevenue = barberApps.reduce((sum, a) => sum + (a.servicePrice || 0), 0);
    const beautyRevenue = beautyApps.reduce((sum, a) => sum + (a.servicePrice || 0), 0);

    const barberPct = totalRevenue > 0 ? Math.round((barberRevenue / totalRevenue) * 100) : 0;
    const beautyPct = totalRevenue > 0 ? Math.round((beautyRevenue / totalRevenue) * 100) : 0;

    // Today stats (all completed in filtered branch)
    const todayApps = allCompletedAppointments.filter(a => {
      if (activeBranch !== 'all' && a.branch !== activeBranch) return false;
      return a.date === todayStr;
    });
    const todayRevenue = todayApps.reduce((sum, a) => sum + (a.servicePrice || 0), 0);

    // Current month stats (all completed in filtered branch)
    const currentMonthStr = todayStr.substring(0, 7);
    const monthApps = allCompletedAppointments.filter(a => {
      if (activeBranch !== 'all' && a.branch !== activeBranch) return false;
      return a.date.startsWith(currentMonthStr);
    });
    const monthRevenue = monthApps.reduce((sum, a) => sum + (a.servicePrice || 0), 0);

    // Breakdown by staff
    const staffMap: Record<string, { staffName: string; branch: SalonBranch; count: number; total: number }> = {};
    filteredCompletedAppointments.forEach(app => {
      const key = app.staffId || app.staffName;
      if (!staffMap[key]) {
        staffMap[key] = {
          staffName: app.staffName,
          branch: app.branch,
          count: 0,
          total: 0,
        };
      }
      staffMap[key].count += 1;
      staffMap[key].total += app.servicePrice || 0;
    });

    const staffBreakdown = Object.values(staffMap).sort((a, b) => b.total - a.total);

    return {
      totalRevenue,
      totalCount,
      averageTicket,
      barberRevenue,
      barberCount: barberApps.length,
      barberPct,
      beautyRevenue,
      beautyCount: beautyApps.length,
      beautyPct,
      todayRevenue,
      todayCount: todayApps.length,
      monthRevenue,
      monthCount: monthApps.length,
      staffBreakdown,
    };
  }, [filteredCompletedAppointments, allCompletedAppointments, activeBranch, todayStr]);

  // 4. Resumo Diário de Hoje: Pendente (confirmadas por concluir hoje) vs. Concluído Hoje
  const dailySummary = useMemo(() => {
    const todayPendingApps = appointments.filter(a => {
      if (a.status !== 'confirmed') return false;
      if (a.date !== todayStr) return false;
      if (activeBranch !== 'all' && a.branch !== activeBranch) return false;
      return true;
    });
    const pendingRevenue = todayPendingApps.reduce((sum, a) => sum + (a.servicePrice || 0), 0);
    const pendingCount = todayPendingApps.length;
    const completedRevenue = revenueMetrics.todayRevenue;
    const completedCount = revenueMetrics.todayCount;
    return {
      pendingRevenue,
      pendingCount,
      completedRevenue,
      completedCount,
      forecastRevenue: completedRevenue + pendingRevenue,
      totalTodayCount: completedCount + pendingCount,
    };
  }, [appointments, todayStr, activeBranch, revenueMetrics.todayRevenue, revenueMetrics.todayCount]);

  // 4B. Desdobramento Pagamentos Online (Stripe) vs. Restante Presencial no Salão
  const paymentSplitMetrics = useMemo(() => {
    const activeCycleApps = appointments.filter(a => {
      if (a.status === 'cancelled' || a.isExperiencePartnerSlot) return false;
      if (!a.date || !a.date.startsWith(currentMonthStr)) return false;
      if (activeBranch !== 'all' && a.branch !== activeBranch) return false;
      return true;
    });

    const getPaidOnline = (a: (typeof activeCycleApps)[number]) => {
      if (a.paymentStatus !== 'deposit_paid' && a.paymentStatus !== 'paid') return 0;
      if (typeof a.amountPaid === 'number' && a.amountPaid > 0) return a.amountPaid;
      return a.paymentStatus === 'paid' ? a.servicePrice || 0 : (a.servicePrice || 0) * 0.5;
    };

    let onlineReceivedMonth = 0;
    let onlinePaidCount = 0;
    let inSalonRemainingMonth = 0;
    let onlineReceivedToday = 0;
    let inSalonRemainingToday = 0;

    for (const app of activeCycleApps) {
      const paidOnline = Math.min(app.servicePrice || 0, getPaidOnline(app));
      const remainingSalon = Math.max(0, (app.servicePrice || 0) - paidOnline);
      if (paidOnline > 0) {
        onlineReceivedMonth += paidOnline;
        onlinePaidCount += 1;
      }
      inSalonRemainingMonth += remainingSalon;

      if (app.date === todayStr) {
        onlineReceivedToday += paidOnline;
        inSalonRemainingToday += remainingSalon;
      }
    }

    return {
      onlineReceivedMonth,
      onlinePaidCount,
      inSalonRemainingMonth,
      onlineReceivedToday,
      inSalonRemainingToday,
    };
  }, [appointments, currentMonthStr, activeBranch, todayStr]);

  // 5. Histórico Financeiro Completo (NUNCA apagado pela reposição manual ou mensal)
  const fullHistoryData = useMemo(() => {
    const allHistoricalCompleted = appointments.filter(a => {
      if (a.status !== 'completed') return false;
      if (!a.date) return false;
      if (activeBranch !== 'all' && a.branch !== activeBranch) return false;
      return true;
    });

    const grandTotal = allHistoricalCompleted.reduce((sum, a) => sum + (a.servicePrice || 0), 0);
    const grandCount = allHistoricalCompleted.length;

    type Bucket = {
      key: string;
      label: string;
      total: number;
      count: number;
      barberTotal: number;
      beautyTotal: number;
      staffTotals: Record<string, { name: string; count: number; total: number }>;
    };

    const buckets = new Map<string, Bucket>();

    for (const app of allHistoricalCompleted) {
      let key: string;
      let label: string;

      if (historyMode === 'month') {
        key = app.date.substring(0, 7); // YYYY-MM
        label = formatMonthLabelPt(key);
      } else if (historyMode === 'week') {
        const info = getWeekBucketInfo(app.date);
        key = info.key;
        label = info.label;
      } else {
        key = app.date; // YYYY-MM-DD
        label = formatDayLabelPt(app.date, todayStr);
      }

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          key,
          label,
          total: 0,
          count: 0,
          barberTotal: 0,
          beautyTotal: 0,
          staffTotals: {},
        };
        buckets.set(key, bucket);
      }

      const price = app.servicePrice || 0;
      bucket.total += price;
      bucket.count += 1;
      if (app.branch === 'barber') {
        bucket.barberTotal += price;
      } else {
        bucket.beautyTotal += price;
      }

      const staffKey = app.staffId || app.staffName || 'Equipa';
      if (!bucket.staffTotals[staffKey]) {
        bucket.staffTotals[staffKey] = {
          name: app.staffName || 'Equipa',
          count: 0,
          total: 0,
        };
      }
      bucket.staffTotals[staffKey].count += 1;
      bucket.staffTotals[staffKey].total += price;
    }

    const sortedBuckets = Array.from(buckets.values()).sort((a, b) =>
      b.key.localeCompare(a.key)
    );

    return {
      grandTotal,
      grandCount,
      buckets: sortedBuckets,
    };
  }, [appointments, activeBranch, historyMode, todayStr]);

  return (
    <View style={styles.container}>
      {/* Live Sync Real-time Banner + Reset Controls */}
      <View style={[styles.liveSyncBanner, isBeauty && styles.liveSyncBannerBeauty]}>
        <View style={styles.liveSyncTopRow}>
          <View style={styles.liveSyncHeader}>
            <View style={[styles.liveDot, isBeauty && { backgroundColor: '#059669' }]} />
            <Text style={[styles.liveSyncTitle, isBeauty && { color: '#047857' }]}>
              SINCRONIZAÇÃO FINANCEIRA EM TEMPO REAL
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.resetButton, isBeauty && styles.resetButtonBeauty]}
            onPress={() => setResetModalVisible(true)}
            activeOpacity={0.75}
          >
            <Text style={[styles.resetButtonText, isBeauty && styles.resetButtonTextBeauty]}>
              ↺ Repor Finanças
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={[styles.liveSyncSub, isBeauty && { color: '#065F46' }]}>
          {lockBranch
            ? `Toda a marcação ${initialBranch === 'barber' ? 'Almare Barber' : 'Almare Beauty'} marcada como `
            : 'Toda a marcação marcada como '}
          <Text style={{ color: isBeauty ? '#047857' : '#10B981', fontWeight: '800' }}>Concluída</Text>
          {lockBranch
            ? ' pelo gestor é imediatamente creditada nesta receita. '
            : ' pelo gestor é automaticamente creditada nesta receita. '}
          <Text style={{ fontWeight: '700' }}>Reposição automática no dia 1 de cada mês.</Text>
        </Text>
        {activeManualResetIso ? (
          <Text style={[styles.resetInfoNote, isBeauty && { color: '#047857' }]}>
            Última reposição manual ({resetScopeLabel}): {formatResetDatePt(activeManualResetIso)}
          </Text>
        ) : null}
      </View>

      {/* Resumo Diário de Hoje: Concluído vs. Pendente das Marcações */}
      <View style={[styles.sectionCard, isBeauty && styles.sectionCardBeauty]}>
        <View style={styles.dailyHeaderRow}>
          <Text style={[styles.sectionTitle, { marginBottom: 0 }, isBeauty && { color: '#3B1C26' }]}>
            Resumo Diário ({formatDateShortPt(todayStr)})
          </Text>
          <Text style={[styles.dailyTotalCount, isBeauty && { color: '#6B7280' }]}>
            {dailySummary.totalTodayCount} {dailySummary.totalTodayCount === 1 ? 'marcação' : 'marcações'}
          </Text>
        </View>

        <View style={styles.dailyGrid}>
          <View style={[styles.dailyBox, isBeauty ? styles.dailyBoxBeauty : styles.dailyBoxDark, { borderColor: 'rgba(16,185,129,0.45)' }]}>
            <Text style={[styles.dailyBoxLabel, { color: '#10B981' }]}>CONCLUÍDO</Text>
            <Text style={[styles.dailyBoxValue, { color: '#10B981' }]}>
              {dailySummary.completedRevenue.toFixed(2)} €
            </Text>
            <Text style={[styles.dailyBoxSub, isBeauty && { color: '#4B5563' }]}>
              {dailySummary.completedCount} concluída{dailySummary.completedCount === 1 ? '' : 's'}
            </Text>
          </View>

          <View style={[styles.dailyBox, isBeauty ? styles.dailyBoxBeauty : styles.dailyBoxDark, { borderColor: 'rgba(245,158,11,0.45)' }]}>
            <Text style={[styles.dailyBoxLabel, { color: '#F59E0B' }]}>PENDENTE</Text>
            <Text style={[styles.dailyBoxValue, { color: '#F59E0B' }]}>
              {dailySummary.pendingRevenue.toFixed(2)} €
            </Text>
            <Text style={[styles.dailyBoxSub, isBeauty && { color: '#4B5563' }]}>
              {dailySummary.pendingCount} por concluir
            </Text>
          </View>

          <View style={[styles.dailyBox, isBeauty ? styles.dailyBoxBeauty : styles.dailyBoxDark, { borderColor: isBeauty ? '#D4AF37' : 'rgba(226,183,85,0.45)' }]}>
            <Text style={[styles.dailyBoxLabel, { color: isBeauty ? '#996515' : '#E2B755' }]}>PREVISÃO</Text>
            <Text style={[styles.dailyBoxValue, { color: isBeauty ? '#996515' : '#E2B755' }]}>
              {dailySummary.forecastRevenue.toFixed(2)} €
            </Text>
            <Text style={[styles.dailyBoxSub, isBeauty && { color: '#4B5563' }]}>
              total do dia
            </Text>
          </View>
        </View>

        {/* Online (Stripe) vs. Presencial no Salão */}
        <View
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: isBeauty ? '#F3E8C8' : '#2A2A35',
            flexDirection: 'row',
            gap: 8,
          }}
        >
          <View
            style={{
              flex: 1,
              borderRadius: 10,
              padding: 10,
              backgroundColor: isBeauty ? '#EEF2FF' : 'rgba(99, 91, 255, 0.14)',
              borderWidth: 1,
              borderColor: isBeauty ? '#C7D2FE' : 'rgba(99, 91, 255, 0.45)',
            }}
          >
            <Text style={{ fontSize: 9.5, fontWeight: '900', color: isBeauty ? '#4338CA' : '#A5B4FC', letterSpacing: 0.4 }}>
              💳 RECEBIDO ONLINE (MB WAY / CARTÃO)
            </Text>
            <Text style={{ fontSize: 15, fontWeight: '900', color: isBeauty ? '#312E81' : '#FFFFFF', marginTop: 2 }}>
              {paymentSplitMetrics.onlineReceivedMonth.toFixed(2)} €
            </Text>
            <Text style={{ fontSize: 10, color: isBeauty ? '#4338CA' : '#C7D2FE', marginTop: 2 }}>
              Hoje: {paymentSplitMetrics.onlineReceivedToday.toFixed(2)} € • {paymentSplitMetrics.onlinePaidCount} sinal(is)
            </Text>
          </View>

          <View
            style={{
              flex: 1,
              borderRadius: 10,
              padding: 10,
              backgroundColor: isBeauty ? '#FFFBEB' : 'rgba(212, 175, 55, 0.1)',
              borderWidth: 1,
              borderColor: isBeauty ? '#FDE68A' : 'rgba(212, 175, 55, 0.35)',
            }}
          >
            <Text style={{ fontSize: 9.5, fontWeight: '900', color: isBeauty ? '#92400E' : '#E2B755', letterSpacing: 0.4 }}>
              🏪 RESTANTE NO SALÃO
            </Text>
            <Text style={{ fontSize: 15, fontWeight: '900', color: isBeauty ? '#78350F' : '#FFFFFF', marginTop: 2 }}>
              {paymentSplitMetrics.inSalonRemainingMonth.toFixed(2)} €
            </Text>
            <Text style={{ fontSize: 10, color: isBeauty ? '#92400E' : '#D4D4D8', marginTop: 2 }}>
              Hoje: {paymentSplitMetrics.inSalonRemainingToday.toFixed(2)} € presencial
            </Text>
          </View>
        </View>
      </View>

      {/* 4 Main Financial KPI Cards */}
      <View style={styles.revenueKpiGrid}>
        <View style={[
          styles.kpiCard,
          isBeauty ? styles.kpiCardBeauty : styles.kpiCardDark,
          isBeauty ? styles.kpiCardHighlightBeauty : styles.kpiCardHighlight,
        ]}>
          <Text style={[styles.kpiLabel, isBeauty && { color: '#6B7280' }]}>RECEITA CONCLUÍDA</Text>
          <Text style={[styles.kpiValue, { color: isBeauty ? '#996515' : '#E2B755' }]}>
            {revenueMetrics.totalRevenue.toFixed(2)} €
          </Text>
          <Text style={[styles.kpiSub, isBeauty && { color: '#4B5563' }]}>
            {revenueMetrics.totalCount} {revenueMetrics.totalCount === 1 ? 'atendimento' : 'atendimentos'}
          </Text>
        </View>

        <View style={[styles.kpiCard, isBeauty ? styles.kpiCardBeauty : styles.kpiCardDark]}>
          <Text style={[styles.kpiLabel, isBeauty && { color: '#6B7280' }]}>FATURAÇÃO HOJE</Text>
          <Text style={[styles.kpiValue, { color: '#10B981' }]}>
            {revenueMetrics.todayRevenue.toFixed(2)} €
          </Text>
          <Text style={[styles.kpiSub, isBeauty && { color: '#4B5563' }]}>
            {revenueMetrics.todayCount} hoje
          </Text>
        </View>

        <View style={[styles.kpiCard, isBeauty ? styles.kpiCardBeauty : styles.kpiCardDark]}>
          <Text style={[styles.kpiLabel, isBeauty && { color: '#6B7280' }]}>FATURAÇÃO ESTE MÊS</Text>
          <Text style={[styles.kpiValue, { color: isBeauty ? '#2563EB' : '#60A5FA' }]}>
            {revenueMetrics.monthRevenue.toFixed(2)} €
          </Text>
          <Text style={[styles.kpiSub, isBeauty && { color: '#4B5563' }]}>
            {revenueMetrics.monthCount} no mês
          </Text>
        </View>

        <View style={[styles.kpiCard, isBeauty ? styles.kpiCardBeauty : styles.kpiCardDark]}>
          <Text style={[styles.kpiLabel, isBeauty && { color: '#6B7280' }]}>TICKET MÉDIO</Text>
          <Text style={[styles.kpiValue, { color: isBeauty ? '#BE185D' : '#F472B6' }]}>
            {revenueMetrics.averageTicket.toFixed(2)} €
          </Text>
          <Text style={[styles.kpiSub, isBeauty && { color: '#4B5563' }]}>por cliente concluído</Text>
        </View>
      </View>

      {/* Barber vs Beauty Distribution (only for Admin / unlocked view) */}
      {!lockBranch && (
        <View style={[styles.sectionCard, isBeauty && styles.sectionCardBeauty]}>
          <Text style={[styles.sectionTitle, isBeauty && { color: '#3B1C26' }]}>
            Divisão da Faturação por Salão
          </Text>
          <Text style={[styles.sectionSub, isBeauty && { color: '#6B7280' }]}>
            Comparativo de receita concluída entre Almare Barber e Almare Beauty
          </Text>

          <View style={styles.branchRow}>
            {/* Barber Card */}
            <View style={[styles.branchStatBoxBarber, isBeauty && styles.branchStatBoxBarberBeauty]}>
              <Text style={styles.branchNameBarber}>ALMARE BARBER</Text>
              <Text style={[styles.branchValueBarber, isBeauty && { color: '#1F2937' }]}>
                {revenueMetrics.barberRevenue.toFixed(2)} €
              </Text>
              <Text style={[styles.branchSubBarber, isBeauty && { color: '#4B5563' }]}>
                {revenueMetrics.barberCount} atendimentos ({revenueMetrics.barberPct}%)
              </Text>
            </View>

            {/* Beauty Card */}
            <View style={[styles.branchStatBoxBeauty, isBeauty && styles.branchStatBoxBeautyLight]}>
              <Text style={styles.branchNameBeauty}>ALMARE BEAUTY</Text>
              <Text style={[styles.branchValueBeauty, isBeauty && { color: '#1F2937' }]}>
                {revenueMetrics.beautyRevenue.toFixed(2)} €
              </Text>
              <Text style={[styles.branchSubBeauty, isBeauty && { color: '#4B5563' }]}>
                {revenueMetrics.beautyCount} atendimentos ({revenueMetrics.beautyPct}%)
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* Filter Section */}
      <View style={[styles.sectionCard, isBeauty && styles.sectionCardBeauty]}>
        <Text style={[styles.filterHeaderTitle, isBeauty && { color: '#3B1C26' }]}>
          Filtros de Análise Financeira
        </Text>

        {/* Period Filter */}
        <Text style={[styles.filterGroupLabel, isBeauty && { color: '#4B5563' }]}>Período:</Text>
        <View style={styles.filterPillsRow}>
          {(
            [
              { id: 'month', label: `Mês Atual (${activeBranchCycleCount})` },
              { id: 'today', label: 'Hoje' },
              { id: 'week', label: 'Últimos 7 Dias' },
            ] as { id: RevenuePeriodFilter; label: string }[]
          ).map(p => (
            <TouchableOpacity
              key={p.id}
              style={[
                styles.filterChip,
                isBeauty && styles.filterChipBeauty,
                revenuePeriod === p.id && (isBeauty ? styles.filterChipActiveBeauty : styles.filterChipActive),
              ]}
              onPress={() => setRevenuePeriod(p.id)}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.filterChipText,
                  isBeauty && { color: '#4B5563' },
                  revenuePeriod === p.id && (isBeauty ? styles.filterChipTextActiveBeauty : styles.filterChipTextActive),
                ]}
              >
                {p.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Branch Filter (only when not locked) */}
        {!lockBranch && (
          <>
            <Text style={[styles.filterGroupLabel, { marginTop: 12 }, isBeauty && { color: '#4B5563' }]}>Salão:</Text>
            <View style={styles.filterPillsRow}>
              {(
                [
                  { id: 'all', label: 'Todos os Salões' },
                  { id: 'barber', label: 'Almare Barber' },
                  { id: 'beauty', label: 'Almare Beauty' },
                ] as { id: RevenueBranchFilter; label: string }[]
              ).map(b => (
                <TouchableOpacity
                  key={b.id}
                  style={[
                    styles.filterChip,
                    isBeauty && styles.filterChipBeauty,
                    revenueBranch === b.id && (isBeauty ? styles.filterChipActiveBeauty : styles.filterChipActive),
                  ]}
                  onPress={() => setRevenueBranch(b.id)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      isBeauty && { color: '#4B5563' },
                      revenueBranch === b.id && (isBeauty ? styles.filterChipTextActiveBeauty : styles.filterChipTextActive),
                    ]}
                  >
                    {b.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {/* Search input */}
        <View style={{ marginTop: 12 }}>
          <TextInput
            style={[styles.revenueSearchInput, isBeauty && styles.revenueSearchInputBeauty]}
            placeholder="Pesquisar por cliente, telefone, colaborador ou serviço..."
            placeholderTextColor={isBeauty ? '#9CA3AF' : '#71717A'}
            value={revenueSearch}
            onChangeText={setRevenueSearch}
          />
        </View>
      </View>

      {/* Performance by Staff */}
      {revenueMetrics.staffBreakdown.length > 0 && (
        <View style={[styles.sectionCard, isBeauty && styles.sectionCardBeauty]}>
          <Text style={[styles.sectionTitle, isBeauty && { color: '#3B1C26' }]}>
            Faturação Concluída por Colaborador
          </Text>
          <Text style={[styles.sectionSub, isBeauty && { color: '#6B7280' }]}>
            Valores gerados por cada membro da equipa no período selecionado
          </Text>

          {revenueMetrics.staffBreakdown.map((item, idx) => {
            const pct = revenueMetrics.totalRevenue > 0
              ? Math.round((item.total / revenueMetrics.totalRevenue) * 100)
              : 0;

            return (
              <View
                key={item.staffName || idx}
                style={[styles.staffRankRow, isBeauty && { borderBottomColor: '#F3E8FF' }]}
              >
                <View style={styles.staffRankInfo}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={[styles.staffRankName, isBeauty && { color: '#1F2937' }]}>
                      {item.staffName}
                    </Text>
                    <View
                      style={[
                        styles.miniBranchBadge,
                        {
                          backgroundColor:
                            item.branch === 'barber'
                              ? isBeauty ? '#FEF3C7' : '#272732'
                              : isBeauty ? '#FCE7F3' : '#2D2026',
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            item.branch === 'barber'
                              ? isBeauty ? '#92400E' : '#E2B755'
                              : isBeauty ? '#9D174D' : '#F472B6',
                          fontSize: 9,
                          fontWeight: '800',
                        }}
                      >
                        {item.branch === 'barber' ? 'BARBER' : 'BEAUTY'}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.staffRankSub, isBeauty && { color: '#6B7280' }]}>
                    {item.count} {item.count === 1 ? 'cliente atendido' : 'clientes atendidos'} • {pct}% da faturação
                  </Text>
                </View>

                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.staffRankTotal, isBeauty && { color: '#996515' }]}>
                    {item.total.toFixed(2)} €
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* List of Completed Appointments Feed */}
      <View style={[styles.sectionCard, isBeauty && styles.sectionCardBeauty]}>
        <View style={styles.receiptHeaderRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.sectionTitle, isBeauty && { color: '#3B1C26' }]}>
              Entradas de Receita Concluída
            </Text>
            <Text style={[styles.sectionSub, isBeauty && { color: '#6B7280' }]}>
              {filteredCompletedAppointments.length} marcações concluídas listadas
            </Text>
          </View>
          <View style={[styles.totalBadgeBox, isBeauty && styles.totalBadgeBoxBeauty]}>
            <Text style={[styles.totalBadgeText, isBeauty && { color: '#996515' }]}>
              Total: {revenueMetrics.totalRevenue.toFixed(2)} €
            </Text>
          </View>
        </View>

        {filteredCompletedAppointments.length === 0 ? (
          <View style={[styles.emptyStateBox, isBeauty && styles.emptyStateBoxBeauty]}>
            <Text style={[styles.emptyStateTitle, isBeauty && { color: '#1F2937' }]}>
              Nenhuma marcação concluída encontrada
            </Text>
            <Text style={[styles.emptyStateSub, isBeauty && { color: '#6B7280' }]}>
              Assim que o gestor de cada salão der uma marcação como &quot;Concluída&quot;, ela surge aqui instantaneamente com a respetiva receita creditada.
            </Text>
          </View>
        ) : (
          filteredCompletedAppointments.map(app => (
            <TouchableOpacity
              key={app.id}
              style={[styles.receiptItem, isBeauty && styles.receiptItemBeauty]}
              activeOpacity={0.85}
              onPress={() => {
                setDetailInitialEdit(false);
                setDetailInitialRemove(false);
                setDetailTargetApp(app);
              }}
            >
              <View style={styles.receiptTopRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View
                    style={[
                      styles.branchTag,
                      {
                        backgroundColor:
                          app.branch === 'barber'
                            ? isBeauty ? '#FEF3C7' : '#2A2A38'
                            : isBeauty ? '#FCE7F3' : '#33222B',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color:
                          app.branch === 'barber'
                            ? isBeauty ? '#92400E' : '#E2B755'
                            : isBeauty ? '#9D174D' : '#F472B6',
                        fontSize: 10,
                        fontWeight: '900',
                      }}
                    >
                      {app.branch === 'barber' ? 'BARBER' : 'BEAUTY'}
                    </Text>
                  </View>
                  <Text style={[styles.receiptDateTime, isBeauty && { color: '#4B5563' }]}>
                    {app.date} às {app.timeSlot}
                  </Text>
                </View>

                <View style={[styles.completedBadge, isBeauty && { backgroundColor: '#D1FAE5', borderColor: '#10B981' }]}>
                  <Text style={[styles.completedBadgeText, isBeauty && { color: '#047857' }]}>
                    ✓ Pago & Concluído
                  </Text>
                </View>
              </View>

              <View style={styles.receiptMainRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={[styles.receiptClientName, isBeauty && { color: '#111827' }]}>
                    {app.clientName}
                  </Text>
                  <Text style={[styles.receiptClientPhone, isBeauty && { color: '#4B5563' }]}>
                    Tel: {app.clientPhone}
                  </Text>
                  <Text style={[styles.receiptService, isBeauty && { color: '#1F2937' }]}>
                    {app.serviceName}
                  </Text>
                  <Text style={[styles.receiptStaff, isBeauty && { color: '#4B5563' }]}>
                    Profissional: {app.staffName}
                  </Text>
                  {(app.paymentStatus === 'deposit_paid' || app.paymentStatus === 'paid') && (
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: '800',
                        color: isBeauty ? '#4338CA' : '#A5B4FC',
                        marginTop: 2,
                      }}
                    >
                      {app.paymentStatus === 'paid'
                        ? `💳 Online 100% (${(app.amountPaid ?? app.servicePrice).toFixed(2)} €)`
                        : `💳 Sinal Online: ${(app.amountPaid ?? app.servicePrice * 0.5).toFixed(2)} € • Salão: ${Math.max(0, app.servicePrice - (app.amountPaid ?? app.servicePrice * 0.5)).toFixed(2)} €`}
                    </Text>
                  )}
                  {app.notes ? (
                    <Text style={[styles.receiptNotes, isBeauty && { color: '#996515' }]}>
                      Nota: &quot;{app.notes}&quot;
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    <TouchableOpacity
                      style={{
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: isBeauty ? '#B8860B' : '#D4AF37',
                        backgroundColor: isBeauty ? '#FAF5EB' : 'rgba(212, 175, 55, 0.14)',
                      }}
                      onPress={() => {
                        setDetailInitialEdit(false);
                        setDetailInitialRemove(false);
                        setDetailTargetApp(app);
                      }}
                    >
                      <Text style={{ fontSize: 10.5, fontWeight: '800', color: isBeauty ? '#92400E' : '#FDE68A' }}>
                        🔍 Detalhes & Valores
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: isBeauty ? '#0284C7' : '#38BDF8',
                        backgroundColor: isBeauty ? '#E0F2FE' : 'rgba(56, 189, 248, 0.14)',
                      }}
                      onPress={() => {
                        setDetailInitialEdit(true);
                        setDetailInitialRemove(false);
                        setDetailTargetApp(app);
                      }}
                    >
                      <Text style={{ fontSize: 10.5, fontWeight: '800', color: isBeauty ? '#0369A1' : '#7DD3FC' }}>
                        ✏️ Editar
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: '#EF4444',
                        backgroundColor: isBeauty ? '#FEE2E2' : 'rgba(239, 68, 68, 0.14)',
                      }}
                      onPress={() => {
                        setDetailInitialEdit(false);
                        setDetailInitialRemove(true);
                        setDetailTargetApp(app);
                      }}
                    >
                      <Text style={{ fontSize: 10.5, fontWeight: '800', color: isBeauty ? '#B91C1C' : '#FCA5A5' }}>
                        🗑️ Remover
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={[styles.receiptPriceBox, isBeauty && styles.receiptPriceBoxBeauty]}>
                  <Text style={[styles.receiptPrice, isBeauty && { color: '#92400E' }]}>
                    +{app.servicePrice.toFixed(2)} €
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          ))
        )}
      </View>

      {/* Histórico Financeiro Completo (Por Mês, Semana e Dia — Preservado após Reposição) */}
      <View style={[styles.sectionCard, isBeauty && styles.sectionCardBeauty]}>
        <View style={styles.receiptHeaderRow}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={[styles.sectionTitle, isBeauty && { color: '#3B1C26' }]}>
              Histórico Financeiro Completo
            </Text>
            <Text style={[styles.sectionSub, isBeauty && { color: '#6B7280' }]}>
              Mantém-se sempre guardado por mês, semana e dia — mesmo após repor as finanças
            </Text>
          </View>
          <View style={[styles.totalBadgeBox, isBeauty && styles.totalBadgeBoxBeauty]}>
            <Text style={[styles.totalBadgeText, isBeauty && { color: '#996515' }]}>
              {fullHistoryData.grandTotal.toFixed(2)} €
            </Text>
          </View>
        </View>

        {/* Seletor: Por Mês | Por Semana | Por Dia */}
        <View style={styles.historyModeRow}>
          {(
            [
              { id: 'month', label: 'Por Mês' },
              { id: 'week', label: 'Por Semana' },
              { id: 'day', label: 'Por Dia' },
            ] as { id: HistoryGroupMode; label: string }[]
          ).map(tab => {
            const active = historyMode === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[
                  styles.historyModeBtn,
                  isBeauty && styles.historyModeBtnBeauty,
                  active && (isBeauty ? styles.filterChipActiveBeauty : styles.filterChipActive),
                ]}
                onPress={() => {
                  setHistoryMode(tab.id);
                  setExpandedHistoryKey(null);
                }}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.historyModeBtnText,
                    isBeauty && { color: '#4B5563' },
                    active && (isBeauty ? styles.filterChipTextActiveBeauty : styles.filterChipTextActive),
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {fullHistoryData.buckets.length === 0 ? (
          <View style={[styles.emptyStateBox, isBeauty && styles.emptyStateBoxBeauty]}>
            <Text style={[styles.emptyStateTitle, isBeauty && { color: '#1F2937' }]}>
              Sem registos no histórico ainda
            </Text>
            <Text style={[styles.emptyStateSub, isBeauty && { color: '#6B7280' }]}>
              Todas as marcações concluídas ficam automaticamente arquivadas aqui por mês, semana e dia.
            </Text>
          </View>
        ) : (
          fullHistoryData.buckets.map(bucket => {
            const isExpanded = expandedHistoryKey === bucket.key;
            const avg = bucket.count > 0 ? bucket.total / bucket.count : 0;
            const staffRows = Object.values(bucket.staffTotals).sort((a, b) => b.total - a.total);

            return (
              <TouchableOpacity
                key={bucket.key}
                style={[styles.historyRowCard, isBeauty && styles.historyRowCardBeauty]}
                onPress={() => setExpandedHistoryKey(isExpanded ? null : bucket.key)}
                activeOpacity={0.8}
              >
                <View style={styles.historyRowTop}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.historyRowTitle, isBeauty && { color: '#111827' }]}>
                      {bucket.label}
                    </Text>
                    <Text style={[styles.historyRowSub, isBeauty && { color: '#6B7280' }]}>
                      {bucket.count} {bucket.count === 1 ? 'atendimento' : 'atendimentos'} • Ticket médio: {avg.toFixed(2)} €
                    </Text>
                    {!lockBranch && (
                      <Text style={[styles.historyRowBranchSplit, isBeauty && { color: '#4B5563' }]}>
                        Barber: {bucket.barberTotal.toFixed(2)} € • Beauty: {bucket.beautyTotal.toFixed(2)} €
                      </Text>
                    )}
                  </View>

                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.historyRowTotal, isBeauty && { color: '#996515' }]}>
                      {bucket.total.toFixed(2)} €
                    </Text>
                    <Text style={[styles.historyRowToggleHint, isBeauty && { color: '#9CA3AF' }]}>
                      {isExpanded ? 'Ocultar ▲' : 'Detalhes ▼'}
                    </Text>
                  </View>
                </View>

                {isExpanded && staffRows.length > 0 && (
                  <View style={[styles.historyExpandedBox, isBeauty && styles.historyExpandedBoxBeauty]}>
                    {staffRows.map(st => (
                      <View key={st.name} style={styles.historyStaffRow}>
                        <Text style={[styles.historyStaffName, isBeauty && { color: '#374151' }]}>
                          {st.name} ({st.count})
                        </Text>
                        <Text style={[styles.historyStaffVal, isBeauty && { color: '#996515' }]}>
                          {st.total.toFixed(2)} €
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </TouchableOpacity>
            );
          })
        )}
      </View>

      {/* Confirmation Modal for Financial Reset */}
      <Modal
        visible={resetModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !isResetting && setResetModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, isBeauty && styles.modalCardBeauty]}>
            <Text style={[styles.modalTitle, isBeauty && { color: '#111827' }]}>
              Repor Finanças
            </Text>
            <Text style={[styles.modalSubtitle, isBeauty && { color: '#4B5563' }]}>
              Tem a certeza que pretende repor os valores financeiros de{' '}
              <Text style={{ fontWeight: '800', color: isBeauty ? '#996515' : '#E2B755' }}>
                {resetScopeLabel}
              </Text>
              ?
            </Text>
            <Text style={[styles.modalNote, isBeauty && { color: '#6B7280' }]}>
              • A faturação do ciclo atual (total, hoje, mês e entradas listadas) recomeça em 0,00 €.{'\n'}
              • O Histórico Financeiro Completo em baixo (por mês, semana e dia) mantém-se sempre preservado.{'\n'}
              • As marcações na agenda e o histórico de clientes permanecem intactos.
            </Text>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, isBeauty && styles.modalCancelBtnBeauty]}
                onPress={() => setResetModalVisible(false)}
                disabled={isResetting}
              >
                <Text style={[styles.modalCancelText, isBeauty && { color: '#374151' }]}>
                  Cancelar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalConfirmBtn, isResetting && { opacity: 0.6 }]}
                onPress={handleConfirmReset}
                disabled={isResetting}
              >
                <Text style={styles.modalConfirmText}>
                  {isResetting ? 'A repor...' : 'Confirmar Reposição'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <GestorAppointmentDetailModal
        visible={Boolean(detailTargetApp)}
        appointment={detailTargetApp}
        variant={isBeauty ? 'beauty' : 'dark'}
        initialEditing={detailInitialEdit}
        initialConfirmRemove={detailInitialRemove}
        onClose={() => {
          setDetailTargetApp(null);
          setDetailInitialEdit(false);
          setDetailInitialRemove(false);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingBottom: 20,
  },
  liveSyncBanner: {
    backgroundColor: '#121E18',
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#065F46',
  },
  liveSyncBannerBeauty: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  liveSyncTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 6,
  },
  liveSyncHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  resetButton: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  resetButtonBeauty: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
  },
  resetButtonText: {
    color: '#FCA5A5',
    fontSize: 11,
    fontWeight: '800',
  },
  resetButtonTextBeauty: {
    color: '#B91C1C',
  },
  resetInfoNote: {
    fontSize: 11,
    color: '#6EE7B7',
    marginTop: 6,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#18181C',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#2E2E38',
  },
  modalCardBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FCE7F3',
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 8,
  },
  modalSubtitle: {
    color: '#D1D5DB',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 10,
  },
  modalNote: {
    color: '#9CA3AF',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 18,
  },
  modalActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#27272F',
    borderWidth: 1,
    borderColor: '#3A3A46',
  },
  modalCancelBtnBeauty: {
    backgroundColor: '#F3F4F6',
    borderColor: '#D1D5DB',
  },
  modalCancelText: {
    color: '#E5E7EB',
    fontSize: 12,
    fontWeight: '700',
  },
  modalConfirmBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#DC2626',
  },
  modalConfirmText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  liveSyncTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: '#10B981',
    letterSpacing: 1,
  },
  liveSyncSub: {
    fontSize: 12,
    color: '#A7F3D0',
    lineHeight: 18,
  },
  revenueKpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  kpiCard: {
    width: '48.5%',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
  },
  kpiCardDark: {
    backgroundColor: '#18181C',
    borderColor: '#27272A',
  },
  kpiCardBeauty: {
    backgroundColor: '#FFF',
    borderColor: '#FCE7F3',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 4,
  },
  kpiCardHighlight: {
    borderColor: 'rgba(212,175,55,0.4)',
    backgroundColor: '#1B1A1E',
  },
  kpiCardHighlightBeauty: {
    borderColor: '#FDE68A',
    backgroundColor: '#FFFDF5',
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#9CA3AF',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: '900',
    marginBottom: 4,
  },
  kpiSub: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '600',
  },
  sectionCard: {
    backgroundColor: '#18181C',
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  sectionCardBeauty: {
    backgroundColor: '#FFF',
    borderColor: '#FCE7F3',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 5,
  },
  sectionTitle: {
    color: Theme.colors.brandSecondary,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },
  sectionSub: {
    color: '#9CA3AF',
    fontSize: 11,
    marginBottom: 14,
    lineHeight: 16,
  },
  branchRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  branchStatBoxBarber: {
    flex: 1,
    backgroundColor: '#141418',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2B755',
  },
  branchStatBoxBarberBeauty: {
    backgroundColor: '#FFFDF5',
    borderColor: '#FDE68A',
  },
  branchNameBarber: {
    color: '#D4AF37',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: 4,
  },
  branchValueBarber: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    marginBottom: 4,
  },
  branchSubBarber: {
    color: '#9CA3AF',
    fontSize: 11,
  },
  branchStatBoxBeauty: {
    flex: 1,
    backgroundColor: '#141418',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#F472B6',
  },
  branchStatBoxBeautyLight: {
    backgroundColor: '#FDF2F8',
    borderColor: '#FBCFE8',
  },
  branchNameBeauty: {
    color: '#BE185D',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: 4,
  },
  branchValueBeauty: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    marginBottom: 4,
  },
  branchSubBeauty: {
    color: '#9CA3AF',
    fontSize: 11,
  },
  filterHeaderTitle: {
    color: '#F3F4F6',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 10,
  },
  filterGroupLabel: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  filterPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  filterChip: {
    backgroundColor: '#222228',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#30303A',
  },
  filterChipBeauty: {
    backgroundColor: '#FFF',
    borderColor: '#E5E7EB',
  },
  filterChipActive: {
    backgroundColor: '#E2B755',
    borderColor: '#E2B755',
  },
  filterChipActiveBeauty: {
    backgroundColor: '#FCE7F3',
    borderWidth: 1.5,
    borderColor: '#BE185D',
  },
  filterChipText: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: '#111827',
    fontWeight: '800',
  },
  filterChipTextActiveBeauty: {
    color: '#111827',
    fontWeight: '900',
  },
  revenueSearchInput: {
    backgroundColor: '#111116',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2F2F3D',
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFF',
    fontSize: 12,
  },
  revenueSearchInputBeauty: {
    backgroundColor: '#FFF',
    borderColor: '#E5E7EB',
    color: '#111827',
  },
  staffRankRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#25252E',
  },
  staffRankInfo: {
    flex: 1,
    paddingRight: 10,
  },
  staffRankName: {
    color: '#F3F4F6',
    fontSize: 13,
    fontWeight: '800',
  },
  miniBranchBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  staffRankSub: {
    color: '#9CA3AF',
    fontSize: 11,
    marginTop: 2,
  },
  staffRankTotal: {
    color: '#E2B755',
    fontSize: 15,
    fontWeight: '900',
  },
  receiptHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  totalBadgeBox: {
    backgroundColor: 'rgba(226,183,85,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2B755',
  },
  totalBadgeBoxBeauty: {
    backgroundColor: '#FFFDF5',
    borderColor: '#FDE68A',
  },
  totalBadgeText: {
    color: '#E2B755',
    fontSize: 12,
    fontWeight: '800',
  },
  emptyStateBox: {
    backgroundColor: '#141418',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#262630',
    marginTop: 10,
  },
  emptyStateBoxBeauty: {
    backgroundColor: '#FFF5F7',
    borderColor: '#FCE7F3',
  },
  emptyStateTitle: {
    color: '#D1D5DB',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 6,
  },
  emptyStateSub: {
    color: '#6B7280',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
  },
  receiptItem: {
    backgroundColor: '#141418',
    borderRadius: 12,
    padding: 14,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#2A2A35',
  },
  receiptItemBeauty: {
    backgroundColor: '#FFF',
    borderColor: '#FCE7F3',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 3,
  },
  receiptTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  branchTag: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
  },
  receiptDateTime: {
    color: '#D1D5DB',
    fontSize: 11,
    fontWeight: '700',
  },
  completedBadge: {
    backgroundColor: 'rgba(16,185,129,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#10B981',
  },
  completedBadgeText: {
    color: '#10B981',
    fontSize: 10,
    fontWeight: '800',
  },
  receiptMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  receiptClientName: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 2,
  },
  receiptClientPhone: {
    color: '#9CA3AF',
    fontSize: 11,
    marginBottom: 4,
  },
  receiptService: {
    color: '#D1D5DB',
    fontSize: 12,
    fontWeight: '600',
  },
  receiptStaff: {
    color: '#9CA3AF',
    fontSize: 11,
    marginTop: 2,
  },
  receiptNotes: {
    color: '#71717A',
    fontSize: 10,
    fontStyle: 'italic',
    marginTop: 2,
  },
  receiptPriceBox: {
    backgroundColor: 'rgba(226,183,85,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(226,183,85,0.4)',
    alignItems: 'flex-end',
  },
  receiptPriceBoxBeauty: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  receiptPrice: {
    color: '#E2B755',
    fontSize: 16,
    fontWeight: '900',
  },
  dailyHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  dailyTotalCount: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '700',
  },
  dailyGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  dailyBox: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
  },
  dailyBoxDark: {
    backgroundColor: '#131318',
  },
  dailyBoxBeauty: {
    backgroundColor: '#FFFDF8',
  },
  dailyBoxLabel: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  dailyBoxValue: {
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 2,
  },
  dailyBoxSub: {
    color: '#9CA3AF',
    fontSize: 10,
    fontWeight: '600',
  },
  historyModeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
    marginBottom: 12,
  },
  historyModeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#222228',
    borderWidth: 1,
    borderColor: '#30303A',
    alignItems: 'center',
  },
  historyModeBtnBeauty: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  historyModeBtnText: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '800',
  },
  historyRowCard: {
    backgroundColor: '#141418',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#2A2A35',
  },
  historyRowCardBeauty: {
    backgroundColor: '#FAF5F7',
    borderColor: '#FBCFE8',
  },
  historyRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyRowTitle: {
    color: '#F3F4F6',
    fontSize: 13.5,
    fontWeight: '800',
  },
  historyRowSub: {
    color: '#9CA3AF',
    fontSize: 11,
    marginTop: 2,
  },
  historyRowBranchSplit: {
    color: '#A1A1AA',
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 3,
  },
  historyRowTotal: {
    color: '#E2B755',
    fontSize: 15,
    fontWeight: '900',
  },
  historyRowToggleHint: {
    color: '#71717A',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  historyExpandedBox: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#252530',
    gap: 4,
  },
  historyExpandedBoxBeauty: {
    borderTopColor: '#F3D7E3',
  },
  historyStaffRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyStaffName: {
    color: '#D1D5DB',
    fontSize: 12,
    fontWeight: '600',
  },
  historyStaffVal: {
    color: '#E2B755',
    fontSize: 12,
    fontWeight: '800',
  },
});
