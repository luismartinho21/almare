import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  Modal,
  Pressable,
  Alert,
  Platform,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { SalonBranch, StaffMember } from '../types';
import { Theme } from '../constants/theme';
import { FinancialDashboard } from '../components/FinancialDashboard';
import { GestorProfileCard } from '../components/GestorProfileCard';
import {
  loadStoredFirebaseConfig,
  DEFAULT_FIREBASE_CONFIG,
  PRODUCTION_FIRESTORE_RULES,
} from '../config/firebaseConfig';

const showAdminNotice = (message: string) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message);
  } else {
    Alert.alert('Administração Almare', message);
  }
};

type AdminTab = 'revenue' | 'staff';
type TeamFilter = 'all' | 'barber' | 'beauty';

export const AdminConfigView: React.FC = () => {
  const {
    staff,
    config,
    updateConfig,
    addStaffMember,
    deleteStaffMember,
    cloudConnected,
    cloudProjectId,
    syncWithCloudNow,
    connectCloudWithCredentials,
  } = useApp();

  const [activeTab, setActiveTab] = useState<AdminTab>('revenue');
  const [teamFilter, setTeamFilter] = useState<TeamFilter>('all');

  // Discreet Firebase System Modal State
  const [systemModalVisible, setSystemModalVisible] = useState(false);
  const [fbApiKey, setFbApiKey] = useState('');
  const [fbProjectId, setFbProjectId] = useState(cloudProjectId || '');
  const [fbAuthDomain, setFbAuthDomain] = useState('');
  const [fbStorageBucket, setFbStorageBucket] = useState('');
  const [fbSenderId, setFbSenderId] = useState('');
  const [fbAppId, setFbAppId] = useState('');
  const [fbSnippet, setFbSnippet] = useState('');
  const [cloudMsg, setCloudMsg] = useState('');
  const [cloudLoading, setCloudLoading] = useState(false);
  const [rulesCopied, setRulesCopied] = useState(false);
  const [stripeEnabledDraft, setStripeEnabledDraft] = useState<boolean>(Boolean(config.stripeEnabled));
  const [stripeApiUrlDraft, setStripeApiUrlDraft] = useState<string>(config.paymentApiBaseUrl || '');
  const [stripeSaving, setStripeSaving] = useState(false);

  const handleOpenSystemModal = () => {
    setStripeEnabledDraft(Boolean(config.stripeEnabled));
    setStripeApiUrlDraft(config.paymentApiBaseUrl || '');
    setSystemModalVisible(true);
  };

  const handleSaveStripeSettings = async () => {
    setStripeSaving(true);
    try {
      await updateConfig({
        ...config,
        stripeEnabled: stripeEnabledDraft,
        paymentApiBaseUrl: stripeApiUrlDraft.trim().replace(/\/+$/, ''),
      });
      showAdminNotice(
        stripeEnabledDraft
          ? 'Pagamentos Stripe guardados e ATIVADOS para todos os clientes!'
          : 'Configuração Stripe guardada (modo inativo / fallback).'
      );
    } finally {
      setStripeSaving(false);
    }
  };

  // Add Staff Modal State
  const [staffModalVisible, setStaffModalVisible] = useState(false);
  const [newStaffBranch, setNewStaffBranch] = useState<SalonBranch>('barber');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState('Master Barber');
  const [newStaffPhone, setNewStaffPhone] = useState('');

  // Delete Confirmation Modal State (reliable on Web & Mobile)
  const [staffToDelete, setStaffToDelete] = useState<StaffMember | null>(null);

  useEffect(() => {
    loadStoredFirebaseConfig().then(creds => {
      if (creds) {
        setFbApiKey(creds.apiKey || '');
        setFbProjectId(creds.projectId || '');
        setFbAuthDomain(creds.authDomain || '');
        setFbStorageBucket(creds.storageBucket || '');
        setFbSenderId(creds.messagingSenderId || '');
        setFbAppId(creds.appId || '');
      }
    });
  }, []);

  const barberStaff = useMemo(
    () => staff.filter(member => member.branch === 'barber'),
    [staff]
  );

  const beautyStaff = useMemo(
    () => staff.filter(member => member.branch === 'beauty'),
    [staff]
  );

  const handleCopyFirestoreRules = async () => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(PRODUCTION_FIRESTORE_RULES);
      }
      setRulesCopied(true);
      setTimeout(() => setRulesCopied(false), 3500);
      showAdminNotice(
        'Regras de Segurança (firestore.rules) copiadas! Cole-as no Firebase Console em Firestore Database ➔ Regras ➔ Publicar.'
      );
    } catch {
      showAdminNotice('Copie o conteúdo da caixa de texto das Regras de Segurança abaixo.');
    }
  };

  const handleRestoreDefaultCloud = async () => {
    setFbApiKey(DEFAULT_FIREBASE_CONFIG.apiKey);
    setFbProjectId(DEFAULT_FIREBASE_CONFIG.projectId);
    setFbAuthDomain(DEFAULT_FIREBASE_CONFIG.authDomain);
    setFbStorageBucket(DEFAULT_FIREBASE_CONFIG.storageBucket);
    setFbSenderId(DEFAULT_FIREBASE_CONFIG.messagingSenderId);
    setFbAppId(DEFAULT_FIREBASE_CONFIG.appId);
    setCloudLoading(true);
    setCloudMsg('A restaurar configuração oficial de produção (almare-553e8)...');
    try {
      const success = await connectCloudWithCredentials(DEFAULT_FIREBASE_CONFIG);
      if (success) {
        setCloudMsg('Ligado ao projeto oficial de produção (almare-553e8)!');
      }
    } finally {
      setCloudLoading(false);
    }
  };

  const handleParseSnippet = (text: string) => {
    setFbSnippet(text);
    const extract = (pattern: RegExp) => {
      const match = text.match(pattern);
      return match ? match[1] : '';
    };
    const apiKey = extract(/apiKey:\s*["']([^"']+)["']/);
    const projectId = extract(/projectId:\s*["']([^"']+)["']/);
    const authDomain = extract(/authDomain:\s*["']([^"']+)["']/);
    const storageBucket = extract(/storageBucket:\s*["']([^"']+)["']/);
    const messagingSenderId = extract(/messagingSenderId:\s*["']([^"']+)["']/);
    const appId = extract(/appId:\s*["']([^"']+)["']/);

    if (apiKey) setFbApiKey(apiKey);
    if (projectId) setFbProjectId(projectId);
    if (authDomain) setFbAuthDomain(authDomain);
    if (storageBucket) setFbStorageBucket(storageBucket);
    if (messagingSenderId) setFbSenderId(messagingSenderId);
    if (appId) setFbAppId(appId);
  };

  const handleSaveAndConnectCloud = async () => {
    if (!fbProjectId.trim() || !fbApiKey.trim()) {
      showAdminNotice('Por favor preencha pelo menos o Project ID e a API Key.');
      return;
    }
    setCloudLoading(true);
    setCloudMsg('A ligar à base de dados na nuvem...');
    try {
      const success = await connectCloudWithCredentials({
        apiKey: fbApiKey.trim(),
        projectId: fbProjectId.trim(),
        authDomain: fbAuthDomain.trim() || `${fbProjectId.trim()}.firebaseapp.com`,
        storageBucket: fbStorageBucket.trim() || `${fbProjectId.trim()}.appspot.com`,
        messagingSenderId: fbSenderId.trim(),
        appId: fbAppId.trim(),
      });
      if (success) {
        setCloudMsg('Base de dados ligada e sincronizada com sucesso!');
        showAdminNotice(
          'Sucesso! A base de dados na nuvem está ativa. Telemóvel e PC sincronizam agora automaticamente em tempo real!'
        );
      } else {
        setCloudMsg('Não foi possível inicializar. Verifique os dados introduzidos.');
        showAdminNotice(
          'Não foi possível ligar ao Firebase. Confirme se o Project ID e a API Key estão corretos.'
        );
      }
    } catch (e: any) {
      setCloudMsg(`Erro: ${e.message}`);
    } finally {
      setCloudLoading(false);
    }
  };

  const handleForceSync = async () => {
    setCloudLoading(true);
    const res = await syncWithCloudNow();
    setCloudLoading(false);
    if (res.success) {
      showAdminNotice(`Sincronização concluída! ${res.count} registos enviados para a nuvem.`);
    } else {
      showAdminNotice(res.error || 'Não foi possível sincronizar com a nuvem.');
    }
  };

  const handleOpenCreateStaff = (defaultBranch?: SalonBranch) => {
    const branch = defaultBranch || (teamFilter === 'beauty' ? 'beauty' : 'barber');
    setNewStaffBranch(branch);
    setNewStaffName('');
    setNewStaffRole(branch === 'barber' ? 'Master Barber' : 'Especialista Beauty');
    setNewStaffPhone('');
    setStaffModalVisible(true);
  };

  const handleCreateStaff = async () => {
    if (!newStaffName.trim()) {
      showAdminNotice('Introduza o nome do profissional.');
      return;
    }
    await addStaffMember({
      branch: newStaffBranch,
      name: newStaffName.trim(),
      roleTitle: newStaffRole.trim() || (newStaffBranch === 'barber' ? 'Barbeiro' : 'Especialista'),
      avatar:
        newStaffBranch === 'barber'
          ? 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=200'
          : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200',
      phone: newStaffPhone.trim() || '+351 910 000 000',
      rating: 5.0,
      specialties: newStaffBranch === 'barber' ? ['Cortes', 'Barbas'] : ['Atendimento VIP'],
      workingHours: { start: '09:30', end: '19:00', lunchStart: '12:30', lunchEnd: '14:00' },
      workDays: 'Terça a Sábado',
      status: 'active',
    });

    setNewStaffName('');
    setNewStaffPhone('');
    setStaffModalVisible(false);
  };

  const handleConfirmDeleteStaff = async () => {
    if (!staffToDelete) return;
    await deleteStaffMember(staffToDelete.id);
    setStaffToDelete(null);
  };

  const renderStaffCard = (item: StaffMember) => {
    const isBarber = item.branch === 'barber';
    const isInactive = item.status === 'inactive';

    return (
      <View key={item.id} style={styles.itemRow}>
        <View style={{ flex: 1 }}>
          <View style={styles.staffNameRow}>
            <Text style={styles.itemTitle}>{item.name}</Text>
            <View
              style={[
                styles.statusPill,
                isInactive ? styles.statusPillInactive : styles.statusPillActive,
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  isInactive ? styles.statusPillTextInactive : styles.statusPillTextActive,
                ]}
              >
                {isInactive ? 'Inativo' : 'Ativo'}
              </Text>
            </View>
          </View>

          <Text style={styles.itemSub}>
            {item.roleTitle}
            {item.workingHours?.start && item.workingHours?.end
              ? ` • ${item.workingHours.start}–${item.workingHours.end}`
              : ''}
          </Text>

          <View style={styles.staffMetaRow}>
            {item.pin ? (
              <View
                style={[
                  styles.pinBadge,
                  { borderColor: isBarber ? 'rgba(212,175,55,0.4)' : 'rgba(244,114,182,0.4)' },
                ]}
              >
                <Text
                  style={[
                    styles.pinBadgeText,
                    { color: isBarber ? Theme.colors.brandSecondary : '#F472B6' },
                  ]}
                >
                  PIN: {item.pin}
                </Text>
              </View>
            ) : null}
            {item.phone ? <Text style={styles.staffPhoneText}>{item.phone}</Text> : null}
          </View>
        </View>

        <TouchableOpacity
          style={styles.deleteBtn}
          onPress={() => setStaffToDelete(item)}
          activeOpacity={0.75}
        >
          <Text style={styles.deleteBtnText}>Eliminar</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Compact Admin Header with Discreet System/Firebase Button */}
      <View style={styles.header}>
        <View style={{ flex: 1, marginRight: 10 }}>
          <Text style={styles.headerTitle}>PAINEL ADMINISTRADOR</Text>
          <Text style={styles.headerSub}>Receita Global &amp; Equipas Almare</Text>
        </View>

        <TouchableOpacity
          style={[
            styles.systemBtn,
            cloudConnected ? styles.systemBtnConnected : styles.systemBtnLocal,
          ]}
          onPress={handleOpenSystemModal}
          activeOpacity={0.75}
          accessibilityLabel="Sistema e estado Firebase"
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: cloudConnected ? '#10B981' : '#F59E0B' },
            ]}
          />
          <Text style={styles.systemBtnText}>
            {cloudConnected ? 'Nuvem' : 'Local'} ⚙
          </Text>
        </TouchableOpacity>
      </View>

      {/* Clean 2-Tab Navigation: Receita / Financeiro | Colaboradores */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'revenue' && styles.tabBtnActive]}
          onPress={() => setActiveTab('revenue')}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabBtnText, activeTab === 'revenue' && styles.tabBtnTextActive]}>
            Receita / Financeiro
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'staff' && styles.tabBtnActive]}
          onPress={() => setActiveTab('staff')}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabBtnText, activeTab === 'staff' && styles.tabBtnTextActive]}>
            Colaboradores ({staff.length})
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {activeTab === 'revenue' ? (
          <FinancialDashboard initialBranch="all" variant="dark" />
        ) : (
          <View>
            {/* Team Filter & Add Action */}
            <View style={styles.actionHeaderRow}>
              <View style={styles.teamFilterRow}>
                <TouchableOpacity
                  style={[styles.filterPill, teamFilter === 'all' && styles.filterPillActive]}
                  onPress={() => setTeamFilter('all')}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      teamFilter === 'all' && styles.filterPillTextActive,
                    ]}
                  >
                    Todas ({staff.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.filterPill, teamFilter === 'barber' && styles.filterPillActive]}
                  onPress={() => setTeamFilter('barber')}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      teamFilter === 'barber' && styles.filterPillTextActive,
                    ]}
                  >
                    Barber ({barberStaff.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.filterPill, teamFilter === 'beauty' && styles.filterPillActive]}
                  onPress={() => setTeamFilter('beauty')}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      teamFilter === 'beauty' && styles.filterPillTextActive,
                    ]}
                  >
                    Beauty ({beautyStaff.length})
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.addBtn}
                onPress={() => handleOpenCreateStaff()}
                activeOpacity={0.8}
              >
                <Text style={styles.addBtnText}>+ Novo</Text>
              </TouchableOpacity>
            </View>

            {/* Equipa Barber */}
            {(teamFilter === 'all' || teamFilter === 'barber') && (
              <View style={styles.teamSection}>
                <View style={styles.teamSectionHeader}>
                  <Text style={styles.teamSectionTitleBarber}>
                    Equipa Almare Barber ({barberStaff.length})
                  </Text>
                  <TouchableOpacity onPress={() => handleOpenCreateStaff('barber')}>
                    <Text style={styles.teamQuickAddText}>+ Adicionar</Text>
                  </TouchableOpacity>
                </View>

                <GestorProfileCard branch="barber" variant="dark" />

                {barberStaff.length === 0 ? (
                  <View style={styles.emptyTeamBox}>
                    <Text style={styles.emptyTeamText}>
                      Nenhum colaborador registado na equipa Barber.
                    </Text>
                  </View>
                ) : (
                  barberStaff.map(renderStaffCard)
                )}
              </View>
            )}

            {/* Equipa Beauty */}
            {(teamFilter === 'all' || teamFilter === 'beauty') && (
              <View style={styles.teamSection}>
                <View style={styles.teamSectionHeader}>
                  <Text style={styles.teamSectionTitleBeauty}>
                    Equipa Almare Beauty ({beautyStaff.length})
                  </Text>
                  <TouchableOpacity onPress={() => handleOpenCreateStaff('beauty')}>
                    <Text style={[styles.teamQuickAddText, { color: '#F472B6' }]}>
                      + Adicionar
                    </Text>
                  </TouchableOpacity>
                </View>

                <GestorProfileCard branch="beauty" variant="dark" />

                {beautyStaff.length === 0 ? (
                  <View style={styles.emptyTeamBox}>
                    <Text style={styles.emptyTeamText}>
                      Nenhum colaborador registado na equipa Beauty.
                    </Text>
                  </View>
                ) : (
                  beautyStaff.map(renderStaffCard)
                )}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Add Staff Modal */}
      <Modal
        visible={staffModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setStaffModalVisible(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setStaffModalVisible(false)}>
          <Pressable style={styles.modalContent} onPress={e => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Adicionar Novo Colaborador</Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Equipa / Ramo</Text>
              <View style={styles.branchSelectRow}>
                <TouchableOpacity
                  style={[styles.branchTab, newStaffBranch === 'barber' && styles.branchTabActive]}
                  onPress={() => {
                    setNewStaffBranch('barber');
                    if (!newStaffRole || newStaffRole === 'Especialista Beauty') {
                      setNewStaffRole('Master Barber');
                    }
                  }}
                >
                  <Text
                    style={[
                      styles.branchTabText,
                      newStaffBranch === 'barber' && styles.branchTabTextActive,
                    ]}
                  >
                    Almare Barber
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.branchTab, newStaffBranch === 'beauty' && styles.branchTabActive]}
                  onPress={() => {
                    setNewStaffBranch('beauty');
                    if (!newStaffRole || newStaffRole === 'Master Barber') {
                      setNewStaffRole('Especialista Beauty');
                    }
                  }}
                >
                  <Text
                    style={[
                      styles.branchTabText,
                      newStaffBranch === 'beauty' && styles.branchTabTextActive,
                    ]}
                  >
                    Almare Beauty
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Nome Completo *</Text>
              <TextInput
                style={styles.input}
                value={newStaffName}
                onChangeText={setNewStaffName}
                placeholder="Ex: Diogo Martins"
                placeholderTextColor="#71717A"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Título / Cargo</Text>
              <TextInput
                style={styles.input}
                value={newStaffRole}
                onChangeText={setNewStaffRole}
                placeholder="Ex: Senior Barber"
                placeholderTextColor="#71717A"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Telemóvel do Colaborador</Text>
              <TextInput
                style={styles.input}
                value={newStaffPhone}
                onChangeText={setNewStaffPhone}
                placeholder="Ex: +351 913 000 111"
                placeholderTextColor="#71717A"
              />
            </View>

            <TouchableOpacity style={styles.modalSaveBtn} onPress={handleCreateStaff}>
              <Text style={styles.modalSaveBtnText}>Registar Colaborador</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={() => setStaffModalVisible(false)}
            >
              <Text style={styles.modalCancelBtnText}>Cancelar</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Delete Staff Confirmation Modal */}
      <Modal
        visible={Boolean(staffToDelete)}
        transparent
        animationType="fade"
        onRequestClose={() => setStaffToDelete(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setStaffToDelete(null)}>
          <Pressable style={styles.modalContent} onPress={e => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Eliminar Colaborador</Text>
            <Text style={styles.confirmBody}>
              Tem a certeza de que pretende remover{' '}
              <Text style={{ color: '#FFF', fontWeight: '800' }}>{staffToDelete?.name}</Text> da
              equipa {staffToDelete?.branch === 'barber' ? 'Barber' : 'Beauty'}? As marcações
              históricas serão preservadas.
            </Text>

            <TouchableOpacity
              style={[styles.modalSaveBtn, { backgroundColor: '#EF4444' }]}
              onPress={handleConfirmDeleteStaff}
            >
              <Text style={[styles.modalSaveBtnText, { color: '#FFF' }]}>Eliminar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={() => setStaffToDelete(null)}
            >
              <Text style={styles.modalCancelBtnText}>Cancelar</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Discreet System & Firebase Cloud Configuration Modal */}
      <Modal
        visible={systemModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSystemModalVisible(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setSystemModalVisible(false)}>
          <Pressable
            style={[styles.modalContent, { maxHeight: '88%' }]}
            onPress={e => e.stopPropagation()}
          >
            <View style={styles.systemModalHeader}>
              <Text style={styles.modalTitle}>Sistema &amp; Nuvem Firebase</Text>
              <TouchableOpacity
                style={styles.closeSystemBtn}
                onPress={() => setSystemModalVisible(false)}
              >
                <Text style={styles.closeSystemBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Status Banner */}
              <View
                style={[
                  styles.cloudStatusBanner,
                  cloudConnected
                    ? styles.cloudStatusBannerConnected
                    : styles.cloudStatusBannerDisconnected,
                ]}
              >
                <Text style={styles.cloudStatusBannerIcon}>
                  {cloudConnected ? '🟢' : '🟡'}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cloudStatusBannerTitle}>
                    {cloudConnected
                      ? 'Base de Dados na Nuvem Conectada'
                      : 'Modo Local Ativo (Sem Nuvem)'}
                  </Text>
                  <Text style={styles.cloudStatusBannerSub}>
                    {cloudConnected
                      ? `Projeto: ${cloudProjectId || 'Ativo'} • Sincronização em tempo real ativa.`
                      : 'A aplicação está a gravar apenas localmente. Configure o Firebase abaixo.'}
                  </Text>
                </View>
              </View>

              {/* Force Sync */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Sincronização Forçada</Text>
                <Text style={styles.sectionCardDesc}>
                  Envie todos os dados atuais deste dispositivo (marcações, serviços, equipa e
                  horários) para a nuvem.
                </Text>

                <TouchableOpacity
                  style={[styles.saveBtn, { backgroundColor: '#10B981', marginTop: 10 }]}
                  onPress={handleForceSync}
                  disabled={cloudLoading}
                >
                  <Text style={[styles.saveBtnText, { color: '#FFF' }]}>
                    {cloudLoading ? 'A sincronizar...' : '🔄 Forçar Sincronização para a Nuvem'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Stripe Checkout Payments Config (sem chaves secretas na app) */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Pagamentos Online (Stripe Checkout)</Text>
                <Text style={styles.sectionCardDesc}>
                  Ative o pré-pagamento mínimo de 50% (Cartão, Apple Pay, Google Pay e Multibanco).
                  As chaves secretas Stripe vivem exclusivamente no servidor (functions/.env).
                </Text>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 10 }}>
                  <TouchableOpacity
                    style={[
                      styles.branchTab,
                      stripeEnabledDraft && { backgroundColor: '#10B981', borderColor: '#10B981' },
                    ]}
                    onPress={() => setStripeEnabledDraft(true)}
                  >
                    <Text
                      style={[
                        styles.branchTabText,
                        stripeEnabledDraft && { color: '#0D0D11', fontWeight: '900' },
                      ]}
                    >
                      ✅ Ativo
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.branchTab,
                      !stripeEnabledDraft && { backgroundColor: '#3F3F46', borderColor: '#71717A' },
                    ]}
                    onPress={() => setStripeEnabledDraft(false)}
                  >
                    <Text
                      style={[
                        styles.branchTabText,
                        !stripeEnabledDraft && { color: '#FFFFFF', fontWeight: '900' },
                      ]}
                    >
                      ⏸ Desativado (Fallback)
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>URL do Servidor Stripe (paymentApiBaseUrl)</Text>
                  <TextInput
                    style={styles.input}
                    value={stripeApiUrlDraft}
                    onChangeText={setStripeApiUrlDraft}
                    placeholder="https://europe-west1-almare-553e8.cloudfunctions.net/stripeApi"
                    placeholderTextColor="#71717A"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>

                <TouchableOpacity
                  style={[styles.saveBtn, { backgroundColor: '#635BFF' }]}
                  onPress={handleSaveStripeSettings}
                  disabled={stripeSaving}
                >
                  <Text style={[styles.saveBtnText, { color: '#FFF' }]}>
                    {stripeSaving ? 'A guardar...' : '💳 Guardar Configuração Stripe'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Cloud Credentials Form */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Configuração Firebase</Text>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Colar Snippet (Preenchimento Automático)</Text>
                  <TextInput
                    style={[styles.input, { minHeight: 64, textAlignVertical: 'top' }]}
                    multiline
                    value={fbSnippet}
                    onChangeText={handleParseSnippet}
                    placeholder="Cole aqui o firebaseConfig = { ... }"
                    placeholderTextColor="#71717A"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Project ID *</Text>
                  <TextInput
                    style={styles.input}
                    value={fbProjectId}
                    onChangeText={setFbProjectId}
                    placeholder="Ex: almare-553e8"
                    placeholderTextColor="#71717A"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>API Key *</Text>
                  <TextInput
                    style={styles.input}
                    value={fbApiKey}
                    onChangeText={setFbApiKey}
                    placeholder="Ex: AIzaSyB..."
                    placeholderTextColor="#71717A"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Auth Domain</Text>
                  <TextInput
                    style={styles.input}
                    value={fbAuthDomain}
                    onChangeText={setFbAuthDomain}
                    placeholder="Ex: almare-553e8.firebaseapp.com"
                    placeholderTextColor="#71717A"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Storage Bucket</Text>
                  <TextInput
                    style={styles.input}
                    value={fbStorageBucket}
                    onChangeText={setFbStorageBucket}
                    placeholder="Ex: almare-553e8.appspot.com"
                    placeholderTextColor="#71717A"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Messaging Sender ID</Text>
                  <TextInput
                    style={styles.input}
                    value={fbSenderId}
                    onChangeText={setFbSenderId}
                    placeholder="Ex: 1234567890"
                    placeholderTextColor="#71717A"
                    keyboardType="number-pad"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>App ID</Text>
                  <TextInput
                    style={styles.input}
                    value={fbAppId}
                    onChangeText={setFbAppId}
                    placeholder="Ex: 1:1234567890:web:abcdef"
                    placeholderTextColor="#71717A"
                  />
                </View>

                {cloudMsg ? (
                  <Text
                    style={[
                      styles.feedbackText,
                      { color: cloudConnected ? '#10B981' : '#F59E0B' },
                    ]}
                  >
                    {cloudMsg}
                  </Text>
                ) : null}

                <TouchableOpacity
                  style={[styles.saveBtn, { marginTop: 10 }]}
                  onPress={handleSaveAndConnectCloud}
                  disabled={cloudLoading}
                >
                  <Text style={styles.saveBtnText}>
                    {cloudLoading ? 'A ligar...' : '💾 Ligar à Nuvem e Sincronizar'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.saveBtn,
                    {
                      marginTop: 8,
                      backgroundColor: '#27272A',
                      borderWidth: 1,
                      borderColor: '#D4AF37',
                    },
                  ]}
                  onPress={handleRestoreDefaultCloud}
                  disabled={cloudLoading}
                >
                  <Text style={[styles.saveBtnText, { color: '#D4AF37' }]}>
                    ⚡ Restaurar Produção (almare-553e8)
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Firestore Production Rules */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: '#141923', borderColor: '#10B981', borderWidth: 1 },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: '#10B981' }]}>
                  🔒 Regras Firestore (firestore.rules)
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      minHeight: 120,
                      maxHeight: 180,
                      textAlignVertical: 'top',
                      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                      fontSize: 10.5,
                      color: '#A7F3D0',
                      backgroundColor: '#090D16',
                    },
                  ]}
                  multiline
                  editable={false}
                  value={PRODUCTION_FIRESTORE_RULES}
                />
                <TouchableOpacity
                  style={[styles.saveBtn, { backgroundColor: '#10B981', marginTop: 10 }]}
                  onPress={handleCopyFirestoreRules}
                >
                  <Text style={[styles.saveBtnText, { color: '#FFF' }]}>
                    {rulesCopied ? '✅ Regras Copiadas!' : '📋 Copiar Regras (firestore.rules)'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0D0D11',
  },
  header: {
    backgroundColor: '#18181C',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    color: Theme.colors.brandSecondary,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 1,
  },
  headerSub: {
    color: '#9CA3AF',
    fontSize: 11,
    marginTop: 2,
  },
  systemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    gap: 6,
  },
  systemBtnConnected: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.45)',
  },
  systemBtnLocal: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  systemBtnText: {
    color: '#E5E7EB',
    fontSize: 11,
    fontWeight: '800',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#18181C',
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 13,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: {
    borderBottomColor: Theme.colors.brandSecondary,
    backgroundColor: 'rgba(212, 175, 55, 0.06)',
  },
  tabBtnText: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '700',
  },
  tabBtnTextActive: {
    color: Theme.colors.brandSecondary,
    fontWeight: '900',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  actionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    gap: 8,
  },
  teamFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#1E1E24',
    borderWidth: 1,
    borderColor: '#2E2E38',
  },
  filterPillActive: {
    backgroundColor: Theme.colors.brandSecondary,
    borderColor: Theme.colors.brandSecondary,
  },
  filterPillText: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '700',
  },
  filterPillTextActive: {
    color: '#111827',
    fontWeight: '900',
  },
  addBtn: {
    backgroundColor: Theme.colors.brandSecondary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  addBtnText: {
    color: '#111827',
    fontSize: 12,
    fontWeight: '900',
  },
  teamSection: {
    marginBottom: 20,
  },
  teamSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  teamSectionTitleBarber: {
    color: Theme.colors.brandSecondary,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  teamSectionTitleBeauty: {
    color: '#F472B6',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  teamQuickAddText: {
    color: Theme.colors.brandSecondary,
    fontSize: 12,
    fontWeight: '800',
  },
  emptyTeamBox: {
    backgroundColor: '#18181C',
    borderRadius: 10,
    padding: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    alignItems: 'center',
  },
  emptyTeamText: {
    color: '#71717A',
    fontSize: 12,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#18181C',
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  staffNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  itemTitle: {
    color: '#F3F4F6',
    fontSize: 14,
    fontWeight: '800',
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusPillActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
  },
  statusPillInactive: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  statusPillTextActive: {
    color: '#10B981',
  },
  statusPillTextInactive: {
    color: '#EF4444',
  },
  itemSub: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 3,
  },
  staffMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    flexWrap: 'wrap',
  },
  pinBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    backgroundColor: '#121216',
  },
  pinBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  staffPhoneText: {
    color: '#71717A',
    fontSize: 11,
  },
  deleteBtn: {
    backgroundColor: 'rgba(239,68,68,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.3)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
    marginLeft: 10,
  },
  deleteBtnText: {
    color: '#EF4444',
    fontSize: 11,
    fontWeight: '800',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    padding: 18,
  },
  modalContent: {
    backgroundColor: '#18181C',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: Theme.colors.brandSecondary,
  },
  systemModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  closeSystemBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#27272A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeSystemBtnText: {
    color: '#D4D4D8',
    fontSize: 12,
    fontWeight: '800',
  },
  modalTitle: {
    color: Theme.colors.brandSecondary,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 10,
  },
  confirmBody: {
    color: '#D1D5DB',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 16,
  },
  sectionCard: {
    backgroundColor: '#131317',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  sectionTitle: {
    color: Theme.colors.brandSecondary,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 8,
  },
  sectionCardDesc: {
    color: '#9CA3AF',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 6,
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
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#FFF',
    fontSize: 13,
  },
  branchSelectRow: {
    flexDirection: 'row',
    gap: 8,
  },
  branchTab: {
    flex: 1,
    paddingVertical: 9,
    backgroundColor: '#27272A',
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#3F3F46',
  },
  branchTabActive: {
    backgroundColor: Theme.colors.brandSecondary,
    borderColor: Theme.colors.brandSecondary,
  },
  branchTabText: {
    color: '#D1D5DB',
    fontSize: 12,
    fontWeight: '800',
  },
  branchTabTextActive: {
    color: '#111827',
  },
  saveBtn: {
    backgroundColor: Theme.colors.brandSecondary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#111827',
    fontSize: 13,
    fontWeight: '900',
  },
  modalSaveBtn: {
    backgroundColor: Theme.colors.brandSecondary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 6,
  },
  modalSaveBtnText: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '900',
  },
  modalCancelBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  modalCancelBtnText: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '700',
  },
  cloudStatusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
    gap: 10,
    borderWidth: 1,
  },
  cloudStatusBannerConnected: {
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderColor: 'rgba(16,185,129,0.45)',
  },
  cloudStatusBannerDisconnected: {
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderColor: 'rgba(245,158,11,0.45)',
  },
  cloudStatusBannerIcon: {
    fontSize: 18,
  },
  cloudStatusBannerTitle: {
    color: '#F3F4F6',
    fontSize: 13,
    fontWeight: '800',
  },
  cloudStatusBannerSub: {
    color: '#9CA3AF',
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
    marginBottom: 4,
  },
});
