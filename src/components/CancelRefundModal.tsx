import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Appointment } from '../types';
import {
  REFUND_WINDOW_HOURS,
  isRefundEligibleBy25hRule,
  formatHoursRemainingPT,
  requestStripeRefund,
} from '../services/stripeService';

interface CancelRefundModalProps {
  visible: boolean;
  appointment: Appointment | null;
  variant: 'dark' | 'beauty';
  paymentApiBaseUrl?: string;
  onCancelWithoutRefund: (appointment: Appointment) => Promise<void>;
  onRefundSuccess: (appointment: Appointment, amountRefunded: number) => Promise<void>;
  onClose: () => void;
}

export const CancelRefundModal: React.FC<CancelRefundModalProps> = ({
  visible,
  appointment,
  variant,
  paymentApiBaseUrl,
  onCancelWithoutRefund,
  onRefundSuccess,
  onClose,
}) => {
  const [loadingAction, setLoadingAction] = useState<'cancel' | 'refund' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmOverrideStep, setConfirmOverrideStep] = useState<boolean>(false);

  if (!appointment) return null;

  const isBeauty = variant === 'beauty';
  const { eligible, hoursRemaining } = isRefundEligibleBy25hRule(appointment);
  const hasStripePaid =
    (appointment.paymentStatus === 'deposit_paid' || appointment.paymentStatus === 'paid') &&
    Boolean(appointment.stripePaymentIntentId);
  const amountPaid =
    typeof appointment.amountPaid === 'number' && appointment.amountPaid > 0
      ? appointment.amountPaid
      : appointment.paymentStatus === 'paid'
      ? appointment.servicePrice
      : appointment.servicePrice * 0.5;
  const canCallRefundApi = Boolean(hasStripePaid && paymentApiBaseUrl && paymentApiBaseUrl.trim());

  const handleClose = () => {
    if (loadingAction) return;
    setErrorMsg(null);
    setConfirmOverrideStep(false);
    onClose();
  };

  const handleCancelOnly = async () => {
    setErrorMsg(null);
    setLoadingAction('cancel');
    try {
      await onCancelWithoutRefund(appointment);
      setConfirmOverrideStep(false);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao cancelar marcação.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleRefundAndCancel = async (overrideWindow: boolean) => {
    if (!paymentApiBaseUrl?.trim()) {
      setErrorMsg('URL do servidor Stripe não configurado em Administração ➔ Sistema.');
      return;
    }
    setErrorMsg(null);
    setLoadingAction('refund');
    try {
      const res = await requestStripeRefund(paymentApiBaseUrl, {
        appointmentId: appointment.id,
        overrideWindow,
        reason: overrideWindow
          ? 'Exceção manual autorizada pelo Gestor (<25h)'
          : 'Cancelamento dentro do prazo (>=25h)',
      });
      if (!res.refunded) {
        setErrorMsg(res.error || 'Não foi possível concluir o reembolso na Stripe.');
        return;
      }
      await onRefundSuccess(appointment, res.amountRefunded || amountPaid);
      setConfirmOverrideStep(false);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro de rede ao contactar servidor Stripe.');
    } finally {
      setLoadingAction(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <Pressable style={styles.overlay} onPress={handleClose}>
        <Pressable
          style={[styles.card, isBeauty ? styles.cardBeauty : styles.cardDark]}
          onPress={e => e.stopPropagation()}
        >
          <Text style={[styles.title, isBeauty && { color: '#111827' }]}>
            Cancelar Marcação
          </Text>
          <Text style={[styles.subTitle, isBeauty && { color: '#4B5563' }]}>
            {appointment.clientName} • {appointment.serviceName}
          </Text>
          <Text style={[styles.dateInfo, isBeauty && { color: '#6B7280' }]}>
            📅 {appointment.date} às {appointment.timeSlot} ({formatHoursRemainingPT(hoursRemaining)})
          </Text>

          {/* Aviso automático da Política das 25 horas */}
          <View
            style={[
              styles.policyBox,
              eligible
                ? isBeauty
                  ? styles.policyEligibleBeauty
                  : styles.policyEligibleDark
                : isBeauty
                ? styles.policyIneligibleBeauty
                : styles.policyIneligibleDark,
            ]}
          >
            <Text
              style={[
                styles.policyTitle,
                { color: eligible ? (isBeauty ? '#047857' : '#10B981') : isBeauty ? '#B91C1C' : '#F87171' },
              ]}
            >
              {eligible
                ? `✅ DENTRO DO PRAZO (≥ ${REFUND_WINDOW_HOURS}h)`
                : `⚠️ FORA DO PRAZO (< ${REFUND_WINDOW_HOURS}h)`}
            </Text>
            <Text style={[styles.policyBody, isBeauty && { color: '#374151' }]}>
              {eligible
                ? hasStripePaid
                  ? `Cancelamento elegível para reembolso total do valor pago via Stripe (${amountPaid.toFixed(2)} €).`
                  : 'Cancelamento dentro do prazo das 25h. Sem pagamento Stripe registado para reembolsar.'
                : hasStripePaid
                ? `Faltam menos de ${REFUND_WINDOW_HOURS}h para a marcação. Segundo a política Almare, o valor pago (${amountPaid.toFixed(2)} €) não é reembolsável automaticamente.`
                : `Faltam menos de ${REFUND_WINDOW_HOURS}h para a marcação (sem pagamento Stripe registado).`}
            </Text>
          </View>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          {/* Ações */}
          {hasStripePaid && eligible && canCallRefundApi && (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: '#10B981' }]}
              onPress={() => handleRefundAndCancel(false)}
              disabled={loadingAction !== null}
              activeOpacity={0.85}
            >
              {loadingAction === 'refund' ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  ↺ Cancelar &amp; Reembolsar Stripe ({amountPaid.toFixed(2)} €)
                </Text>
              )}
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: '#DC2626' }]}
            onPress={handleCancelOnly}
            disabled={loadingAction !== null}
            activeOpacity={0.85}
          >
            {loadingAction === 'cancel' ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {hasStripePaid ? 'Cancelar SEM Reembolso' : 'Confirmar Cancelamento'}
              </Text>
            )}
          </TouchableOpacity>

          {/* Override explícito do Gestor quando < 25h */}
          {hasStripePaid && !eligible && canCallRefundApi && (
            !confirmOverrideStep ? (
              <TouchableOpacity
                style={[styles.overrideBtn, isBeauty && styles.overrideBtnBeauty]}
                onPress={() => setConfirmOverrideStep(true)}
                disabled={loadingAction !== null}
                activeOpacity={0.8}
              >
                <Text style={[styles.overrideBtnText, isBeauty && { color: '#92400E' }]}>
                  Exceção do Gestor: Reembolsar mesmo assim ({amountPaid.toFixed(2)} €)
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={[styles.overrideConfirmBox, isBeauty && styles.overrideConfirmBoxBeauty]}>
                <Text style={[styles.overrideConfirmText, isBeauty && { color: '#78350F' }]}>
                  Confirma abrir exceção à regra das 25h e reembolsar {amountPaid.toFixed(2)} € via Stripe?
                </Text>
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#D97706', marginTop: 8, marginBottom: 0 }]}
                  onPress={() => handleRefundAndCancel(true)}
                  disabled={loadingAction !== null}
                >
                  {loadingAction === 'refund' ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      Confirmar Reembolso por Exceção ({amountPaid.toFixed(2)} €)
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            )
          )}

          <TouchableOpacity
            style={[styles.closeBtn, isBeauty && styles.closeBtnBeauty]}
            onPress={handleClose}
            disabled={loadingAction !== null}
          >
            <Text style={[styles.closeBtnText, isBeauty && { color: '#374151' }]}>Voltar</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
  },
  cardDark: {
    backgroundColor: '#18181F',
    borderColor: '#2E2E3B',
  },
  cardBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5DCBA',
  },
  title: {
    fontSize: 17,
    fontWeight: '900',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  subTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#E4E4E7',
  },
  dateInfo: {
    fontSize: 11.5,
    color: '#A1A1AA',
    marginTop: 2,
    marginBottom: 12,
  },
  policyBox: {
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  policyEligibleDark: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.45)',
  },
  policyEligibleBeauty: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  policyIneligibleDark: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  policyIneligibleBeauty: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  policyTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  policyBody: {
    fontSize: 12,
    color: '#D4D4D8',
    lineHeight: 17,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 11.5,
    fontWeight: '700',
    marginBottom: 10,
    textAlign: 'center',
  },
  primaryBtn: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '900',
  },
  overrideBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.5)',
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    alignItems: 'center',
    marginBottom: 8,
  },
  overrideBtnBeauty: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
  },
  overrideBtnText: {
    color: '#FBBF24',
    fontSize: 11.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  overrideConfirmBox: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    marginBottom: 8,
  },
  overrideConfirmBoxBeauty: {
    backgroundColor: '#FFFBEB',
    borderColor: '#F59E0B',
  },
  overrideConfirmText: {
    color: '#FDE68A',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  closeBtn: {
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#27272F',
    marginTop: 2,
  },
  closeBtnBeauty: {
    backgroundColor: '#F3F4F6',
  },
  closeBtnText: {
    color: '#E5E7EB',
    fontSize: 12.5,
    fontWeight: '700',
  },
});
