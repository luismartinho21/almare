import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { ManagerPins, ManagerScope } from '../types';
import { signInPontoManagerWithPin } from '../services/firebaseService';

interface ManagerPinModalProps {
  managerPins: ManagerPins;
  onSuccess: (scope: ManagerScope) => void;
  onClose: () => void;
}

export const ManagerPinModal: React.FC<ManagerPinModalProps> = ({
  managerPins,
  onSuccess,
  onClose,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError('');
    const res = await signInPontoManagerWithPin(pin, managerPins);
    setLoading(false);
    if (res.ok) {
      onSuccess(res.scope);
    } else {
      setError(res.error);
      setPin('');
    }
  };

  return (
    <div style={styles.overlay}>
      <div style={styles.modal}>
        <div style={styles.header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Lock size={20} color="var(--gold)" />
            <span style={{ fontWeight: 700, fontSize: 16 }}>Acesso de Gestor</span>
          </div>
          <button onClick={onClose} style={styles.closeBtn} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>

        <p style={styles.desc}>
          Introduza o PIN de Gestor ou Administrador da Almare para aceder às marcações, registos de ponto e exportação Excel.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            autoFocus
            placeholder="PIN de Gestor"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value);
              setError('');
            }}
            style={styles.input}
          />
          {error && <div style={styles.error}>{error}</div>}
          <button type="submit" style={styles.submitBtn} disabled={loading}>
            {loading ? 'A validar...' : 'Entrar no Painel'}
          </button>
        </form>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0, 0, 0, 0.72)',
    backdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    zIndex: 100,
  },
  modal: {
    width: '100%',
    maxWidth: 400,
    background: 'var(--bg-card)',
    border: '1px solid var(--border-gold)',
    borderRadius: 18,
    padding: 24,
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeBtn: {
    background: 'transparent',
    border: 'none',
    color: 'var(--text-muted)',
    display: 'flex',
    alignItems: 'center',
  },
  desc: {
    fontSize: 13,
    color: 'var(--text-muted)',
    lineHeight: 1.5,
  },
  input: {
    width: '100%',
    padding: '12px 14px',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: 18,
    letterSpacing: '0.2em',
    textAlign: 'center',
    outline: 'none',
  },
  error: {
    fontSize: 13,
    color: 'var(--red)',
    textAlign: 'center',
  },
  submitBtn: {
    background: 'var(--gold)',
    color: '#0d0d11',
    border: 'none',
    borderRadius: 10,
    padding: '12px 16px',
    fontWeight: 700,
    fontSize: 14,
  },
};
