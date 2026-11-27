import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
} from 'react-native';
import {
  Service,
  SalonBranch,
  BookingExperienceSelection,
  ExperienceRestaurant,
  ExperienceMenuItem,
} from '../types';
import { Theme } from '../constants/theme';

const FALLBACK_VOUCHER_OPTIONS: ExperienceMenuItem[] = [
  {
    id: 'voucher-40',
    name: 'Voucher 40 €',
    description: 'Voucher extra de 40 € para consumo livre na carta do restaurante parceiro.',
    priceSupplement: 40,
  },
  {
    id: 'voucher-60',
    name: 'Voucher 60 €',
    description: 'Voucher extra de 60 € para jantar a dois no restaurante parceiro.',
    priceSupplement: 60,
  },
  {
    id: 'voucher-80',
    name: 'Voucher 80 €',
    description: 'Voucher extra de 80 € para experiência gastronómica completa.',
    priceSupplement: 80,
  },
  {
    id: 'voucher-100',
    name: 'Voucher 100 €',
    description: 'Voucher extra Premium de 100 € para jantar especial.',
    priceSupplement: 100,
  },
];

const getRestaurantVouchers = (rest?: ExperienceRestaurant): ExperienceMenuItem[] => {
  if (!rest) return [];
  const configured = (rest.menus || []).filter(m => (m.priceSupplement || 0) > 0);
  if (configured.length > 0) return configured;
  return FALLBACK_VOUCHER_OPTIONS.map(v => ({ ...v, id: `${rest.id}-${v.id}` }));
};

interface ExperienceSelectorModalProps {
  visible: boolean;
  service: Service | null;
  branch: SalonBranch;
  currentSelection?: BookingExperienceSelection | null;
  onConfirm: (selection: BookingExperienceSelection) => void;
  onClose: () => void;
}

export const ExperienceSelectorModal: React.FC<ExperienceSelectorModalProps> = props => {
  if (!props.visible || !props.service || !props.service.experienceConfig?.enabled) return null;
  return <ExperienceSelectorContent {...props} service={props.service} />;
};

const ExperienceSelectorContent: React.FC<
  ExperienceSelectorModalProps & { service: Service }
> = ({
  visible,
  service,
  branch,
  currentSelection,
  onConfirm,
  onClose,
}) => {
  const isBarber = branch === 'barber';
  const accentColor = isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.accent;

  const restaurants: ExperienceRestaurant[] = service.experienceConfig?.restaurants || [];

  const [selectedRestId, setSelectedRestId] = useState<string>(() =>
    currentSelection && currentSelection.serviceId === service.id
      ? currentSelection.restaurantId
      : ''
  );
  const [selectedVoucherId, setSelectedVoucherId] = useState<string>(() =>
    currentSelection && currentSelection.serviceId === service.id
      ? currentSelection.menuId
      : ''
  );
  const [customVoucherText, setCustomVoucherText] = useState<string>(() =>
    currentSelection &&
    currentSelection.serviceId === service.id &&
    currentSelection.menuId === 'custom-voucher' &&
    currentSelection.priceSupplement
      ? String(currentSelection.priceSupplement)
      : ''
  );

  const activeRestaurant = restaurants.find(r => r.id === selectedRestId);
  const voucherOptions = useMemo(() => getRestaurantVouchers(activeRestaurant), [activeRestaurant]);

  if (!service.experienceConfig?.enabled) return null;

  const isCustomSelected = selectedVoucherId === 'custom-voucher';
  const parsedCustomAmount = parseFloat(customVoucherText.replace(',', '.')) || 0;
  const activeVoucher = isCustomSelected
    ? parsedCustomAmount > 0
      ? {
          id: 'custom-voucher',
          name: `Voucher ${parsedCustomAmount.toFixed(0)} €`,
          description: 'Voucher personalizado para o restaurante parceiro.',
          priceSupplement: parsedCustomAmount,
        }
      : undefined
    : voucherOptions.find(v => v.id === selectedVoucherId);

  const handleSelectRestaurant = (rest: ExperienceRestaurant) => {
    setSelectedRestId(rest.id);
    const nextVouchers = getRestaurantVouchers(rest);
    const hasSameVoucher =
      selectedVoucherId === 'custom-voucher' || nextVouchers.some(v => v.id === selectedVoucherId);
    if (!hasSameVoucher) {
      setSelectedVoucherId('');
    }
  };

  const handleConfirm = () => {
    if (!activeRestaurant || !activeVoucher) return;
    const voucherAmount = activeVoucher.priceSupplement || 0;
    onConfirm({
      serviceId: service.id,
      restaurantId: activeRestaurant.id,
      restaurantName: activeRestaurant.name,
      menuId: activeVoucher.id,
      menuName: activeVoucher.name,
      priceSupplement: voucherAmount,
      notes: `${activeRestaurant.name} • ${activeVoucher.name} (+${voucherAmount.toFixed(2)} €)`,
    });
  };

  const isComplete = !!(activeRestaurant && activeVoucher && (activeVoucher.priceSupplement || 0) > 0);
  const previewTotal = service.price + (activeVoucher?.priceSupplement || 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
          style={[
            styles.modalContainer,
            isBarber ? styles.modalBarber : styles.modalBeauty,
          ]}
          onPress={e => e.stopPropagation()}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <View style={[styles.badgePill, { backgroundColor: isBarber ? '#2D2D38' : '#F5E6B8' }]}>
                <Text style={[styles.badgePillText, { color: accentColor }]}>
                  ✨ EXPERIÊNCIA EXCLUSIVA ALMARE
                </Text>
              </View>
              <Text style={[styles.title, { color: isBarber ? '#FFF' : '#111827' }]}>
                {service.name}
              </Text>
              <Text style={[styles.subtitle, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}>
                {`Para avançar, selecione o restaurante parceiro e o valor do voucher (extra que acresce ao valor total da experiência):`}
              </Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={[styles.closeBtnText, { color: isBarber ? '#9CA3AF' : '#6B7280' }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.bodyScroll} showsVerticalScrollIndicator={false}>
            {/* ETAPA 1: ESCOLHER RESTAURANTE */}
            <View style={styles.stepSection}>
              <View style={styles.stepTitleRow}>
                <View style={[styles.stepNumberBadge, { backgroundColor: accentColor }]}>
                  <Text style={[styles.stepNumberText, { color: isBarber ? '#000' : '#FFF' }]}>1</Text>
                </View>
                <Text style={[styles.stepTitle, { color: isBarber ? '#F3F4F6' : '#1F2937' }]}>
                  {restaurants.length > 1
                    ? `Escolha 1 de ${restaurants.length} Restaurantes Parceiros *`
                    : 'Escolha o Restaurante Parceiro *'}
                </Text>
              </View>

              <View style={styles.restaurantsGrid}>
                {restaurants.map((rest, idx) => {
                  const isSelected = rest.id === selectedRestId;
                  return (
                    <TouchableOpacity
                      key={rest.id}
                      style={[
                        styles.restCard,
                        isBarber ? styles.restCardBarber : styles.restCardBeauty,
                        isSelected && {
                          borderColor: accentColor,
                          borderWidth: 2,
                          backgroundColor: isBarber ? '#2C2B36' : '#FFF9EC',
                        },
                      ]}
                      onPress={() => handleSelectRestaurant(rest)}
                      activeOpacity={0.8}
                    >
                      <View style={styles.restCardHeader}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.restTag, { color: accentColor }]}>
                            OPÇÃO {idx + 1} • {rest.cuisine.toUpperCase()}
                          </Text>
                          <Text style={[styles.restName, { color: isBarber ? '#FFF' : '#111827' }]}>
                            {rest.name}
                          </Text>
                          <Text style={[styles.restLocation, { color: isBarber ? '#9CA3AF' : '#6B7280' }]}>
                            📍 {rest.location}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.radioCircle,
                            isSelected && { backgroundColor: accentColor, borderColor: accentColor },
                          ]}
                        >
                          {isSelected && <Text style={styles.radioCheck}>✓</Text>}
                        </View>
                      </View>
                      <Text style={[styles.restDesc, { color: isBarber ? '#D4D4D8' : '#4B5563' }]}>
                        {rest.description}
                      </Text>
                      <View style={styles.restCardFooter}>
                        <Text style={[styles.menusAvailableCount, { color: accentColor }]}>
                          🎟️ {getRestaurantVouchers(rest).length} opções de voucher disponíveis
                        </Text>
                        <Text style={[styles.selectStatusText, { color: isSelected ? accentColor : (isBarber ? '#71717A' : '#9CA3AF') }]}>
                          {isSelected ? '✓ Selecionado' : 'Tocar para Escolher'}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* ETAPA 2: ESCOLHER VALOR DO VOUCHER (EXTRA) */}
            <View style={[styles.stepSection, { marginTop: 16 }]}>
              <View style={styles.stepTitleRow}>
                <View style={[styles.stepNumberBadge, { backgroundColor: accentColor }]}>
                  <Text style={[styles.stepNumberText, { color: isBarber ? '#000' : '#FFF' }]}>2</Text>
                </View>
                <Text style={[styles.stepTitle, { color: isBarber ? '#F3F4F6' : '#1F2937' }]}>
                  Escolha o Valor do Voucher (Extra) *
                </Text>
              </View>

              {!activeRestaurant ? (
                <View style={[styles.placeholderBox, { borderColor: isBarber ? '#333' : '#E5E7EB' }]}>
                  <Text style={[styles.placeholderText, { color: isBarber ? '#9CA3AF' : '#6B7280' }]}>
                    👉 Selecione primeiro um restaurante acima para escolher o valor do voucher.
                  </Text>
                </View>
              ) : (
                <View>
                  <Text style={[styles.activeRestNotice, { color: isBarber ? '#D4AF37' : Theme.colors.beauty.badge }]}>
                    Voucher extra para: <Text style={{ fontWeight: '800' }}>{activeRestaurant.name}</Text> (acresce ao valor da experiência)
                  </Text>
                  <View style={styles.menusList}>
                    {voucherOptions.map(voucher => {
                      const isVoucherSelected = voucher.id === selectedVoucherId;
                      const amt = voucher.priceSupplement || 0;
                      return (
                        <TouchableOpacity
                          key={voucher.id}
                          style={[
                            styles.menuCard,
                            isBarber ? styles.menuCardBarber : styles.menuCardBeauty,
                            isVoucherSelected && {
                              borderColor: accentColor,
                              borderWidth: 2,
                              backgroundColor: isBarber ? '#32313D' : '#FFF7E6',
                            },
                          ]}
                          onPress={() => setSelectedVoucherId(voucher.id)}
                          activeOpacity={0.8}
                        >
                          <View style={styles.menuHeaderRow}>
                            <View style={{ flex: 1 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Text style={[styles.menuPillLabel, { color: accentColor }]}>
                                  🎟️ VOUCHER EXTRA
                                </Text>
                                <Text style={{ fontSize: 11, fontWeight: '900', color: '#10B981' }}>
                                  +{amt.toFixed(2)} €
                                </Text>
                              </View>
                              <Text style={[styles.menuTitle, { color: isBarber ? '#FFF' : '#111827' }]}>
                                {voucher.name}
                              </Text>
                            </View>
                            <View
                              style={[
                                styles.radioCircle,
                                isVoucherSelected && { backgroundColor: accentColor, borderColor: accentColor },
                              ]}
                            >
                              {isVoucherSelected && <Text style={styles.radioCheck}>✓</Text>}
                            </View>
                          </View>
                          {voucher.description ? (
                            <Text style={[styles.menuDesc, { color: isBarber ? '#E4E4E7' : '#374151' }]}>
                              {voucher.description}
                            </Text>
                          ) : null}
                        </TouchableOpacity>
                      );
                    })}

                    {/* Opção: Outro valor de voucher personalizado */}
                    <TouchableOpacity
                      style={[
                        styles.menuCard,
                        isBarber ? styles.menuCardBarber : styles.menuCardBeauty,
                        isCustomSelected && {
                          borderColor: accentColor,
                          borderWidth: 2,
                          backgroundColor: isBarber ? '#32313D' : '#FFF7E6',
                        },
                      ]}
                      onPress={() => setSelectedVoucherId('custom-voucher')}
                      activeOpacity={0.85}
                    >
                      <View style={styles.menuHeaderRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.menuPillLabel, { color: accentColor }]}>
                            ✏️ VALOR PERSONALIZADO
                          </Text>
                          <Text style={[styles.menuTitle, { color: isBarber ? '#FFF' : '#111827' }]}>
                            Outro valor de Voucher (€)
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.radioCircle,
                            isCustomSelected && { backgroundColor: accentColor, borderColor: accentColor },
                          ]}
                        >
                          {isCustomSelected && <Text style={styles.radioCheck}>✓</Text>}
                        </View>
                      </View>
                      {isCustomSelected && (
                        <TextInput
                          style={{
                            marginTop: 8,
                            borderWidth: 1,
                            borderColor: accentColor,
                            borderRadius: 8,
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            color: isBarber ? '#FFF' : '#111827',
                            backgroundColor: isBarber ? '#191922' : '#FFFFFF',
                            fontSize: 14,
                            fontWeight: '800',
                          }}
                          value={customVoucherText}
                          onChangeText={setCustomVoucherText}
                          keyboardType="numeric"
                          placeholder="Introduza o valor em € (ex: 75)"
                          placeholderTextColor={isBarber ? '#71717A' : '#9CA3AF'}
                        />
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          </ScrollView>

          {/* Footer with Confirm Button */}
          <View style={[styles.footer, isBarber ? styles.footerBarber : styles.footerBeauty]}>
            <View style={styles.summaryLine}>
              <Text style={[styles.summaryLabel, { color: isBarber ? '#9CA3AF' : '#6B7280' }]}>
                Total c/ Voucher:
              </Text>
              <Text
                style={[styles.summaryValue, { color: accentColor }]}
                numberOfLines={1}
              >
                {activeRestaurant ? activeRestaurant.name.split('•')[0].trim() : 'Nenhum'} •{' '}
                {activeVoucher
                  ? `${activeVoucher.name} (${previewTotal.toFixed(2)} €)`
                  : 'Escolha o voucher'}
              </Text>
            </View>

            <TouchableOpacity
              style={[
                styles.confirmBtn,
                {
                  backgroundColor: isComplete ? accentColor : (isBarber ? '#2C2C36' : '#E5E7EB'),
                  borderColor: isComplete ? accentColor : (isBarber ? '#3D3D4E' : '#D1D5DB'),
                  opacity: isComplete ? 1 : 0.65,
                },
              ]}
              disabled={!isComplete}
              onPress={handleConfirm}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.confirmBtnText,
                  { color: isComplete ? (isBarber ? '#000' : '#111') : (isBarber ? '#9CA3AF' : '#6B7280') },
                ]}
              >
                {isComplete && activeVoucher
                  ? `✓ Confirmar Restaurante & Voucher (+${(activeVoucher.priceSupplement || 0).toFixed(2)} €)`
                  : 'Selecione Restaurante e Valor do Voucher'}
              </Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  modalContainer: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '92%',
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
  },
  modalBarber: {
    backgroundColor: '#191922',
    borderColor: '#383848',
  },
  modalBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E8DCB8',
  },
  header: {
    padding: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.2)',
  },
  badgePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 6,
  },
  badgePillText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
  },
  closeBtnText: {
    fontSize: 18,
    fontWeight: '700',
  },
  bodyScroll: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  stepSection: {
    marginBottom: 8,
  },
  stepTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  stepNumberBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: {
    fontSize: 12,
    fontWeight: '900',
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  restaurantsGrid: {
    gap: 10,
  },
  restCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  restCardBarber: {
    backgroundColor: '#21212B',
    borderColor: '#2E2E3C',
  },
  restCardBeauty: {
    backgroundColor: '#FAF7F0',
    borderColor: '#EAE1CF',
  },
  restCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  restTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  restName: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 2,
  },
  restLocation: {
    fontSize: 11,
    marginTop: 2,
  },
  restDesc: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 8,
  },
  restCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(212, 175, 55, 0.15)',
    paddingTop: 6,
  },
  menusAvailableCount: {
    fontSize: 11,
    fontWeight: '700',
  },
  selectStatusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#9CA3AF',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  radioCheck: {
    fontSize: 12,
    fontWeight: '900',
    color: '#000',
  },
  placeholderBox: {
    padding: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  activeRestNotice: {
    fontSize: 12,
    marginBottom: 8,
  },
  menusList: {
    gap: 8,
  },
  menuCard: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  menuCardBarber: {
    backgroundColor: '#22222E',
    borderColor: '#2F2F40',
  },
  menuCardBeauty: {
    backgroundColor: '#FAF8F2',
    borderColor: '#EAE3D2',
  },
  menuHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  menuPillLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  menuTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 1,
  },
  menuDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(212, 175, 55, 0.2)',
  },
  footerBarber: {
    backgroundColor: '#191922',
  },
  footerBeauty: {
    backgroundColor: '#FFFFFF',
  },
  summaryLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  summaryValue: {
    fontSize: 12,
    fontWeight: '800',
    flex: 1,
    textAlign: 'right',
    marginLeft: 8,
  },
  confirmBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  confirmBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
