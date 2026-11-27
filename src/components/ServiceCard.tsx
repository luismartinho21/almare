import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import {
  Service,
  SalonBranch,
  BookingExperienceSelection,
  ExperienceRestaurant,
  ServiceZoneOption,
} from '../types';
import { Theme } from '../constants/theme';
import { formatServiceScheduleSummary } from '../utils/scheduleHelper';

interface ServiceCardProps {
  service: Service;
  isSelected?: boolean;
  onToggleSelect: (service: Service) => void;
  branch: SalonBranch;
  availableExtras?: Service[];
  selectedExtras?: Service[];
  onToggleExtra?: (extra: Service) => void;
  experienceSelection?: BookingExperienceSelection | null;
  onOpenExperienceSelector?: (service: Service) => void;
  onSelectExperienceSelection?: (selection: BookingExperienceSelection) => void;
  onClearExperienceSelection?: (serviceId: string) => void;
  selectedZones?: ServiceZoneOption[];
  onToggleZone?: (service: Service, zone: ServiceZoneOption) => void;
}

export const ServiceCard: React.FC<ServiceCardProps> = ({
  service,
  isSelected,
  onToggleSelect,
  branch,
  availableExtras,
  selectedExtras = [],
  onToggleExtra,
  experienceSelection,
  onOpenExperienceSelector,
  onSelectExperienceSelection,
  onClearExperienceSelection,
  selectedZones = [],
  onToggleZone,
}) => {
  const isBarber = branch === 'barber';
  const accentColor = isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.accent;
  const isExperience = !!(service.experienceConfig?.enabled);
  const hasZones = !!(service.zoneConfig?.enabled && service.zoneConfig.zones.length > 0);
  const [isDropdownOpen, setIsDropdownOpen] = useState(true);
  const [showServiceDetails, setShowServiceDetails] = useState(false);
  const [expandedExtraIds, setExpandedExtraIds] = useState<string[]>([]);

  const hasShortDesc = Boolean(service.description && service.description.trim().length > 0);
  const hasLongDesc = Boolean(service.longDescription && service.longDescription.trim().length > 0);

  const toggleExtraExpanded = (extraId: string) => {
    setExpandedExtraIds(prev =>
      prev.includes(extraId) ? prev.filter(id => id !== extraId) : [...prev, extraId]
    );
  };

  return (
    <View
      style={[
        styles.card,
        isBarber ? styles.cardBarber : styles.cardBeauty,
        isSelected && {
          borderColor: accentColor,
          borderWidth: 2,
          backgroundColor: isBarber ? '#272730' : '#FFFDF5',
        },
      ]}
    >
      <TouchableOpacity
        onPress={() => onToggleSelect(service)}
        activeOpacity={0.8}
      >
        <View style={styles.headerRow}>
          <View style={styles.titleArea}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.category, { color: accentColor }]}>
                {service.category.toUpperCase()}
              </Text>
              <Text style={[styles.name, { color: isBarber ? '#FFF' : '#111827' }]}>
                {service.name}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.priceTag,
              { backgroundColor: isBarber ? '#27272A' : '#F7F2E7' },
            ]}
          >
            <Text
              style={[
                styles.priceText,
                { color: isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.badge },
              ]}
            >
              {service.price.toFixed(2)} €
            </Text>
          </View>
        </View>

        {(hasShortDesc || hasLongDesc) && (
          <View style={styles.actionRowMiddle}>
            {/* Botão Saber Mais do Serviço Principal (apenas se o gestor preencheu Saber Mais) */}
            {hasLongDesc && (
              <TouchableOpacity
                style={[
                  styles.saberMaisBtn,
                  {
                    borderColor: showServiceDetails ? accentColor : (isBarber ? '#3F3F4E' : '#E5DEC9'),
                    backgroundColor: showServiceDetails
                      ? (isBarber ? '#2C2B36' : '#FAF6EE')
                      : 'transparent',
                  },
                ]}
                onPress={() => setShowServiceDetails(prev => !prev)}
                activeOpacity={0.7}
              >
                <Text style={[styles.saberMaisBtnText, { color: accentColor }]}>
                  {showServiceDetails ? 'Ocultar detalhes ▲' : 'ℹ️ Saber mais ▼'}
                </Text>
              </TouchableOpacity>
            )}
            {hasShortDesc ? (
              <Text
                style={[styles.description, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}
                numberOfLines={showServiceDetails ? undefined : 2}
              >
                {service.description.trim()}
              </Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}
          </View>
        )}

        {/* Caixa expandida de Saber Mais com descrição rica */}
        {showServiceDetails && hasLongDesc && (
          <View
            style={[
              styles.detailsBox,
              {
                backgroundColor: isBarber ? '#22222B' : '#FAF7F0',
                borderColor: isBarber ? '#353545' : '#E8E2D2',
              },
            ]}
          >
            <View style={styles.detailsHeader}>
              <Text style={[styles.detailsBadge, { color: accentColor }]}>
                ℹ️ O QUE ESTÁ INCLUÍDO NESTE SERVIÇO:
              </Text>
            </View>
            <Text style={[styles.detailsText, { color: isBarber ? '#E4E4E7' : '#374151' }]}>
              {service.longDescription!.trim()}
            </Text>
            <View style={styles.detailsMetaRow}>
              <View style={[styles.detailsMetaPill, { backgroundColor: isBarber ? '#2D2D38' : '#EFE9DA' }]}>
                <Text style={[styles.detailsMetaPillText, { color: isBarber ? '#D4D4D8' : '#4B5563' }]}>
                  ⏱ {service.durationMinutes} minutos
                </Text>
              </View>
              <View style={[styles.detailsMetaPill, { backgroundColor: isBarber ? '#2D2D38' : '#EFE9DA' }]}>
                <Text style={[styles.detailsMetaPillText, { color: isBarber ? '#D4D4D8' : '#4B5563' }]}>
                  🏷 {service.category}
                </Text>
              </View>
              <View style={[styles.detailsMetaPill, { backgroundColor: isBarber ? '#2D2D38' : '#EFE9DA' }]}>
                <Text style={[styles.detailsMetaPillText, { color: accentColor, fontWeight: '800' }]}>
                  💳 {service.price.toFixed(2)} €
                </Text>
              </View>
            </View>
          </View>
        )}

        {service.scheduleConfig?.enabled && (
          <View
            style={{
              alignSelf: 'flex-start',
              marginBottom: 8,
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: isBarber ? 'rgba(212,175,55,0.45)' : '#E5DEC9',
              backgroundColor: isBarber ? '#252117' : '#FAF6EE',
            }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '700', color: accentColor }}>
              📅 {formatServiceScheduleSummary(service.scheduleConfig)}
            </Text>
          </View>
        )}

        <View style={styles.footerRow}>
          <Text style={[styles.duration, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}>
            {service.durationMinutes} min
          </Text>
          <TouchableOpacity
            style={[
              styles.selectBtn,
              {
                backgroundColor: isSelected
                  ? accentColor
                  : isBarber
                  ? '#27272A'
                  : '#F5E6B8',
                borderWidth: isSelected || isBarber ? 0 : 1,
                borderColor: '#D4AF37',
              },
            ]}
            onPress={() => onToggleSelect(service)}
          >
            <Text
              style={[
                styles.selectBtnText,
                {
                  color: isSelected
                    ? '#111'
                    : isBarber
                    ? '#F4F4F5'
                    : '#1F2937',
                },
              ]}
            >
              {isSelected ? '✓ Selecionado' : '+ Adicionar'}
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>

      {/* ABA INLINE DE RESTAURANTES & MENUS (abre logo abaixo quando a experiência é selecionada) */}
      {isSelected && isExperience && service.experienceConfig?.enabled && (
        <InlineExperienceAccordion
          service={service}
          branch={branch}
          experienceSelection={experienceSelection}
          onSelectExperienceSelection={onSelectExperienceSelection}
          onClearExperienceSelection={onClearExperienceSelection}
        />
      )}

      {/* ABA INLINE DE ZONAS / MINI-ZONAS (abre logo abaixo quando um serviço de zonas é selecionado) */}
      {isSelected && hasZones && service.zoneConfig && (
        <InlineZoneAccordion
          service={service}
          branch={branch}
          selectedZones={selectedZones}
          onToggleZone={onToggleZone}
        />
      )}

      {/* MENU DROP-DOWN DE EXTRAS (aparece imediatamente abaixo quando o serviço é selecionado) */}
      {isSelected && availableExtras && availableExtras.length > 0 && onToggleExtra && (
        <View style={styles.extrasContainer}>
          <View style={styles.extrasDivider} />

          <TouchableOpacity
            style={[
              styles.dropdownHeader,
              {
                backgroundColor: isBarber ? '#1E1E26' : '#FAF6EC',
                borderColor: accentColor,
              },
            ]}
            onPress={() => setIsDropdownOpen(prev => !prev)}
            activeOpacity={0.7}
          >
            <View style={styles.dropdownHeaderLeft}>
              <Text style={[styles.dropdownChevron, { color: accentColor }]}>
                {isDropdownOpen ? '▼' : '▶'}
              </Text>
              <Text style={[styles.dropdownHeaderTitle, { color: isBarber ? '#FFF' : '#1F2937' }]}>
                Extras Disponíveis ({availableExtras.length})
              </Text>
            </View>

            <View style={styles.dropdownHeaderRight}>
              {selectedExtras.length > 0 && (
                <View style={[styles.extraBadgeSelected, { backgroundColor: accentColor }]}>
                  <Text style={[styles.extraBadgeSelectedText, { color: isBarber ? '#000' : '#FFF' }]}>
                    ✓ {selectedExtras.length}
                  </Text>
                </View>
              )}
              <Text style={[styles.dropdownHint, { color: accentColor }]}>
                {isDropdownOpen ? 'Recolher ▲' : 'Ver Extras ▼'}
              </Text>
            </View>
          </TouchableOpacity>

          {isDropdownOpen && (
            <View style={styles.dropdownContent}>
              <Text style={[styles.dropdownSubtitle, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}>
                Selecione extras para associar a este serviço:
              </Text>
              {availableExtras.map(extra => {
                const isExtraSelected = selectedExtras.some(e => e.id === extra.id);
                const isExtraExpanded = expandedExtraIds.includes(extra.id);
                const hasExtraShortDesc = Boolean(extra.description && extra.description.trim().length > 0);
                const hasExtraLongDesc = Boolean(extra.longDescription && extra.longDescription.trim().length > 0);

                return (
                  <View key={extra.id} style={styles.extraItemWrapper}>
                    <TouchableOpacity
                      style={[
                        styles.extraRow,
                        {
                          backgroundColor: isExtraSelected
                            ? (isBarber ? '#36342E' : '#FFF3D6')
                            : (isBarber ? '#202027' : '#FDFCFA'),
                          borderColor: isExtraSelected ? accentColor : (isBarber ? '#2E2E38' : '#E8E3D5'),
                        },
                      ]}
                      onPress={() => onToggleExtra(extra)}
                      activeOpacity={0.7}
                    >
                      <View
                        style={[
                          styles.extraCheckCircle,
                          isExtraSelected && {
                            backgroundColor: accentColor,
                            borderColor: accentColor,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.extraCheckText,
                            { color: isExtraSelected ? (isBarber ? '#000' : '#FFF') : '#9CA3AF' },
                          ]}
                        >
                          {isExtraSelected ? '✓' : '+'}
                        </Text>
                      </View>

                      <View style={{ flex: 1, marginHorizontal: 8 }}>
                        <Text style={[styles.extraName, { color: isBarber ? '#F3F4F6' : '#1F2937' }]}>
                          {extra.name}
                        </Text>
                        {hasExtraShortDesc ? (
                          <Text
                            style={[styles.extraDesc, { color: isBarber ? '#9CA3AF' : '#6B7280' }]}
                            numberOfLines={1}
                          >
                            {extra.description.trim()}
                          </Text>
                        ) : null}
                        <Text style={[styles.extraDuration, { color: isBarber ? '#71717A' : '#9CA3AF' }]}>
                          +{extra.durationMinutes} min
                        </Text>
                      </View>

                      {/* Botão Saber Mais do Extra (apenas se tiver descrição longa) */}
                      {hasExtraLongDesc && (
                        <TouchableOpacity
                          style={[
                            styles.extraSaberMaisBtn,
                            {
                              borderColor: isExtraExpanded ? accentColor : (isBarber ? '#3F3F4E' : '#DFD7C4'),
                              backgroundColor: isExtraExpanded
                                ? (isBarber ? '#2D2D38' : '#F4EEE0')
                                : 'transparent',
                            },
                          ]}
                          onPress={() => toggleExtraExpanded(extra.id)}
                          activeOpacity={0.7}
                        >
                          <Text style={[styles.extraSaberMaisText, { color: accentColor }]}>
                            {isExtraExpanded ? 'Ocultar ▲' : 'ℹ️ Saber mais'}
                          </Text>
                        </TouchableOpacity>
                      )}

                      <View
                        style={[
                          styles.extraPriceBadge,
                          {
                            backgroundColor: isExtraSelected
                              ? accentColor
                              : (isBarber ? '#2D2D36' : '#EDE8DC'),
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.extraPriceText,
                            { color: isExtraSelected ? (isBarber ? '#000' : '#FFF') : accentColor },
                          ]}
                        >
                          +{extra.price.toFixed(2)} €
                        </Text>
                      </View>
                    </TouchableOpacity>

                    {/* Caixa de detalhes expandida do Extra */}
                    {isExtraExpanded && hasExtraLongDesc && (
                      <View
                        style={[
                          styles.extraExpandedDetailsBox,
                          {
                            backgroundColor: isBarber ? '#1A1A22' : '#F8F4EA',
                            borderColor: isBarber ? '#30303D' : '#E2D9C2',
                          },
                        ]}
                      >
                        <Text style={[styles.extraExpandedHeader, { color: accentColor }]}>
                          ℹ️ SOBRE O EXTRA: {extra.name.toUpperCase()}
                        </Text>
                        <Text style={[styles.extraExpandedDesc, { color: isBarber ? '#D4D4D8' : '#374151' }]}>
                          {extra.longDescription!.trim()}
                        </Text>
                        <View style={styles.extraExpandedMetaRow}>
                          <Text style={[styles.extraExpandedMetaText, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}>
                            ⏱ Adiciona: +{extra.durationMinutes} minutos ao tempo total
                          </Text>
                          <Text style={[styles.extraExpandedMetaText, { color: accentColor, fontWeight: '700' }]}>
                            • Valor adicional: +{extra.price.toFixed(2)} €
                          </Text>
                        </View>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}
    </View>
  );
};

interface InlineZoneAccordionProps {
  service: Service;
  branch: SalonBranch;
  selectedZones: ServiceZoneOption[];
  onToggleZone?: (service: Service, zone: ServiceZoneOption) => void;
}

const InlineZoneAccordion: React.FC<InlineZoneAccordionProps> = ({
  service,
  branch,
  selectedZones,
  onToggleZone,
}) => {
  const isBarber = branch === 'barber';
  const accentColor = isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.accent;
  const zones = service.zoneConfig?.zones || [];
  const [isOpen, setIsOpen] = useState(true);

  return (
    <View style={styles.extrasContainer}>
      <View style={styles.extrasDivider} />

      <TouchableOpacity
        style={[
          styles.dropdownHeader,
          {
            backgroundColor: isBarber ? '#1E1E26' : '#FAF6EC',
            borderColor: selectedZones.length > 0 ? accentColor : '#F59E0B',
          },
        ]}
        onPress={() => setIsOpen(prev => !prev)}
        activeOpacity={0.75}
      >
        <View style={styles.dropdownHeaderLeft}>
          <Text style={[styles.dropdownChevron, { color: accentColor }]}>
            {isOpen ? '▼' : '▶'}
          </Text>
          <Text style={[styles.dropdownHeaderTitle, { color: isBarber ? '#FFF' : '#1F2937' }]}>
            📍 {service.zoneConfig?.title || 'Escolha a Zona Pretendida'} ({zones.length})
          </Text>
        </View>

        <View style={styles.dropdownHeaderRight}>
          <View
            style={[
              styles.extraBadgeSelected,
              { backgroundColor: selectedZones.length > 0 ? accentColor : '#F59E0B' },
            ]}
          >
            <Text style={[styles.extraBadgeSelectedText, { color: isBarber ? '#000' : '#111' }]}>
              {selectedZones.length > 0 ? `✓ ${selectedZones.length}` : 'Obrigatório'}
            </Text>
          </View>
          <Text style={[styles.dropdownHint, { color: accentColor }]}>
            {isOpen ? 'Recolher ▲' : 'Escolher ▼'}
          </Text>
        </View>
      </TouchableOpacity>

      {isOpen && (
        <View style={styles.dropdownContent}>
          <Text style={[styles.dropdownSubtitle, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}>
            {service.zoneConfig?.instruction ||
              (service.zoneConfig?.allowMultiple
                ? 'Selecione uma ou mais zonas pretendidas:'
                : 'Selecione 1 zona pretendida abaixo:')}
          </Text>

          {zones.map(zone => {
            const isZoneSelected = selectedZones.some(z => z.id === zone.id);
            return (
              <TouchableOpacity
                key={zone.id}
                style={[
                  styles.extraRow,
                  {
                    backgroundColor: isZoneSelected
                      ? (isBarber ? '#36342E' : '#FFF3D6')
                      : (isBarber ? '#202027' : '#FDFCFA'),
                    borderColor: isZoneSelected ? accentColor : (isBarber ? '#2E2E38' : '#E8E3D5'),
                  },
                ]}
                onPress={() => onToggleZone?.(service, zone)}
                activeOpacity={0.75}
              >
                <View
                  style={[
                    styles.extraCheckCircle,
                    isZoneSelected && {
                      backgroundColor: accentColor,
                      borderColor: accentColor,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.extraCheckText,
                      { color: isZoneSelected ? (isBarber ? '#000' : '#FFF') : '#9CA3AF' },
                    ]}
                  >
                    {isZoneSelected ? '✓' : '+'}
                  </Text>
                </View>

                <View style={{ flex: 1, marginHorizontal: 8 }}>
                  <Text style={[styles.extraName, { color: isBarber ? '#F3F4F6' : '#1F2937' }]}>
                    {zone.name}
                  </Text>
                  {zone.durationSupplement && zone.durationSupplement > 0 ? (
                    <Text style={[styles.extraDuration, { color: isBarber ? '#71717A' : '#9CA3AF' }]}>
                      +{zone.durationSupplement} min
                    </Text>
                  ) : null}
                </View>

                {zone.priceSupplement && zone.priceSupplement > 0 ? (
                  <View
                    style={[
                      styles.extraPriceBadge,
                      {
                        backgroundColor: isZoneSelected
                          ? accentColor
                          : (isBarber ? '#2D2D36' : '#EDE8DC'),
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.extraPriceText,
                        { color: isZoneSelected ? (isBarber ? '#000' : '#FFF') : accentColor },
                      ]}
                    >
                      +{zone.priceSupplement.toFixed(2)} €
                    </Text>
                  </View>
                ) : (
                  <Text style={{ fontSize: 10, fontWeight: '700', color: '#10B981' }}>Incluído</Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
};

interface InlineExperienceAccordionProps {
  service: Service;
  branch: SalonBranch;
  experienceSelection?: BookingExperienceSelection | null;
  onSelectExperienceSelection?: (selection: BookingExperienceSelection) => void;
  onClearExperienceSelection?: (serviceId: string) => void;
}

const InlineExperienceAccordion: React.FC<InlineExperienceAccordionProps> = ({
  service,
  branch,
  experienceSelection,
  onSelectExperienceSelection,
  onClearExperienceSelection,
}) => {
  const isBarber = branch === 'barber';
  const accentColor = isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.accent;
  const restaurants: ExperienceRestaurant[] = service.experienceConfig?.restaurants || [];

  const [isOpen, setIsOpen] = useState(true);
  const [draftRestId, setDraftRestId] = useState<string>(
    () => experienceSelection?.restaurantId || ''
  );

  const activeRestId = draftRestId || experienceSelection?.restaurantId || '';
  const activeRestaurant = restaurants.find(r => r.id === activeRestId) || null;

  const handleSelectRestaurant = (rest: ExperienceRestaurant) => {
    setDraftRestId(rest.id);
    if (experienceSelection && experienceSelection.restaurantId !== rest.id) {
      onClearExperienceSelection?.(service.id);
    }
  };

  return (
    <View style={styles.extrasContainer}>
      <View style={styles.extrasDivider} />

      <TouchableOpacity
        style={[
          styles.dropdownHeader,
          {
            backgroundColor: isBarber ? '#1E1E26' : '#FAF6EC',
            borderColor: experienceSelection ? accentColor : '#F59E0B',
          },
        ]}
        onPress={() => setIsOpen(prev => !prev)}
        activeOpacity={0.75}
      >
        <View style={styles.dropdownHeaderLeft}>
          <Text style={[styles.dropdownChevron, { color: accentColor }]}>
            {isOpen ? '▼' : '▶'}
          </Text>
          <Text style={[styles.dropdownHeaderTitle, { color: isBarber ? '#FFF' : '#1F2937' }]}>
            🍽️ 1. Restaurantes Parceiros ({restaurants.length})
          </Text>
        </View>

        <View style={styles.dropdownHeaderRight}>
          <View
            style={[
              styles.extraBadgeSelected,
              { backgroundColor: experienceSelection ? accentColor : '#F59E0B' },
            ]}
          >
            <Text style={[styles.extraBadgeSelectedText, { color: isBarber ? '#000' : '#111' }]}>
              {experienceSelection ? '✓ Escolhido' : 'Obrigatório'}
            </Text>
          </View>
          <Text style={[styles.dropdownHint, { color: accentColor }]}>
            {isOpen ? 'Recolher ▲' : 'Escolher ▼'}
          </Text>
        </View>
      </TouchableOpacity>

      {isOpen && (
        <View style={styles.dropdownContent}>
          <View
            style={{
              padding: 9,
              borderRadius: 8,
              marginBottom: 9,
              backgroundColor: isBarber ? 'rgba(212, 175, 55, 0.1)' : '#FFF9EB',
              borderWidth: 1,
              borderColor: isBarber ? 'rgba(212, 175, 55, 0.35)' : '#E6D5AC',
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '800', color: accentColor }}>
              ✨ Reserva Concierge &amp; Voucher de Jantar
            </Text>
            <Text style={{ fontSize: 10.5, color: isBarber ? '#D4D4D8' : '#4B5563', marginTop: 2, lineHeight: 15 }}>
              Para confirmar é necessário o pré-pagamento mínimo de 50% no agendamento. Cancelamento com reembolso até 25h antes — após esse prazo não será reembolsado.
            </Text>
          </View>

          <Text style={[styles.dropdownSubtitle, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}>
            Passo 1: Escolha 1 dos {restaurants.length} restaurantes parceiros e, de seguida, o valor do voucher (extra que acresce ao valor total):
          </Text>

          {/* PASSO 1: LISTA DOS RESTAURANTES */}
          {restaurants.map((rest, rIdx) => {
            const isRestSelected = activeRestId === rest.id;
            return (
              <TouchableOpacity
                key={rest.id}
                style={[
                  styles.inlineExpCard,
                  {
                    backgroundColor: isRestSelected
                      ? (isBarber ? '#2C2A22' : '#FFF4D6')
                      : (isBarber ? '#1E1E26' : '#FDFCFA'),
                    borderColor: isRestSelected
                      ? accentColor
                      : (isBarber ? '#2E2E38' : '#E8E3D5'),
                    borderWidth: isRestSelected ? 1.8 : 1,
                  },
                ]}
                onPress={() => handleSelectRestaurant(rest)}
                activeOpacity={0.78}
              >
                <View style={styles.inlineExpTopRow}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={[styles.inlineExpTag, { color: accentColor }]}>
                      OPÇÃO {rIdx + 1} • {rest.cuisine.toUpperCase()}
                    </Text>
                    <Text style={[styles.inlineExpTitle, { color: isBarber ? '#FFF' : '#111827' }]}>
                      {rest.name}
                    </Text>
                    <Text style={[styles.inlineExpLoc, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}>
                      📍 {rest.location}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.inlineRadioCircle,
                      isRestSelected && { backgroundColor: accentColor, borderColor: accentColor },
                    ]}
                  >
                    {isRestSelected && (
                      <Text style={{ fontSize: 11, fontWeight: '900', color: isBarber ? '#000' : '#111' }}>
                        ✓
                      </Text>
                    )}
                  </View>
                </View>

                <Text style={[styles.inlineExpDesc, { color: isBarber ? '#D4D4D8' : '#4B5563' }]}>
                  {rest.description}
                </Text>

                <Text style={[styles.inlineExpMenusHint, { color: accentColor }]}>
                  🎟️ {((rest.menus || []).filter(m => (m.priceSupplement || 0) > 0).length || 4)} opções de voucher {isRestSelected ? '• Ver valores abaixo ▼' : '• Toque para escolher'}
                </Text>
              </TouchableOpacity>
            );
          })}

          {/* PASSO 2: VALOR DO VOUCHER (EXTRA) DO RESTAURANTE SELECIONADO */}
          {activeRestaurant ? (
            <View style={[styles.inlineMenusSection, { borderTopColor: isBarber ? '#2E2E3A' : '#E8E3D5' }]}>
              <Text style={[styles.inlineMenusHeading, { color: accentColor }]}>
                🎟️ 2. Escolha o Valor do Voucher (Extra) em {activeRestaurant.name}:
              </Text>

              {(() => {
                const configuredVouchers = (activeRestaurant.menus || []).filter(
                  m => (m.priceSupplement || 0) > 0
                );
                const voucherList =
                  configuredVouchers.length > 0
                    ? configuredVouchers
                    : [
                        {
                          id: `${activeRestaurant.id}-v40`,
                          name: 'Voucher 40 €',
                          description: 'Voucher extra de 40 € para consumo livre na carta do restaurante parceiro.',
                          priceSupplement: 40,
                        },
                        {
                          id: `${activeRestaurant.id}-v60`,
                          name: 'Voucher 60 €',
                          description: 'Voucher extra de 60 € para jantar a dois no restaurante parceiro.',
                          priceSupplement: 60,
                        },
                        {
                          id: `${activeRestaurant.id}-v80`,
                          name: 'Voucher 80 €',
                          description: 'Voucher extra de 80 € para experiência gastronómica completa.',
                          priceSupplement: 80,
                        },
                        {
                          id: `${activeRestaurant.id}-v100`,
                          name: 'Voucher 100 €',
                          description: 'Voucher extra Premium de 100 € para jantar especial.',
                          priceSupplement: 100,
                        },
                      ];

                return voucherList.map(voucher => {
                  const isVoucherSelected =
                    experienceSelection?.restaurantId === activeRestaurant.id &&
                    experienceSelection?.menuId === voucher.id;
                  const amt = voucher.priceSupplement || 0;

                  return (
                    <TouchableOpacity
                      key={voucher.id}
                      style={[
                        styles.inlineMenuCard,
                        {
                          backgroundColor: isVoucherSelected
                            ? (isBarber ? '#333024' : '#FFF0C7')
                            : (isBarber ? '#1A1A22' : '#FAF7EE'),
                          borderColor: isVoucherSelected
                            ? accentColor
                            : (isBarber ? '#2C2C38' : '#E6DFCC'),
                          borderWidth: isVoucherSelected ? 1.8 : 1,
                        },
                      ]}
                      onPress={() => {
                        onSelectExperienceSelection?.({
                          serviceId: service.id,
                          restaurantId: activeRestaurant.id,
                          restaurantName: activeRestaurant.name,
                          menuId: voucher.id,
                          menuName: voucher.name,
                          priceSupplement: amt,
                          notes: `${activeRestaurant.name} • ${voucher.name} (+${amt.toFixed(2)} €)`,
                        });
                      }}
                      activeOpacity={0.78}
                    >
                      <View style={styles.inlineExpTopRow}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={[styles.inlineExpTag, { color: accentColor }]}>
                              🎟️ VOUCHER EXTRA
                            </Text>
                            <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#10B981' }}>
                              +{amt.toFixed(2)} €
                            </Text>
                          </View>
                          <Text style={[styles.inlineMenuTitle, { color: isBarber ? '#FFF' : '#111827' }]}>
                            {voucher.name}
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.inlineRadioCircle,
                            isVoucherSelected && { backgroundColor: accentColor, borderColor: accentColor },
                          ]}
                        >
                          {isVoucherSelected && (
                            <Text style={{ fontSize: 11, fontWeight: '900', color: isBarber ? '#000' : '#111' }}>
                              ✓
                            </Text>
                          )}
                        </View>
                      </View>

                      {voucher.description ? (
                        <Text style={[styles.inlineExpDesc, { color: isBarber ? '#E4E4E7' : '#374151', marginTop: 4 }]}>
                          {voucher.description}
                        </Text>
                      ) : null}
                    </TouchableOpacity>
                  );
                });
              })()}
            </View>
          ) : (
            <View style={[styles.inlinePickPrompt, { borderColor: isBarber ? '#333340' : '#E5DEC9' }]}>
              <Text style={{ fontSize: 11, color: isBarber ? '#A1A1AA' : '#6B7280', fontStyle: 'italic' }}>
                👆 Selecione primeiro 1 restaurante acima para escolher o valor do voucher extra.
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  cardBarber: {
    backgroundColor: '#1C1C22',
    borderColor: '#2D2D38',
  },
  cardBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5DCBA',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  titleArea: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  category: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  name: {
    fontSize: 14.5,
    fontWeight: '700',
    marginTop: 2,
  },
  priceTag: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 7,
  },
  priceText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  description: {
    fontSize: 12,
    lineHeight: 16,
    flex: 1,
    marginRight: 8,
  },
  actionRowMiddle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    marginTop: 2,
    flexWrap: 'wrap',
    gap: 6,
  },
  saberMaisBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  saberMaisBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  detailsBox: {
    padding: 10,
    borderRadius: 9,
    borderWidth: 1,
    marginBottom: 10,
  },
  detailsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
  },
  detailsBadge: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  detailsText: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 8,
  },
  detailsMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  detailsMetaPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  detailsMetaPillText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  duration: {
    fontSize: 11,
    fontWeight: '600',
  },
  selectBtn: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 7,
  },
  selectBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  /* ── ABA DE EXTRAS / MENU DROP-DOWN ── */
  extrasContainer: {
    marginTop: 12,
    paddingTop: 8,
  },
  extrasDivider: {
    height: 1,
    backgroundColor: 'rgba(212, 175, 55, 0.25)',
    marginBottom: 10,
  },
  dropdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  dropdownHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  dropdownChevron: {
    fontSize: 12,
    fontWeight: '900',
    marginRight: 8,
  },
  dropdownHeaderTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  dropdownHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dropdownHint: {
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 6,
  },
  extraBadgeSelected: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  extraBadgeSelectedText: {
    fontSize: 10,
    fontWeight: '900',
  },
  dropdownContent: {
    marginTop: 4,
  },
  dropdownSubtitle: {
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 8,
    marginLeft: 2,
  },
  extraRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  extraCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#9CA3AF',
  },
  extraCheckText: {
    fontSize: 13,
    fontWeight: '900',
  },
  extraName: {
    fontSize: 13,
    fontWeight: '700',
  },
  extraDesc: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  extraDuration: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  extraPriceBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  extraPriceText: {
    fontSize: 12,
    fontWeight: '800',
  },
  extraItemWrapper: {
    marginBottom: 8,
  },
  extraSaberMaisBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    marginRight: 6,
  },
  extraSaberMaisText: {
    fontSize: 10,
    fontWeight: '800',
  },
  extraExpandedDetailsBox: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: -4,
    marginBottom: 6,
    marginLeft: 12,
    marginRight: 4,
  },
  extraExpandedHeader: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  extraExpandedDesc: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 6,
  },
  extraExpandedMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  extraExpandedMetaText: {
    fontSize: 10,
    fontWeight: '600',
  },
  experienceTagBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    marginBottom: 8,
  },
  experienceTagBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  experienceStatusBox: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  experienceStatusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    flexWrap: 'wrap',
    gap: 6,
  },
  experienceStatusTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  experienceActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
  },
  experienceActionBtnText: {
    fontSize: 11,
    fontWeight: '800',
  },
  experienceSelectedDetails: {
    marginTop: 4,
    gap: 2,
  },
  experienceSelectedText: {
    fontSize: 13,
  },
  experienceSelectedSub: {
    fontSize: 12,
  },
  experienceWarningText: {
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 2,
  },
  inlineExpCard: {
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
  },
  inlineExpTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  inlineExpTag: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  inlineExpTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  inlineExpLoc: {
    fontSize: 11,
    marginTop: 1,
  },
  inlineRadioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#71717A',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  inlineExpDesc: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
  inlineExpMenusHint: {
    fontSize: 10,
    fontWeight: '800',
    marginTop: 6,
  },
  inlineMenusSection: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  inlineMenusHeading: {
    fontSize: 12,
    fontWeight: '900',
    marginBottom: 8,
  },
  inlineMenuCard: {
    padding: 11,
    borderRadius: 10,
    marginBottom: 8,
  },
  inlineMenuTitle: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  inlinePickPrompt: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    marginTop: 4,
    alignItems: 'center',
  },
});
