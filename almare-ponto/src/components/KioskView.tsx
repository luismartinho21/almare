import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Delete,
  LogIn,
  LogOut,
  ShieldCheck,
  AlertCircle,
  Clock,
  Users,
} from 'lucide-react';
import { AttendanceRecord, StaffMember } from '../types';
import { getNextPunchType, getTodayDateStr } from '../services/storageService';

interface KioskViewProps {
  staffList: StaffMember[];
  records: AttendanceRecord[];
  onPunch: (staff: StaffMember) => AttendanceRecord;
  onOpenManager: () => void;
}

interface FeedbackState {
  kind: 'in' | 'out' | 'error';
  title: string;
  subtitle: string;
}

export const KioskView: React.FC<KioskViewProps> = ({
  staffList,
  records,
  onPunch,
  onOpenManager,
}) => {
  const [pin, setPin] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 3500);
    return () => clearTimeout(t);
  }, [feedback]);

  const submitPin = (code: string) => {
    const matched = staffList.find((s) => s.pin && s.pin === code);
    if (!matched) {
      setFeedback({
        kind: 'error',
        title: 'Código inválido',
        subtitle: 'Nenhum funcionário encontrado com este código.',
      });
      setPin('');
      return;
    }

    const record = onPunch(matched);
    setFeedback({
      kind: record.type,
      title: record.type === 'in' ? `Entrada registada — ${matched.name}` : `Saída registada — ${matched.name}`,
      subtitle: `${record.time.slice(0, 5)} • ${matched.branch === 'barber' ? 'Almare Barber' : 'Almare Beauty'}`,
    });
    setPin('');
  };

  const handleDigit = (digit: string) => {
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) {
      setTimeout(() => submitPin(next), 120);
    }
  };

  const handleBackspace = () => setPin((p) => p.slice(0, -1));
  const handleClear = () => setPin('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Escape') {
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const today = getTodayDateStr(now);
  const todayRecords = records
    .filter((r) => r.date === today)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  const activeStaffNow = staffList.filter(
    (s) => getNextPunchType(s.id, records, today) === 'out'
  );

  const formattedTime = now.toLocaleTimeString('pt-PT', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const formattedDate = now.toLocaleDateString('pt-PT', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div style={styles.page}>
      {/* Top bar */}
      <header style={styles.header}>
        <div style={styles.brand}>
          <div style={styles.logoBadge}>A</div>
          <div>
            <div className="font-serif" style={styles.brandTitle}>
              ALMARE INTERNO
            </div>
            <div style={styles.brandSub}>Registo de Ponto • Entradas &amp; Saídas</div>
          </div>
        </div>

        <button onClick={onOpenManager} style={styles.managerBtn}>
          <ShieldCheck size={18} />
          <span>Painel do Gestor</span>
        </button>
      </header>

      {/* Main grid */}
      <main style={styles.grid}>
        {/* Left: Keypad */}
        <section style={styles.keypadCard}>
          <div style={styles.clockBlock}>
            <div style={styles.clockTime}>{formattedTime}</div>
            <div style={styles.clockDate}>{formattedDate}</div>
          </div>

          <div style={styles.instruction}>
            Introduza o seu código de funcionário (4 dígitos)
          </div>

          {/* PIN Dots */}
          <div style={styles.pinDots}>
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                style={{
                  ...styles.pinDot,
                  ...(idx < pin.length ? styles.pinDotFilled : {}),
                }}
              />
            ))}
          </div>

          {/* Feedback banner */}
          {feedback && (
            <div
              style={{
                ...styles.feedback,
                ...(feedback.kind === 'in'
                  ? styles.feedbackIn
                  : feedback.kind === 'out'
                  ? styles.feedbackOut
                  : styles.feedbackError),
              }}
            >
              {feedback.kind === 'in' ? (
                <CheckCircle2 size={22} />
              ) : feedback.kind === 'out' ? (
                <LogOut size={22} />
              ) : (
                <AlertCircle size={22} />
              )}
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{feedback.title}</div>
                <div style={{ fontSize: 13, opacity: 0.9 }}>{feedback.subtitle}</div>
              </div>
            </div>
          )}

          {/* Numeric Pad */}
          <div style={styles.numpad}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button key={d} onClick={() => handleDigit(d)} style={styles.numKey}>
                {d}
              </button>
            ))}
            <button onClick={handleClear} style={{ ...styles.numKey, ...styles.actionKey }}>
              Limpar
            </button>
            <button onClick={() => handleDigit('0')} style={styles.numKey}>
              0
            </button>
            <button onClick={handleBackspace} style={{ ...styles.numKey, ...styles.actionKey }}>
              <Delete size={22} />
            </button>
          </div>
        </section>

        {/* Right: Live status & Today's punches */}
        <aside style={styles.sideCol}>
          <div style={styles.sideCard}>
            <div style={styles.sideHeader}>
              <Users size={18} color="var(--gold)" />
              <span>Em Serviço Agora ({activeStaffNow.length})</span>
            </div>
            {activeStaffNow.length === 0 ? (
              <div style={styles.emptyText}>Nenhum funcionário com entrada ativa hoje.</div>
            ) : (
              <div style={styles.pillList}>
                {activeStaffNow.map((s) => (
                  <div key={s.id} style={styles.activePill}>
                    <span style={styles.greenDot} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{s.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {s.branch === 'barber' ? 'Barber' : 'Beauty'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ ...styles.sideCard, flex: 1 }}>
            <div style={styles.sideHeader}>
              <Clock size={18} color="var(--gold)" />
              <span>Últimos Registos de Hoje ({todayRecords.length})</span>
            </div>

            {todayRecords.length === 0 ? (
              <div style={styles.emptyText}>Ainda não existem registos hoje.</div>
            ) : (
              <div style={styles.logList}>
                {todayRecords.slice(0, 10).map((r) => (
                  <div key={r.id} style={styles.logItem}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span
                        style={{
                          ...styles.typeBadge,
                          background: r.type === 'in' ? 'var(--green-bg)' : 'var(--amber-bg)',
                          color: r.type === 'in' ? 'var(--green)' : 'var(--amber)',
                        }}
                      >
                        {r.type === 'in' ? <LogIn size={14} /> : <LogOut size={14} />}
                        {r.type === 'in' ? 'Entrada' : 'Saída'}
                      </span>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{r.staffName}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {r.branch === 'barber' ? 'Almare Barber' : 'Almare Beauty'}
                        </div>
                      </div>
                    </div>
                    <div style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: 'var(--gold-light)' }}>
                      {r.time.slice(0, 5)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    padding: '20px 24px',
    maxWidth: 1200,
    margin: '0 auto',
    gap: 24,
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
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: 14,
  },
  logoBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    background: 'linear-gradient(135deg, var(--gold), var(--gold-dark))',
    color: '#0d0d11',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: "'Cormorant Garamond', Georgia, serif",
    fontWeight: 700,
    fontSize: 26,
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: 700,
    letterSpacing: '0.08em',
    color: 'var(--gold-light)',
  },
  brandSub: {
    fontSize: 13,
    color: 'var(--text-muted)',
  },
  managerBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    background: 'var(--gold-bg)',
    color: 'var(--gold-light)',
    border: '1px solid var(--border-gold)',
    borderRadius: 10,
    padding: '10px 16px',
    fontSize: 14,
    fontWeight: 600,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
    gap: 24,
    flex: 1,
    alignItems: 'start',
  },
  keypadCard: {
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 20,
    padding: 28,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 20,
  },
  clockBlock: {
    textAlign: 'center',
  },
  clockTime: {
    fontSize: 48,
    fontWeight: 700,
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: '0.04em',
    color: 'var(--text)',
    lineHeight: 1.1,
  },
  clockDate: {
    fontSize: 14,
    color: 'var(--gold)',
    textTransform: 'capitalize',
    marginTop: 6,
  },
  instruction: {
    fontSize: 14,
    color: 'var(--text-muted)',
    textAlign: 'center',
  },
  pinDots: {
    display: 'flex',
    gap: 16,
    margin: '4px 0',
  },
  pinDot: {
    width: 18,
    height: 18,
    borderRadius: '50%',
    border: '2px solid var(--border-gold)',
    background: 'transparent',
    transition: 'all 0.15s ease',
  },
  pinDotFilled: {
    background: 'var(--gold)',
    borderColor: 'var(--gold)',
    boxShadow: '0 0 12px rgba(212, 175, 55, 0.5)',
  },
  feedback: {
    width: '100%',
    borderRadius: 12,
    padding: '12px 16px',
    display: 'flex',
    alignItems: 'center',
    gap: 12,
  },
  feedbackIn: {
    background: 'var(--green-bg)',
    border: '1px solid rgba(16, 185, 129, 0.4)',
    color: '#6ee7b7',
  },
  feedbackOut: {
    background: 'var(--amber-bg)',
    border: '1px solid rgba(245, 158, 11, 0.4)',
    color: '#fcd34d',
  },
  feedbackError: {
    background: 'var(--red-bg)',
    border: '1px solid rgba(239, 68, 68, 0.4)',
    color: '#fca5a5',
  },
  numpad: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 12,
    width: '100%',
    maxWidth: 320,
  },
  numKey: {
    height: 64,
    borderRadius: 14,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: 24,
    fontWeight: 600,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionKey: {
    fontSize: 15,
    color: 'var(--text-muted)',
    background: 'var(--bg-card-hover)',
  },
  sideCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: 20,
  },
  sideCard: {
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 20,
    padding: 22,
    display: 'flex',
    flexDirection: 'column',
    gap: 14,
  },
  sideHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    fontWeight: 600,
    fontSize: 15,
    color: 'var(--gold-light)',
  },
  emptyText: {
    fontSize: 13,
    color: 'var(--text-muted)',
    padding: '8px 0',
  },
  pillList: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
  },
  activePill: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    background: 'var(--bg-elevated)',
    border: '1px solid rgba(16, 185, 129, 0.3)',
    borderRadius: 12,
    padding: '8px 14px',
  },
  greenDot: {
    width: 9,
    height: 9,
    borderRadius: '50%',
    background: 'var(--green)',
    boxShadow: '0 0 8px var(--green)',
  },
  logList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  logItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 12px',
    borderRadius: 12,
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
  },
  typeBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    padding: '4px 10px',
    borderRadius: 8,
    fontSize: 12,
    fontWeight: 600,
  },
};
