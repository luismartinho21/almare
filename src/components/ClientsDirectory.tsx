import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Linking,
  ScrollView,
  Modal,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { Appointment, SalonBranch } from '../types';
import { formatWhatsAppPhone } from '../utils/reminderHelper';
import { getTodayDateString } from '../utils/scheduleHelper';
import { GestorAppointmentDetailModal } from './GestorAppointmentDetailModal';
import { GestorRescheduleModal } from './GestorRescheduleModal';
import { CancelRefundModal } from './CancelRefundModal';

interface ClientsDirectoryProps {
  branch: SalonBranch;
  accentColor?: string;
}

interface ClientRow {
  key: string;
  name: string;
  phone: string;
  totalSpent: number;
  visits: number;
  upcoming: number;
  lastVisit: string;
  lastService: string;
  lastPastVisitDate: string;
  daysSinceLastVisit: number | null;
  hasFutureBooking: boolean;
  visitedMonthsLast12Count: number;
  visitsCountLast12Months: number;
  isMonthlyLoyal12m: boolean;
  isRegularMonthly: boolean;
  bookings: Appointment[];
}

type SortMode = 'spent' | 'visits' | 'name' | 'recent' | 'absent_longest';

type RetentionFilterMode =
  | 'all'
  | 'inactive_1m'
  | 'inactive_3m'
  | 'inactive_6m'
  | 'monthly_12m'
  | 'monthly_regular'
  | 'with_upcoming';

const normalizePhone = (p: string) => (p || '').replace(/\D/g, '').replace(/^351/, '');

const parseLocalNoon = (dateStr: string): Date | null => {
  const parts = (dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  return Number.isFinite(d.getTime()) ? d : null;
};

const diffDaysBetween = (olderDateStr: string, newerDateStr: string): number | null => {
  const d1 = parseLocalNoon(olderDateStr);
  const d2 = parseLocalNoon(newerDateStr);
  if (!d1 || !d2) return null;
  return Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
};

const getLast12MonthKeys = (todayStr: string): string[] => {
  const base = parseLocalNoon(todayStr) || new Date();
  const keys: string[] = [];
  for (let i = 0; i < 12; i++) {
    const dt = new Date(base.getFullYear(), base.getMonth() - i, 1, 12, 0, 0);
    const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    keys.push(ym);
  }
  return keys;
};

export const ClientsDirectory: React.FC<ClientsDirectoryProps> = ({ branch, accentColor }) => {
  const {
    appointments,
    config,
    updateAppointmentStatus,
    updateAppointmentStripeFields,
    deleteClientAppointmentsAsGestor,
  } = useApp();
  const isBeauty = branch === 'beauty';
  const resolvedAccent = accentColor || (isBeauty ? '#B8860B' : '#D4AF37');
  const todayStr = useMemo(() => getTodayDateString(), []);
  const last12MonthsSet = useMemo(() => new Set(getLast12MonthKeys(todayStr)), [todayStr]);

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('spent');
  const [retentionFilter, setRetentionFilter] = useState<RetentionFilterMode>('all');
  const [expandedClientKey, setExpandedClientKey] = useState<string | null>(null);
  const [detailTargetApp, setDetailTargetApp] = useState<Appointment | null>(null);
  const [detailInitialEdit, setDetailInitialEdit] = useState<boolean>(false);
  const [detailInitialRemove, setDetailInitialRemove] = useState<boolean>(false);
  const [rescheduleTargetApp, setRescheduleTargetApp] = useState<Appointment | null>(null);
  const [cancelTargetApp, setCancelTargetApp] = useState<Appointment | null>(null);
  const [clientToDelete, setClientToDelete] = useState<ClientRow | null>(null);
  const [deletingClient, setDeletingClient] = useState<boolean>(false);
  const [deleteClientError, setDeleteClientError] = useState<string | null>(null);

  const handleConfirmDeleteClient = async () => {
    if (!clientToDelete) return;
    setDeletingClient(true);
    setDeleteClientError(null);
    try {
      const ids = clientToDelete.bookings.map(b => b.id);
      const ok = await deleteClientAppointmentsAsGestor(ids);
      if (!ok) {
        setDeleteClientError(
          'Não foi possível apagar na nuvem. Verifique a ligação à internet e tente novamente.'
        );
        return;
      }
      if (expandedClientKey === clientToDelete.key) {
        setExpandedClientKey(null);
      }
      setClientToDelete(null);
    } catch {
      setDeleteClientError('Erro ao apagar o cliente. Tente novamente.');
    } finally {
      setDeletingClient(false);
    }
  };

  const clients = useMemo<ClientRow[]>(() => {
    const map = new Map<
      string,
      ClientRow & { _visitedMonths12: Set<string>; _firstVisitIn12m: string }
    >();

    appointments
      .filter(a => a.branch === branch && !a.isExperiencePartnerSlot)
      .forEach(a => {
        const phoneKey = normalizePhone(a.clientPhone);
        const key = phoneKey || `name:${a.clientName.trim().toLowerCase()}`;
        let row = map.get(key);
        if (!row) {
          row = {
            key,
            name: a.clientName.trim(),
            phone: a.clientPhone.trim(),
            totalSpent: 0,
            visits: 0,
            upcoming: 0,
            lastVisit: '',
            lastService: '',
            lastPastVisitDate: '',
            daysSinceLastVisit: null,
            hasFutureBooking: false,
            visitedMonthsLast12Count: 0,
            visitsCountLast12Months: 0,
            isMonthlyLoyal12m: false,
            isRegularMonthly: false,
            bookings: [],
            _visitedMonths12: new Set<string>(),
            _firstVisitIn12m: '',
          };
          map.set(key, row);
        }

        row.bookings.push(a);

        const isRealVisit =
          a.status === 'completed' || (a.status === 'confirmed' && a.date <= todayStr);

        if (a.status === 'completed') {
          row.totalSpent += a.servicePrice || 0;
          row.visits += 1;
          if (a.date >= row.lastVisit) {
            row.lastVisit = a.date;
            row.lastService = a.serviceName;
            row.name = a.clientName.trim();
          }
        } else if (a.status === 'confirmed') {
          if (a.date >= todayStr) {
            row.upcoming += 1;
            row.hasFutureBooking = true;
          }
        }

        if (isRealVisit && a.date <= todayStr) {
          if (!row.lastPastVisitDate || a.date > row.lastPastVisitDate) {
            row.lastPastVisitDate = a.date;
            if (!row.lastVisit) {
              row.lastVisit = a.date;
              row.lastService = a.serviceName;
            }
          }
          const ym = a.date.substring(0, 7);
          if (last12MonthsSet.has(ym)) {
            row._visitedMonths12.add(ym);
            row.visitsCountLast12Months += 1;
            if (!row._firstVisitIn12m || a.date < row._firstVisitIn12m) {
              row._firstVisitIn12m = a.date;
            }
          }
        }
      });

    const result: ClientRow[] = [];
    map.forEach(row => {
      row.bookings.sort((x, y) => {
        const cmpDate = y.date.localeCompare(x.date);
        return cmpDate !== 0 ? cmpDate : y.timeSlot.localeCompare(x.timeSlot);
      });

      if (row.lastPastVisitDate) {
        row.daysSinceLastVisit = diffDaysBetween(row.lastPastVisitDate, todayStr);
      }

      row.visitedMonthsLast12Count = row._visitedMonths12.size;
      // Vieram 1x por mês nos últimos 12 meses (12 meses distintos com presença nos últimos 12 meses)
      row.isMonthlyLoyal12m = row.visitedMonthsLast12Count >= 12;

      // Assíduos mensais contínuos (pelo menos 3 meses seguidos/distintos ou >=1x/mês desde que começaram a vir)
      let activeSpanMonths = 12;
      if (row._firstVisitIn12m) {
        const firstDt = parseLocalNoon(row._firstVisitIn12m);
        const nowDt = parseLocalNoon(todayStr);
        if (firstDt && nowDt) {
          activeSpanMonths = Math.min(
            12,
            Math.max(
              1,
              (nowDt.getFullYear() - firstDt.getFullYear()) * 12 +
                (nowDt.getMonth() - firstDt.getMonth()) +
                1
            )
          );
        }
      }
      row.isRegularMonthly =
        row.visitedMonthsLast12Count >= 12 ||
        (row.visitedMonthsLast12Count >= 3 &&
          row.visitedMonthsLast12Count >= activeSpanMonths &&
          (row.daysSinceLastVisit === null || row.daysSinceLastVisit <= 40));

      const { _visitedMonths12, _firstVisitIn12m, ...cleanRow } = row;
      void _visitedMonths12;
      void _firstVisitIn12m;
      result.push(cleanRow);
    });

    return result;
  }, [appointments, branch, todayStr, last12MonthsSet]);

  const matchesRetentionFilter = (c: ClientRow, mode: RetentionFilterMode): boolean => {
    switch (mode) {
      case 'inactive_1m':
        // Não aparece há mais de 1 mês (> 30 dias) e não tem marcação futura agendada
        return !c.hasFutureBooking && c.daysSinceLastVisit !== null && c.daysSinceLastVisit >= 30;
      case 'inactive_3m':
        // Não aparece há mais de 3 meses (>= 90 dias) e sem marcação futura
        return !c.hasFutureBooking && c.daysSinceLastVisit !== null && c.daysSinceLastVisit >= 90;
      case 'inactive_6m':
        // Não aparece há mais de 6 meses (>= 180 dias) e sem marcação futura
        return !c.hasFutureBooking && c.daysSinceLastVisit !== null && c.daysSinceLastVisit >= 180;
      case 'monthly_12m':
        // Vieram nos últimos 12 meses pelo menos 1x em cada mês (12/12 meses)
        return c.isMonthlyLoyal12m;
      case 'monthly_regular':
        // Assíduos mensais (1x/mês regular, min. 3 meses ou 12/12 meses)
        return c.isRegularMonthly;
      case 'with_upcoming':
        return c.hasFutureBooking;
      case 'all':
      default:
        return true;
    }
  };

  const filterCounts = useMemo(() => {
    return {
      all: clients.length,
      inactive_1m: clients.filter(c => matchesRetentionFilter(c, 'inactive_1m')).length,
      inactive_3m: clients.filter(c => matchesRetentionFilter(c, 'inactive_3m')).length,
      inactive_6m: clients.filter(c => matchesRetentionFilter(c, 'inactive_6m')).length,
      monthly_12m: clients.filter(c => matchesRetentionFilter(c, 'monthly_12m')).length,
      monthly_regular: clients.filter(c => matchesRetentionFilter(c, 'monthly_regular')).length,
      with_upcoming: clients.filter(c => matchesRetentionFilter(c, 'with_upcoming')).length,
    };
  }, [clients]);

  const displayed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const filtered = clients.filter(c => {
      if (!matchesRetentionFilter(c, retentionFilter)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (Boolean(qDigits) && normalizePhone(c.phone).includes(qDigits))
      );
    });

    return filtered.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'pt');
      if (sort === 'visits') return b.visits - a.visits;
      if (sort === 'recent') return (b.lastPastVisitDate || b.lastVisit).localeCompare(a.lastPastVisitDate || a.lastVisit);
      if (sort === 'absent_longest') {
        const da = a.daysSinceLastVisit ?? -1;
        const db = b.daysSinceLastVisit ?? -1;
        return db - da;
      }
      return b.totalSpent - a.totalSpent;
    });
  }, [clients, search, sort, retentionFilter]);

  const totalSpentAll = clients.reduce((s, c) => s + c.totalSpent, 0);
  const avgTicket = clients.length ? totalSpentAll / clients.length : 0;

  const retentionFilters: {
    id: RetentionFilterMode;
    label: string;
    hint: string;
    count: number;
    badgeColor: string;
  }[] = [
    {
      id: 'all',
      label: '👥 Todos os Clientes',
      hint: 'Lista completa de clientes registados',
      count: filterCounts.all,
      badgeColor: resolvedAccent,
    },
    {
      id: 'inactive_1m',
      label: '⏳ Ausentes > 1 Mês',
      hint: 'Clientes sem aparecer há mais de 30 dias (e sem marcação futura)',
      count: filterCounts.inactive_1m,
      badgeColor: '#F59E0B',
    },
    {
      id: 'inactive_3m',
      label: '⚠️ Ausentes > 3 Meses',
      hint: 'Clientes sem aparecer há mais de 90 dias (e sem marcação futura)',
      count: filterCounts.inactive_3m,
      badgeColor: '#FB923C',
    },
    {
      id: 'inactive_6m',
      label: '🚨 Ausentes > 6 Meses',
      hint: 'Clientes inativos há mais de 180 dias — ideal para campanha de recuperação',
      count: filterCounts.inactive_6m,
      badgeColor: '#EF4444',
    },
    {
      id: 'monthly_12m',
      label: '👑 Fiéis 12 Meses (1x/mês)',
      hint: 'Clientes VIP que vieram todos os meses nos últimos 12 meses (12/12 meses)',
      count: filterCounts.monthly_12m,
      badgeColor: '#10B981',
    },
    {
      id: 'monthly_regular',
      label: '⭐ Assíduos Mensais (1x/mês)',
      hint: 'Clientes com frequência mensal contínua (mín. 3 meses seguidos, 1x/mês)',
      count: filterCounts.monthly_regular,
      badgeColor: '#38BDF8',
    },
    {
      id: 'with_upcoming',
      label: '📅 Com Marcação Futura',
      hint: 'Clientes que já têm próxima visita agendada',
      count: filterCounts.with_upcoming,
      badgeColor: '#A855F7',
    },
  ];

  const activeRetentionMeta =
    retentionFilters.find(f => f.id === retentionFilter) || retentionFilters[0];

  const sorts: { id: SortMode; label: string }[] = [
    { id: 'spent', label: 'Maior gasto' },
    { id: 'visits', label: 'Mais visitas' },
    { id: 'absent_longest', label: 'Há mais tempo sem vir' },
    { id: 'recent', label: 'Mais recentes' },
    { id: 'name', label: 'Nome (A-Z)' },
  ];

  const buildRetentionWhatsAppUrl = (c: ClientRow): string => {
    const clean = formatWhatsAppPhone(c.phone);
    const salonName = isBeauty ? 'Almare Beauty' : 'Almare Barber';
    let msg = `Olá ${c.name}! Tudo bem? Aqui é da ${salonName}.`;

    if (
      retentionFilter === 'inactive_1m' ||
      retentionFilter === 'inactive_3m' ||
      retentionFilter === 'inactive_6m' ||
      (c.daysSinceLastVisit !== null && c.daysSinceLastVisit >= 30 && !c.hasFutureBooking)
    ) {
      msg = `Olá ${c.name}! Tudo bem? Já sentimos a sua falta cá na ${salonName}! Quando quiser agendar a sua próxima visita estamos à sua espera. ✨`;
    } else if (c.isMonthlyLoyal12m) {
      msg = `Olá ${c.name}! Muito obrigado pela sua preferência e fidelidade todos os meses cá na ${salonName}! 👑`;
    }

    return `https://wa.me/${clean}?text=${encodeURIComponent(msg)}`;
  };

  const formatAbsenceBadge = (days: number | null, hasFuture: boolean): { text: string; color: string; bg: string } | null => {
    if (hasFuture) {
      return {
        text: '📅 Próxima visita agendada',
        color: isBeauty ? '#047857' : '#34D399',
        bg: isBeauty ? '#D1FAE5' : 'rgba(16, 185, 129, 0.15)',
      };
    }
    if (days === null) return null;
    if (days >= 180) {
      const months = Math.floor(days / 30);
      return {
        text: `🚨 Sem vir há ${months} meses (${days} dias)`,
        color: isBeauty ? '#B91C1C' : '#FCA5A5',
        bg: isBeauty ? '#FEE2E2' : 'rgba(239, 68, 68, 0.16)',
      };
    }
    if (days >= 30) {
      const months = Math.floor(days / 30);
      return {
        text:
          months >= 2
            ? `⏳ Sem vir há ${months} meses (${days} dias)`
            : `⏳ Sem vir há ${days} dias (> 1 mês)`,
        color: isBeauty ? '#B45309' : '#FCD34D',
        bg: isBeauty ? '#FEF3C7' : 'rgba(245, 158, 11, 0.16)',
      };
    }
    return {
      text: days === 0 ? '✓ Veio hoje' : `✓ Última visita há ${days} ${days === 1 ? 'dia' : 'dias'}`,
      color: isBeauty ? '#0369A1' : '#7DD3FC',
      bg: isBeauty ? '#E0F2FE' : 'rgba(56, 189, 248, 0.14)',
    };
  };

  return (
    <View>
      {/* KPIs Gerais */}
      <View style={styles.summaryRow}>
        <View style={[styles.summaryBox, isBeauty && styles.summaryBoxBeauty]}>
          <Text style={[styles.summaryValue, { color: resolvedAccent }]}>{clients.length}</Text>
          <Text style={[styles.summaryLabel, isBeauty && { color: '#6B7280' }]}>Total Clientes</Text>
        </View>
        <View style={[styles.summaryBox, isBeauty && styles.summaryBoxBeauty]}>
          <Text style={[styles.summaryValue, { color: '#F59E0B' }]}>
            {filterCounts.inactive_1m}
          </Text>
          <Text style={[styles.summaryLabel, isBeauty && { color: '#6B7280' }]}>Ausentes &gt;1 Mês</Text>
        </View>
        <View style={[styles.summaryBox, isBeauty && styles.summaryBoxBeauty]}>
          <Text style={[styles.summaryValue, { color: '#EF4444' }]}>
            {filterCounts.inactive_6m}
          </Text>
          <Text style={[styles.summaryLabel, isBeauty && { color: '#6B7280' }]}>Ausentes &gt;6M</Text>
        </View>
        <View style={[styles.summaryBox, isBeauty && styles.summaryBoxBeauty]}>
          <Text style={[styles.summaryValue, { color: '#10B981' }]}>
            {filterCounts.monthly_12m}
          </Text>
          <Text style={[styles.summaryLabel, isBeauty && { color: '#6B7280' }]}>12M (1x/mês)</Text>
        </View>
      </View>

      <View style={[styles.revenueMiniBar, isBeauty && styles.revenueMiniBarBeauty]}>
        <Text style={[styles.revenueMiniText, isBeauty && { color: '#374151' }]}>
          Total Faturado:{' '}
          <Text style={{ fontWeight: '900', color: resolvedAccent }}>
            {totalSpentAll.toFixed(2)} €
          </Text>
        </Text>
        <Text style={[styles.revenueMiniText, isBeauty && { color: '#374151' }]}>
          Ticket Médio / Cliente:{' '}
          <Text style={{ fontWeight: '900', color: resolvedAccent }}>
            {avgTicket.toFixed(2)} €
          </Text>
        </Text>
      </View>

      {/* FILTROS DE FIDELIZAÇÃO & RETENÇÃO */}
      <View style={[styles.filterPanel, isBeauty && styles.filterPanelBeauty]}>
        <Text style={[styles.filterPanelTitle, { color: resolvedAccent }]}>
          🎯 FILTROS DE RETENÇÃO & ASSIDUIDADE DE CLIENTES
        </Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={true}
          contentContainerStyle={styles.retentionPillsRow}
        >
          {retentionFilters.map(rf => {
            const active = retentionFilter === rf.id;
            return (
              <TouchableOpacity
                key={rf.id}
                style={[
                  styles.retentionPill,
                  isBeauty && styles.retentionPillBeauty,
                  active && {
                    borderColor: rf.badgeColor,
                    backgroundColor: isBeauty ? '#FFFBEB' : '#242118',
                    borderWidth: 1.5,
                  },
                ]}
                onPress={() => {
                  setRetentionFilter(rf.id);
                  if (rf.id === 'inactive_1m' || rf.id === 'inactive_3m' || rf.id === 'inactive_6m') {
                    setSort('absent_longest');
                  } else if (rf.id === 'monthly_12m' || rf.id === 'monthly_regular') {
                    setSort('visits');
                  }
                }}
                activeOpacity={0.82}
              >
                <Text
                  style={[
                    styles.retentionPillText,
                    isBeauty && { color: '#1F2937' },
                    active && { color: isBeauty ? '#111827' : '#FFFFFF', fontWeight: '900' },
                  ]}
                >
                  {rf.label}
                </Text>
                <View
                  style={[
                    styles.retentionCountBadge,
                    {
                      backgroundColor: active
                        ? rf.badgeColor
                        : isBeauty
                        ? '#F3F4F6'
                        : '#2A2A36',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.retentionCountText,
                      {
                        color: active
                          ? '#111827'
                          : isBeauty
                          ? '#374151'
                          : '#E4E4E7',
                      },
                    ]}
                  >
                    {rf.count}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.activeFilterBanner}>
          <Text style={[styles.activeFilterHint, isBeauty && { color: '#4B5563' }]}>
            {activeRetentionMeta.hint} •{' '}
            <Text style={{ fontWeight: '800', color: resolvedAccent }}>
              {displayed.length} {displayed.length === 1 ? 'cliente listado' : 'clientes listados'}
            </Text>
          </Text>
          {retentionFilter !== 'all' && (
            <TouchableOpacity onPress={() => setRetentionFilter('all')}>
              <Text style={[styles.clearFilterLink, { color: resolvedAccent }]}>
                Limpar filtro ✕
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Pesquisa */}
      <TextInput
        style={[styles.search, isBeauty && styles.searchBeauty]}
        value={search}
        onChangeText={setSearch}
        placeholder="Pesquisar cliente por nome ou telemóvel..."
        placeholderTextColor="#71717A"
      />

      {/* Ordenação */}
      <View style={styles.sortRow}>
        {sorts.map(s => (
          <TouchableOpacity
            key={s.id}
            style={[
              styles.sortPill,
              isBeauty && styles.sortPillBeauty,
              sort === s.id && {
                borderColor: resolvedAccent,
                backgroundColor: isBeauty ? '#FAF5EB' : '#252117',
              },
            ]}
            onPress={() => setSort(s.id)}
          >
            <Text
              style={[
                styles.sortPillText,
                isBeauty && { color: '#4B5563' },
                sort === s.id && { color: resolvedAccent, fontWeight: '800' },
              ]}
            >
              {s.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {displayed.length === 0 ? (
        <View style={[styles.emptyBox, isBeauty && styles.emptyBoxBeauty]}>
          <Text style={[styles.emptyTitle, isBeauty && { color: '#1F2937' }]}>
            {clients.length === 0
              ? 'Ainda não há clientes registados'
              : 'Nenhum cliente corresponde a este filtro'}
          </Text>
          <Text style={[styles.emptySub, isBeauty && { color: '#6B7280' }]}>
            {activeRetentionMeta.hint}
          </Text>
          {retentionFilter !== 'all' && (
            <TouchableOpacity
              style={[styles.resetFilterBtn, { borderColor: resolvedAccent }]}
              onPress={() => setRetentionFilter('all')}
            >
              <Text style={[styles.resetFilterBtnText, { color: resolvedAccent }]}>
                Ver Todos os Clientes ({clients.length})
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        displayed.map(c => {
          const isExpanded = expandedClientKey === c.key;
          const latestBooking = c.bookings[0] || null;
          const absenceBadge = formatAbsenceBadge(c.daysSinceLastVisit, c.hasFutureBooking);

          return (
            <View
              key={c.key}
              style={[styles.cardWrap, isBeauty && styles.cardWrapBeauty]}
            >
              <TouchableOpacity
                style={styles.cardTopRow}
                activeOpacity={0.85}
                onPress={() => setExpandedClientKey(isExpanded ? null : c.key)}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.nameHeaderRow}>
                    <Text style={[styles.name, isBeauty && { color: '#111827' }]}>{c.name}</Text>
                    {c.isMonthlyLoyal12m ? (
                      <View style={styles.vipLoyalBadge}>
                        <Text style={styles.vipLoyalBadgeText}>👑 12/12 MESES (1x/MÊS)</Text>
                      </View>
                    ) : c.visitedMonthsLast12Count > 0 ? (
                      <View
                        style={[
                          styles.freqPill,
                          isBeauty && { backgroundColor: '#F3F4F6', borderColor: '#D1D5DB' },
                        ]}
                      >
                        <Text
                          style={[
                            styles.freqPillText,
                            isBeauty && { color: '#374151' },
                          ]}
                        >
                          📆 {c.visitedMonthsLast12Count}/12 meses (últ. ano)
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <Text style={[styles.phone, isBeauty && { color: '#4B5563' }]}>
                    {c.phone || 'Sem telemóvel'}
                  </Text>

                  {/* Indicador claro de tempo desde a última visita */}
                  {absenceBadge && (
                    <View
                      style={[
                        styles.absencePill,
                        { backgroundColor: absenceBadge.bg },
                      ]}
                    >
                      <Text style={[styles.absencePillText, { color: absenceBadge.color }]}>
                        {absenceBadge.text}
                      </Text>
                    </View>
                  )}

                  <Text style={[styles.meta, isBeauty && { color: '#6B7280' }]}>
                    {c.visits} {c.visits === 1 ? 'visita concluída' : 'visitas concluídas'}
                    {c.upcoming > 0 ? ` • ${c.upcoming} agendada(s)` : ''} • {c.bookings.length}{' '}
                    {c.bookings.length === 1 ? 'marcação' : 'marcações'}
                  </Text>
                  {(c.lastVisit || c.lastPastVisitDate) ? (
                    <Text style={[styles.meta, isBeauty && { color: '#6B7280' }]} numberOfLines={1}>
                      Última visita: {c.lastPastVisitDate || c.lastVisit}
                      {c.lastService ? ` • ${c.lastService}` : ''}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.right}>
                  <Text style={[styles.spent, { color: resolvedAccent }]}>
                    {c.totalSpent.toFixed(2)} €
                  </Text>
                  <Text style={styles.spentLabel}>gasto total</Text>
                </View>
              </TouchableOpacity>

              {/* Barra de botões diretos no cartão do Cliente */}
              <View style={styles.clientActionsRow}>
                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    {
                      borderColor: resolvedAccent,
                      backgroundColor: isBeauty ? '#FAF5EB' : 'rgba(212, 175, 55, 0.14)',
                    },
                  ]}
                  onPress={() => setExpandedClientKey(isExpanded ? null : c.key)}
                >
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: isBeauty ? '#92400E' : '#FDE68A' },
                    ]}
                  >
                    {isExpanded
                      ? `▲ Ocultar Marcações (${c.bookings.length})`
                      : `📋 Ver Marcações & Valores (${c.bookings.length})`}
                  </Text>
                </TouchableOpacity>

                {latestBooking && (
                  <>
                    <TouchableOpacity
                      style={[
                        styles.actionBtn,
                        {
                          borderColor: isBeauty ? '#0284C7' : '#38BDF8',
                          backgroundColor: isBeauty ? '#E0F2FE' : 'rgba(56, 189, 248, 0.14)',
                        },
                      ]}
                      onPress={() => {
                        setDetailInitialEdit(true);
                        setDetailInitialRemove(false);
                        setDetailTargetApp(latestBooking);
                      }}
                    >
                      <Text
                        style={[
                          styles.actionBtnText,
                          { color: isBeauty ? '#0369A1' : '#7DD3FC' },
                        ]}
                      >
                        ✏️ Editar Última
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.actionBtn,
                        {
                          borderColor: '#EF4444',
                          backgroundColor: isBeauty ? '#FEE2E2' : 'rgba(239, 68, 68, 0.14)',
                        },
                      ]}
                      onPress={() => {
                        setDeleteClientError(null);
                        setClientToDelete(c);
                      }}
                    >
                      <Text
                        style={[
                          styles.actionBtnText,
                          { color: isBeauty ? '#B91C1C' : '#FCA5A5' },
                        ]}
                      >
                        🗑️ Apagar Cliente
                      </Text>
                    </TouchableOpacity>
                  </>
                )}

                {c.phone ? (
                  <TouchableOpacity
                    style={styles.waBtn}
                    onPress={() => Linking.openURL(buildRetentionWhatsAppUrl(c))}
                  >
                    <Text style={styles.waBtnText}>
                      {!c.hasFutureBooking &&
                      c.daysSinceLastVisit !== null &&
                      c.daysSinceLastVisit >= 30
                        ? '💬 Convidar p/ Voltar'
                        : '💬 WhatsApp'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* Lista expandida de todas as marcações deste cliente */}
              {isExpanded && (
                <View style={[styles.bookingsListBox, isBeauty && styles.bookingsListBoxBeauty]}>
                  {c.bookings.map(app => {
                    const paidOnline =
                      app.paymentStatus === 'paid'
                        ? app.amountPaid ?? app.servicePrice
                        : app.paymentStatus === 'deposit_paid'
                        ? app.amountPaid ?? Number((app.servicePrice * 0.5).toFixed(2))
                        : 0;
                    const remaining =
                      app.paymentStatus === 'refunded'
                        ? 0
                        : Math.max(0, Number(((app.servicePrice || 0) - paidOnline).toFixed(2)));

                    return (
                      <TouchableOpacity
                        key={app.id}
                        style={[styles.bookingItem, isBeauty && styles.bookingItemBeauty]}
                        activeOpacity={0.85}
                        onPress={() => {
                          setDetailInitialEdit(false);
                          setDetailInitialRemove(false);
                          setDetailTargetApp(app);
                        }}
                      >
                        <View style={styles.bookingTopRow}>
                          <Text
                            style={[
                              styles.bookingDateText,
                              { color: resolvedAccent },
                            ]}
                          >
                            📅 {app.date} às {app.timeSlot}
                          </Text>
                          <Text
                            style={[
                              styles.bookingStatusText,
                              {
                                color:
                                  app.status === 'completed'
                                    ? '#3B82F6'
                                    : app.status === 'cancelled'
                                    ? '#EF4444'
                                    : '#10B981',
                              },
                            ]}
                          >
                            {app.status === 'completed'
                              ? '✓ Concluído'
                              : app.status === 'cancelled'
                              ? '✕ Cancelado'
                              : '● Confirmado'}
                          </Text>
                        </View>

                        <Text style={[styles.bookingServiceText, isBeauty && { color: '#111827' }]}>
                          {app.serviceName} ({app.serviceDuration} min) • {app.staffName}
                        </Text>

                        <Text style={[styles.bookingValuesText, isBeauty && { color: '#4B5563' }]}>
                          Total: {(app.servicePrice || 0).toFixed(2)} € • Pago Online:{' '}
                          {paidOnline.toFixed(2)} € • Falta no Salão: {remaining.toFixed(2)} €
                        </Text>

                        <View style={styles.bookingBtnsRow}>
                          <TouchableOpacity
                            style={[
                              styles.miniBtn,
                              {
                                borderColor: resolvedAccent,
                                backgroundColor: isBeauty ? '#FAF5EB' : 'rgba(212, 175, 55, 0.14)',
                              },
                            ]}
                            onPress={() => {
                              setDetailInitialEdit(false);
                              setDetailInitialRemove(false);
                              setDetailTargetApp(app);
                            }}
                          >
                            <Text
                              style={[
                                styles.miniBtnText,
                                { color: isBeauty ? '#92400E' : '#FDE68A' },
                              ]}
                            >
                              🔍 Detalhes & Valores
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.miniBtn,
                              {
                                borderColor: isBeauty ? '#0284C7' : '#38BDF8',
                                backgroundColor: isBeauty ? '#E0F2FE' : 'rgba(56, 189, 248, 0.14)',
                              },
                            ]}
                            onPress={() => {
                              setDetailInitialEdit(true);
                              setDetailInitialRemove(false);
                              setDetailTargetApp(app);
                            }}
                          >
                            <Text
                              style={[
                                styles.miniBtnText,
                                { color: isBeauty ? '#0369A1' : '#7DD3FC' },
                              ]}
                            >
                              ✏️ Editar
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.miniBtn,
                              {
                                borderColor: '#EF4444',
                                backgroundColor: isBeauty ? '#FEE2E2' : 'rgba(239, 68, 68, 0.14)',
                              },
                            ]}
                            onPress={() => {
                              setDetailInitialEdit(false);
                              setDetailInitialRemove(true);
                              setDetailTargetApp(app);
                            }}
                          >
                            <Text
                              style={[
                                styles.miniBtnText,
                                { color: isBeauty ? '#B91C1C' : '#FCA5A5' },
                              ]}
                            >
                              🗑️ Remover
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          );
        })
      )}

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
        onOpenReschedule={app => setRescheduleTargetApp(app)}
        onOpenCancelRefund={app => setCancelTargetApp(app)}
      />

      <GestorRescheduleModal
        key={rescheduleTargetApp?.id || 'clients-reschedule-closed'}
        visible={Boolean(rescheduleTargetApp)}
        appointment={rescheduleTargetApp}
        variant={isBeauty ? 'beauty' : 'dark'}
        onClose={() => setRescheduleTargetApp(null)}
      />

      <CancelRefundModal
        visible={Boolean(cancelTargetApp)}
        appointment={cancelTargetApp}
        variant={isBeauty ? 'beauty' : 'dark'}
        paymentApiBaseUrl={config.paymentApiBaseUrl}
        onCancelWithoutRefund={async target => {
          await updateAppointmentStatus(target.id, 'cancelled');
        }}
        onRefundSuccess={async target => {
          await updateAppointmentStripeFields(target.id, { paymentStatus: 'refunded' });
          await updateAppointmentStatus(target.id, 'cancelled');
        }}
        onClose={() => setCancelTargetApp(null)}
      />

      {/* Modal de Confirmação para Apagar Cliente Completo (Web + App Mobile) */}
      <Modal
        visible={Boolean(clientToDelete)}
        transparent
        animationType="fade"
        onRequestClose={() => !deletingClient && setClientToDelete(null)}
      >
        <View style={styles.deleteModalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !deletingClient && setClientToDelete(null)}
          />
          {clientToDelete && (
            <View
              style={[
                styles.deleteModalCard,
                isBeauty && styles.deleteModalCardBeauty,
              ]}
            >
              <Text style={styles.deleteModalTitle}>
                🗑️ Apagar Cliente da Lista?
              </Text>
              <Text
                style={[
                  styles.deleteModalClientName,
                  isBeauty && { color: '#111827' },
                ]}
              >
                {clientToDelete.name}{' '}
                {clientToDelete.phone ? `(${clientToDelete.phone})` : ''}
              </Text>
              <Text
                style={[
                  styles.deleteModalSub,
                  isBeauty && { color: '#4B5563' },
                ]}
              >
                Esta ação remove definitivamente{' '}
                {clientToDelete.bookings.length === 1
                  ? 'a marcação registada'
                  : `todas as ${clientToDelete.bookings.length} marcações registadas`}{' '}
                deste cliente da agenda e da base de dados (Web e App).
              </Text>

              {deleteClientError ? (
                <View style={styles.deleteErrorBanner}>
                  <Text style={styles.deleteErrorText}>⚠️ {deleteClientError}</Text>
                </View>
              ) : null}

              <View style={styles.deleteModalActions}>
                <TouchableOpacity
                  style={[
                    styles.deleteCancelBtn,
                    isBeauty && { borderColor: '#D1D5DB', backgroundColor: '#F3F4F6' },
                  ]}
                  onPress={() => setClientToDelete(null)}
                  disabled={deletingClient}
                >
                  <Text
                    style={[
                      styles.deleteCancelBtnText,
                      isBeauty && { color: '#374151' },
                    ]}
                  >
                    Cancelar
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.deleteConfirmBtn}
                  onPress={handleConfirmDeleteClient}
                  disabled={deletingClient}
                >
                  {deletingClient ? (
                    <ActivityIndicator color="#FFF" size="small" />
                  ) : (
                    <Text style={styles.deleteConfirmBtnText}>
                      Sim, Apagar Tudo
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  summaryRow: { flexDirection: 'row', gap: 6, marginBottom: 8 },
  summaryBox: {
    flex: 1,
    backgroundColor: '#1C1C26',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: '#2E2E3E',
    alignItems: 'center',
  },
  summaryBoxBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FCE7F3',
  },
  summaryValue: { fontSize: 16, fontWeight: '900' },
  summaryLabel: { fontSize: 10, color: '#9CA3AF', marginTop: 2, textAlign: 'center' },
  revenueMiniBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: '#171720',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#2A2A36',
    marginBottom: 10,
  },
  revenueMiniBarBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FCE7F3',
  },
  revenueMiniText: {
    fontSize: 11.5,
    color: '#D4D4D8',
    fontWeight: '600',
  },
  filterPanel: {
    backgroundColor: '#171720',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#2E2E3E',
    marginBottom: 10,
  },
  filterPanelBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FCE7F3',
  },
  filterPanelTitle: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  retentionPillsRow: {
    flexDirection: 'row',
    gap: 7,
    paddingBottom: 6,
  },
  retentionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2E2E3E',
    backgroundColor: '#1F1F2B',
  },
  retentionPillBeauty: {
    backgroundColor: '#FAF7F2',
    borderColor: '#E5E7EB',
  },
  retentionPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#E4E4E7',
  },
  retentionCountBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    minWidth: 20,
    alignItems: 'center',
  },
  retentionCountText: {
    fontSize: 10.5,
    fontWeight: '900',
  },
  activeFilterBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128,128,128,0.14)',
  },
  activeFilterHint: {
    fontSize: 11,
    color: '#A1A1AA',
    flex: 1,
  },
  clearFilterLink: {
    fontSize: 11,
    fontWeight: '800',
  },
  search: {
    backgroundColor: '#1C1C26',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2E2E3E',
    color: '#FFF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 10,
  },
  searchBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5E7EB',
    color: '#111827',
  },
  sortRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  sortPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2E2E3E',
    backgroundColor: '#17171F',
  },
  sortPillBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5E7EB',
  },
  sortPillText: { fontSize: 11.5, color: '#9CA3AF', fontWeight: '600' },
  emptyBox: {
    backgroundColor: '#181822',
    borderRadius: 12,
    padding: 22,
    borderWidth: 1,
    borderColor: '#2E2E3E',
    alignItems: 'center',
    marginTop: 6,
  },
  emptyBoxBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FCE7F3',
  },
  emptyTitle: {
    color: '#F3F4F6',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptySub: {
    color: '#9CA3AF',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
  },
  resetFilterBtn: {
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  resetFilterBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  cardWrap: {
    backgroundColor: '#1C1C26',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#2E2E3E',
  },
  cardWrapBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FCE7F3',
  },
  cardTopRow: {
    flexDirection: 'row',
  },
  nameHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  name: { color: '#F3F4F6', fontSize: 15, fontWeight: '800' },
  vipLoyalBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: '#10B981',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  vipLoyalBadgeText: {
    color: '#10B981',
    fontSize: 9.5,
    fontWeight: '900',
  },
  freqPill: {
    backgroundColor: '#252532',
    borderWidth: 1,
    borderColor: '#38384A',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  freqPillText: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '700',
  },
  absencePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 5,
    marginBottom: 2,
  },
  absencePillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  phone: { color: '#D1D5DB', fontSize: 13, marginTop: 2 },
  meta: { color: '#9CA3AF', fontSize: 12, marginTop: 3 },
  right: { alignItems: 'flex-end', justifyContent: 'center', marginLeft: 10 },
  spent: { fontSize: 18, fontWeight: '800' },
  spentLabel: { fontSize: 10, color: '#9CA3AF' },
  clientActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128,128,128,0.16)',
  },
  actionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 11,
    fontWeight: '800',
  },
  waBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#10B981',
  },
  waBtnText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  bookingsListBox: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(212, 175, 55, 0.25)',
    gap: 8,
  },
  bookingsListBoxBeauty: {
    borderTopColor: '#FBCFE8',
  },
  bookingItem: {
    backgroundColor: '#14141C',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#2A2A36',
  },
  bookingItemBeauty: {
    backgroundColor: '#FFF9FB',
    borderColor: '#FCE7F3',
  },
  bookingTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  bookingDateText: {
    fontSize: 12,
    fontWeight: '800',
  },
  bookingStatusText: {
    fontSize: 11,
    fontWeight: '800',
  },
  bookingServiceText: {
    color: '#E4E4E7',
    fontSize: 12.5,
    fontWeight: '700',
  },
  bookingValuesText: {
    color: '#A1A1AA',
    fontSize: 11,
    marginTop: 3,
    fontWeight: '600',
  },
  bookingBtnsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  miniBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
  },
  miniBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  deleteModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  deleteModalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#16161E',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  deleteModalCardBeauty: {
    backgroundColor: '#FAF7F2',
    borderColor: '#EF4444',
  },
  deleteModalTitle: {
    color: '#EF4444',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
  },
  deleteModalClientName: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 8,
  },
  deleteModalSub: {
    color: '#A1A1AA',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  deleteErrorBanner: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  deleteErrorText: {
    color: '#EF4444',
    fontSize: 11.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  deleteModalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  deleteCancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#3F3F52',
    backgroundColor: '#232330',
    alignItems: 'center',
  },
  deleteCancelBtnText: {
    color: '#E4E4E7',
    fontSize: 12.5,
    fontWeight: '800',
  },
  deleteConfirmBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteConfirmBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '900',
  },
});
