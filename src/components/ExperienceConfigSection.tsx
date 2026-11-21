import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, TextInput } from 'react-native';
import { SalonBranch, ServiceExperienceConfig } from '../types';
import { Theme } from '../constants/theme';
import { useApp } from '../context/AppContext';

interface ExperienceConfigSectionProps {
  branch: SalonBranch;
  isExperience: boolean;
  expConfigDraft?: ServiceExperienceConfig;
  isPersonalized: boolean;
  onSelectNormal: () => void;
  onSelectExperience: () => void;
  onOpenEditor: () => void;
}

export const ExperiencePaymentConfigBanner: React.FC<{ branch: SalonBranch }> = ({ branch }) => {
  const isBarber = branch === 'barber';
  const accentColor = isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.badge;
  const { config, updateConfig } = useApp();

  const defaultMbway = isBarber ? '963 481 900' : '967 753 040';
  const currentBranchMbway = isBarber
    ? (config.mbwayPhone || defaultMbway)
    : (config.mbwayPhoneBeauty || defaultMbway);
  const [expanded, setExpanded] = useState(false);
  const [mbwayPhone, setMbwayPhone] = useState(currentBranchMbway);
  const [ibanNumber, setIbanNumber] = useState(config.ibanNumber || '');
  const [paymentHolder, setPaymentHolder] = useState(config.paymentHolder || 'Almare — Barbearia & Estética');
  const [savedNotice, setSavedNotice] = useState(false);
  const [prevConfig, setPrevConfig] = useState(config);

  if (config !== prevConfig) {
    setPrevConfig(config);
    setMbwayPhone(
      isBarber
        ? (config.mbwayPhone || defaultMbway)
        : (config.mbwayPhoneBeauty || defaultMbway)
    );
    setIbanNumber(config.ibanNumber || '');
    setPaymentHolder(config.paymentHolder || 'Almare — Barbearia & Estética');
  }

  const handleSave = async () => {
    await updateConfig({
      ...config,
      ...(isBarber
        ? { mbwayPhone: mbwayPhone.trim() || defaultMbway }
        : { mbwayPhoneBeauty: mbwayPhone.trim() || defaultMbway }),
      ibanNumber: ibanNumber.trim(),
      paymentHolder: paymentHolder.trim() || 'Almare — Barbearia & Estética',
    });
    setSavedNotice(true);
    setTimeout(() => {
      setSavedNotice(false);
      setExpanded(false);
    }, 1500);
  };

  return (
    <View
      style={[
        styles.bannerCard,
        isBarber ? styles.bannerCardBarber : styles.bannerCardBeauty,
      ]}
    >
      <TouchableOpacity
        style={styles.bannerHeaderRow}
        onPress={() => setExpanded(prev => !prev)}
        activeOpacity={0.8}
      >
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={[styles.bannerTitle, { color: accentColor }]}>
            💳 PAGAMENTO EXPERIÊNCIAS (MB WAY / IBAN — ATÉ 24H ANTES)
          </Text>
          <Text style={[styles.bannerSub, { color: isBarber ? '#D4D4D8' : '#4B5563' }]}>
            MB WAY ativo: <Text style={{ fontWeight: '800' }}>{currentBranchMbway}</Text>
            {config.ibanNumber ? ` • IBAN Configurado` : ' • Sem IBAN (só MB WAY)'}
          </Text>
        </View>
        <View
          style={[
            styles.bannerTogglePill,
            {
              backgroundColor: expanded
                ? accentColor
                : isBarber
                ? '#272732'
                : '#F3EFE6',
              borderColor: accentColor,
            },
          ]}
        >
          <Text
            style={{
              fontSize: 10.5,
              fontWeight: '800',
              color: expanded ? (isBarber ? '#000' : '#FFF') : accentColor,
            }}
          >
            {expanded ? 'Fechar ▲' : '⚙️ Configurar ▼'}
          </Text>
        </View>
      </TouchableOpacity>

      {expanded && (
        <View
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: isBarber ? '#2E2E3A' : '#E6D7B8',
          }}
        >
          <Text style={{ fontSize: 11, color: isBarber ? '#A1A1AA' : '#6B7280', marginBottom: 8, lineHeight: 15 }}>
            Estes dados são mostrados automaticamente aos clientes no fim da marcação da Grand Romance Experience (com cópia a 1 toque) e usados no botão &quot;📲 Lembrete VIP 24h (WhatsApp)&quot;.
          </Text>

          <View style={{ marginBottom: 7 }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: isBarber ? '#F4F4F5' : '#1F2937', marginBottom: 3 }}>
              Número MB WAY Oficial:
            </Text>
            <TextInput
              style={[
                styles.paymentInput,
                isBarber ? styles.paymentInputBarber : styles.paymentInputBeauty,
              ]}
              value={mbwayPhone}
              onChangeText={setMbwayPhone}
              placeholder="Ex: 963 481 900 / 967 753 040"
              placeholderTextColor="#71717A"
            />
          </View>

          <View style={{ marginBottom: 7 }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: isBarber ? '#F4F4F5' : '#1F2937', marginBottom: 3 }}>
              IBAN para Transferência Bancária (Opcional):
            </Text>
            <TextInput
              style={[
                styles.paymentInput,
                isBarber ? styles.paymentInputBarber : styles.paymentInputBeauty,
              ]}
              value={ibanNumber}
              onChangeText={setIbanNumber}
              placeholder="Ex: PT50 0000 0000 0000 0000 0000 0 (opcional)"
              placeholderTextColor="#71717A"
            />
          </View>

          <View style={{ marginBottom: 10 }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: isBarber ? '#F4F4F5' : '#1F2937', marginBottom: 3 }}>
              Nome do Titular da Conta / MB WAY:
            </Text>
            <TextInput
              style={[
                styles.paymentInput,
                isBarber ? styles.paymentInputBarber : styles.paymentInputBeauty,
              ]}
              value={paymentHolder}
              onChangeText={setPaymentHolder}
              placeholder="Ex: Almare — Barbearia & Estética"
              placeholderTextColor="#71717A"
            />
          </View>

          <TouchableOpacity
            style={{
              backgroundColor: savedNotice ? '#059669' : '#10B981',
              paddingVertical: 9,
              paddingHorizontal: 14,
              borderRadius: 8,
              alignItems: 'center',
            }}
            onPress={handleSave}
            activeOpacity={0.85}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 11.5, fontWeight: '900' }}>
              {savedNotice
                ? '✓ Dados MB WAY & IBAN Atualizados!'
                : '💾 Guardar Dados MB WAY / IBAN'}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

export const ExperienceConfigSection: React.FC<ExperienceConfigSectionProps> = ({
  branch,
  isExperience,
  expConfigDraft,
  isPersonalized,
  onSelectNormal,
  onSelectExperience,
  onOpenEditor,
}) => {
  const isBarber = branch === 'barber';
  const accentColor = isBarber ? Theme.colors.barber.accent : Theme.colors.beauty.badge;
  const restaurants = expConfigDraft?.restaurants || [];

  const defaultMbway = isBarber ? '963 481 900' : '967 753 040';
  const { config, updateConfig } = useApp();
  const [mbwayPhone, setMbwayPhone] = useState(
    isBarber ? (config.mbwayPhone || defaultMbway) : (config.mbwayPhoneBeauty || defaultMbway)
  );
  const [ibanNumber, setIbanNumber] = useState(config.ibanNumber || '');
  const [paymentHolder, setPaymentHolder] = useState(config.paymentHolder || 'Almare — Barbearia & Estética');
  const [paymentSavedMsg, setPaymentSavedMsg] = useState(false);
  const [prevConfig, setPrevConfig] = useState(config);

  if (config !== prevConfig) {
    setPrevConfig(config);
    setMbwayPhone(
      isBarber ? (config.mbwayPhone || defaultMbway) : (config.mbwayPhoneBeauty || defaultMbway)
    );
    setIbanNumber(config.ibanNumber || '');
    setPaymentHolder(config.paymentHolder || 'Almare — Barbearia & Estética');
  }

  const handleSavePaymentDetails = async () => {
    await updateConfig({
      ...config,
      ...(isBarber
        ? { mbwayPhone: mbwayPhone.trim() || defaultMbway }
        : { mbwayPhoneBeauty: mbwayPhone.trim() || defaultMbway }),
      ibanNumber: ibanNumber.trim(),
      paymentHolder: paymentHolder.trim() || 'Almare — Barbearia & Estética',
    });
    setPaymentSavedMsg(true);
    setTimeout(() => setPaymentSavedMsg(false), 3000);
  };

  return (
    <View
      style={[
        styles.container,
        isBarber ? styles.containerBarber : styles.containerBeauty,
      ]}
    >
      <Text style={[styles.label, { color: isBarber ? '#F4F4F5' : '#1F2937' }]}>
        ✨ Experiência Exclusiva (Restaurantes & Menus)
      </Text>
      <Text style={[styles.hint, { color: isBarber ? '#A1A1AA' : '#6B7280' }]}>
        Ao ativar, este serviço pede ao cliente para escolher um restaurante parceiro e menu. Pode personalizar restaurantes e menus para cada serviço criado.
      </Text>

      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[
            styles.toggleBtn,
            isBarber ? styles.toggleBtnBarber : styles.toggleBtnBeauty,
            !isExperience && {
              backgroundColor: accentColor,
              borderColor: accentColor,
            },
          ]}
          onPress={onSelectNormal}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.toggleBtnText,
              { color: !isExperience ? (isBarber ? '#000' : '#FFF') : isBarber ? '#D4D4D8' : '#4B5563' },
            ]}
          >
            Serviço Normal
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.toggleBtn,
            isBarber ? styles.toggleBtnBarber : styles.toggleBtnBeauty,
            isExperience && {
              backgroundColor: accentColor,
              borderColor: accentColor,
            },
          ]}
          onPress={onSelectExperience}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.toggleBtnText,
              { color: isExperience ? (isBarber ? '#000' : '#FFF') : isBarber ? '#D4D4D8' : '#4B5563' },
            ]}
          >
            ✨ Experiência Exclusiva
          </Text>
        </TouchableOpacity>
      </View>

      {isExperience && (
        <View
          style={[
            styles.summaryBox,
            isBarber ? styles.summaryBoxBarber : styles.summaryBoxBeauty,
            { borderColor: isPersonalized ? accentColor : '#F59E0B' },
          ]}
        >
          {!isPersonalized || restaurants.length === 0 ? (
            <Text style={[styles.pendingText, { color: isBarber ? '#FCD34D' : '#B45309' }]}>
              ⚠️ Personalização pendente: defina os restaurantes parceiros e menus para este serviço.
            </Text>
          ) : (
            <View>
              <Text style={[styles.summaryTitle, { color: accentColor }]}>
                ✓ {expConfigDraft?.title || 'Experiência Configurada'} ({restaurants.length} Restaurante{restaurants.length === 1 ? '' : 's'})
              </Text>
              {restaurants.map(r => (
                <View key={r.id} style={styles.restLine}>
                  <Text
                    style={[styles.restName, { color: isBarber ? '#F4F4F5' : '#111827' }]}
                    numberOfLines={1}
                  >
                    🍽️ {r.name}
                  </Text>
                  <Text
                    style={[styles.restMenus, { color: isBarber ? '#A1A1AA' : '#4B5563' }]}
                    numberOfLines={2}
                  >
                    Menus ({r.menus.length}): {r.menus.map(m => m.name).join(' • ')}
                  </Text>
                </View>
              ))}
            </View>
          )}

          <TouchableOpacity
            style={[
              styles.editBtn,
              {
                backgroundColor: isPersonalized
                  ? isBarber
                    ? '#272732'
                    : '#FAF5E8'
                  : accentColor,
                borderColor: accentColor,
              },
            ]}
            onPress={onOpenEditor}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.editBtnText,
                {
                  color: isPersonalized
                    ? accentColor
                    : isBarber
                    ? '#000'
                    : '#FFF',
                },
              ]}
            >
              {isPersonalized
                ? '✏️ Editar Restaurantes Parceiros & Menus'
                : '✨ Personalizar Restaurantes & Menus Agora'}
            </Text>
          </TouchableOpacity>

          {/* Configuração Direta de MB WAY & IBAN para validação até 24h antes */}
          <View
            style={{
              marginTop: 12,
              paddingTop: 10,
              borderTopWidth: 1,
              borderTopColor: isBarber ? '#2A2A35' : '#E6D7B8',
            }}
          >
            <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#10B981', marginBottom: 2 }}>
              💳 Dados de Pagamento (MB WAY / IBAN — Até 24h Antes)
            </Text>
            <Text style={{ fontSize: 10.5, color: isBarber ? '#A1A1AA' : '#6B7280', marginBottom: 8, lineHeight: 14 }}>
              Apresentados ao cliente no fim da reserva (com cópia a 1 toque) e enviados no lembrete VIP de WhatsApp.
            </Text>

            <View style={{ marginBottom: 6 }}>
              <Text style={{ fontSize: 10.5, fontWeight: '700', color: isBarber ? '#E4E4E7' : '#374151', marginBottom: 3 }}>
                Número MB WAY:
              </Text>
              <TextInput
                style={[
                  styles.paymentInput,
                  isBarber ? styles.paymentInputBarber : styles.paymentInputBeauty,
                ]}
                value={mbwayPhone}
                onChangeText={setMbwayPhone}
                placeholder="Ex: 963 481 900 / 967 753 040"
                placeholderTextColor="#71717A"
              />
            </View>

            <View style={{ marginBottom: 6 }}>
              <Text style={{ fontSize: 10.5, fontWeight: '700', color: isBarber ? '#E4E4E7' : '#374151', marginBottom: 3 }}>
                IBAN para Transferência (Opcional):
              </Text>
              <TextInput
                style={[
                  styles.paymentInput,
                  isBarber ? styles.paymentInputBarber : styles.paymentInputBeauty,
                ]}
                value={ibanNumber}
                onChangeText={setIbanNumber}
                placeholder="Ex: PT50 0000 0000 0000 0000 0000 0"
                placeholderTextColor="#71717A"
              />
            </View>

            <View style={{ marginBottom: 8 }}>
              <Text style={{ fontSize: 10.5, fontWeight: '700', color: isBarber ? '#E4E4E7' : '#374151', marginBottom: 3 }}>
                Titular da Conta / MB WAY:
              </Text>
              <TextInput
                style={[
                  styles.paymentInput,
                  isBarber ? styles.paymentInputBarber : styles.paymentInputBeauty,
                ]}
                value={paymentHolder}
                onChangeText={setPaymentHolder}
                placeholder="Ex: Almare — Barbearia & Estética"
                placeholderTextColor="#71717A"
              />
            </View>

            <TouchableOpacity
              style={{
                backgroundColor: paymentSavedMsg ? '#059669' : '#10B981',
                paddingVertical: 8,
                paddingHorizontal: 12,
                borderRadius: 8,
                alignItems: 'center',
              }}
              onPress={handleSavePaymentDetails}
              activeOpacity={0.8}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '900' }}>
                {paymentSavedMsg ? '✓ Dados MB WAY / IBAN Guardados!' : '💾 Guardar MB WAY / IBAN da Experiência'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  containerBarber: {
    backgroundColor: '#181820',
    borderColor: '#2E2E3A',
  },
  containerBeauty: {
    backgroundColor: '#FCF9F2',
    borderColor: '#E6D7B8',
  },
  label: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 4,
  },
  hint: {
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
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  toggleBtnBarber: {
    backgroundColor: '#101015',
    borderColor: '#3F3F46',
  },
  toggleBtnBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDD2BA',
  },
  toggleBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  summaryBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  summaryBoxBarber: {
    backgroundColor: '#111117',
  },
  summaryBoxBeauty: {
    backgroundColor: '#FFFFFF',
  },
  pendingText: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 8,
  },
  summaryTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.3,
    marginBottom: 6,
  },
  restLine: {
    marginBottom: 5,
  },
  restName: {
    fontSize: 12,
    fontWeight: '700',
  },
  restMenus: {
    fontSize: 10,
    marginTop: 1,
  },
  editBtn: {
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  editBtnText: {
    fontSize: 12,
    fontWeight: '900',
  },
  paymentInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12,
  },
  paymentInputBarber: {
    backgroundColor: '#181820',
    borderColor: '#353545',
    color: '#FFFFFF',
  },
  paymentInputBeauty: {
    backgroundColor: '#FAF7F0',
    borderColor: '#DDD2BA',
    color: '#111827',
  },
  bannerCard: {
    borderRadius: 12,
    padding: 11,
    marginBottom: 12,
    borderWidth: 1,
  },
  bannerCardBarber: {
    backgroundColor: '#181820',
    borderColor: '#3D3418',
  },
  bannerCardBeauty: {
    backgroundColor: '#FFFDF7',
    borderColor: '#E6D5AC',
  },
  bannerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bannerTitle: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  bannerSub: {
    fontSize: 11,
    marginTop: 2,
  },
  bannerTogglePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
});
