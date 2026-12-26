import React, { useState } from 'react';
import { Lock, ShieldCheck, Delete } from 'lucide-react';
import { authenticateWithPin, verifyQuickPinOnly } from '../services/firebaseService';
import { AuthSession } from '../types';

interface PinGateProps {
  mode: 'login' | 'unlock_exit';
  onLoginSuccess?: (session: AuthSession) => void;
  onUnlockSuccess?: () => void;
  onCancelUnlock?: () => void;
}

export const PinGate: React.FC<PinGateProps> = ({
  mode,
  onLoginSuccess,
  onUnlockSuccess,
  onCancelUnlock,
}) => {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submitPin = async (entered: string) => {
    setLoading(true);
    setError('');

    if (mode === 'unlock_exit') {
      const ok = await verifyQuickPinOnly(entered);
      setLoading(false);
      if (ok) {
        onUnlockSuccess?.();
      } else {
        setError('PIN da equipa incorreto.');
        setPin('');
      }
      return;
    }

    const res = await authenticateWithPin(entered);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      setPin('');
      return;
    }
    onLoginSuccess?.(res.session);
  };

  const handleDigit = (d: string) => {
    if (loading || pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    setError('');
    if (next.length === 4) {
      submitPin(next);
    }
  };

  const handleBackspace = () => {
    if (loading || pin.length === 0) return;
    setPin((p) => p.slice(0, -1));
    setError('');
  };

  const handleClear = () => {
    if (loading) return;
    setPin('');
    setError('');
  };

  return (
    <div className={mode === 'unlock_exit' ? 'modal-backdrop' : 'pin-page'}>
      <div className="pin-card">
        <div className="pin-icon-ring">
          {mode === 'login' ? <ShieldCheck size={28} /> : <Lock size={26} />}
        </div>

        <div className="pin-brand">ALMARE • ANAMNESE</div>
        <h1 className="pin-title">
          {mode === 'login'
            ? 'Acesso Interno Autorizado'
            : 'Desbloquear Modo Equipa'}
        </h1>
        <p className="pin-subtitle">
          {mode === 'login'
            ? 'Introduza o seu PIN de 4 dígitos (Gestor, Staff ou Admin) para aceder às fichas clínicas RGPD.'
            : 'O ecrã está bloqueado em Modo Cliente. Introduza o PIN da equipa para voltar ao painel.'}
        </p>

        <div className="pin-dots">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`pin-dot ${pin.length > i ? 'filled' : ''} ${
                error ? 'error' : ''
              }`}
            />
          ))}
        </div>

        <div className="pin-status">
          {loading ? (
            <span className="pin-loading">A validar credenciais seguras...</span>
          ) : error ? (
            <span className="pin-error">{error}</span>
          ) : null}
        </div>

        <div className="pin-keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              className="pin-key"
              onClick={() => handleDigit(n)}
              disabled={loading}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            className="pin-key action"
            onClick={handleClear}
            disabled={loading}
          >
            C
          </button>
          <button
            type="button"
            className="pin-key"
            onClick={() => handleDigit('0')}
            disabled={loading}
          >
            0
          </button>
          <button
            type="button"
            className="pin-key action"
            onClick={handleBackspace}
            disabled={loading}
          >
            <Delete size={18} />
          </button>
        </div>

        {mode === 'unlock_exit' && onCancelUnlock && (
          <button
            type="button"
            className="pin-cancel-btn"
            onClick={onCancelUnlock}
            disabled={loading}
          >
            Continuar na Ficha do Cliente
          </button>
        )}

        <div className="pin-rgpd-note">
          🔒 Dados de saúde (Categoria Especial RGPD) • Acesso encriptado e restrito a profissionais autorizados Almare.
        </div>
      </div>
    </div>
  );
};
