import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Pressable,
  ScrollView,
  Linking,
  Platform,
} from 'react-native';
import { SalonBranch, Service, ServiceZoneOption, StaffMember, BookingExperienceSelection } from '../types';
import { Theme } from '../constants/theme';
import { calculateDepositBreakdown } from '../services/stripeService';

export type IfthenpayMethod = 'mbway' | 'ccard';

interface BookingModalProps {
  visible: boolean;
  onClose: () => void;
  branch: SalonBranch;
  selectedServices: Service[];
  staff: StaffMember | null;
  isNoPreference?: boolean;
  date: string;
  timeSlot: string;
  experienceSelection?: BookingExperienceSelection;
  zoneSelections?: Record<string, ServiceZoneOption[]>;
  stripeEnabled?: boolean;
  onConfirmBooking: (
    clientName: string,
    clientPhone: string,
    notes?: string,
    depositPercent?: 50 | 100,
    paymentMethod?: IfthenpayMethod
  ) => Promise<void>;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  visible,
  onClose,
  branch,
  selectedServices,
  staff,
  isNoPreference,
  date,
  timeSlot,
  experienceSelection,
  zoneSelections,
  stripeEnabled = false,
  onConfirmBooking,
}) => {
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<IfthenpayMethod>('mbway');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isBarber = branch === 'barber';
  const accentColor = isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.accent;

  const isSignatureBooking =
    Boolean(experienceSelection) ||
    selectedServices.some(
      s =>
        (s.category || '').toLowerCase().includes('signature') ||
        Boolean(s.experienceConfig?.enabled)
    );
  const depositPercent: 50 | 100 = isSignatureBooking ? 100 : 50;

  const zonePriceSupp = zoneSelections
    ? Object.values(zoneSelections).reduce(
        (sum, zs) => sum + zs.reduce((zSum, z) => zSum + (z.priceSupplement || 0), 0),
        0
      )
    : 0;
  const zoneDurSupp = zoneSelections
    ? Object.values(zoneSelections).reduce(
        (sum, zs) => sum + zs.reduce((zSum, z) => zSum + (z.durationSupplement || 0), 0),
        0
      )
    : 0;

  const totalPrice =
    selectedServices.reduce((sum, s) => sum + s.price, 0) +
    (experienceSelection?.priceSupplement || 0) +
    zonePriceSupp;
  const totalDuration =
    selectedServices.reduce((sum, s) => sum + s.durationMinutes, 0) + zoneDurSupp;
  const activeSplit = calculateDepositBreakdown(totalPrice, depositPercent);

  const handleSubmit = async () => {
    if (!clientName.trim()) {
      setErrorMsg('Por favor, introduza o seu nome.');
      return;
    }
    if (!clientPhone.trim() || clientPhone.trim().length < 9) {
      setErrorMsg('Por favor, introduza um número de telemóvel válido (ex: 912345678).');
      return;
    }

    setErrorMsg('');
    setLoading(true);
    try {
      await onConfirmBooking(clientName, clientPhone, notes, depositPercent, paymentMethod);
      setClientName('');
      setClientPhone('');
      setNotes('');
    } catch {
      setErrorMsg('Erro ao guardar marcação. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  if (selectedServices.length === 0 || !staff) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.modalCard,
            isBarber ? styles.modalCardBarber : styles.modalCardBeauty,
          ]}
        >
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollInner}
            showsVerticalScrollIndicator={true}
            nestedScrollEnabled={true}
            keyboardShouldPersistTaps="handled"
          >
          <Text style={[styles.title, { color: isBarber ? '#F3F4F6' : '#1F2937' }]}>
            Finalizar Marcação
          </Text>
          <Text style={[styles.subtitle, { color: isBarber ? '#9CA3AF' : '#6B7280' }]}>
            {stripeEnabled
              ? isSignatureBooking
                ? 'Opções Signature requerem pagamento obrigatório de 100% via MB WAY ou Cartão.'
                : 'Pagamento obrigatório de 50% de sinal via MB WAY ou Cartão (restantes 50% no salão).'
              : 'Basta indicar o seu nome e telemóvel para confirmar a vaga instantaneamente.'}
          </Text>

          {/* Booking Summary Box with Multi-Services */}
          <View
            style={[
              styles.summaryBox,
              isBarber ? styles.summaryBoxBarber : styles.summaryBoxBeauty,
            ]}
          >
            <Text style={[styles.summaryHeaderTitle, { color: accentColor }]}>
              SERVIÇOS SELECIONADOS ({selectedServices.length}):
            </Text>

            <ScrollView style={{ maxHeight: 110 }} nestedScrollEnabled>
              {selectedServices.map((s, idx) => (
                <View key={s.id || idx} style={styles.serviceItemRow}>
                  <Text style={[styles.summaryService, { color: isBarber ? '#F4F4F5' : '#1F2937' }]}>
                    • {s.name} ({s.durationMinutes} min)
                  </Text>
                  <Text style={[styles.servicePrice, { color: accentColor }]}>
                    {s.price.toFixed(2)} €
                  </Text>
                </View>
              ))}
            </ScrollView>

            {experienceSelection && (
              <View
                style={{
                  marginTop: 8,
                  padding: 8,
                  borderRadius: 8,
                  backgroundColor: isBarber ? '#24242C' : '#F7F3E8',
                  borderWidth: 1,
                  borderColor: accentColor,
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: '800', color: accentColor, letterSpacing: 0.5 }}>
                  🍽️ EXPERIÊNCIA EXCLUSIVA INCLUÍDA:
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: isBarber ? '#FFF' : '#111827', marginTop: 2 }}>
                  {experienceSelection.restaurantName}
                </Text>
                <Text style={{ fontSize: 11, color: isBarber ? '#D4D4D8' : '#4B5563', marginTop: 1 }}>
                  Menu: {experienceSelection.menuName}
                  {experienceSelection.priceSupplement && experienceSelection.priceSupplement > 0
                    ? ` (+${experienceSelection.priceSupplement.toFixed(2)} €)`
                    : ''}
                </Text>
              </View>
            )}

            <View style={[styles.divider, { backgroundColor: isBarber ? '#3F3F46' : '#E5DCBA' }]} />

            <View style={styles.totalRow}>
              <Text style={[styles.totalLabel, { color: isBarber ? '#E5E7EB' : '#374151' }]}>
                {isSignatureBooking
                  ? 'TOTAL SIGNATURE (100% OBRIGATÓRIO):'
                  : 'TOTAL (50% SINAL OBRIGATÓRIO):'}
              </Text>
              <Text style={[styles.totalValue, { color: accentColor }]}>
                {totalPrice.toFixed(2)} €{' '}
                <Text style={{ fontSize: 11, color: isBarber ? '#9CA3AF' : '#71717A' }}>
                  ({totalDuration} min)
                </Text>
              </Text>
            </View>

            <Text style={{ fontSize: 10.5, color: accentColor, fontWeight: '700', marginBottom: 4, lineHeight: 14 }}>
              {isSignatureBooking
                ? `💳 Pagamento obrigatório de 100% (${activeSplit.amountNow.toFixed(2)} €) no agendamento • Cancelamento com reembolso até 24h antes.`
                : `💳 Sinal obrigatório de 50% (${activeSplit.amountNow.toFixed(2)} €) agora • Restantes ${activeSplit.remainingAtSalon.toFixed(2)} € no salão.`}
            </Text>

            <Text style={[styles.summaryStaff, { color: isBarber ? '#D1D5DB' : '#4B5563' }]}>
              Profissional: {staff.name} {isNoPreference ? '(Sem preferência)' : ''}
            </Text>
            <Text style={[styles.summaryDateTime, { color: isBarber ? '#9CA3AF' : '#6B7280' }]}>
              Data: {date} às {timeSlot}
            </Text>
          </View>

          {/* Seletor de Método de Pagamento Ifthenpay (MB WAY ou Cartão) */}
          {totalPrice > 0 && (
            <View
              style={[
                styles.paymentOptionBox,
                isBarber ? styles.paymentOptionBoxBarber : styles.paymentOptionBoxBeauty,
              ]}
            >
              <Text style={[styles.paymentSectionTitle, { color: accentColor }]}>
                {isSignatureBooking
                  ? `🔒 PAGAMENTO OBRIGATÓRIO 100% (${activeSplit.amountNow.toFixed(2)} €) — MÉTODO:`
                  : `🔒 SINAL OBRIGATÓRIO 50% (${activeSplit.amountNow.toFixed(2)} €) — MÉTODO:`}
              </Text>

              <View style={styles.paymentCardsRow}>
                <TouchableOpacity
                  style={[
                    styles.paymentChoiceCard,
                    isBarber ? styles.paymentChoiceCardBarber : styles.paymentChoiceCardBeauty,
                    paymentMethod === 'mbway' && {
                      borderColor: '#D3001C',
                      backgroundColor: isBarber ? 'rgba(211, 0, 28, 0.16)' : '#FEF2F2',
                    },
                  ]}
                  onPress={() => setPaymentMethod('mbway')}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.paymentChoiceTitle,
                      { color: isBarber ? '#FFFFFF' : '#111827' },
                    ]}
                  >
                    📱 MB WAY
                  </Text>
                  <Text style={[styles.paymentChoiceAmount, { color: accentColor }]}>
                    {activeSplit.amountNow.toFixed(2)} €
                  </Text>
                  <Text
                    style={[
                      styles.paymentChoiceSub,
                      { color: isBarber ? '#A1A1AA' : '#6B7280' },
                    ]}
                  >
                    Pedido imediato na app
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.paymentChoiceCard,
                    isBarber ? styles.paymentChoiceCardBarber : styles.paymentChoiceCardBeauty,
                    paymentMethod === 'ccard' && {
                      borderColor: '#2563EB',
                      backgroundColor: isBarber ? 'rgba(37, 99, 235, 0.18)' : '#EFF6FF',
                    },
                  ]}
                  onPress={() => setPaymentMethod('ccard')}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.paymentChoiceTitle,
                      { color: isBarber ? '#FFFFFF' : '#111827' },
                    ]}
                  >
                    💳 Cartão
                  </Text>
                  <Text style={[styles.paymentChoiceAmount, { color: accentColor }]}>
                    {activeSplit.amountNow.toFixed(2)} €
                  </Text>
                  <Text
                    style={[
                      styles.paymentChoiceSub,
                      { color: isBarber ? '#A1A1AA' : '#6B7280' },
                    ]}
                  >
                    Visa / Mastercard
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.paymentMethodsHint, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}>
                {stripeEnabled
                  ? '🔒 Pagamento seguro via Ifthenpay — o pedido é enviado automaticamente e a marcação avança após pagamento.'
                  : 'ℹ️ Pagamento online em ativação — a marcação fica registada para pagamento no salão.'}
              </Text>
            </View>
          )}

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          {/* Form Fields */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: isBarber ? '#E5E7EB' : '#2D3748' }]}>
              O seu Nome *
            </Text>
            <TextInput
              style={[styles.input, isBarber ? styles.inputBarber : styles.inputBeauty]}
              placeholder="Ex: João Silva"
              placeholderTextColor={isBarber ? '#71717A' : '#9CA3AF'}
              value={clientName}
              onChangeText={setClientName}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: isBarber ? '#E5E7EB' : '#2D3748' }]}>
              Número de Telemóvel *
            </Text>
            <TextInput
              style={[styles.input, isBarber ? styles.inputBarber : styles.inputBeauty]}
              placeholder="Ex: 912 345 678"
              placeholderTextColor={isBarber ? '#71717A' : '#9CA3AF'}
              keyboardType="phone-pad"
              value={clientPhone}
              onChangeText={setClientPhone}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: isBarber ? '#E5E7EB' : '#2D3748' }]}>
              Notas ou Preferências (Opcional)
            </Text>
            <TextInput
              style={[
                styles.input,
                isBarber ? styles.inputBarber : styles.inputBeauty,
                { height: 48, textAlignVertical: 'top' },
              ]}
              placeholder={isBarber ? 'Ex: Preferência fade baixo...' : 'Ex: Preferência unhas redondas...'}
              placeholderTextColor={isBarber ? '#71717A' : '#9CA3AF'}
              multiline
              value={notes}
              onChangeText={setNotes}
            />
          </View>

          {/* RGPD / Privacy Notice & Cancellation Conditions for Store Compliance */}
          <Text style={[styles.privacyNoticeText, { color: isBarber ? '#71717A' : '#6B7280' }]}>
            🔒 Os seus dados (nome e telemóvel) destinam-se exclusivamente à gestão desta marcação (RGPD). Pré-pagamento mínimo de 50% no agendamento e cancelamento com reembolso até 24h antes (após esse prazo, não será reembolsado).{' '}
            <Text
              style={{ color: accentColor, textDecorationLine: 'underline', fontWeight: '700' }}
              onPress={() => {
                if (Platform.OS === 'web' && typeof window !== 'undefined') {
                  window.open('./privacy.html', '_blank');
                } else {
                  Linking.openURL('https://almarebarberbeauty.online/privacy.html');
                }
              }}
            >
              Política de Privacidade &amp; Condições de Cancelamento
            </Text>
          </Text>

          {/* Buttons */}
          <TouchableOpacity
            style={[styles.confirmBtn, { backgroundColor: accentColor }]}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#111" />
            ) : (
              <Text style={styles.confirmBtnText}>
                {stripeEnabled && totalPrice > 0
                  ? `Pagar ${activeSplit.amountNow.toFixed(2)} € (${paymentMethod === 'mbway' ? 'MB WAY' : 'Cartão'}) & Confirmar`
                  : `Confirmar Marcação (${totalPrice.toFixed(2)} €)`}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.cancelBtn} onPress={onClose} activeOpacity={0.7}>
            <Text style={[styles.cancelBtnText, { color: isBarber ? '#9CA3AF' : '#6B7280' }]}>
              Voltar atrás
            </Text>
          </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1.5,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  scrollView: {
    width: '100%',
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollInner: {
    padding: 20,
    paddingBottom: 24,
  },
  modalCardBarber: {
    backgroundColor: '#18181B', // Preto que está
    borderColor: '#3F3F46',
  },
  modalCardBeauty: {
    backgroundColor: '#FAF7F0', // Tom creme (branco)
    borderColor: '#E0D4B8',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 12,
    marginTop: 2,
  },
  summaryBox: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  summaryBoxBarber: {
    backgroundColor: '#27272A',
  },
  summaryBoxBeauty: {
    backgroundColor: '#F3EFE6',
    borderWidth: 1,
    borderColor: '#E5DCBA',
  },
  summaryHeaderTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 6,
  },
  serviceItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  summaryService: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  servicePrice: {
    fontSize: 13,
    fontWeight: '800',
    marginLeft: 8,
  },
  divider: {
    height: 1,
    marginVertical: 6,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  totalLabel: {
    fontSize: 11,
    fontWeight: '800',
  },
  totalValue: {
    fontSize: 16,
    fontWeight: '900',
  },
  summaryStaff: {
    fontSize: 12,
    marginTop: 2,
  },
  summaryDateTime: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  fieldGroup: {
    marginBottom: 10,
  },
  privacyNoticeText: {
    fontSize: 10,
    lineHeight: 14,
    textAlign: 'center',
    marginTop: 2,
    marginBottom: 2,
  },
  privacyLinkBtn: {
    paddingVertical: 4,
    alignItems: 'center',
    marginBottom: 4,
  },
  privacyLinkText: {
    fontSize: 10.5,
    fontWeight: '800',
    textDecorationLine: 'underline',
    textAlign: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  inputBarber: {
    backgroundColor: '#27272A',
    borderColor: '#3F3F46',
    color: '#FFFFFF',
  },
  inputBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DCD2BC',
    color: '#111827',
  },
  confirmBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  confirmBtnText: {
    color: '#0D0D11',
    fontSize: 15,
    fontWeight: '900',
  },
  cancelBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  paymentOptionBox: {
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
  },
  paymentOptionBoxBarber: {
    backgroundColor: '#202028',
    borderColor: '#353545',
  },
  paymentOptionBoxBeauty: {
    backgroundColor: '#FFFDF7',
    borderColor: '#E5DCBA',
  },
  paymentSectionTitle: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  paymentCardsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  paymentChoiceCard: {
    flex: 1,
    borderRadius: 10,
    padding: 9,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  paymentChoiceCardBarber: {
    backgroundColor: '#27272F',
    borderColor: '#3F3F46',
  },
  paymentChoiceCardBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5E7EB',
  },
  paymentChoiceTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  paymentChoiceAmount: {
    fontSize: 15,
    fontWeight: '900',
    marginVertical: 2,
  },
  paymentChoiceSub: {
    fontSize: 9.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  paymentMethodsHint: {
    fontSize: 10,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 14,
  },
});
