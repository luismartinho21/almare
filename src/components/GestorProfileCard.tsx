import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Pressable,
  TextInput,
  ScrollView,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { SalonBranch } from '../types';
import { INITIAL_ROLE_PINS } from '../constants/mockData';
import { Theme } from '../constants/theme';

interface GestorProfileCardProps {
  branch: SalonBranch;
  variant?: 'dark' | 'light';
}

export const GestorProfileCard: React.FC<GestorProfileCardProps> = ({ branch, variant }) => {
  const { config, updateConfig, staff } = useApp();
  const isBarber = branch === 'barber';
  const isDark = variant ? variant === 'dark' : isBarber;
  const accentColor = isDark ? (isBarber ? Theme.colors.barber.accent : '#F472B6') : '#996515';

  const currentProfile = isBarber ? config.gestorBarberProfile : config.gestorBeautyProfile;
  const currentPins = config.pins || INITIAL_ROLE_PINS;
  const currentPin = isBarber
    ? currentPins.gestorBarberPin || INITIAL_ROLE_PINS.gestorBarberPin
    : currentPins.gestorBeautyPin || INITIAL_ROLE_PINS.gestorBeautyPin;

  const displayName =
    currentProfile?.name?.trim() || (isBarber ? 'Gestor Almare Barber' : 'Gestora Almare Beauty');
  const displayRole =
    currentProfile?.roleTitle?.trim() || (isBarber ? 'Gestor de Salão • Barber' : 'Gestora de Salão • Beauty');
  const displayPhone =
    currentProfile?.phone?.trim() || (isBarber ? config.barberPhone : config.beautyPhone) || '';
  const displayEmail = currentProfile?.email?.trim() || '';

  const [showPin, setShowPin] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [nameInput, setNameInput] = useState(displayName);
  const [roleInput, setRoleInput] = useState(displayRole);
  const [phoneInput, setPhoneInput] = useState(displayPhone);
  const [emailInput, setEmailInput] = useState(displayEmail);
  const [pinInput, setPinInput] = useState(currentPin);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleOpenModal = () => {
    setNameInput(displayName);
    setRoleInput(displayRole);
    setPhoneInput(displayPhone);
    setEmailInput(displayEmail);
    setPinInput(currentPin);
    setErrorMsg('');
    setModalVisible(true);
  };

  const handleSave = async () => {
    const cleanName = nameInput.trim();
    const cleanRole = roleInput.trim();
    const cleanPhone = phoneInput.trim();
    const cleanEmail = emailInput.trim();
    const cleanPin = pinInput.replace(/\D/g, '');

    if (!cleanName) {
      setErrorMsg('Introduza o nome do gestor.');
      return;
    }

    if (!/^\d{4}$/.test(cleanPin)) {
      setErrorMsg('O código de acesso (PIN) deve ter exatamente 4 dígitos numéricos.');
      return;
    }

    // Evitar conflito com PINs de colaboradores individuais
    const collidingStaff = staff.find(s => s.pin === cleanPin);
    if (collidingStaff) {
      setErrorMsg(`Este PIN já está atribuído ao colaborador ${collidingStaff.name}. Escolha outro.`);
      return;
    }

    // Evitar conflito com PINs de outros perfis (Admin, outro Gestor, Staff geral)
    const otherRolePins: { label: string; pin: string }[] = [
      { label: 'Administrador', pin: currentPins.adminPin || INITIAL_ROLE_PINS.adminPin },
      { label: 'Equipa (Staff)', pin: currentPins.staffPin || INITIAL_ROLE_PINS.staffPin },
      isBarber
        ? { label: 'Gestor Beauty', pin: currentPins.gestorBeautyPin || INITIAL_ROLE_PINS.gestorBeautyPin }
        : { label: 'Gestor Barber', pin: currentPins.gestorBarberPin || INITIAL_ROLE_PINS.gestorBarberPin },
    ];
    const collidingRole = otherRolePins.find(r => r.pin === cleanPin);
    if (collidingRole) {
      setErrorMsg(`Este PIN já pertence ao perfil ${collidingRole.label}. Escolha outro.`);
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const updatedProfile = {
        name: cleanName,
        roleTitle: cleanRole || (isBarber ? 'Gestor de Salão • Barber' : 'Gestora de Salão • Beauty'),
        phone: cleanPhone,
        ...(cleanEmail ? { email: cleanEmail } : {}),
      };

      const nextPins = {
        ...INITIAL_ROLE_PINS,
        ...currentPins,
        ...(isBarber ? { gestorBarberPin: cleanPin } : { gestorBeautyPin: cleanPin }),
      };

      await updateConfig({
        ...config,
        pins: nextPins,
        ...(isBarber
          ? { gestorBarberProfile: updatedProfile }
          : { gestorBeautyProfile: updatedProfile }),
      });

      setModalVisible(false);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3200);
    } catch {
      setErrorMsg('Não foi possível guardar os dados. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View
      style={[
        styles.card,
        isDark ? styles.cardBarber : styles.cardBeauty,
        isDark && !isBarber && { borderColor: 'rgba(244, 114, 182, 0.5)' },
      ]}
    >
      {/* Top Header Row */}
      <View style={styles.headerRow}>
        <View style={[styles.avatarCircle, isDark && !isBarber && { backgroundColor: '#F472B6' }]}>
          <Text style={[styles.avatarInitial, { color: isDark ? '#0D0D11' : '#FFFFFF' }]}>
            {displayName.charAt(0).toUpperCase()}
          </Text>
        </View>

        <View style={{ flex: 1, marginRight: 8 }}>
          <View style={styles.badgeRow}>
            <View
              style={[
                styles.rolePill,
                isDark ? styles.rolePillBarber : styles.rolePillBeauty,
                isDark && !isBarber && { backgroundColor: 'rgba(244, 114, 182, 0.14)', borderColor: 'rgba(244, 114, 182, 0.45)' },
              ]}
            >
              <Text style={[styles.rolePillText, { color: accentColor }]}>
                👑 {isBarber ? 'GESTOR BARBER' : 'GESTOR BEAUTY'}
              </Text>
            </View>
          </View>
          <Text style={[styles.nameText, !isDark && { color: '#1F2937' }]} numberOfLines={1}>
            {displayName}
          </Text>
          <Text style={[styles.roleSubText, !isDark && { color: '#6B7280' }]} numberOfLines={1}>
            {displayRole}
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.editBtn,
            isDark ? styles.editBtnBarber : styles.editBtnBeauty,
            isDark && !isBarber && { backgroundColor: 'rgba(244, 114, 182, 0.14)', borderColor: 'rgba(244, 114, 182, 0.45)' },
          ]}
          onPress={handleOpenModal}
          activeOpacity={0.8}
        >
          <Text style={[styles.editBtnText, { color: isDark ? accentColor : '#78500B' }]}>✎ Editar</Text>
        </TouchableOpacity>
      </View>

      {/* Contact & PIN Info */}
      <View style={[styles.infoBox, isDark ? styles.infoBoxBarber : styles.infoBoxBeauty]}>
        {displayPhone ? (
          <Text style={[styles.infoLine, !isDark && { color: '#374151' }]}>
            📞 {displayPhone}
          </Text>
        ) : null}
        {displayEmail ? (
          <Text style={[styles.infoLine, !isDark && { color: '#374151' }]}>
            ✉️ {displayEmail}
          </Text>
        ) : null}

        <View style={styles.pinRow}>
          <View style={styles.pinLeft}>
            <Text style={[styles.pinLabel, !isDark && { color: '#4B5563' }]}>
              🔑 Código de Acesso (PIN):
            </Text>
            <View style={[styles.pinValueChip, isDark ? styles.pinValueChipBarber : styles.pinValueChipBeauty]}>
              <Text style={[styles.pinValueText, { color: accentColor }]}>
                {showPin ? currentPin : '••••'}
              </Text>
            </View>
          </View>

          <TouchableOpacity onPress={() => setShowPin(prev => !prev)} activeOpacity={0.75}>
            <Text style={[styles.togglePinText, { color: accentColor }]}>
              {showPin ? 'Ocultar' : 'Mostrar'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {savedNotice && (
        <View style={styles.savedBanner}>
          <Text style={styles.savedBannerText}>
            ✅ Dados e código PIN atualizados na base de dados!
          </Text>
        </View>
      )}

      {/* Edit Gestor Profile & PIN Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => !saving && setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !saving && setModalVisible(false)}
          />
          <View
            style={[
              styles.modalCard,
              isDark ? styles.modalCardBarber : styles.modalCardBeauty,
              isDark && !isBarber && { borderColor: '#F472B6' },
            ]}
          >
            <ScrollView
              style={styles.modalScrollView}
              contentContainerStyle={styles.modalScrollInner}
              showsVerticalScrollIndicator={true}
              nestedScrollEnabled={true}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={[styles.modalTitle, { color: isDark ? accentColor : '#3B1C26' }]}>
                Perfil &amp; Acesso do Gestor
              </Text>
              <Text style={[styles.modalSubtitle, !isDark && { color: '#6B7280' }]}>
                As alterações ficam guardadas na base de dados em tempo real até serem novamente modificadas.
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, !isDark && { color: '#374151' }]}>
                  Nome do Gestor *
                </Text>
                <TextInput
                  style={[styles.input, !isDark && styles.inputBeauty]}
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder="Ex: Luís Martins"
                  placeholderTextColor={isDark ? '#71717A' : '#9CA3AF'}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, !isDark && { color: '#374151' }]}>
                  Cargo / Função
                </Text>
                <TextInput
                  style={[styles.input, !isDark && styles.inputBeauty]}
                  value={roleInput}
                  onChangeText={setRoleInput}
                  placeholder={isBarber ? 'Gestor de Salão • Barber' : 'Gestora de Salão • Beauty'}
                  placeholderTextColor={isDark ? '#71717A' : '#9CA3AF'}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, !isDark && { color: '#374151' }]}>
                  Telemóvel / WhatsApp
                </Text>
                <TextInput
                  style={[styles.input, !isDark && styles.inputBeauty]}
                  value={phoneInput}
                  onChangeText={setPhoneInput}
                  placeholder="+351 910 000 000"
                  placeholderTextColor={isDark ? '#71717A' : '#9CA3AF'}
                  keyboardType="phone-pad"
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, !isDark && { color: '#374151' }]}>
                  Email (Opcional)
                </Text>
                <TextInput
                  style={[styles.input, !isDark && styles.inputBeauty]}
                  value={emailInput}
                  onChangeText={setEmailInput}
                  placeholder="gestor@almare.pt"
                  placeholderTextColor={isDark ? '#71717A' : '#9CA3AF'}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: accentColor }]}>
                  🔑 Código de Acesso Pessoal (PIN de 4 dígitos) *
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    styles.pinInput,
                    !isDark && styles.inputBeauty,
                    { borderColor: accentColor },
                  ]}
                  value={pinInput}
                  onChangeText={t => {
                    setPinInput(t.replace(/\D/g, '').slice(0, 4));
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="1111"
                  placeholderTextColor={isDark ? '#71717A' : '#9CA3AF'}
                  keyboardType="number-pad"
                  maxLength={4}
                />
                <Text style={[styles.pinHint, !isDark && { color: '#6B7280' }]}>
                  Usado no teclado de PIN para entrar diretamente neste painel de gestor.
                </Text>
              </View>

              {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

              <TouchableOpacity
                style={[styles.saveBtn, saving && { opacity: 0.65 }]}
                onPress={handleSave}
                disabled={saving}
                activeOpacity={0.85}
              >
                <Text style={styles.saveBtnText}>
                  {saving ? 'A guardar...' : 'Guardar Dados & PIN'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setModalVisible(false)}
                disabled={saving}
              >
                <Text style={[styles.cancelBtnText, !isDark && { color: '#6B7280' }]}>
                  Cancelar
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1.5,
  },
  cardBarber: {
    backgroundColor: '#191712',
    borderColor: 'rgba(212, 175, 55, 0.55)',
  },
  cardBeauty: {
    backgroundColor: '#FFFDF7',
    borderColor: '#D4AF37',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarInitial: {
    fontSize: 19,
    fontWeight: '900',
  },
  badgeRow: {
    flexDirection: 'row',
    marginBottom: 2,
  },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  rolePillBarber: {
    backgroundColor: 'rgba(212, 175, 55, 0.14)',
    borderColor: 'rgba(212, 175, 55, 0.45)',
  },
  rolePillBeauty: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D4AF37',
  },
  rolePillText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  nameText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  roleSubText: {
    color: '#A1A1AA',
    fontSize: 11.5,
    marginTop: 1,
  },
  editBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
  },
  editBtnBarber: {
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
    borderColor: 'rgba(212, 175, 55, 0.5)',
  },
  editBtnBeauty: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D4AF37',
  },
  editBtnText: {
    color: Theme.colors.barber.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  infoBox: {
    borderRadius: 10,
    padding: 10,
    gap: 5,
  },
  infoBoxBarber: {
    backgroundColor: '#121216',
    borderWidth: 1,
    borderColor: '#272730',
  },
  infoBoxBeauty: {
    backgroundColor: '#FBF7EE',
    borderWidth: 1,
    borderColor: '#EAE0C8',
  },
  infoLine: {
    color: '#D4D4D8',
    fontSize: 12,
    fontWeight: '600',
  },
  pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  pinLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pinLabel: {
    color: '#D4D4D8',
    fontSize: 12,
    fontWeight: '700',
  },
  pinValueChip: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  pinValueChipBarber: {
    backgroundColor: '#1E1A12',
    borderColor: 'rgba(212, 175, 55, 0.4)',
  },
  pinValueChipBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D4AF37',
  },
  pinValueText: {
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 2,
  },
  togglePinText: {
    fontSize: 11.5,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  savedBanner: {
    marginTop: 10,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  savedBannerText: {
    color: '#10B981',
    fontSize: 11.5,
    fontWeight: '800',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    borderRadius: 16,
    borderWidth: 1.5,
    maxHeight: '88%',
    overflow: 'hidden',
  },
  modalScrollView: {
    width: '100%',
    flexGrow: 0,
    flexShrink: 1,
  },
  modalScrollInner: {
    padding: 18,
  },
  modalCardBarber: {
    backgroundColor: '#18181C',
    borderColor: Theme.colors.barber.accent,
  },
  modalCardBeauty: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D4AF37',
  },
  modalTitle: {
    color: Theme.colors.barber.accent,
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 4,
  },
  modalSubtitle: {
    color: '#9CA3AF',
    fontSize: 11.5,
    textAlign: 'center',
    lineHeight: 16,
    marginBottom: 14,
  },
  fieldGroup: {
    marginBottom: 12,
  },
  label: {
    color: '#D1D5DB',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#27272A',
    borderColor: '#3F3F46',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: '#FFFFFF',
    fontSize: 13.5,
  },
  inputBeauty: {
    backgroundColor: '#F9FAFB',
    borderColor: '#D1D5DB',
    color: '#111827',
  },
  pinInput: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 6,
    textAlign: 'center',
  },
  pinHint: {
    color: '#9CA3AF',
    fontSize: 10.5,
    marginTop: 4,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 10,
    textAlign: 'center',
  },
  saveBtn: {
    backgroundColor: '#D4AF37',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  saveBtnText: {
    color: '#0D0D11',
    fontSize: 14,
    fontWeight: '900',
  },
  cancelBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  cancelBtnText: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '700',
  },
});
