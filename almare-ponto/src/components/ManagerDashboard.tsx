import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Download,
  KeyRound,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Appointment, AttendanceRecord, ManagerScope, SalonBranch, StaffMember } from '../types';
import { computeDailySummaries, getTodayDateStr } from '../services/storageService';
import { exportAttendanceToExcel } from '../services/excelExport';

interface ManagerDashboardProps {
  managerScope: ManagerScope;
  staffList: StaffMember[];
  appointments: Appointment[];
  records: AttendanceRecord[];
  cloudConnected: boolean;
  syncing: boolean;
  onSyncCloud: () => void;
  onBackToKiosk: () => void;
  onUpdateStaffPin: (staffId: string, newPin: string) => void;
  onAddExtraStaff: (name: string, roleTitle: string, branch: SalonBranch, pin: string) => void;
  onDeleteRecord: (recordId: string) => void;
  onClearRecords: (branch?: SalonBranch) => void;
}

type TabKey = 'ponto' | 'marcacoes' | 'funcionarios';

export const ManagerDashboard: React.FC<ManagerDashboardProps> = ({
  managerScope,
  staffList,
  appointments,
  records,
  cloudConnected,
  syncing,
  onSyncCloud,
  onBackToKiosk,
  onUpdateStaffPin,
  onAddExtraStaff,
  onDeleteRecord,
  onClearRecords,
}) => {
  const today = getTodayDateStr();
  const firstOfMonth = `${today.slice(0, 8)}01`;

  const [activeTab, setActiveTab] = useState<TabKey>('ponto');
  const [dateFrom, setDateFrom] = useState(firstOfMonth);
  const [dateTo, setDateTo] = useState(today);
  const [selectedStaffId, setSelectedStaffId] = useState('all');
  const [selectedBranch, setSelectedBranch] = useState<'all' | SalonBranch>(
    managerScope === 'admin' ? 'all' : managerScope
  );

  // New staff form
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newBranch, setNewBranch] = useState<SalonBranch>(
    managerScope === 'beauty' ? 'beauty' : 'barber'
  );
  const [newPin, setNewPin] = useState('');

  const effectiveBranch: 'all' | SalonBranch =
    managerScope === 'admin' ? selectedBranch : managerScope;

  const scopedStaffList = useMemo(() => {
    if (managerScope === 'admin') return staffList;
    return staffList.filter((s) => s.branch === managerScope);
  }, [staffList, managerScope]);

  const filteredRecords = useMemo(() => {
    return records
      .filter((r) => {
        if (dateFrom && r.date < dateFrom) return false;
        if (dateTo && r.date > dateTo) return false;
        if (selectedStaffId !== 'all' && r.staffId !== selectedStaffId) return false;
        if (effectiveBranch !== 'all' && r.branch !== effectiveBranch) return false;
        return true;
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [records, dateFrom, dateTo, selectedStaffId, effectiveBranch]);

  const dailySummaries = useMemo(() => computeDailySummaries(filteredRecords), [filteredRecords]);

  const filteredAppointments = useMemo(() => {
    return appointments
      .filter((a) => {
        if (dateFrom && a.date < dateFrom) return false;
        if (dateTo && a.date > dateTo) return false;
        if (selectedStaffId !== 'all' && a.staffId !== selectedStaffId) return false;
        if (effectiveBranch !== 'all' && a.branch !== effectiveBranch) return false;
        return true;
      })
      .sort((a, b) => `${b.date} ${b.timeSlot}`.localeCompare(`${a.date} ${a.timeSlot}`));
  }, [appointments, dateFrom, dateTo, selectedStaffId, effectiveBranch]);

  const handleExport = () => {
    const scopeTag = managerScope === 'admin' ? 'Geral' : managerScope === 'barber' ? 'Barber' : 'Beauty';
    const label = `${scopeTag}_${dateFrom || 'inicio'}_a_${dateTo || 'fim'}`;
    exportAttendanceToExcel(filteredRecords, filteredAppointments, label);
  };

  const handleClearAll = () => {
    const scopeLabel =
      managerScope === 'barber'
        ? 'da Almare Barber'
        : managerScope === 'beauty'
        ? 'da Almare Beauty'
        : effectiveBranch === 'barber'
        ? 'da Almare Barber'
        : effectiveBranch === 'beauty'
        ? 'da Almare Beauty'
        : 'de TODAS as áreas';

    if (
      window.confirm(
        `Tens a certeza que queres limpar todos os registos de ponto ${scopeLabel}? Esta ação não pode ser desfeita.`
      )
    ) {
      onClearRecords(effectiveBranch === 'all' ? undefined : effectiveBranch);
    }
  };

  const handleCreateStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || newPin.trim().length !== 4) return;
    const targetBranch: SalonBranch = managerScope === 'admin' ? newBranch : managerScope;
    onAddExtraStaff(newName.trim(), newRole.trim() || 'Colaborador', targetBranch, newPin.trim());
    setNewName('');
    setNewRole('');
    setNewPin('');
  };

  const scopeTitle =
    managerScope === 'barber'
      ? 'PAINEL DO GESTOR — ALMARE BARBER'
      : managerScope === 'beauty'
      ? 'PAINEL DO GESTOR — ALMARE BEAUTY'
      : 'PAINEL DE ADMINISTRAÇÃO — ALMARE';

  return (
    <div style={styles.page}>
      {/* Top Header */}
      <header style={styles.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button onClick={onBackToKiosk} style={styles.backBtn}>
            <ArrowLeft size={18} />
            <span>Quiosque</span>
          </button>
          <div>
            <div className="font-serif" style={styles.title}>
              {scopeTitle}
            </div>
            <div style={styles.subtitle}>
              {cloudConnected ? (
                <span style={{ color: 'var(--green)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Wifi size={14} /> Ligado ao Firebase Almare
                </span>
              ) : (
                <span style={{ color: 'var(--amber)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <WifiOff size={14} /> Modo local (sem ligação à cloud)
                </span>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={onSyncCloud} disabled={syncing} style={styles.secondaryBtn}>
            <RefreshCw size={16} />
            <span>{syncing ? 'A sincronizar...' : 'Atualizar'}</span>
          </button>
          <button onClick={handleClearAll} style={styles.dangerBtn}>
            <Trash2 size={16} />
            <span>Limpar Registos</span>
          </button>
          <button onClick={handleExport} style={styles.exportBtn}>
            <Download size={16} />
            <span>Exportar Excel (.xlsx)</span>
          </button>
        </div>
      </header>

      {/* Filters */}
      <section style={styles.filtersBar}>
        <div style={styles.filterGroup}>
          <label style={styles.label}>De</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            style={styles.input}
          />
        </div>
        <div style={styles.filterGroup}>
          <label style={styles.label}>Até</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            style={styles.input}
          />
        </div>
        <div style={styles.filterGroup}>
          <label style={styles.label}>Funcionário</label>
          <select
            value={selectedStaffId}
            onChange={(e) => setSelectedStaffId(e.target.value)}
            style={styles.input}
          >
            <option value="all">Todos os funcionários</option>
            {scopedStaffList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.branch === 'barber' ? 'Barber' : 'Beauty'})
              </option>
            ))}
          </select>
        </div>
        {managerScope === 'admin' && (
          <div style={styles.filterGroup}>
            <label style={styles.label}>Área</label>
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value as 'all' | SalonBranch)}
              style={styles.input}
            >
              <option value="all">Todas</option>
              <option value="barber">Almare Barber</option>
              <option value="beauty">Almare Beauty</option>
            </select>
          </div>
        )}
      </section>

      {/* Tabs */}
      <nav style={styles.tabs}>
        <button
          onClick={() => setActiveTab('ponto')}
          style={{ ...styles.tab, ...(activeTab === 'ponto' ? styles.tabActive : {}) }}
        >
          <Clock size={16} />
          <span>Registos de Ponto ({filteredRecords.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('marcacoes')}
          style={{ ...styles.tab, ...(activeTab === 'marcacoes' ? styles.tabActive : {}) }}
        >
          <Calendar size={16} />
          <span>Marcações ({filteredAppointments.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('funcionarios')}
          style={{ ...styles.tab, ...(activeTab === 'funcionarios' ? styles.tabActive : {}) }}
        >
          <KeyRound size={16} />
          <span>Funcionários &amp; Códigos ({scopedStaffList.length})</span>
        </button>
      </nav>

      {/* Tab Content */}
      {activeTab === 'ponto' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Daily Summary */}
          <section style={styles.card}>
            <h3 style={styles.cardTitle}>Resumo Diário de Horas</h3>
            {dailySummaries.length === 0 ? (
              <p style={styles.empty}>Sem registos de ponto neste período.</p>
            ) : (
              <div style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Data</th>
                      <th style={styles.th}>Funcionário</th>
                      <th style={styles.th}>Área</th>
                      <th style={styles.th}>1ª Entrada</th>
                      <th style={styles.th}>Última Saída</th>
                      <th style={styles.th}>Registos</th>
                      <th style={styles.th}>Total Horas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dailySummaries.map((s) => (
                      <tr key={`${s.date}_${s.staffId}`}>
                        <td style={styles.td}>{s.date}</td>
                        <td style={{ ...styles.td, fontWeight: 600 }}>{s.staffName}</td>
                        <td style={styles.td}>{s.branch === 'barber' ? 'Barber' : 'Beauty'}</td>
                        <td style={styles.td}>{s.firstIn}</td>
                        <td style={styles.td}>{s.lastOut}</td>
                        <td style={styles.td}>{s.punchCount}</td>
                        <td style={{ ...styles.td, color: 'var(--gold-light)', fontWeight: 700 }}>
                          {s.formattedHours}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Detailed Punch Logs */}
          <section style={styles.card}>
            <h3 style={styles.cardTitle}>Histórico Detalhado de Entradas e Saídas</h3>
            {filteredRecords.length === 0 ? (
              <p style={styles.empty}>Sem registos neste período.</p>
            ) : (
              <div style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Data</th>
                      <th style={styles.th}>Hora</th>
                      <th style={styles.th}>Funcionário</th>
                      <th style={styles.th}>Área</th>
                      <th style={styles.th}>Tipo</th>
                      <th style={styles.th}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRecords.map((r) => (
                      <tr key={r.id}>
                        <td style={styles.td}>{r.date}</td>
                        <td style={{ ...styles.td, fontVariantNumeric: 'tabular-nums' }}>{r.time}</td>
                        <td style={{ ...styles.td, fontWeight: 600 }}>{r.staffName}</td>
                        <td style={styles.td}>{r.branch === 'barber' ? 'Barber' : 'Beauty'}</td>
                        <td style={styles.td}>
                          <span
                            style={{
                              ...styles.badge,
                              background: r.type === 'in' ? 'var(--green-bg)' : 'var(--amber-bg)',
                              color: r.type === 'in' ? 'var(--green)' : 'var(--amber)',
                            }}
                          >
                            {r.type === 'in' ? <LogIn size={13} /> : <LogOut size={13} />}
                            {r.type === 'in' ? 'Entrada' : 'Saída'}
                          </span>
                        </td>
                        <td style={styles.td}>
                          <button
                            onClick={() => onDeleteRecord(r.id)}
                            style={styles.deleteBtn}
                            title="Remover registo"
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'marcacoes' && (
        <section style={styles.card}>
          <h3 style={styles.cardTitle}>Marcações dos Funcionários (Firebase Almare)</h3>
          {filteredAppointments.length === 0 ? (
            <p style={styles.empty}>Sem marcações encontradas para os filtros selecionados.</p>
          ) : (
            <div style={styles.tableWrap}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Data</th>
                    <th style={styles.th}>Hora</th>
                    <th style={styles.th}>Funcionário</th>
                    <th style={styles.th}>Cliente</th>
                    <th style={styles.th}>Serviço</th>
                    <th style={styles.th}>Valor</th>
                    <th style={styles.th}>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAppointments.map((a) => (
                    <tr key={a.id}>
                      <td style={styles.td}>{a.date}</td>
                      <td style={{ ...styles.td, fontVariantNumeric: 'tabular-nums' }}>{a.timeSlot}</td>
                      <td style={{ ...styles.td, fontWeight: 600 }}>{a.staffName}</td>
                      <td style={styles.td}>
                        <div>{a.clientName}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{a.clientPhone}</div>
                      </td>
                      <td style={styles.td}>{a.serviceName}</td>
                      <td style={{ ...styles.td, color: 'var(--gold-light)', fontWeight: 600 }}>
                        {a.servicePrice.toFixed(2)} €
                      </td>
                      <td style={styles.td}>
                        <span
                          style={{
                            ...styles.badge,
                            background:
                              a.status === 'confirmed'
                                ? 'var(--green-bg)'
                                : a.status === 'completed'
                                ? 'var(--blue-bg)'
                                : 'var(--red-bg)',
                            color:
                              a.status === 'confirmed'
                                ? 'var(--green)'
                                : a.status === 'completed'
                                ? 'var(--blue)'
                                : 'var(--red)',
                          }}
                        >
                          {a.status === 'confirmed'
                            ? 'Confirmada'
                            : a.status === 'completed'
                            ? 'Concluída'
                            : 'Cancelada'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'funcionarios' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <section style={styles.card}>
            <h3 style={styles.cardTitle}>Códigos de Ponto (4 dígitos) por Funcionário</h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>
              Cada funcionário usa o seu código de 4 dígitos no quiosque para marcar entrada e saída.
            </p>
            <div style={styles.tableWrap}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Nome</th>
                    <th style={styles.th}>Função</th>
                    <th style={styles.th}>Área</th>
                    <th style={styles.th}>Código (4 dígitos)</th>
                  </tr>
                </thead>
                <tbody>
                  {scopedStaffList.map((s) => (
                    <tr key={s.id}>
                      <td style={{ ...styles.td, fontWeight: 600 }}>{s.name}</td>
                      <td style={styles.td}>{s.roleTitle}</td>
                      <td style={styles.td}>{s.branch === 'barber' ? 'Almare Barber' : 'Almare Beauty'}</td>
                      <td style={styles.td}>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={s.pin || ''}
                          placeholder="ex: 1234"
                          onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                            onUpdateStaffPin(s.id, digits);
                          }}
                          style={{ ...styles.input, width: 110, textAlign: 'center', letterSpacing: '0.18em' }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section style={styles.card}>
            <h3 style={styles.cardTitle}>Adicionar Funcionário Extra (Local)</h3>
            <form onSubmit={handleCreateStaff} style={styles.addForm}>
              <input
                type="text"
                placeholder="Nome do funcionário"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                style={styles.input}
              />
              <input
                type="text"
                placeholder="Função (ex: Receção)"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                style={styles.input}
              />
              {managerScope === 'admin' && (
                <select
                  value={newBranch}
                  onChange={(e) => setNewBranch(e.target.value as SalonBranch)}
                  style={styles.input}
                >
                  <option value="barber">Almare Barber</option>
                  <option value="beauty">Almare Beauty</option>
                </select>
              )}
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="Código (4 dígitos)"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                required
                style={{ ...styles.input, width: 150 }}
              />
              <button type="submit" style={styles.exportBtn}>
                <Plus size={16} />
                <span>Adicionar</span>
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    maxWidth: 1280,
    margin: '0 auto',
    padding: '20px 24px 48px',
    display: 'flex',
    flexDirection: 'column',
    gap: 20,
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 16,
    paddingBottom: 16,
    borderBottom: '1px solid var(--border)',
  },
  backBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    padding: '9px 14px',
    fontSize: 14,
    fontWeight: 600,
  },
  title: {
    fontSize: 22,
    fontWeight: 700,
    letterSpacing: '0.06em',
    color: 'var(--gold-light)',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  secondaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    padding: '10px 14px',
    fontSize: 14,
    fontWeight: 600,
  },
  exportBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    background: 'var(--gold)',
    color: '#0d0d11',
    border: 'none',
    borderRadius: 10,
    padding: '10px 16px',
    fontSize: 14,
    fontWeight: 700,
  },
  dangerBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    background: 'var(--red-bg)',
    color: '#fca5a5',
    border: '1px solid rgba(239, 68, 68, 0.35)',
    borderRadius: 10,
    padding: '10px 14px',
    fontSize: 14,
    fontWeight: 600,
  },
  filtersBar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 14,
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 14,
    padding: 16,
  },
  filterGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    minWidth: 150,
    flex: '1 1 160px',
  },
  label: {
    fontSize: 12,
    color: 'var(--text-muted)',
    fontWeight: 600,
  },
  input: {
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
    borderRadius: 9,
    padding: '9px 12px',
    fontSize: 14,
    outline: 'none',
  },
  tabs: {
    display: 'flex',
    gap: 10,
    flexWrap: 'wrap',
  },
  tab: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    background: 'var(--bg-card)',
    color: 'var(--text-muted)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    padding: '10px 16px',
    fontSize: 14,
    fontWeight: 600,
  },
  tabActive: {
    background: 'var(--gold-bg)',
    color: 'var(--gold-light)',
    borderColor: 'var(--border-gold)',
  },
  card: {
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 16,
    padding: 20,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 700,
    color: 'var(--gold-light)',
    marginBottom: 14,
  },
  empty: {
    fontSize: 14,
    color: 'var(--text-muted)',
    padding: '12px 0',
  },
  tableWrap: {
    overflowX: 'auto',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 14,
  },
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  td: {
    padding: '12px',
    borderBottom: '1px solid rgba(42, 42, 54, 0.5)',
    verticalAlign: 'middle',
  },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    padding: '4px 10px',
    borderRadius: 8,
    fontSize: 12,
    fontWeight: 600,
  },
  deleteBtn: {
    background: 'transparent',
    border: 'none',
    color: 'var(--text-muted)',
    padding: 6,
    borderRadius: 8,
  },
  addForm: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
  },
};
