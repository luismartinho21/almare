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
import { PrivacyPolicyModal } from './PrivacyPolicyModal';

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
  const [privacyVisible, setPrivacyVisible] = useState(false);
  const isBarber = branch === 'barber';
  const accent = isBarber ? '#D4AF37' : '#B8860B';

  const shopName = isBarber ? config.barberShopName : config.beautyShopName;
  const address = isBarber ? config.barberAddress : config.beautyAddress;
  const openDays = isBarber ? config.barberOpenDays : config.beautyOpenDays;
  const phone = isBarber ? config.barberPhone : config.beautyPhone;

  const openExternal = (url: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      Linking.openURL(url);
    }
  };

  return (
    <>
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

          <View style={[styles.card, isBarber ? styles.cardDark : styles.cardBeauty]}>
            <View style={styles.headerRow}>
              <Text style={[styles.title, !isBarber && { color: '#111827' }]}>
                📍 Informações — {shopName}
              </Text>
              <TouchableOpacity onPress={onClose} style={styles.closeIconBtn}>
                <Text style={[styles.closeIconText, !isBarber && { color: '#374151' }]}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false}>
              {/* Morada (clicável para abrir direções no mapa) */}
              <TouchableOpacity
                style={[styles.infoBox, !isBarber && styles.infoBoxBeauty]}
                onPress={() => {
                  const dest = encodeURIComponent(address || 'Almare Barber & Beauty');
                  openExternal(`https://www.google.com/maps/dir/?api=1&destination=${dest}`);
                }}
                activeOpacity={0.8}
              >
                <Text style={[styles.infoLabel, { color: accent }]}>MORADA</Text>
                <Text style={[styles.infoValue, !isBarber && { color: '#1F2937' }]}>
                  {address || 'Almare Barber & Beauty'}
                </Text>
                <Text style={[styles.infoSub, { color: accent, fontWeight: '700' }]}>
                  🗺️ Toque para abrir direções no mapa
                </Text>
              </TouchableOpacity>

              {/* Horário */}
              <View style={[styles.infoBox, !isBarber && styles.infoBoxBeauty]}>
                <Text style={[styles.infoLabel, { color: accent }]}>HORÁRIO DE FUNCIONAMENTO</Text>
                <Text style={[styles.infoValue, !isBarber && { color: '#1F2937' }]}>
                  {openDays || 'Terça a Sábado'}
                </Text>
                <Text style={[styles.infoSub, !isBarber && { color: '#4B5563' }]}>
                  Manhã: 09:30 – 12:30 • Tarde: 14:00 – 19:00
                </Text>
                {phone ? (
                  <Text style={[styles.infoSub, !isBarber && { color: '#4B5563' }]}>
                    Contacto: {phone}
                  </Text>
                ) : null}
              </View>

              {/* Documentos Legais & Reclamações */}
              <View style={styles.legalSection}>
                <TouchableOpacity
                  style={[styles.legalBtn, !isBarber && styles.legalBtnBeauty]}
                  onPress={() => openExternal('https://almarebarberbeauty.online/terms.html')}
                >
                  <Text style={[styles.legalBtnText, !isBarber && { color: '#1F2937' }]}>
                    📄 Termos e Condições
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.legalBtn, !isBarber && styles.legalBtnBeauty]}
                  onPress={() => setPrivacyVisible(true)}
                >
                  <Text style={[styles.legalBtnText, !isBarber && { color: '#1F2937' }]}>
                    🔒 Privacidade &amp; Cancelamento
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.legalBtn, !isBarber && styles.legalBtnBeauty]}
                  onPress={() => openExternal('https://www.livroreclamacoes.pt/Inicio/')}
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
                  Desenvolvido por{' '}
                  <Text style={styles.creditLink}>Lumar</Text>
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <PrivacyPolicyModal visible={privacyVisible} onClose={() => setPrivacyVisible(false)} />
    </>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'flex-end',
  },
  card: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    maxHeight: '85%',
    borderTopWidth: 1,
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
  title: {
    color: '#F9FAFB',
    fontSize: 16,
    fontWeight: '900',
    flex: 1,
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
    marginTop: 3,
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
    paddingBottom: 8,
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
