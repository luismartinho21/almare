import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Linking,
  Platform,
} from 'react-native';
import { SalonBranch, BusinessConfig } from '../types';
import {
  PUBLIC_PRIVACY_POLICY_URL,
  PUBLIC_TERMS_URL,
} from './PrivacyPolicyModal';
import { formatWhatsAppPhone } from '../utils/reminderHelper';

interface SalonInfoModalProps {
  visible: boolean;
  branch: SalonBranch;
  config: BusinessConfig;
  onClose: () => void;
}

export const SalonInfoModal: React.FC<SalonInfoModalProps> = ({
  visible,
  branch,
  config,
  onClose,
}) => {
  const [showPrivacyView, setShowPrivacyView] = useState(false);
  const [prevVisible, setPrevVisible] = useState(visible);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setShowPrivacyView(false);
    }
  }

  const isBarber = branch === 'barber';
  const accent = isBarber ? '#D4AF37' : '#B8860B';

  const shopName = isBarber ? config.barberShopName : config.beautyShopName;
  const address = isBarber ? config.barberAddress : config.beautyAddress;
  const phone = isBarber ? config.barberPhone : config.beautyPhone;

  const openExternal = (url: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      Linking.openURL(url).catch(() => {});
    }
  };

  const handleClose = () => {
    setShowPrivacyView(false);
    onClose();
  };

  const handleContactCancelOrPrivacy = () => {
    const msg = `Olá ${shopName || 'Almare'}! Gostaria de solicitar o cancelamento/alteração de uma marcação ou informações sobre os meus dados pessoais.`;
    if (!phone) {
      openExternal(
        `mailto:Almare.lda2026@gmail.com?subject=${encodeURIComponent(
          'Marcação / Dados pessoais'
        )}&body=${encodeURIComponent(msg)}`
      );
      return;
    }
    const cleanPhone = formatWhatsAppPhone(phone);
    openExternal(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`);
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

        <View style={[styles.card, isBarber ? styles.cardDark : styles.cardBeauty]}>
          {/* Header */}
          <View style={styles.headerRow}>
            {showPrivacyView ? (
              <TouchableOpacity
                onPress={() => setShowPrivacyView(false)}
                style={[
                  styles.backPillBtn,
                  !isBarber && { backgroundColor: '#EFE8DC', borderColor: '#DFD2C0' },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.backPillText, { color: accent }]}>← Voltar</Text>
              </TouchableOpacity>
            ) : null}

            <Text
              style={[
                styles.title,
                !isBarber && { color: '#111827' },
                showPrivacyView && { marginLeft: 8 },
              ]}
              numberOfLines={2}
            >
              {showPrivacyView
                ? '🔒 Privacidade & Cancelamento'
                : `📍 Informações — ${shopName || (isBarber ? 'Almare Barber' : 'Almare Beauty')}`}
            </Text>

            <TouchableOpacity onPress={handleClose} style={styles.closeIconBtn}>
              <Text style={[styles.closeIconText, !isBarber && { color: '#374151' }]}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Body ScrollView (flexGrow: 0 + flexShrink: 1 evita o colapso para 0px em iOS e Android!) */}
          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            nestedScrollEnabled
            showsVerticalScrollIndicator={true}
          >
            {!showPrivacyView ? (
              <>
                {/* Morada (clicável para abrir direções no mapa) */}
                <TouchableOpacity
                  style={[styles.infoBox, !isBarber && styles.infoBoxBeauty]}
                  onPress={() => {
                    const dest = encodeURIComponent(
                      address || 'Rua do Couto Paredes 19, 4900-674 Viana do Castelo'
                    );
                    openExternal(`https://www.google.com/maps/dir/?api=1&destination=${dest}`);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.infoLabel, { color: accent }]}>MORADA</Text>
                  <Text style={[styles.infoValue, !isBarber && { color: '#1F2937' }]}>
                    {address || 'Rua do Couto Paredes 19, 4900-674 Viana do Castelo'}
                  </Text>
                  <Text style={[styles.infoSub, { color: accent, fontWeight: '700' }]}>
                    🗺️ Toque para abrir direções no mapa
                  </Text>
                </TouchableOpacity>

                {/* Horário */}
                <View style={[styles.infoBox, !isBarber && styles.infoBoxBeauty]}>
                  <Text style={[styles.infoLabel, { color: accent }]}>
                    HORÁRIO DE FUNCIONAMENTO
                  </Text>
                  <Text style={[styles.infoValue, !isBarber && { color: '#1F2937' }]}>
                    Terça a Sábado
                  </Text>
                  <Text
                    style={[
                      styles.infoSub,
                      { color: isBarber ? '#E4E4E7' : '#1F2937', fontWeight: '700' },
                    ]}
                  >
                    09:30 - 12:30{'\n'}14:00 - 19:00
                  </Text>
                  {phone ? (
                    <TouchableOpacity
                      onPress={() => openExternal(`tel:${phone.replace(/\s+/g, '')}`)}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.infoSub, !isBarber && { color: '#4B5563' }]}>
                        📞 Contacto: {phone}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {/* Documentos Legais & Reclamações */}
                <View style={styles.legalSection}>
                  <TouchableOpacity
                    style={[styles.legalBtn, !isBarber && styles.legalBtnBeauty]}
                    onPress={() => openExternal(PUBLIC_TERMS_URL)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.legalBtnText, !isBarber && { color: '#1F2937' }]}>
                      📄 Termos e Condições
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.legalBtn, !isBarber && styles.legalBtnBeauty]}
                    onPress={() => setShowPrivacyView(true)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.legalBtnText, !isBarber && { color: '#1F2937' }]}>
                      🔒 Privacidade &amp; Cancelamento
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.legalBtn, !isBarber && styles.legalBtnBeauty]}
                    onPress={() => openExternal('https://www.livroreclamacoes.pt/Inicio/')}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.legalBtnText, !isBarber && { color: '#1F2937' }]}>
                      📖 Livro de Reclamações
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Créditos Lumar */}
                <TouchableOpacity
                  style={styles.creditBox}
                  onPress={() => openExternal('https://lumar.email/')}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.creditText, !isBarber && { color: '#6B7280' }]}>
                    Desenvolvido por <Text style={styles.creditLink}>Lumar</Text>
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              /* Sub-vista integrada de Privacidade & Cancelamento (evita bug de 2 Modais nativos simultâneos no iOS) */
              <View>
                <View style={[styles.infoBox, !isBarber && styles.infoBoxBeauty]}>
                  <Text style={[styles.infoLabel, { color: accent }]}>
                    1. CONDIÇÕES DE MARCAÇÃO, PAGAMENTO E CANCELAMENTO
                  </Text>
                  <Text style={[styles.privacyParagraph, !isBarber && { color: '#374151' }]}>
                    • <Text style={styles.privacyBold}>Pré-Pagamento (Mínimo 50%):</Text> Para confirmar a marcação é obrigatório o pagamento de, no mínimo, 50% do valor total no ato do agendamento.
                  </Text>
                  <Text style={[styles.privacyParagraph, !isBarber && { color: '#374151' }]}>
                    • <Text style={styles.privacyBold}>Cancelamento com Reembolso (até 24h antes):</Text> Pode cancelar ou reagendar com direito a reembolso até 24 horas antes do horário agendado.
                  </Text>
                  <Text style={[styles.privacyParagraph, !isBarber && { color: '#374151' }]}>
                    • <Text style={styles.privacyBold}>Menos de 24h / Falta:</Text> Cancelamentos com menos de 24 horas de antecedência ou não comparência não serão reembolsados.
                  </Text>
                  <Text style={[styles.privacyParagraph, !isBarber && { color: '#374151' }]}>
                    • <Text style={styles.privacyBold}>Tolerância de Atraso:</Text> Máximo de 15 minutos face ao horário agendado.
                  </Text>
                </View>

                <View style={[styles.infoBox, !isBarber && styles.infoBoxBeauty]}>
                  <Text style={[styles.infoLabel, { color: accent }]}>
                    2. DADOS RECOLHIDOS E FINALIDADE (RGPD)
                  </Text>
                  <Text style={[styles.privacyParagraph, !isBarber && { color: '#374151' }]}>
                    • Recolhemos apenas o seu <Text style={styles.privacyBold}>Nome</Text> e <Text style={styles.privacyBold}>Telemóvel</Text> exclusivamente para gestão da reserva e lembretes, sem partilha comercial com terceiros.
                  </Text>
                  <Text style={[styles.privacyParagraph, !isBarber && { color: '#374151' }]}>
                    • Pode solicitar a eliminação dos seus dados a qualquer momento pelo email{' '}
                    <Text style={styles.privacyBold}>Almare.lda2026@gmail.com</Text>.
                  </Text>
                </View>

                <View style={[styles.infoBox, !isBarber && styles.infoBoxBeauty]}>
                  <Text style={[styles.infoLabel, { color: accent }]}>
                    3. IDENTIFICAÇÃO LEGAL &amp; RAL
                  </Text>
                  <Text style={[styles.privacyParagraph, !isBarber && { color: '#374151' }]}>
                    Almare, Sociedade Unipessoal, Lda • NIF 514827246 • Rua do Couto Paredes 19, 4900-674 Viana do Castelo • CIAB — Tribunal Arbitral de Consumo (www.ciab.pt).
                  </Text>
                </View>

                <View style={styles.legalSection}>
                  <TouchableOpacity
                    style={[styles.legalBtn, !isBarber && styles.legalBtnBeauty]}
                    onPress={() => openExternal(PUBLIC_PRIVACY_POLICY_URL)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.legalBtnText, !isBarber && { color: '#1F2937' }]}>
                      🌐 Abrir Política de Privacidade Completa (Web)
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.legalBtn,
                      { backgroundColor: '#10B981', borderColor: '#10B981' },
                    ]}
                    onPress={handleContactCancelOrPrivacy}
                    activeOpacity={0.85}
                  >
                    <Text style={[styles.legalBtnText, { color: '#FFFFFF', fontWeight: '800' }]}>
                      💬 Contactar Salão via WhatsApp
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'flex-end',
  },
  card: {
    width: '100%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: Platform.OS === 'ios' ? 28 : 18,
    maxHeight: '88%',
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  cardDark: {
    backgroundColor: '#14141A',
    borderColor: 'rgba(212, 175, 55, 0.35)',
  },
  cardBeauty: {
    backgroundColor: '#FAF7F2',
    borderColor: '#DFD2C0',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  backPillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2E2E3A',
    backgroundColor: '#1E1E26',
  },
  backPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  title: {
    color: '#F9FAFB',
    fontSize: 15.5,
    fontWeight: '900',
    flex: 1,
    paddingRight: 8,
  },
  closeIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(128,128,128,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIconText: {
    color: '#E5E7EB',
    fontSize: 13,
    fontWeight: '800',
  },
  scrollArea: {
    width: '100%',
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollContent: {
    paddingBottom: 12,
  },
  infoBox: {
    backgroundColor: '#1C1C24',
    borderWidth: 1,
    borderColor: '#2E2E3A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  infoBoxBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5DCBA',
  },
  infoLabel: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  infoValue: {
    color: '#F9FAFB',
    fontSize: 13.5,
    fontWeight: '700',
  },
  infoSub: {
    color: '#A1A1AA',
    fontSize: 12,
    marginTop: 4,
    lineHeight: 17,
  },
  privacyParagraph: {
    color: '#D4D4D8',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  privacyBold: {
    fontWeight: '800',
  },
  legalSection: {
    marginTop: 6,
    gap: 8,
  },
  legalBtn: {
    backgroundColor: '#1E1E26',
    borderWidth: 1,
    borderColor: '#323240',
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  legalBtnBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5DCBA',
  },
  legalBtnText: {
    color: '#E5E7EB',
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  creditBox: {
    marginTop: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128,128,128,0.2)',
    alignItems: 'center',
    paddingBottom: 6,
  },
  creditText: {
    color: '#9CA3AF',
    fontSize: 11.5,
    textAlign: 'center',
  },
  creditLink: {
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
});
