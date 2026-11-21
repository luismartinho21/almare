import React, { useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, StyleSheet } from 'react-native';
import { SalonBranch, ServiceZoneConfig, ServiceZoneOption } from '../types';

interface ZoneConfigSectionProps {
  branch: SalonBranch;
  value?: ServiceZoneConfig;
  onChange: (next: ServiceZoneConfig | undefined) => void;
  variant?: 'dark' | 'light';
  accentColor: string;
}

const QUICK_ZONE_PRESETS: Record<SalonBranch, string[]> = {
  barber: [
    'Pescoço / Nuca',
    'Maçãs do Rosto',
    'Orelhas',
    'Nariz',
    'Sobrancelhas',
    'Axilas',
    'Peito',
    'Costas',
  ],
  beauty: [
    'Buço',
    'Queixo',
    'Sobrancelhas',
    'Axilas',
    'Meia Perna',
    'Perna Completa',
    'Virilha Normal',
    'Virilha Completa',
    'Braços',
  ],
};

const createZoneId = () => `zone-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

export const ZoneConfigSection: React.FC<ZoneConfigSectionProps> = ({
  branch,
  value,
  onChange,
  variant = 'dark',
  accentColor,
}) => {
  const isDark = variant === 'dark';
  const enabled = Boolean(value?.enabled);
  const zones = value?.zones || [];

  const [newZoneName, setNewZoneName] = useState('');
  const [newZonePrice, setNewZonePrice] = useState('');
  const [newZoneDur, setNewZoneDur] = useState('');

  const cardBg = isDark ? '#1A1A22' : '#FAF6EC';
  const cardBorder = isDark ? '#2D2D3A' : '#E5DCBA';
  const titleColor = isDark ? '#F3F4F6' : '#1F2937';
  const subColor = isDark ? '#9CA3AF' : '#6B7280';
  const inputBg = isDark ? '#121218' : '#FFFFFF';
  const inputBorder = isDark ? '#2E2E3B' : '#DFD7C4';
  const inputText = isDark ? '#F9FAFB' : '#111827';

  const ensureConfig = (patch: Partial<ServiceZoneConfig>) => {
    onChange({
      enabled: true,
      title: value?.title || 'Escolha a Zona Pretendida',
      instruction: value?.instruction || 'Selecione a zona que pretende realizar neste serviço:',
      allowMultiple: value?.allowMultiple ?? false,
      zones: value?.zones || [],
      ...patch,
    });
  };

  const handleAddZone = (nameOverride?: string) => {
    const cleanName = (nameOverride ?? newZoneName).trim();
    if (!cleanName) return;
    if (zones.some(z => z.name.toLowerCase() === cleanName.toLowerCase())) {
      if (!nameOverride) setNewZoneName('');
      return;
    }

    const priceVal = parseFloat(newZonePrice.replace(',', '.'));
    const durVal = parseInt(newZoneDur, 10);

    const nextZone: ServiceZoneOption = {
      id: createZoneId(),
      name: cleanName,
      priceSupplement: !nameOverride && !isNaN(priceVal) && priceVal > 0 ? priceVal : undefined,
      durationSupplement: !nameOverride && !isNaN(durVal) && durVal > 0 ? durVal : undefined,
    };

    ensureConfig({ zones: [...zones, nextZone] });
    if (!nameOverride) {
      setNewZoneName('');
      setNewZonePrice('');
      setNewZoneDur('');
    }
  };

  const handleRemoveZone = (zoneId: string) => {
    ensureConfig({ zones: zones.filter(z => z.id !== zoneId) });
  };

  return (
    <View style={[styles.container, { backgroundColor: cardBg, borderColor: enabled ? accentColor : cardBorder }]}>
      <Text style={[styles.headerTitle, { color: titleColor }]}>
        📍 Zonas / Mini-Zonas Selecionáveis
      </Text>
      <Text style={[styles.hintText, { color: subColor }]}>
        Se ativado (ex.: 1 Zona ou Mini-Zona), o cliente terá de escolher obrigatoriamente a(s) zona(s) abaixo do cartão antes de avançar.
      </Text>

      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[
            styles.toggleBtn,
            {
              backgroundColor: !enabled ? accentColor : inputBg,
              borderColor: !enabled ? accentColor : inputBorder,
            },
          ]}
          onPress={() => onChange(undefined)}
          activeOpacity={0.8}
        >
          <Text style={[styles.toggleBtnText, { color: !enabled ? '#111' : subColor }]}>
            Não usar zonas
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.toggleBtn,
            {
              backgroundColor: enabled ? accentColor : inputBg,
              borderColor: enabled ? accentColor : inputBorder,
            },
          ]}
          onPress={() => ensureConfig({ enabled: true })}
          activeOpacity={0.8}
        >
          <Text style={[styles.toggleBtnText, { color: enabled ? '#111' : subColor }]}>
            ✓ Ativar Escolha de Zonas
          </Text>
        </TouchableOpacity>
      </View>

      {enabled && (
        <View style={styles.body}>
          {/* Modo: 1 Zona vs Múltiplas */}
          <Text style={[styles.subLabel, { color: subColor }]}>Modo de Seleção:</Text>
          <View style={styles.toggleRow}>
            <TouchableOpacity
              style={[
                styles.modeBtn,
                {
                  backgroundColor: !value?.allowMultiple ? accentColor : inputBg,
                  borderColor: !value?.allowMultiple ? accentColor : inputBorder,
                },
              ]}
              onPress={() => ensureConfig({ allowMultiple: false })}
            >
              <Text style={[styles.modeBtnText, { color: !value?.allowMultiple ? '#111' : subColor }]}>
                1 Zona (Obrigatória)
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modeBtn,
                {
                  backgroundColor: value?.allowMultiple ? accentColor : inputBg,
                  borderColor: value?.allowMultiple ? accentColor : inputBorder,
                },
              ]}
              onPress={() => ensureConfig({ allowMultiple: true })}
            >
              <Text style={[styles.modeBtnText, { color: value?.allowMultiple ? '#111' : subColor }]}>
                Várias Zonas
              </Text>
            </TouchableOpacity>
          </View>

          {/* Sugestões rápidas */}
          <Text style={[styles.subLabel, { color: subColor, marginTop: 10 }]}>Sugestões Rápidas (toque para adicionar):</Text>
          <View style={styles.presetsWrap}>
            {QUICK_ZONE_PRESETS[branch].map(preset => {
              const alreadyAdded = zones.some(z => z.name.toLowerCase() === preset.toLowerCase());
              return (
                <TouchableOpacity
                  key={preset}
                  style={[
                    styles.presetPill,
                    {
                      backgroundColor: alreadyAdded ? accentColor : inputBg,
                      borderColor: alreadyAdded ? accentColor : inputBorder,
                    },
                  ]}
                  onPress={() => handleAddZone(preset)}
                >
                  <Text style={[styles.presetPillText, { color: alreadyAdded ? '#111' : titleColor }]}>
                    {alreadyAdded ? '✓ ' : '+ '}{preset}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Adicionar zona personalizada */}
          <Text style={[styles.subLabel, { color: subColor, marginTop: 10 }]}>Adicionar Zona Personalizada:</Text>
          <TextInput
            style={[styles.input, { backgroundColor: inputBg, borderColor: inputBorder, color: inputText }]}
            value={newZoneName}
            onChangeText={setNewZoneName}
            placeholder="Nome da zona (ex: Nuca, Buço, Linha Alba...)"
            placeholderTextColor="#71717A"
          />
          <View style={styles.rowTwo}>
            <TextInput
              style={[styles.input, { flex: 1, backgroundColor: inputBg, borderColor: inputBorder, color: inputText }]}
              value={newZonePrice}
              onChangeText={setNewZonePrice}
              placeholder="+€ extra (opcional)"
              placeholderTextColor="#71717A"
              keyboardType="decimal-pad"
            />
            <TextInput
              style={[styles.input, { flex: 1, backgroundColor: inputBg, borderColor: inputBorder, color: inputText }]}
              value={newZoneDur}
              onChangeText={setNewZoneDur}
              placeholder="+min (opcional)"
              placeholderTextColor="#71717A"
              keyboardType="number-pad"
            />
            <TouchableOpacity
              style={[styles.addBtn, { backgroundColor: accentColor }]}
              onPress={() => handleAddZone()}
            >
              <Text style={styles.addBtnText}>+ Adicionar</Text>
            </TouchableOpacity>
          </View>

          {/* Zonas configuradas */}
          <Text style={[styles.subLabel, { color: titleColor, marginTop: 12 }]}>
            Zonas Configuradas ({zones.length}):
          </Text>
          {zones.length === 0 ? (
            <Text style={[styles.emptyText, { color: '#F59E0B' }]}>
              ⚠️ Adicione pelo menos 1 zona acima para o cliente poder escolher.
            </Text>
          ) : (
            <View style={styles.zonesList}>
              {zones.map(z => (
                <View key={z.id} style={[styles.zoneRow, { backgroundColor: inputBg, borderColor: inputBorder }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.zoneName, { color: titleColor }]}>📍 {z.name}</Text>
                    {(z.priceSupplement || z.durationSupplement) ? (
                      <Text style={[styles.zoneMeta, { color: subColor }]}>
                        {z.priceSupplement ? `+${z.priceSupplement.toFixed(2)} € ` : ''}
                        {z.durationSupplement ? `• +${z.durationSupplement} min` : ''}
                      </Text>
                    ) : null}
                  </View>
                  <TouchableOpacity onPress={() => handleRemoveZone(z.id)} style={styles.removeBtn}>
                    <Text style={styles.removeBtnText}>✕</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 4,
  },
  hintText: {
    fontSize: 11,
    lineHeight: 15,
    marginBottom: 10,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: '800',
  },
  body: {
    marginTop: 12,
  },
  subLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  modeBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  presetsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  presetPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  input: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    marginBottom: 6,
  },
  rowTwo: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  addBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
    marginBottom: 6,
  },
  addBtnText: {
    color: '#111',
    fontSize: 11,
    fontWeight: '900',
  },
  emptyText: {
    fontSize: 11,
    fontWeight: '700',
  },
  zonesList: {
    gap: 6,
  },
  zoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  zoneName: {
    fontSize: 12,
    fontWeight: '700',
  },
  zoneMeta: {
    fontSize: 10,
    marginTop: 1,
  },
  removeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  removeBtnText: {
    color: '#EF4444',
    fontWeight: '900',
    fontSize: 13,
  },
});
