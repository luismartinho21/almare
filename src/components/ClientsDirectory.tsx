import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import { useApp } from '../context/AppContext';
import { Appointment, SalonBranch } from '../types';
import { formatWhatsAppPhone } from '../utils/reminderHelper';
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
  bookings: Appointment[];
}

type SortMode = 'spent' | 'visits' | 'name' | 'recent';

const normalizePhone = (p: string) => (p || '').replace(/\D/g, '').replace(/^351/, '');

export const ClientsDirectory: React.FC<ClientsDirectoryProps> = ({ branch, accentColor }) => {
  const {
    appointments,
    config,
    updateAppointmentStatus,
    updateAppointmentStripeFields,
  } = useApp();
  const isBeauty = branch === 'beauty';
  const resolvedAccent = accentColor || (isBeauty ? '#B8860B' : '#D4AF37');

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('spent');
  const [expandedClientKey, setExpandedClientKey] = useState<string | null>(null);
  const [detailTargetApp, setDetailTargetApp] = useState<Appointment | null>(null);
  const [detailInitialEdit, setDetailInitialEdit] = useState<boolean>(false);
  const [detailInitialRemove, setDetailInitialRemove] = useState<boolean>(false);
  const [rescheduleTargetApp, setRescheduleTargetApp] = useState<Appointment | null>(null);
  const [cancelTargetApp, setCancelTargetApp] = useState<Appointment | null>(null);

  const clients = useMemo<ClientRow[]>(() => {
    const map = new Map<string, ClientRow>();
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
            bookings: [],
          };
          map.set(key, row);
        }
        row.bookings.push(a);
        if (a.status === 'completed') {
          row.totalSpent += a.servicePrice || 0;
          row.visits += 1;
          if (a.date >= row.lastVisit) {
            row.lastVisit = a.date;
            row.lastService = a.serviceName;
            row.name = a.clientName.trim();
          }
        } else if (a.status === 'confirmed') {
          row.upcoming += 1;
        }
      });

    map.forEach(row => {
      row.bookings.sort((x, y) => {
        const cmpDate = y.date.localeCompare(x.date);
        return cmpDate !== 0 ? cmpDate : y.timeSlot.localeCompare(x.timeSlot);
      });
    });

    return Array.from(map.values());
  }, [appointments, branch]);

  const displayed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const filtered = clients.filter(
      c => !q || c.name.toLowerCase().includes(q) || (qDigits && normalizePhone(c.phone).includes(qDigits))
    );
    return filtered.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'pt');
      if (sort === 'visits') return b.visits - a.visits;
      if (sort === 'recent') return b.lastVisit.localeCompare(a.lastVisit);
      return b.totalSpent - a.totalSpent;
    });
  }, [clients, search, sort]);

  const totalSpentAll = clients.reduce((s, c) => s + c.totalSpent, 0);
  const avgTicket = clients.length ? totalSpentAll / clients.length : 0;

  const sorts: { id: SortMode; label: string }[] = [
    { id: 'spent', label: 'Maior gasto' },
    { id: 'visits', label: 'Visitas' },
    { id: 'recent', label: 'Recentes' },
    { id: 'name', label: 'Nome' },
  ];

  return (
    <View>
      <View style={styles.summaryRow}>
        <View style={[styles.summaryBox, isBeauty && styles.summaryBoxBeauty]}>
          <Text style={[styles.summaryValue, { color: resolvedAccent }]}>{clients.length}</Text>
          <Text style={[styles.summaryLabel, isBeauty && { color: '#6B7280' }]}>Clientes</Text>
        </View>
        <View style={[styles.summaryBox, isBeauty && styles.summaryBoxBeauty]}>
          <Text style={[styles.summaryValue, { color: resolvedAccent }]}>{totalSpentAll.toFixed(2)} €</Text>
          <Text style={[styles.summaryLabel, isBeauty && { color: '#6B7280' }]}>Total faturado</Text>
        </View>
        <View style={[styles.summaryBox, isBeauty && styles.summaryBoxBeauty]}>
          <Text style={[styles.summaryValue, { color: resolvedAccent }]}>{avgTicket.toFixed(2)} €</Text>
          <Text style={[styles.summaryLabel, isBeauty && { color: '#6B7280' }]}>Média / cliente</Text>
        </View>
      </View>

      <TextInput
        style={[styles.search, isBeauty && styles.searchBeauty]}
        value={search}
        onChangeText={setSearch}
        placeholder="Pesquisar por nome ou telemóvel..."
        placeholderTextColor="#71717A"
      />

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
        <Text style={styles.empty}>
          {clients.length === 0
            ? 'Ainda não há clientes. Aparecem aqui automaticamente após a primeira marcação.'
            : 'Nenhum cliente encontrado.'}
        </Text>
      ) : (
        displayed.map(c => {
          const isExpanded = expandedClientKey === c.key;
          const latestBooking = c.bookings[0] || null;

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
                  <Text style={[styles.name, isBeauty && { color: '#111827' }]}>{c.name}</Text>
                  <Text style={[styles.phone, isBeauty && { color: '#4B5563' }]}>
                    {c.phone || 'Sem telemóvel'}
                  </Text>
                  <Text style={[styles.meta, isBeauty && { color: '#6B7280' }]}>
                    {c.visits} {c.visits === 1 ? 'visita concluída' : 'visitas concluídas'}
                    {c.upcoming > 0 ? ` • ${c.upcoming} agendada(s)` : ''} • {c.bookings.length}{' '}
                    {c.bookings.length === 1 ? 'marcação' : 'marcações'}
                  </Text>
                  {c.lastVisit ? (
                    <Text style={[styles.meta, isBeauty && { color: '#6B7280' }]} numberOfLines={1}>
                      Última: {c.lastVisit} • {c.lastService}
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
                        setDetailInitialEdit(false);
                        setDetailInitialRemove(true);
                        setDetailTargetApp(latestBooking);
                      }}
                    >
                      <Text
                        style={[
                          styles.actionBtnText,
                          { color: isBeauty ? '#B91C1C' : '#FCA5A5' },
                        ]}
                      >
                        🗑️ Remover
                      </Text>
                    </TouchableOpacity>
                  </>
                )}

                {c.phone ? (
                  <TouchableOpacity
                    style={styles.waBtn}
                    onPress={() => Linking.openURL(`https://wa.me/${formatWhatsAppPhone(c.phone)}`)}
                  >
                    <Text style={styles.waBtnText}>💬 WhatsApp</Text>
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
    </View>
  );
};

const styles = StyleSheet.create({
  summaryRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  summaryBox: {
    flex: 1,
    backgroundColor: '#1C1C26',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#2E2E3E',
    alignItems: 'center',
  },
  summaryBoxBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FCE7F3',
  },
  summaryValue: { fontSize: 16, fontWeight: '800' },
  summaryLabel: { fontSize: 11, color: '#9CA3AF', marginTop: 2 },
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
  sortPillText: { fontSize: 12, color: '#9CA3AF', fontWeight: '600' },
  empty: { color: '#9CA3AF', textAlign: 'center', marginTop: 24, fontSize: 13 },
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
  name: { color: '#F3F4F6', fontSize: 15, fontWeight: '700' },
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
});
