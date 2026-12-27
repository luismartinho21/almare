import React, { useState, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  Linking,
  Modal,
  Pressable,
  Alert,
  Image,
  Platform,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { Appointment, Service, StaffMember, ServiceExperienceConfig, ServiceScheduleConfig, ServiceZoneConfig } from '../types';
import { Theme } from '../constants/theme';
import {
  getGestorNotifyClientWhatsAppUrl,
  getGestorExperiencePaymentWhatsAppUrl,
  getGestorNewBookingWhatsAppUrl,
} from '../utils/reminderHelper';
import { FinancialDashboard } from '../components/FinancialDashboard';
import { ClientsDirectory } from '../components/ClientsDirectory';
import { GestorBottomTabBar, GestorTabKey, getGestorTabMeta } from '../components/GestorBottomTabBar';
import { GestorNewBookingBanner } from '../components/GestorNewBookingBanner';
import { GestorProfileCard } from '../components/GestorProfileCard';
import { compressImageFile } from '../utils/imageHelper';
import {
  ExperienceConfigSection,
  ExperiencePaymentConfigBanner,
} from '../components/ExperienceConfigSection';
import { ExperienceEditorModal } from '../components/ExperienceEditorModal';
import { ServiceScheduleEditor } from '../components/ServiceScheduleEditor';
import { ZoneConfigSection } from '../components/ZoneConfigSection';
import { CancelRefundModal } from '../components/CancelRefundModal';
import { GestorRescheduleModal } from '../components/GestorRescheduleModal';
import { GestorAgendaCalendar } from '../components/GestorAgendaCalendar';
import { GestorAppointmentDetailModal } from '../components/GestorAppointmentDetailModal';
import { getStripePaymentBadgeInfo } from '../services/stripeService';
import { getTodayDateString, getOffsetDateString, getStaffShiftType } from '../utils/scheduleHelper';

const DEFAULT_BEAUTY_AVATAR = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200';
const BEAUTY_AVATAR_PRESETS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=200',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=200',
  'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=200',
  'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=200',
];

export const GestorBeautyView: React.FC = () => {
  const {
    appointments,
    updateAppointmentStatus,
    updateAppointmentPaymentStatus,
    updateAppointmentStripeFields,
    config,
    staff,
    generateStaffPin,
    addStaffMember,
    updateStaffMember,
    deleteStaffMember,
    services,
    addService,
    updateService,
    deleteService,
    renameCategory,
    deleteCategory,
    cloudConnected,
    pendingGestorBookings,
    dismissGestorBookingAlert,
    markAllGestorBookingsSeen,
  } = useApp();

  const [activeTab, setActiveTab] = useState<GestorTabKey>('agenda');
  const [agendaDisplayMode, setAgendaDisplayMode] = useState<'calendar' | 'list'>('calendar');
  const [highlightedAppointmentId, setHighlightedAppointmentId] = useState<string | null>(null);
  const [cancelTargetApp, setCancelTargetApp] = useState<Appointment | null>(null);
  const [rescheduleTargetApp, setRescheduleTargetApp] = useState<Appointment | null>(null);
  const [detailTargetApp, setDetailTargetApp] = useState<Appointment | null>(null);
  const [detailInitialEdit, setDetailInitialEdit] = useState<boolean>(false);
  const [detailInitialRemove, setDetailInitialRemove] = useState<boolean>(false);
  const mainScrollRef = useRef<ScrollView>(null);
  const [dateFilter, setDateFilter] = useState<'today' | 'custom' | 'past' | 'future' | 'all'>('today');
  const [customDate, setCustomDate] = useState<string>(getTodayDateString());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStaffFilter, setSelectedStaffFilter] = useState<string>('ALL');

  // Services management states
  const [catFilter, setCatFilter] = useState<string>('TODOS');
  const [serviceModalVisible, setServiceModalVisible] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [newServCat, setNewServCat] = useState('Manicure / Pedicure');
  const [newServName, setNewServName] = useState('');
  const [newServDesc, setNewServDesc] = useState('');
  const [newServLongDesc, setNewServLongDesc] = useState('');
  const [newServPrice, setNewServPrice] = useState('25');
  const [newServDur, setNewServDur] = useState('45');
  const [hasExtras, setHasExtras] = useState(false);
  const [selectedExtraIds, setSelectedExtraIds] = useState<string[]>([]);
  const [isExperience, setIsExperience] = useState<boolean>(false);
  const [expConfigDraft, setExpConfigDraft] = useState<ServiceExperienceConfig | undefined>(undefined);
  const [zoneConfigDraft, setZoneConfigDraft] = useState<ServiceZoneConfig | undefined>(undefined);
  const [scheduleConfigDraft, setScheduleConfigDraft] = useState<ServiceScheduleConfig | undefined>(undefined);
  const [defaultStaffIdDraft, setDefaultStaffIdDraft] = useState<string | undefined>(undefined);
  const [allowedStaffIdsDraft, setAllowedStaffIdsDraft] = useState<string[] | undefined>(undefined);
  const [blocksOppositeBranchDraft, setBlocksOppositeBranchDraft] = useState<boolean>(false);
  const [requiresAllBranchStaffDraft, setRequiresAllBranchStaffDraft] = useState<boolean>(false);
  const [additionalBlockedStaffIdsDraft, setAdditionalBlockedStaffIdsDraft] = useState<string[] | undefined>(undefined);
  const [blockedServiceIdsDraft, setBlockedServiceIdsDraft] = useState<string[] | undefined>(undefined);
  const [sharedResourceDraft, setSharedResourceDraft] = useState<string | undefined>(undefined);
  const [expEditorVisible, setExpEditorVisible] = useState<boolean>(false);
  const [expPersonalized, setExpPersonalized] = useState<boolean>(false);
  const [showInlineNewExtra, setShowInlineNewExtra] = useState(false);
  const [inlineExtraName, setInlineExtraName] = useState('');
  const [inlineExtraDesc, setInlineExtraDesc] = useState('');
  const [inlineExtraLongDesc, setInlineExtraLongDesc] = useState('');
  const [inlineExtraPrice, setInlineExtraPrice] = useState('6');
  const [inlineExtraDur, setInlineExtraDur] = useState('10');
  const [inlineExtraCat, setInlineExtraCat] = useState('Extras');

  // Filter / Category customization states
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [manageFiltersModalVisible, setManageFiltersModalVisible] = useState(false);
  const [newFilterInput, setNewFilterInput] = useState('');
  const [editingFilterOldName, setEditingFilterOldName] = useState<string | null>(null);
  const [editingFilterNewName, setEditingFilterNewName] = useState('');

  // Staff management & availability states
  const [staffModalVisible, setStaffModalVisible] = useState(false);
  const [editingStaffMember, setEditingStaffMember] = useState<StaffMember | null>(null);
  const [staffPin, setStaffPin] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('Especialista Head-Spa');
  const [staffSpecialties, setStaffSpecialties] = useState<string[]>([]);
  const [customSpecialtyInput, setCustomSpecialtyInput] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffAvatar, setStaffAvatar] = useState(DEFAULT_BEAUTY_AVATAR);
  const [staffStatus, setStaffStatus] = useState<'active' | 'inactive'>('active');
  const [staffAbsenceNote, setStaffAbsenceNote] = useState('');
  const [staffUnavailableDates, setStaffUnavailableDates] = useState<string[]>([]);
  const [absenceStartDate, setAbsenceStartDate] = useState(getTodayDateString());
  const [absenceEndDate, setAbsenceEndDate] = useState(getTodayDateString());

  // Universal In-App Confirmation Modal state (prevents Alert.alert failures on Web)
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [confirmData, setConfirmData] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void> | void;
  }>({
    title: '',
    message: '',
    confirmLabel: 'Eliminar',
    onConfirm: () => {},
  });

  // Staff working hours & schedule (padrão: 09:30-12:30 e 14:00-19:00)
  const [staffStart, setStaffStart] = useState('09:30');
  const [staffEnd, setStaffEnd] = useState('19:00');
  const [staffLunchStart, setStaffLunchStart] = useState('12:30');
  const [staffLunchEnd, setStaffLunchEnd] = useState('14:00');
  const [staffWorkDays, setStaffWorkDays] = useState('Terça a Sábado');
  const [staffFeedbackMsg, setStaffFeedbackMsg] = useState('');

  const handlePickAvatarFile = () => {
    if (typeof document !== 'undefined') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = async (e: any) => {
        const file = e.target?.files?.[0];
        if (file) {
          try {
            // Compress and resize to 240x240 thumbnail (~15-25KB) to prevent storage quota issues
            const compressed = await compressImageFile(file, 240, 240, 0.82);
            if (compressed) {
              setStaffAvatar(compressed);
            }
          } catch (err) {
            console.error('Error compressing avatar image:', err);
            Alert.alert('Erro', 'Não foi possível carregar a imagem selecionada.');
          }
        }
      };
      input.click();
    } else {
      Alert.alert('Upload de Imagem', 'Por favor cole o URL da foto no campo de texto.');
    }
  };

  const todayStr = getTodayDateString();

  const beautyStaff = useMemo(() => staff.filter(s => s.branch === 'beauty'), [staff]);

  const activeStaffMember = useMemo(
    () => beautyStaff.find(s => s.id === selectedStaffFilter),
    [beautyStaff, selectedStaffFilter]
  );

  // Beauty services and extras
  const beautyServices = useMemo(() => {
    return services.filter(s => s.branch === 'beauty');
  }, [services]);

  const beautyExtras = useMemo(() => {
    return beautyServices.filter(s => s.category.toLowerCase() === 'extras');
  }, [beautyServices]);

  const filteredBeautyServices = useMemo(() => {
    if (catFilter === 'TODOS') return beautyServices;
    return beautyServices.filter(s => s.category === catFilter);
  }, [beautyServices, catFilter]);

  const beautyCategories = useMemo(() => {
    const defaultCats = ['Manicure / Pedicure', 'Head-Spa', 'Tratamentos', 'Signature', 'Experiências', 'Extras'];
    const dynamicCats = Array.from(new Set(beautyServices.map(s => s.category).filter(Boolean)));
    // Categorias predefinidas so aparecem se tiverem servicos (assim podem ser eliminadas); 'Extras' mantem-se sempre
    const visibleDefaults = defaultCats.filter(c => c === 'Extras' || dynamicCats.some(d => d.toLowerCase() === c.toLowerCase()));
    const merged = Array.from(new Set([...visibleDefaults, ...dynamicCats, ...customCategories]));
    return ['TODOS', ...merged];
  }, [beautyServices, customCategories]);

  const getCategoryCount = (cat: string) => {
    if (cat === 'TODOS') return beautyServices.length;
    return beautyServices.filter(s => s.category.toLowerCase() === cat.toLowerCase()).length;
  };

  const handleAddNewFilter = () => {
    const name = newFilterInput.trim();
    if (!name) {
      Alert.alert('Atenção', 'Introduza o nome do filtro.');
      return;
    }
    if (beautyCategories.map(c => c.toLowerCase()).includes(name.toLowerCase())) {
      Alert.alert('Atenção', 'Este filtro já existe.');
      return;
    }
    setCustomCategories(prev => [...prev, name]);
    setNewServCat(name);
    setNewFilterInput('');
    Alert.alert('Sucesso', `Filtro "${name}" criado com sucesso! Já o pode associar aos seus serviços e extras.`);
  };

  const handleSaveRenameFilter = async (oldName: string) => {
    const newName = editingFilterNewName.trim();
    if (!newName) {
      Alert.alert('Atenção', 'O nome do filtro não pode estar vazio.');
      return;
    }
    if (newName.toLowerCase() === oldName.toLowerCase()) {
      setEditingFilterOldName(null);
      return;
    }
    await renameCategory('beauty', oldName, newName);
    setCustomCategories(prev => prev.map(c => (c.toLowerCase() === oldName.toLowerCase() ? newName : c)));
    if (catFilter.toLowerCase() === oldName.toLowerCase()) {
      setCatFilter(newName);
    }
    if (newServCat.toLowerCase() === oldName.toLowerCase()) {
      setNewServCat(newName);
    }
    setEditingFilterOldName(null);
    setEditingFilterNewName('');
    Alert.alert('Sucesso', `Filtro renomeado para "${newName}" com todos os serviços e extras associados atualizados!`);
  };

  const handleDeleteFilter = (filterName: string) => {
    const count = getCategoryCount(filterName);
    setConfirmData({
      title: 'Eliminar Filtro',
      message: count > 0
        ? `O filtro "${filterName}" tem ${count} serviço(s) associado(s). Ao eliminar, estes serviços passarão para a categoria "Manicure / Pedicure". Deseja continuar?`
        : `Tem a certeza de que deseja eliminar o filtro "${filterName}"?`,
      confirmLabel: 'Eliminar Filtro',
      onConfirm: async () => {
        if (count > 0) {
          await deleteCategory('beauty', filterName, 'Manicure / Pedicure');
        }
        setCustomCategories(prev => prev.filter(c => c.toLowerCase() !== filterName.toLowerCase()));
        if (catFilter.toLowerCase() === filterName.toLowerCase()) {
          setCatFilter('TODOS');
        }
        if (newServCat.toLowerCase() === filterName.toLowerCase()) {
          setNewServCat('Manicure / Pedicure');
        }
      },
    });
    setConfirmModalVisible(true);
  };

  const handleToggleExtraId = (extraId: string) => {
    setSelectedExtraIds(prev =>
      prev.includes(extraId) ? prev.filter(id => id !== extraId) : [...prev, extraId]
    );
  };

  const handleOpenCreateService = () => {
    setEditingService(null);
    setNewServCat('Manicure / Pedicure');
    setNewServName('');
    setNewServDesc('');
    setNewServLongDesc('');
    setNewServPrice('25');
    setNewServDur('45');
    setHasExtras(false);
    setSelectedExtraIds([]);
    setIsExperience(false);
    setExpConfigDraft(undefined);
    setZoneConfigDraft(undefined);
    setScheduleConfigDraft(undefined);
    setDefaultStaffIdDraft(undefined);
    setAllowedStaffIdsDraft(undefined);
    setBlocksOppositeBranchDraft(false);
    setRequiresAllBranchStaffDraft(false);
    setAdditionalBlockedStaffIdsDraft(undefined);
    setBlockedServiceIdsDraft(undefined);
    setSharedResourceDraft(undefined);
    setExpPersonalized(false);
    setShowInlineNewExtra(false);
    setInlineExtraDesc('');
    setInlineExtraLongDesc('');
    setServiceModalVisible(true);
  };

  const handleOpenEditService = (service: Service) => {
    setEditingService(service);
    setNewServCat(service.category);
    setNewServName(service.name);
    setNewServDesc(service.description || '');
    setNewServLongDesc(service.longDescription || '');
    setNewServPrice(String(service.price));
    setNewServDur(String(service.durationMinutes));
    setHasExtras(!!(service.compatibleExtraIds && service.compatibleExtraIds.length > 0));
    setSelectedExtraIds(service.compatibleExtraIds || []);
    setIsExperience(!!service.experienceConfig?.enabled);
    setExpConfigDraft(
      service.experienceConfig
        ? JSON.parse(JSON.stringify(service.experienceConfig))
        : undefined
    );
    setZoneConfigDraft(
      service.zoneConfig
        ? JSON.parse(JSON.stringify(service.zoneConfig))
        : undefined
    );
    setScheduleConfigDraft(
      service.scheduleConfig
        ? JSON.parse(JSON.stringify(service.scheduleConfig))
        : undefined
    );
    setDefaultStaffIdDraft(service.defaultStaffId || undefined);
    setAllowedStaffIdsDraft(service.allowedStaffIds ? [...service.allowedStaffIds] : undefined);
    setBlocksOppositeBranchDraft(Boolean(service.blocksOppositeBranch));
    setRequiresAllBranchStaffDraft(Boolean(service.requiresAllBranchStaff));
    setAdditionalBlockedStaffIdsDraft(
      service.additionalBlockedStaffIds ? [...service.additionalBlockedStaffIds] : undefined
    );
    setBlockedServiceIdsDraft(
      service.blockedServiceIds ? [...service.blockedServiceIds] : undefined
    );
    setSharedResourceDraft(service.sharedResource || undefined);
    setExpPersonalized(!!service.experienceConfig?.enabled);
    setShowInlineNewExtra(false);
    setInlineExtraDesc('');
    setInlineExtraLongDesc('');
    setServiceModalVisible(true);
  };

  const handleCreateInlineExtra = async () => {
    if (!inlineExtraName.trim()) {
      Alert.alert('Atenção', 'Introduza o nome do extra.');
      return;
    }
    const created = await addService({
      branch: 'beauty',
      category: inlineExtraCat.trim() || 'Extras',
      name: inlineExtraName.trim(),
      description: inlineExtraDesc.trim(),
      longDescription: inlineExtraLongDesc.trim(),
      price: parseFloat(inlineExtraPrice.replace(',', '.')) || 5,
      durationMinutes: parseInt(inlineExtraDur, 10) || 10,
      iconName: '',
    });
    setSelectedExtraIds(prev => [...prev, created.id]);
    setInlineExtraName('');
    setInlineExtraDesc('');
    setInlineExtraLongDesc('');
    setShowInlineNewExtra(false);
  };

  const handleSaveService = async () => {
    if (!newServName.trim()) {
      Alert.alert('Atenção', 'Introduza o nome do serviço.');
      return;
    }

    if (isExperience && (!expPersonalized || !expConfigDraft || expConfigDraft.restaurants.length === 0)) {
      Alert.alert(
        'Personalizar Experiência',
        'Para guardar um serviço com Experiência Exclusiva, personalize primeiro os restaurantes parceiros e os respetivos valores de menu.'
      );
      setExpEditorVisible(true);
      return;
    }

    const priceNum = parseFloat(newServPrice.replace(',', '.')) || 0;
    const durNum = parseInt(newServDur, 10) || 45;

    const experienceConfig = isExperience ? expConfigDraft : undefined;
    const zoneConfig = zoneConfigDraft?.enabled && zoneConfigDraft.zones.length > 0 ? zoneConfigDraft : undefined;
    const scheduleConfig = scheduleConfigDraft?.enabled ? scheduleConfigDraft : undefined;

    if (editingService) {
      await updateService({
        ...editingService,
        name: newServName.trim(),
        category: newServCat.trim() || 'Manicure / Pedicure',
        description: newServDesc.trim(),
        longDescription: newServLongDesc.trim(),
        price: priceNum,
        durationMinutes: durNum,
        compatibleExtraIds: hasExtras ? selectedExtraIds : [],
        experienceConfig,
        zoneConfig,
        scheduleConfig,
        defaultStaffId: defaultStaffIdDraft || undefined,
        allowedStaffIds: allowedStaffIdsDraft && allowedStaffIdsDraft.length > 0 ? allowedStaffIdsDraft : undefined,
        blocksOppositeBranch: blocksOppositeBranchDraft || undefined,
        requiresAllBranchStaff: requiresAllBranchStaffDraft || undefined,
        additionalBlockedStaffIds:
          additionalBlockedStaffIdsDraft && additionalBlockedStaffIdsDraft.length > 0
            ? additionalBlockedStaffIdsDraft
            : undefined,
        blockedServiceIds:
          blockedServiceIdsDraft && blockedServiceIdsDraft.length > 0
            ? blockedServiceIdsDraft
            : undefined,
        sharedResource: sharedResourceDraft || undefined,
      });
    } else {
      await addService({
        branch: 'beauty',
        category: newServCat.trim() || 'Manicure / Pedicure',
        name: newServName.trim(),
        description: newServDesc.trim(),
        longDescription: newServLongDesc.trim(),
        price: priceNum,
        durationMinutes: durNum,
        iconName: '',
        compatibleExtraIds: hasExtras ? selectedExtraIds : [],
        experienceConfig,
        zoneConfig,
        scheduleConfig,
        defaultStaffId: defaultStaffIdDraft || undefined,
        allowedStaffIds: allowedStaffIdsDraft && allowedStaffIdsDraft.length > 0 ? allowedStaffIdsDraft : undefined,
        blocksOppositeBranch: blocksOppositeBranchDraft || undefined,
        requiresAllBranchStaff: requiresAllBranchStaffDraft || undefined,
        additionalBlockedStaffIds:
          additionalBlockedStaffIdsDraft && additionalBlockedStaffIdsDraft.length > 0
            ? additionalBlockedStaffIdsDraft
            : undefined,
        blockedServiceIds:
          blockedServiceIdsDraft && blockedServiceIdsDraft.length > 0
            ? blockedServiceIdsDraft
            : undefined,
        sharedResource: sharedResourceDraft || undefined,
      });
    }

    setServiceModalVisible(false);
    setEditingService(null);
  };

  const handleDeleteService = (service: Service) => {
    const isExtra = service.category.toLowerCase() === 'extras';
    setConfirmData({
      title: isExtra ? 'Eliminar Extra' : 'Eliminar Serviço',
      message: `Tem a certeza de que deseja eliminar "${service.name}"? Esta ação removerá o item do catálogo.`,
      confirmLabel: isExtra ? 'Eliminar Extra' : 'Eliminar Serviço',
      onConfirm: async () => {
        await deleteService(service.id);
      },
    });
    setConfirmModalVisible(true);
  };

  const handleOpenCreateStaff = () => {
    const today = getTodayDateString();
    const nextPin = generateStaffPin('beauty');
    setEditingStaffMember(null);
    setStaffPin(nextPin);
    setStaffName('');
    setStaffRole('Especialista Head-Spa');
    setStaffSpecialties(['Head-Spa', 'Manicure / Pedicure']);
    setCustomSpecialtyInput('');
    setStaffPhone('');
    setStaffAvatar(DEFAULT_BEAUTY_AVATAR);
    setStaffStatus('active');
    setStaffAbsenceNote('');
    setStaffUnavailableDates([]);
    setAbsenceStartDate(today);
    setAbsenceEndDate(today);
    setStaffStart('09:30');
    setStaffEnd('19:00');
    setStaffLunchStart('12:30');
    setStaffLunchEnd('14:00');
    setStaffWorkDays('Terça a Sábado');
    setStaffFeedbackMsg('');
    setStaffModalVisible(true);
  };

  const handleOpenEditStaff = (member: StaffMember) => {
    const today = getTodayDateString();
    setEditingStaffMember(member);
    setStaffPin(member.pin || generateStaffPin('beauty'));
    setStaffName(member.name);
    setStaffRole(member.roleTitle);
    setStaffSpecialties(Array.isArray(member.specialties) ? [...member.specialties] : []);
    setCustomSpecialtyInput('');
    setStaffPhone(member.phone || '');
    setStaffAvatar(member.avatar || DEFAULT_BEAUTY_AVATAR);
    setStaffStatus(member.status === 'inactive' ? 'inactive' : 'active');
    setStaffAbsenceNote(member.absenceNote || '');

    const unDates = member.unavailableDates ? [...member.unavailableDates].sort() : [];
    setStaffUnavailableDates(unDates);
    if (unDates.length > 0) {
      setAbsenceStartDate(unDates[0]);
      setAbsenceEndDate(unDates[unDates.length - 1]);
    } else {
      setAbsenceStartDate(today);
      setAbsenceEndDate(today);
    }

    setStaffStart(member.workingHours?.start || '09:30');
    setStaffEnd(member.workingHours?.end || '19:00');
    setStaffLunchStart(member.workingHours?.lunchStart || '12:30');
    setStaffLunchEnd(member.workingHours?.lunchEnd || '14:00');
    setStaffWorkDays(member.workDays || 'Terça a Sábado');
    setStaffFeedbackMsg('');
    setStaffModalVisible(true);
  };

  const handleApplyWorkingHoursPreset = (preset: 'standard' | 'morning' | 'afternoon') => {
    if (preset === 'standard') {
      setStaffStart('09:30');
      setStaffEnd('19:00');
      setStaffLunchStart('12:30');
      setStaffLunchEnd('14:00');
      setStaffWorkDays('Terça a Sábado');
    } else if (preset === 'morning') {
      setStaffStart('09:30');
      setStaffEnd('12:30');
      setStaffLunchStart('12:30');
      setStaffLunchEnd('12:30');
      setStaffWorkDays('Terça a Sábado');
    } else if (preset === 'afternoon') {
      setStaffStart('14:00');
      setStaffEnd('19:00');
      setStaffLunchStart('14:00');
      setStaffLunchEnd('14:00');
      setStaffWorkDays('Terça a Sábado');
    }
  };

  const handleApplyDateRangeAbsence = () => {
    const start = absenceStartDate.trim();
    const end = absenceEndDate.trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
      Alert.alert('Formato Inválido', 'Por favor use o formato AAAA-MM-DD (ex: 2026-10-23).');
      return;
    }

    if (start > end) {
      Alert.alert('Datas Inválidas', 'A data de início deve ser anterior ou igual à data de fim.');
      return;
    }

    const dates: string[] = [];
    let curStr = start;
    while (curStr <= end) {
      dates.push(curStr);
      curStr = getOffsetDateString(1, curStr);
    }

    setStaffUnavailableDates(dates);
  };

  const handleRemoveUnavailableDate = (date: string) => {
    setStaffUnavailableDates(prev => prev.filter(d => d !== date));
  };

  const handleClearAllAbsences = () => {
    setStaffUnavailableDates([]);
    setStaffStatus('active');
    setStaffAbsenceNote('');
  };

  const handleSaveStaff = async () => {
    if (!staffName.trim()) {
      Alert.alert('Atenção', 'Introduza o nome da profissional.');
      return;
    }

    if (editingStaffMember) {
      const cloudOk = await updateStaffMember({
        ...editingStaffMember,
        pin: staffPin.trim() || editingStaffMember.pin,
        name: staffName.trim(),
        roleTitle: staffRole.trim() || 'Especialista Beauty',
        specialties: staffSpecialties.length > 0 ? staffSpecialties : ['Head-Spa', 'Manicure / Pedicure'],
        avatar: staffAvatar || DEFAULT_BEAUTY_AVATAR,
        phone: '',
        status: staffStatus,
        absenceNote: staffAbsenceNote.trim(),
        unavailableDates: staffUnavailableDates,
        workDays: staffWorkDays.trim() || 'Terça a Sábado',
        workingHours: {
          start: staffStart.trim() || '09:30',
          end: staffEnd.trim() || '19:00',
          lunchStart: staffLunchStart.trim() || '12:30',
          lunchEnd: staffLunchEnd.trim() || '14:00',
        },
      });
      setStaffFeedbackMsg(
        cloudOk
          ? `Profissional ${staffName} atualizada com sucesso!`
          : `Guardada neste dispositivo, mas NÃO sincronizou para a nuvem. Verifique a ligação ou volte a entrar com o PIN.`
      );
    } else {
      await addStaffMember({
        branch: 'beauty',
        pin: staffPin.trim() || undefined,
        name: staffName.trim(),
        roleTitle: staffRole.trim() || 'Especialista Head-Spa',
        avatar: staffAvatar || DEFAULT_BEAUTY_AVATAR,
        phone: '',
        rating: 5.0,
        specialties: staffSpecialties.length > 0 ? staffSpecialties : ['Head-Spa', 'Manicure / Pedicure'],
        status: staffStatus,
        absenceNote: staffAbsenceNote.trim(),
        unavailableDates: staffUnavailableDates,
        workDays: staffWorkDays.trim() || 'Terça a Sábado',
        workingHours: {
          start: staffStart.trim() || '09:30',
          end: staffEnd.trim() || '19:00',
          lunchStart: staffLunchStart.trim() || '12:30',
          lunchEnd: staffLunchEnd.trim() || '14:00',
        },
      });
      setStaffFeedbackMsg(`Profissional ${staffName} adicionada à equipa!`);
    }

    setTimeout(() => {
      setStaffModalVisible(false);
      setEditingStaffMember(null);
      setStaffFeedbackMsg('');
    }, 900);
  };

  const handleDeleteStaff = (member: StaffMember) => {
    setConfirmData({
      title: 'Eliminar Especialista',
      message: `Tem a certeza de que deseja remover "${member.name}" da equipa Beauty? As marcações existentes serão mantidas no histórico.`,
      confirmLabel: 'Eliminar',
      onConfirm: async () => {
        await deleteStaffMember(member.id);
      },
    });
    setConfirmModalVisible(true);
  };

  // Filter Beauty appointments by Branch, Date, Staff, and Search query
  const beautyAppointments = useMemo(() => {
    return appointments.filter(app => {
      if (app.branch !== 'beauty') return false;

      // Filter by Date
      if (dateFilter === 'today' && app.date !== todayStr) return false;
      if (dateFilter === 'custom' && app.date !== customDate) return false;
      if (dateFilter === 'past' && app.date >= todayStr) return false;
      if (dateFilter === 'future' && app.date <= todayStr) return false;

      // Filter by Staff
      if (selectedStaffFilter !== 'ALL' && app.staffId !== selectedStaffFilter) return false;

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchName = app.clientName.toLowerCase().includes(query);
        const matchPhone = app.clientPhone.includes(query);
        const matchService = app.serviceName.toLowerCase().includes(query);
        const matchStaff = app.staffName.toLowerCase().includes(query);
        return matchName || matchPhone || matchService || matchStaff;
      }
      return true;
    });
  }, [appointments, dateFilter, todayStr, customDate, selectedStaffFilter, searchQuery]);

  // Dynamic Statistics
  const stats = useMemo(() => {
    const totalCount = beautyAppointments.length;
    const confirmedCount = beautyAppointments.filter(a => a.status === 'confirmed').length;
    const completedCount = beautyAppointments.filter(a => a.status === 'completed').length;
    const cancelledCount = beautyAppointments.filter(a => a.status === 'cancelled').length;
    const totalRevenue = beautyAppointments
      .filter(a => a.status !== 'cancelled')
      .reduce((acc, a) => acc + (a.servicePrice || 0), 0);

    return {
      totalCount,
      confirmedCount,
      completedCount,
      cancelledCount,
      totalRevenue,
    };
  }, [beautyAppointments]);

  const pendingBeautyBookings = pendingGestorBookings.beauty;
  const activeTabMeta = getGestorTabMeta(activeTab);

  const handleOpenPendingBooking = (app: Appointment) => {
    setActiveTab('agenda');
    setSelectedStaffFilter('ALL');
    setSearchQuery('');
    if (app.date === todayStr) {
      setDateFilter('today');
    } else {
      setDateFilter('custom');
      setCustomDate(app.date);
    }
    setHighlightedAppointmentId(app.id);
    dismissGestorBookingAlert('beauty', app.id);
    mainScrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const handleContactNewBookingWhatsApp = (app: Appointment) => {
    Linking.openURL(getGestorNewBookingWhatsAppUrl(app));
  };

  const handleSelectBottomTab = (tab: GestorTabKey) => {
    setActiveTab(tab);
    mainScrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  return (
    <View style={styles.container}>
      {/* Dashboard Top Header with Clear Active Section Indicator */}
      <View style={styles.header}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <View style={styles.headerEyebrowRow}>
            <Text style={styles.headerEyebrow}>GESTOR BEAUTY</Text>
            <View style={styles.headerPagePill}>
              <Text style={styles.headerPagePillText}>{activeTabMeta.label.toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.headerTitle}>{activeTabMeta.headerTitle}</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {activeTabMeta.headerSubtitle('beauty')}
          </Text>
        </View>
        <View style={[styles.cloudBadge, cloudConnected ? styles.cloudBadgeConnected : styles.cloudBadgeLocal]}>
          <Text style={styles.cloudBadgeText}>{cloudConnected ? '🟢 Nuvem' : '🟡 Local'}</Text>
        </View>
      </View>

      {/* Automatic In-App Reminder Banner for New Beauty Bookings */}
      <GestorNewBookingBanner
        branch="beauty"
        pendingBookings={pendingBeautyBookings}
        onOpenAppointment={handleOpenPendingBooking}
        onContactWhatsApp={handleContactNewBookingWhatsApp}
        onDismissOne={id => dismissGestorBookingAlert('beauty', id)}
        onDismissAll={() => markAllGestorBookingsSeen('beauty')}
      />

      <ScrollView
        ref={mainScrollRef}
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={true}
      >
        {/* ============================================================ */}
        {/* SECÇÃO 1: AGENDA & MARCAÇÕES */}
        {/* ============================================================ */}
        {activeTab === 'agenda' && (
          <View>
            {/* Alternador Calendário Visual (Dia / 3 Dias / Semana) vs Lista */}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              <TouchableOpacity
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: agendaDisplayMode === 'calendar' ? '#B8860B' : '#E7DFD3',
                  backgroundColor: agendaDisplayMode === 'calendar' ? '#B8860B' : '#FFFFFF',
                  alignItems: 'center',
                }}
                onPress={() => setAgendaDisplayMode('calendar')}
                activeOpacity={0.85}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: '800',
                    color: agendaDisplayMode === 'calendar' ? '#FFFFFF' : '#1F2937',
                  }}
                >
                  📅 Calendário (Dia / 3D / Sem.)
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: agendaDisplayMode === 'list' ? '#B8860B' : '#E7DFD3',
                  backgroundColor: agendaDisplayMode === 'list' ? '#B8860B' : '#FFFFFF',
                  alignItems: 'center',
                }}
                onPress={() => setAgendaDisplayMode('list')}
                activeOpacity={0.85}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: '800',
                    color: agendaDisplayMode === 'list' ? '#FFFFFF' : '#1F2937',
                  }}
                >
                  📋 Lista & Filtros
                </Text>
              </TouchableOpacity>
            </View>

            {agendaDisplayMode === 'calendar' && (
              <GestorAgendaCalendar
                branch="beauty"
                appointments={appointments}
                staff={staff}
                onSelectAppointment={app => {
                  setDetailInitialEdit(false);
                  setDetailInitialRemove(false);
                  setDetailTargetApp(app);
                }}
                onReschedule={app => setRescheduleTargetApp(app)}
                onComplete={app => updateAppointmentStatus(app.id, 'completed')}
                onCancel={app => setCancelTargetApp(app)}
              />
            )}

            {/* KPI Stat Cards */}
            <View style={styles.statsGrid}>
              <View style={styles.statCard}>
                <Text style={styles.statNumber}>{stats.totalCount}</Text>
                <Text style={styles.statLabel}>
                  {dateFilter === 'today' ? 'Marcações Hoje' : 'Total no Filtro'}
                </Text>
              </View>

              <View style={styles.statCard}>
                <Text style={[styles.statNumber, { color: Theme.colors.beauty.badge }]}>
                  {stats.totalRevenue.toFixed(0)} €
                </Text>
                <Text style={styles.statLabel}>Faturamento</Text>
              </View>

              <View style={styles.statCard}>
                <Text style={[styles.statNumber, { color: '#10B981' }]}>
                  {stats.completedCount > 0 ? stats.completedCount : stats.confirmedCount}
                </Text>
                <Text style={styles.statLabel}>
                  {stats.completedCount > 0 ? 'Concluídos' : 'Confirmados'}
                </Text>
              </View>
            </View>

            {/* Individual Staff Summary Card (when filtering by a specific specialist) */}
            {activeStaffMember && (
              <View style={styles.staffSummaryCard}>
                <View style={styles.staffSummaryHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.staffSummaryTitle}>
                      Produção: {activeStaffMember.name}
                    </Text>
                    <Text style={styles.staffSummarySub}>
                      {activeStaffMember.roleTitle} •{' '}
                      {dateFilter === 'today'
                        ? `Hoje (${todayStr})`
                        : dateFilter === 'custom'
                        ? `Data: ${customDate}`
                        : dateFilter === 'past'
                        ? 'Marcações Passadas'
                        : dateFilter === 'future'
                        ? 'Próximas Marcações'
                        : 'Histórico Completo'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.clearStaffBtn}
                    onPress={() => setSelectedStaffFilter('ALL')}
                  >
                    <Text style={styles.clearStaffBtnText}>Ver Todas</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.staffSummaryGrid}>
                  <View style={styles.staffSummaryCol}>
                    <Text style={styles.staffSummaryNumber}>{stats.totalCount}</Text>
                    <Text style={styles.staffSummaryLabel}>Marcações</Text>
                  </View>
                  <View style={styles.staffSummaryCol}>
                    <Text style={[styles.staffSummaryNumber, { color: '#10B981' }]}>
                      {stats.completedCount}
                    </Text>
                    <Text style={styles.staffSummaryLabel}>Concluídos</Text>
                  </View>
                  <View style={styles.staffSummaryCol}>
                    <Text style={[styles.staffSummaryNumber, { color: '#3B1C26' }]}>
                      {stats.totalRevenue.toFixed(2)} €
                    </Text>
                    <Text style={styles.staffSummaryLabel}>Total Faturado</Text>
                  </View>
                </View>
              </View>
            )}

            {/* Configuração Rápida MB WAY & IBAN das Experiências no Menu da Gestora */}
            <ExperiencePaymentConfigBanner branch="beauty" />

            {/* Filter Toolbar */}
            <View style={styles.toolbar}>
              {/* Date Filter Pills */}
              <ScrollView horizontal showsHorizontalScrollIndicator={true} style={styles.dateFilterScroll}>
                <TouchableOpacity
                  style={[styles.dateFilterPill, dateFilter === 'today' && styles.dateFilterPillActive]}
                  onPress={() => setDateFilter('today')}
                >
                  <Text style={[styles.dateFilterPillText, dateFilter === 'today' && styles.dateFilterPillTextActive]}>
                    Hoje ({todayStr})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.dateFilterPill, dateFilter === 'custom' && styles.dateFilterPillActive]}
                  onPress={() => setDateFilter('custom')}
                >
                  <Text style={[styles.dateFilterPillText, dateFilter === 'custom' && styles.dateFilterPillTextActive]}>
                    Por Data {dateFilter === 'custom' ? `(${customDate})` : ''}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.dateFilterPill, dateFilter === 'past' && styles.dateFilterPillActive]}
                  onPress={() => setDateFilter('past')}
                >
                  <Text style={[styles.dateFilterPillText, dateFilter === 'past' && styles.dateFilterPillTextActive]}>
                    Passadas / Feitas
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.dateFilterPill, dateFilter === 'future' && styles.dateFilterPillActive]}
                  onPress={() => setDateFilter('future')}
                >
                  <Text style={[styles.dateFilterPillText, dateFilter === 'future' && styles.dateFilterPillTextActive]}>
                    Futuras
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.dateFilterPill, dateFilter === 'all' && styles.dateFilterPillActive]}
                  onPress={() => setDateFilter('all')}
                >
                  <Text style={[styles.dateFilterPillText, dateFilter === 'all' && styles.dateFilterPillTextActive]}>
                    Histórico Completo
                  </Text>
                </TouchableOpacity>
              </ScrollView>

              {/* Day Navigator (when specific date is selected) */}
              {dateFilter === 'custom' && (
                <View style={styles.customDateNavRow}>
                  <TouchableOpacity
                    style={styles.customDateNavBtn}
                    onPress={() => {
                      setCustomDate(getOffsetDateString(-1, customDate));
                    }}
                  >
                    <Text style={styles.customDateNavBtnText}>◀ Dia Anterior</Text>
                  </TouchableOpacity>

                  <View style={styles.customDateCenterBox}>
                    <Text style={styles.customDateCenterText}>{customDate}</Text>
                    {customDate === todayStr && (
                      <Text style={styles.customDateTodayBadge}>Hoje</Text>
                    )}
                  </View>

                  <TouchableOpacity
                    style={styles.customDateNavBtn}
                    onPress={() => {
                      setCustomDate(getOffsetDateString(1, customDate));
                    }}
                  >
                    <Text style={styles.customDateNavBtnText}>Dia Seguinte ▶</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Staff Filter Scroll */}
              <ScrollView horizontal showsHorizontalScrollIndicator={true} style={styles.staffFilterScroll}>
                <TouchableOpacity
                  style={[styles.staffFilterChip, selectedStaffFilter === 'ALL' && styles.staffFilterChipActive]}
                  onPress={() => setSelectedStaffFilter('ALL')}
                >
                  <Text
                    style={[
                      styles.staffFilterChipText,
                      selectedStaffFilter === 'ALL' && styles.staffFilterChipTextActive,
                    ]}
                  >
                    Todas as Especialistas
                  </Text>
                </TouchableOpacity>

                {beautyStaff.map(s => (
                  <TouchableOpacity
                    key={s.id}
                    style={[styles.staffFilterChip, selectedStaffFilter === s.id && styles.staffFilterChipActive]}
                    onPress={() => setSelectedStaffFilter(s.id)}
                  >
                    <Text
                      style={[
                        styles.staffFilterChipText,
                        selectedStaffFilter === s.id && styles.staffFilterChipTextActive,
                      ]}
                    >
                      {s.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Search Bar */}
              <TextInput
                style={styles.searchInput}
                placeholder="Pesquisar por cliente, telemóvel, serviço ou especialista..."
                placeholderTextColor="#9CA3AF"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
            </View>

            {/* Appointments List Header */}
            <Text style={styles.sectionTitle}>
              Agenda de Beleza ({beautyAppointments.length})
            </Text>

            {beautyAppointments.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>Sem marcações de beleza encontradas</Text>
                <Text style={styles.emptySub}>
                  Não existem agendamentos para os filtros selecionados.
                </Text>
              </View>
            ) : (
              beautyAppointments.map(app => {
                const isHighlighted =
                  app.id === highlightedAppointmentId ||
                  pendingBeautyBookings.some(p => p.id === app.id);

                return (
                <View
                  key={app.id}
                  style={[styles.appCard, isHighlighted && styles.appCardHighlighted]}
                >
                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={() => {
                      setDetailInitialEdit(false);
                      setDetailInitialRemove(false);
                      setDetailTargetApp(app);
                    }}
                  >
                  <View style={styles.appCardHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={styles.timeBadge}>
                        <Text style={styles.timeBadgeText}>{app.timeSlot}</Text>
                      </View>
                      {isHighlighted && (
                        <View style={styles.newAppBadge}>
                          <Text style={styles.newAppBadgeText}>NOVA</Text>
                        </View>
                      )}
                    </View>

                    <View
                      style={[
                        styles.statusBadge,
                        app.status === 'confirmed' && { backgroundColor: '#D1FAE5' },
                        app.status === 'completed' && { backgroundColor: '#DBEAFE' },
                        app.status === 'cancelled' && { backgroundColor: '#FEE2E2' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          app.status === 'confirmed' && { color: '#047857' },
                          app.status === 'completed' && { color: '#1D4ED8' },
                          app.status === 'cancelled' && { color: '#B91C1C' },
                        ]}
                      >
                        {app.status === 'confirmed'
                          ? 'Confirmado'
                          : app.status === 'completed'
                          ? 'Concluído'
                          : 'Cancelado'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.clientName}>{app.clientName}</Text>
                  <Text style={styles.clientPhone}>{app.clientPhone}</Text>
                  </TouchableOpacity>

                  <View style={styles.detailsBox}>
                    <TouchableOpacity
                      activeOpacity={0.82}
                      onPress={() => {
                        setDetailInitialEdit(false);
                        setDetailInitialRemove(false);
                        setDetailTargetApp(app);
                      }}
                    >
                      <Text style={styles.serviceName}>{app.serviceName}</Text>
                      <Text style={styles.staffName}>Especialista: {app.staffName}</Text>
                      <Text style={styles.priceDuration}>
                        {Number(app.servicePrice || 0).toFixed(2)} € • {app.serviceDuration} min • Data: {app.date}
                      </Text>
                    </TouchableOpacity>
                    {(() => {
                      const stripeBadge = getStripePaymentBadgeInfo(app);
                      if (!stripeBadge) return null;
                      const badgeBg =
                        stripeBadge.tone === 'paid'
                          ? '#D1FAE5'
                          : stripeBadge.tone === 'deposit_paid'
                          ? '#E0F2FE'
                          : stripeBadge.tone === 'refunded'
                          ? '#F3E8FF'
                          : '#FEF3C7';
                      const badgeColor =
                        stripeBadge.tone === 'paid'
                          ? '#047857'
                          : stripeBadge.tone === 'deposit_paid'
                          ? '#0369A1'
                          : stripeBadge.tone === 'refunded'
                          ? '#7E22CE'
                          : '#B45309';
                      return (
                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                          <View
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 3,
                              borderRadius: 6,
                              backgroundColor: badgeBg,
                              borderWidth: 1,
                              borderColor: badgeColor,
                            }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: '900', color: badgeColor }}>
                              {stripeBadge.label}
                            </Text>
                          </View>
                          {stripeBadge.remainingLabel ? (
                            <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#4B5563' }}>
                              • {stripeBadge.remainingLabel}
                            </Text>
                          ) : null}
                        </View>
                      );
                    })()}
                    {app.experienceSelection ? (
                      <View style={{ marginTop: 6, padding: 9, borderRadius: 8, backgroundColor: '#FFF9EC', borderWidth: 1, borderColor: app.experiencePaymentStatus === 'client_reported_paid' ? '#0284C7' : '#D4AF37' }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#B45309', flex: 1 }}>
                            🍽️ EXPERIÊNCIA: {app.experienceSelection.restaurantName}
                          </Text>
                          <View
                            style={{
                              paddingHorizontal: 7,
                              paddingVertical: 2,
                              borderRadius: 6,
                              backgroundColor:
                                app.experiencePaymentStatus === 'paid'
                                  ? '#D1FAE5'
                                  : app.experiencePaymentStatus === 'client_reported_paid'
                                  ? '#E0F2FE'
                                  : '#FEF3C7',
                              borderWidth: 1,
                              borderColor:
                                app.experiencePaymentStatus === 'paid'
                                  ? '#10B981'
                                  : app.experiencePaymentStatus === 'client_reported_paid'
                                  ? '#0284C7'
                                  : '#F59E0B',
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 9.5,
                                fontWeight: '900',
                                color:
                                  app.experiencePaymentStatus === 'paid'
                                    ? '#047857'
                                    : app.experiencePaymentStatus === 'client_reported_paid'
                                    ? '#0369A1'
                                    : '#B45309',
                              }}
                            >
                              {app.experiencePaymentStatus === 'paid'
                                ? '✅ PAGAMENTO VALIDADO'
                                : app.experiencePaymentStatus === 'client_reported_paid'
                                ? '📩 CLIENTE INDICOU PAGO — VALIDAR'
                                : '⏳ PENDENTE DE PAGAMENTO'}
                            </Text>
                          </View>
                        </View>
                        <Text style={{ fontSize: 11, color: '#374151', marginTop: 2 }}>
                          Menu Selecionado: {app.experienceSelection.menuName}
                        </Text>

                        {/* Botões de controlo rápido do pagamento NIB/IBAN ou Entidade/Referência */}
                        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                          <TouchableOpacity
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 6,
                              borderRadius: 6,
                              backgroundColor:
                                app.experiencePaymentStatus === 'paid' ? '#F3EFE6' : '#10B981',
                              borderWidth: 1,
                              borderColor:
                                app.experiencePaymentStatus === 'paid' ? '#D1D5DB' : '#10B981',
                            }}
                            onPress={() =>
                              updateAppointmentPaymentStatus(
                                app.id,
                                app.experiencePaymentStatus === 'paid' ? 'pending' : 'paid'
                              )
                            }
                            activeOpacity={0.8}
                          >
                            <Text
                              style={{
                                fontSize: 10.5,
                                fontWeight: '800',
                                color: app.experiencePaymentStatus === 'paid' ? '#4B5563' : '#FFFFFF',
                              }}
                            >
                              {app.experiencePaymentStatus === 'paid'
                                ? '↺ Reverter para Pendente'
                                : '✅ Validar Pagamento'}
                            </Text>
                          </TouchableOpacity>

                          {app.experiencePaymentStatus !== 'paid' && (
                            <TouchableOpacity
                              style={{
                                paddingHorizontal: 10,
                                paddingVertical: 6,
                                borderRadius: 6,
                                backgroundColor: '#D4AF37',
                              }}
                              onPress={() => {
                                const url = getGestorExperiencePaymentWhatsAppUrl(app, {
                                  ibanNumber: config.ibanNumber,
                                  nibNumber: config.nibNumber,
                                  multibancoEntity: config.multibancoEntity,
                                  multibancoReference: config.multibancoReference,
                                  paymentHolder: config.paymentHolder,
                                });
                                Linking.openURL(url);
                              }}
                              activeOpacity={0.8}
                            >
                              <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#0D0D11' }}>
                                📲 Enviar Dados Pagamento (WhatsApp)
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    ) : null}
                    {app.notes ? <Text style={styles.notesText}>Nota: &quot;{app.notes}&quot;</Text> : null}
                    {app.rescheduledFrom ? (
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#B45309', marginTop: 4 }}>
                        ↻ Remarcada de {app.rescheduledFrom.date.split('-').reverse().slice(0, 2).join('/')} {app.rescheduledFrom.timeSlot}
                        {app.rescheduledBy === 'client' ? ' (pelo cliente)' : ''}
                      </Text>
                    ) : null}
                    <View style={styles.reminderStatusRow}>
                      <Text style={styles.reminderStatusText}>
                        Lembrete 2h: {app.reminderEnabled !== false ? 'Ativo (notificação programada)' : 'Inativo'}
                      </Text>
                    </View>
                  </View>

                  {/* Action Buttons */}
                  <View style={[styles.actionsRow, { flexWrap: 'wrap', gap: 6 }]}>
                    <TouchableOpacity
                      style={[
                        styles.notifyBtn,
                        {
                          backgroundColor: '#FAF5EB',
                          borderWidth: 1,
                          borderColor: '#B8860B',
                          marginLeft: 0,
                        },
                      ]}
                      onPress={() => {
                        setDetailInitialEdit(false);
                        setDetailInitialRemove(false);
                        setDetailTargetApp(app);
                      }}
                    >
                      <Text style={[styles.notifyBtnText, { color: '#92400E' }]}>🔍 Detalhes & Valores</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.notifyBtn,
                        {
                          backgroundColor: '#E0F2FE',
                          borderWidth: 1,
                          borderColor: '#0284C7',
                          marginLeft: 0,
                        },
                      ]}
                      onPress={() => {
                        setDetailInitialEdit(true);
                        setDetailInitialRemove(false);
                        setDetailTargetApp(app);
                      }}
                    >
                      <Text style={[styles.notifyBtnText, { color: '#0369A1' }]}>✏️ Editar</Text>
                    </TouchableOpacity>

                    {app.status === 'confirmed' && (
                      <TouchableOpacity
                        style={[styles.notifyBtn, { marginLeft: 0 }]}
                        onPress={() => {
                          const url = getGestorNotifyClientWhatsAppUrl(app, 'Almare Beauty Salon');
                          Linking.openURL(url);
                        }}
                      >
                        <Text style={styles.notifyBtnText}>Notificar Cliente (2h)</Text>
                      </TouchableOpacity>
                    )}

                    {app.status === 'confirmed' && (
                      <TouchableOpacity
                        style={[styles.notifyBtn, { borderColor: '#B8860B', borderWidth: 1, backgroundColor: '#FEF3C7', marginLeft: 0 }]}
                        onPress={() => setRescheduleTargetApp(app)}
                      >
                        <Text style={[styles.notifyBtnText, { color: '#92400E' }]}>📅 Remarcar</Text>
                      </TouchableOpacity>
                    )}

                    {app.status === 'confirmed' && (
                      <TouchableOpacity
                        style={[styles.completeBtn, { marginLeft: 0 }]}
                        onPress={() => updateAppointmentStatus(app.id, 'completed')}
                      >
                        <Text style={styles.completeBtnText}>Concluir</Text>
                      </TouchableOpacity>
                    )}

                    {app.status !== 'cancelled' && (
                      <TouchableOpacity
                        style={[styles.cancelBtn, { marginLeft: 0 }]}
                        onPress={() => setCancelTargetApp(app)}
                      >
                        <Text style={styles.cancelBtnText}>Cancelar</Text>
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      style={[
                        styles.cancelBtn,
                        {
                          backgroundColor: '#FEE2E2',
                          borderWidth: 1,
                          borderColor: '#EF4444',
                          marginLeft: 0,
                        },
                      ]}
                      onPress={() => {
                        setDetailInitialEdit(false);
                        setDetailInitialRemove(true);
                        setDetailTargetApp(app);
                      }}
                    >
                      <Text style={[styles.cancelBtnText, { color: '#B91C1C' }]}>🗑️ Remover</Text>
                    </TouchableOpacity>
                  </View>
                </View>
                );
              })
            )}

            <CancelRefundModal
              visible={Boolean(cancelTargetApp)}
              appointment={cancelTargetApp}
              variant="beauty"
              paymentApiBaseUrl={config.paymentApiBaseUrl}
              onCancelWithoutRefund={async target => {
                await updateAppointmentStatus(target.id, 'cancelled');
              }}
              onRefundSuccess={async target => {
                await updateAppointmentStripeFields(target.id, { paymentStatus: 'refunded' });
                await updateAppointmentStatus(target.id, 'cancelled');
              }}
              onClose={() => setCancelTargetApp(null)}
            />

            <GestorRescheduleModal
              key={rescheduleTargetApp?.id || 'reschedule-closed'}
              visible={Boolean(rescheduleTargetApp)}
              appointment={rescheduleTargetApp}
              variant="beauty"
              onClose={() => setRescheduleTargetApp(null)}
            />
          </View>
        )}

        {/* ============================================================ */}
        {/* SECÇÃO 2: FINANCEIRO */}
        {/* ============================================================ */}
        {activeTab === 'finance' && (
          <FinancialDashboard initialBranch="beauty" variant="beauty" lockBranch={true} />
        )}

        {/* ============================================================ */}
        {/* TAB 2: SERVIÇOS & EXTRAS BEAUTY */}
        {/* ============================================================ */}
        {activeTab === 'services' && (
          <View>
            <View style={styles.servicesHeaderRow}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.sectionTitle}>Serviços e Extras Beauty</Text>
                <Text style={styles.sectionSub}>Configure os serviços e defina se incluem extras no menu drop-down</Text>
              </View>
              <TouchableOpacity
                style={styles.addServiceTopBtn}
                onPress={handleOpenCreateService}
              >
                <Text style={styles.addServiceTopBtnText}>+ Novo Serviço</Text>
              </TouchableOpacity>
            </View>

            {/* Configuração Rápida MB WAY & IBAN das Experiências na Aba de Serviços */}
            <ExperiencePaymentConfigBanner branch="beauty" />

            {/* Category Filter & Manage Filters button */}
            <View style={styles.catFilterContainerRow}>
              <ScrollView horizontal showsHorizontalScrollIndicator={true} style={{ flex: 1 }}>
                {beautyCategories.map(cat => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.catFilterPill, catFilter === cat && styles.catFilterPillActive]}
                    onPress={() => setCatFilter(cat)}
                  >
                    <Text style={[styles.catFilterPillText, catFilter === cat && styles.catFilterPillTextActive]}>
                      {cat} ({getCategoryCount(cat)})
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TouchableOpacity
                style={styles.manageFiltersTopBtn}
                onPress={() => setManageFiltersModalVisible(true)}
                activeOpacity={0.8}
              >
                <Text style={styles.manageFiltersTopBtnText}>⚙️ Filtros</Text>
              </TouchableOpacity>
            </View>

            {filteredBeautyServices.map(item => {
              const compatibleExtras = item.compatibleExtraIds && item.compatibleExtraIds.length > 0
                ? beautyExtras.filter(e => item.compatibleExtraIds!.includes(e.id))
                : [];
              const isExtraItem = item.category.toLowerCase() === 'extras';

              return (
                <View key={item.id} style={styles.serviceManageCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.serviceManageName}>{item.name}</Text>
                    <Text style={styles.serviceManageSub}>
                      {item.category} • {item.price.toFixed(2)} € • {item.durationMinutes} min
                    </Text>
                    {item.description ? (
                      <Text style={styles.serviceManageDesc}>{item.description}</Text>
                    ) : null}

                    {item.experienceConfig?.enabled ? (
                      <View style={{ marginTop: 6, padding: 8, borderRadius: 8, backgroundColor: '#FFF9EC', borderWidth: 1, borderColor: Theme.colors.beauty.badge }}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: Theme.colors.beauty.badge }}>
                          ✨ EXPERIÊNCIA EXCLUSIVA • {item.experienceConfig.restaurants.length} RESTAURANTE(S)
                        </Text>
                        {item.experienceConfig.restaurants.map(r => (
                          <Text key={r.id} style={{ fontSize: 10, color: '#374151', marginTop: 2 }}>
                            • {r.name} ({r.menus.length} menus)
                          </Text>
                        ))}
                      </View>
                    ) : null}

                    {compatibleExtras.length > 0 ? (
                      <View style={styles.serviceAttachedExtrasBox}>
                        <Text style={styles.serviceAttachedExtrasTitle}>
                          Extras que abrem no drop-down ({compatibleExtras.length}):
                        </Text>
                        {compatibleExtras.map(ex => (
                          <Text key={ex.id} style={styles.serviceAttachedExtraItem}>
                            • {ex.name} (+{ex.price.toFixed(2)} €)
                          </Text>
                        ))}
                      </View>
                    ) : !isExtraItem ? (
                      <Text style={styles.serviceNoExtrasText}>
                        Sem extras associados (não abre menu drop-down)
                      </Text>
                    ) : (
                      <View style={styles.extraTagBadge}>
                        <Text style={styles.extraTagBadgeText}>Item de Extra</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.serviceActionsCol}>
                    <TouchableOpacity
                      style={styles.editServiceBtn}
                      onPress={() => handleOpenEditService(item)}
                    >
                      <Text style={styles.editServiceBtnText}>Editar</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.deleteServiceBtn}
                      onPress={() => handleDeleteService(item)}
                    >
                      <Text style={styles.deleteServiceBtnText}>Eliminar</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* ============================================================ */}
        {/* TAB 3: GESTÃO COMPLETA DE FUNCIONÁRIAS BEAUTY */}
        {/* ============================================================ */}
        {activeTab === 'clients' && (
          <ClientsDirectory branch="beauty" />
        )}

        {activeTab === 'staff' && (
          <View>
            {/* Perfil & Código de Acesso da própria Gestora Beauty */}
            <GestorProfileCard branch="beauty" />

            <View style={styles.servicesHeaderRow}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.sectionTitle}>Equipa Beauty & Spa ({beautyStaff.length})</Text>
                <Text style={styles.sectionSub}>
                  Gerir especialistas, funções, horários, baixas médicas e faltas.
                </Text>
              </View>
              <TouchableOpacity
                style={styles.addServiceTopBtn}
                onPress={handleOpenCreateStaff}
              >
                <Text style={styles.addServiceTopBtnText}>+ Nova Especialista</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.standardScheduleBanner}>
              <Text style={styles.standardScheduleLabel}>HORÁRIO GERAL DO SALÃO DEFINIDO</Text>
              <Text style={styles.standardScheduleTitle}>
                Terça a Sábado das 09:30 às 12:30 e das 14:00 às 19:00
              </Text>
              <Text style={styles.standardScheduleSub}>
                Baixas médicas ou faltas registadas bloqueiam automaticamente a marcação de clientes online.
              </Text>
            </View>

            {beautyStaff.map(member => {
              const isInactive = member.status === 'inactive';
              const hasBlockedDates = member.unavailableDates && member.unavailableDates.length > 0;

              return (
                <View key={member.id} style={styles.scheduleConfigCard}>
                  <View style={styles.scheduleConfigHeader}>
                    {/* Foto de Rosto da Especialista */}
                    <View style={styles.managerStaffAvatarContainer}>
                      {member.avatar ? (
                        <Image source={{ uri: member.avatar }} style={styles.managerStaffAvatarImg} resizeMode="cover" />
                      ) : (
                        <View style={styles.managerStaffAvatarPlaceholder}>
                          <Text style={styles.managerStaffAvatarInitial}>{member.name.charAt(0).toUpperCase()}</Text>
                        </View>
                      )}
                    </View>

                    <View style={{ flex: 1, marginRight: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                        <Text style={styles.scheduleConfigName}>{member.name}</Text>
                        <View
                          style={[
                            styles.staffStatusBadge,
                            isInactive
                              ? styles.staffStatusBadgeInactive
                              : styles.staffStatusBadgeActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.staffStatusBadgeText,
                              isInactive
                                ? { color: '#6B7280' }
                                : { color: '#047857' },
                            ]}
                          >
                            {isInactive ? '✕ Inativa' : '● Ativa'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.scheduleConfigRole}>{member.roleTitle}</Text>
                      
                      {/* Código de Acesso PIN */}
                      <View style={styles.staffPinDisplayBadge}>
                        <Text style={styles.staffPinDisplayIcon}>🔑</Text>
                        <Text style={styles.staffPinDisplayLabel}>Código PIN:</Text>
                        <View style={styles.staffPinValueBox}>
                          <Text style={styles.staffPinDisplayValue}>{member.pin || '2001'}</Text>
                        </View>
                      </View>
                    </View>
                  </View>

                  {hasBlockedDates && (
                    <View style={styles.staffAbsenceNoticeBox}>
                      <Text style={styles.staffAbsenceNoticeTitle}>
                        AVISO: DATAS BLOQUEADAS ({member.unavailableDates!.length} {member.unavailableDates!.length === 1 ? 'dia' : 'dias'})
                      </Text>
                      <Text style={styles.staffBlockedDatesText}>
                        Datas: {member.unavailableDates!.join(', ')}
                      </Text>
                      <Text style={styles.staffBlockedHint}>
                        (As vagas desta especialista nestas datas ficam inacessíveis para as clientes)
                      </Text>
                    </View>
                  )}

                  {(() => {
                    const shiftType = getStaffShiftType(member);
                    const lunchStart = member.workingHours?.lunchStart || '12:30';
                    const lunchEnd = member.workingHours?.lunchEnd || '14:00';
                    const showLunchPause = shiftType === 'all_day' && lunchStart !== lunchEnd;

                    return (
                      <>
                        <View style={styles.scheduleValuesBox}>
                          <View style={styles.scheduleValueCol}>
                            <Text style={styles.scheduleValueLabel}>Dias Ativos</Text>
                            <Text style={styles.scheduleValueText}>{member.workDays || 'Terça a Sábado'}</Text>
                          </View>

                          {shiftType !== 'afternoon_only' && (
                            <View style={styles.scheduleValueCol}>
                              <Text style={styles.scheduleValueLabel}>
                                {shiftType === 'morning_only' ? 'Só Manhã' : 'Manhã'}
                              </Text>
                              <Text style={styles.scheduleValueText}>
                                {member.workingHours?.start || '09:30'} -{' '}
                                {shiftType === 'morning_only' ? (member.workingHours?.end || '12:30') : lunchStart}
                              </Text>
                            </View>
                          )}

                          {shiftType !== 'morning_only' && (
                            <View style={styles.scheduleValueCol}>
                              <Text style={styles.scheduleValueLabel}>
                                {shiftType === 'afternoon_only' ? 'Só Tarde' : 'Tarde'}
                              </Text>
                              <Text style={styles.scheduleValueText}>
                                {shiftType === 'afternoon_only' ? (member.workingHours?.start || '14:00') : lunchEnd} -{' '}
                                {member.workingHours?.end || '19:00'}
                              </Text>
                            </View>
                          )}
                        </View>

                        {showLunchPause && (
                          <Text style={styles.schedulePauseHint}>
                            Pausa de almoço: {lunchStart} às {lunchEnd}
                          </Text>
                        )}
                      </>
                    );
                  })()}

                  <View style={styles.staffActionRow}>
                    <TouchableOpacity
                      style={styles.editStaffBtn}
                      onPress={() => handleOpenEditStaff(member)}
                    >
                      <Text style={styles.editStaffBtnText}>Editar / Disponibilidade</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.deleteStaffBtn}
                      onPress={() => handleDeleteStaff(member)}
                    >
                      <Text style={styles.deleteStaffBtnText}>Eliminar</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Fixed Mobile-First Bottom Tab Bar */}
      <GestorBottomTabBar
        branch="beauty"
        activeTab={activeTab}
        onSelectTab={handleSelectBottomTab}
        pendingNewBookingsCount={pendingBeautyBookings.length}
      />

      {/* Add / Edit Service Modal for Beauty */}
      <Modal
        visible={serviceModalVisible && !expEditorVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setServiceModalVisible(false);
          setEditingService(null);
        }}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              setServiceModalVisible(false);
              setEditingService(null);
            }}
          />
          <View style={[styles.modalContent, { maxHeight: '90%' }]}>
            <ScrollView style={{ flexShrink: 1, minHeight: 0 }} showsVerticalScrollIndicator={true} nestedScrollEnabled>
              <Text style={styles.modalTitle}>
                {editingService ? 'Editar Serviço Beauty' : 'Novo Serviço Beauty'}
              </Text>

              {/* Service Name */}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Nome do Serviço *</Text>
                <TextInput
                  style={styles.input}
                  value={newServName}
                  onChangeText={setNewServName}
                  placeholder="Ex: Ritual Head-Spa Holístico"
                  placeholderTextColor="#71717A"
                />
              </View>

              {/* Category Pills & Input */}
              <View style={styles.fieldGroup}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.label}>Filtro / Categoria *</Text>
                  <TouchableOpacity onPress={() => setManageFiltersModalVisible(true)}>
                    <Text style={styles.manageFiltersLinkText}>⚙️ Gerir Filtros</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.modalFieldHint}>
                  Define em que aba de filtro este serviço/extra vai aparecer para as clientes e na gestão.
                </Text>
                <View style={styles.modalCatRow}>
                  {beautyCategories.filter(c => c !== 'TODOS').map(cat => (
                    <TouchableOpacity
                      key={cat}
                      style={[styles.modalCatPill, newServCat.toLowerCase() === cat.toLowerCase() && styles.modalCatPillActive]}
                      onPress={() => {
                        setNewServCat(cat);
                        if (cat.toLowerCase() === 'experiências' && !isExperience) {
                          setIsExperience(true);
                          setExpEditorVisible(true);
                        }
                      }}
                    >
                      <Text style={[styles.modalCatPillText, newServCat.toLowerCase() === cat.toLowerCase() && styles.modalCatPillTextActive]}>
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={[styles.input, { marginTop: 6 }]}
                  value={newServCat}
                  onChangeText={setNewServCat}
                  placeholder="Ou digite outro filtro personalizado..."
                  placeholderTextColor="#71717A"
                />
              </View>

              {/* Price & Duration */}
              <View style={styles.rowTwo}>
                <View style={[styles.fieldGroup, { flex: 1, marginRight: 8 }]}>
                  <Text style={styles.label}>Preço (€)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    value={newServPrice}
                    onChangeText={setNewServPrice}
                  />
                </View>
                <View style={[styles.fieldGroup, { flex: 1 }]}>
                  <Text style={styles.label}>Duração (min)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    value={newServDur}
                    onChangeText={setNewServDur}
                  />
                </View>
              </View>

              {/* 1. Descrição Curta */}
              <View style={styles.fieldGroup}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.label}>1. Descrição Curta (Opcional)</Text>
                  <Text style={{ fontSize: 10, color: '#9CA3AF' }}>Opcional • Cartão principal</Text>
                </View>
                <TextInput
                  style={[styles.input, { height: 45 }]}
                  value={newServDesc}
                  onChangeText={setNewServDesc}
                  placeholder="(Opcional) Ex: Cutículas, limagem, esfoliação e aplicação de verniz gel."
                  placeholderTextColor="#71717A"
                />
              </View>

              {/* 2. Saber Mais / Descrição Completa */}
              <View style={styles.fieldGroup}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.label}>2. Saber Mais / Descrição Completa (Opcional)</Text>
                  <Text style={{ fontSize: 10, color: Theme.colors.beauty.badge }}>ℹ️ Opcional • Botão Saber Mais</Text>
                </View>
                <Text style={styles.fieldSubHint}>
                  Opcional. Se deixar em branco, o botão &quot;Saber mais&quot; não será exibido neste serviço.
                </Text>
                <TextInput
                  style={[styles.input, { height: 80, textAlignVertical: 'top', paddingTop: 8 }]}
                  multiline
                  value={newServLongDesc}
                  onChangeText={setNewServLongDesc}
                  placeholder="(Opcional) Detalhes dos passos, benefícios e produtos de beleza incluídos..."
                  placeholderTextColor="#71717A"
                />
              </View>

              {/* EXTRAS TOGGLE */}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Inclui Extras Disponíveis?</Text>
                <View style={styles.toggleRow}>
                  <TouchableOpacity
                    style={[styles.toggleOptionBtn, !hasExtras && styles.toggleOptionBtnActive]}
                    onPress={() => setHasExtras(false)}
                  >
                    <Text style={[styles.toggleOptionText, !hasExtras && styles.toggleOptionTextActive]}>
                      Não (Sem extras)
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.toggleOptionBtn, hasExtras && styles.toggleOptionBtnActive]}
                    onPress={() => setHasExtras(true)}
                  >
                    <Text style={[styles.toggleOptionText, hasExtras && styles.toggleOptionTextActive]}>
                      Sim (Associar Extras)
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {hasExtras && (
                <View style={styles.extrasConfigBox}>
                  <Text style={styles.extrasConfigTitle}>
                    Selecione os extras que vão aparecer no menu drop-down deste serviço:
                  </Text>

                  {beautyExtras.length === 0 ? (
                    <Text style={styles.noExtrasHelp}>Ainda não há extras de Beauty criados. Crie um novo abaixo:</Text>
                  ) : (
                    <View style={styles.extrasChipGrid}>
                      {beautyExtras.map(extra => {
                        const isSelected = selectedExtraIds.includes(extra.id);
                        return (
                          <TouchableOpacity
                            key={extra.id}
                            style={[styles.extraSelectChip, isSelected && styles.extraSelectChipActive]}
                            onPress={() => handleToggleExtraId(extra.id)}
                            activeOpacity={0.7}
                          >
                            <Text style={[styles.extraSelectChipText, isSelected && styles.extraSelectChipTextActive]}>
                              {isSelected ? '✓ ' : '+ '}
                              {extra.name} (+{extra.price.toFixed(2)} €)
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}

                  {!showInlineNewExtra ? (
                    <TouchableOpacity
                      style={styles.inlineCreateExtraBtn}
                      onPress={() => setShowInlineNewExtra(true)}
                    >
                      <Text style={styles.inlineCreateExtraBtnText}>+ Criar Outro Extra</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.inlineExtraContainer}>
                      <Text style={styles.inlineExtraHeader}>Novo Extra Beauty:</Text>
                      <TextInput
                        style={[styles.input, { marginBottom: 6 }]}
                        placeholder="Nome do Extra (Ex: Ampola Colagénio)"
                        placeholderTextColor="#71717A"
                        value={inlineExtraName}
                        onChangeText={setInlineExtraName}
                      />

                      {/* Filtro / Categoria do Extra */}
                      <View style={{ marginBottom: 6 }}>
                        <Text style={styles.labelMini}>Filtro / Categoria do Extra:</Text>
                        <View style={[styles.modalCatRow, { marginTop: 2 }]}>
                          {['Extras', 'Tratamentos', 'Head-Spa', 'Signature'].map(cat => (
                            <TouchableOpacity
                              key={cat}
                              style={[styles.modalCatPill, inlineExtraCat.toLowerCase() === cat.toLowerCase() && styles.modalCatPillActive]}
                              onPress={() => setInlineExtraCat(cat)}
                            >
                              <Text style={[styles.modalCatPillText, inlineExtraCat.toLowerCase() === cat.toLowerCase() && styles.modalCatPillTextActive]}>
                                {cat}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        <TextInput
                          style={[styles.input, { marginTop: 4 }]}
                          placeholder="Categoria (Ex: Extras, Tratamentos...)"
                          placeholderTextColor="#71717A"
                          value={inlineExtraCat}
                          onChangeText={setInlineExtraCat}
                        />
                      </View>

                      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          placeholder="Preço €"
                          placeholderTextColor="#71717A"
                          keyboardType="numeric"
                          value={inlineExtraPrice}
                          onChangeText={setInlineExtraPrice}
                        />
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          placeholder="Duração min"
                          placeholderTextColor="#71717A"
                          keyboardType="numeric"
                          value={inlineExtraDur}
                          onChangeText={setInlineExtraDur}
                        />
                      </View>

                      {/* 1. Descrição Curta do Extra */}
                      <View style={{ marginBottom: 6 }}>
                        <Text style={styles.labelMini}>1. Descrição Curta do Extra (Opcional):</Text>
                        <TextInput
                          style={[styles.input, { height: 42, marginTop: 2 }]}
                          placeholder="(Opcional) Aparece pequena no drop-down..."
                          placeholderTextColor="#71717A"
                          value={inlineExtraDesc}
                          onChangeText={setInlineExtraDesc}
                        />
                      </View>

                      {/* 2. Saber Mais do Extra (Completa) */}
                      <View style={{ marginBottom: 8 }}>
                        <Text style={styles.labelMini}>2. Saber Mais do Extra (Opcional):</Text>
                        <TextInput
                          style={[styles.input, { height: 60, marginTop: 2, textAlignVertical: 'top', paddingTop: 6 }]}
                          placeholder="(Opcional) Se preenchido, mostra o botão 'Saber mais' neste extra..."
                          placeholderTextColor="#71717A"
                          multiline
                          value={inlineExtraLongDesc}
                          onChangeText={setInlineExtraLongDesc}
                        />
                      </View>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity style={styles.inlineSaveBtn} onPress={handleCreateInlineExtra}>
                          <Text style={styles.inlineSaveBtnText}>Adicionar Extra</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.inlineCancelBtn}
                          onPress={() => setShowInlineNewExtra(false)}
                        >
                          <Text style={styles.inlineCancelBtnText}>Cancelar</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              )}

              {/* Zonas / Mini-Zonas Selecionáveis */}
              <ZoneConfigSection
                branch="beauty"
                value={zoneConfigDraft}
                onChange={setZoneConfigDraft}
                variant="light"
                accentColor={Theme.colors.beauty.accent}
              />

              {/* Horários Específicos do Serviço (Semanal / Mensal / Datas Exatas) */}
              <ServiceScheduleEditor
                value={scheduleConfigDraft}
                onChange={setScheduleConfigDraft}
                variant="light"
                accentColor={Theme.colors.beauty.accent}
                staffList={beautyStaff}
                allStaffList={staff}
                defaultStaffId={defaultStaffIdDraft}
                onChangeDefaultStaffId={setDefaultStaffIdDraft}
                allowedStaffIds={allowedStaffIdsDraft}
                onChangeAllowedStaffIds={setAllowedStaffIdsDraft}
                blocksOppositeBranch={blocksOppositeBranchDraft}
                onChangeBlocksOppositeBranch={setBlocksOppositeBranchDraft}
                requiresAllBranchStaff={requiresAllBranchStaffDraft}
                onChangeRequiresAllBranchStaff={setRequiresAllBranchStaffDraft}
                additionalBlockedStaffIds={additionalBlockedStaffIdsDraft}
                onChangeAdditionalBlockedStaffIds={setAdditionalBlockedStaffIdsDraft}
                allServicesList={services}
                currentServiceId={editingService?.id}
                blockedServiceIds={blockedServiceIdsDraft}
                onChangeBlockedServiceIds={setBlockedServiceIdsDraft}
                sharedResource={sharedResourceDraft}
                onChangeSharedResource={setSharedResourceDraft}
              />

              {/* Experiência Especial (Restaurantes & Menus Editáveis) */}
              <ExperienceConfigSection
                branch="beauty"
                isExperience={isExperience}
                expConfigDraft={expConfigDraft}
                isPersonalized={expPersonalized}
                onSelectNormal={() => setIsExperience(false)}
                onSelectExperience={() => {
                  setIsExperience(true);
                  if (newServCat === 'Manicure / Pedicure' || !newServCat) {
                    setNewServCat('Experiências');
                  }
                  if (!expPersonalized) {
                    setExpEditorVisible(true);
                  }
                }}
                onOpenEditor={() => setExpEditorVisible(true)}
              />

              <TouchableOpacity style={styles.modalSaveBtn} onPress={handleSaveService}>
                <Text style={styles.modalSaveBtnText}>
                  {editingService ? 'Guardar Alterações' : 'Criar Serviço'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => {
                  setServiceModalVisible(false);
                  setEditingService(null);
                }}
              >
                <Text style={styles.modalCancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Editor de Experiência Beauty (Restaurantes Parceiros & Menus) */}
      <ExperienceEditorModal
        visible={expEditorVisible}
        branch="beauty"
        serviceName={newServName}
        initialConfig={expConfigDraft}
        onSave={updatedConfig => {
          setExpConfigDraft(updatedConfig);
          setExpPersonalized(true);
          setExpEditorVisible(false);
        }}
        onClose={() => setExpEditorVisible(false)}
      />

      {/* Modal: Gerir Filtros e Categorias Beauty */}
      <Modal visible={manageFiltersModalVisible} transparent animationType="slide" onRequestClose={() => setManageFiltersModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setManageFiltersModalVisible(false)} />
          <View style={[styles.modalContent, { maxHeight: '88%' }]}>
            <ScrollView style={{ flexShrink: 1, minHeight: 0 }} showsVerticalScrollIndicator={true} nestedScrollEnabled>
              <Text style={styles.modalTitle}>Gerir Filtros e Categorias</Text>
              <Text style={styles.modalSub}>
                Crie novos filtros ou renomeie filtros existentes. Ao renomear um filtro, todos os serviços e extras associados são atualizados automaticamente na aplicação.
              </Text>

              {/* Criar Novo Filtro */}
              <View style={styles.addNewFilterBox}>
                <Text style={styles.filterSectionLabel}>Criar Novo Filtro / Categoria:</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={newFilterInput}
                    onChangeText={setNewFilterInput}
                    placeholder="Ex: Noivas, Tratamentos Faciais..."
                    placeholderTextColor="#71717A"
                  />
                  <TouchableOpacity
                    style={styles.addFilterBtn}
                    onPress={handleAddNewFilter}
                  >
                    <Text style={styles.addFilterBtnText}>+ Adicionar</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Lista de Filtros Ativos */}
              <Text style={[styles.filterSectionLabel, { marginTop: 18 }]}>Filtros Ativos do Catálogo:</Text>
              {beautyCategories.filter(c => c !== 'TODOS').map(cat => {
                const count = getCategoryCount(cat);
                const isEditingThis = editingFilterOldName === cat;

                return (
                  <View key={cat} style={styles.filterRowItem}>
                    {isEditingThis ? (
                      <View style={{ flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          value={editingFilterNewName}
                          onChangeText={setEditingFilterNewName}
                          placeholder="Novo nome do filtro"
                          placeholderTextColor="#71717A"
                          autoFocus
                        />
                        <TouchableOpacity
                          style={styles.saveFilterNameBtn}
                          onPress={() => handleSaveRenameFilter(cat)}
                        >
                          <Text style={styles.saveFilterNameBtnText}>Guardar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.cancelFilterNameBtn}
                          onPress={() => setEditingFilterOldName(null)}
                        >
                          <Text style={styles.cancelFilterNameBtnText}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.filterRowItemName}>{cat}</Text>
                          <Text style={styles.filterRowItemSub}>
                            {count} {count === 1 ? 'item associado' : 'itens associados'}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          <TouchableOpacity
                            style={styles.editFilterBtn}
                            onPress={() => {
                              setEditingFilterOldName(cat);
                              setEditingFilterNewName(cat);
                            }}
                          >
                            <Text style={styles.editFilterBtnText}>Renomear</Text>
                          </TouchableOpacity>
                          {cat !== 'Extras' && cat !== 'Manicure / Pedicure' && (
                            <TouchableOpacity
                              style={styles.deleteFilterBtn}
                              onPress={() => handleDeleteFilter(cat)}
                            >
                              <Text style={styles.deleteFilterBtnText}>Eliminar</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </>
                    )}
                  </View>
                );
              })}

              <TouchableOpacity
                style={[styles.modalCancelBtn, { marginTop: 20 }]}
                onPress={() => setManageFiltersModalVisible(false)}
              >
                <Text style={styles.modalCancelBtnText}>Concluir / Fechar</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Adicionar / Editar Funcionária e Disponibilidade */}
      <Modal visible={staffModalVisible} transparent animationType="slide" onRequestClose={() => setStaffModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setStaffModalVisible(false)} />
          <View style={[styles.modalContent, { maxHeight: '92%' }]}>
            <ScrollView style={{ flexShrink: 1, minHeight: 0 }} showsVerticalScrollIndicator={true} nestedScrollEnabled>
              <Text style={styles.modalTitle}>
                {editingStaffMember ? `Editar ${editingStaffMember.name}` : 'Nova Especialista Beauty'}
              </Text>
              <Text style={styles.modalSub}>
                Configure o perfil profissional, horário de expediente e registe baixas médicas ou faltas.
              </Text>

              {/* Nome */}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Nome da Especialista *</Text>
                <TextInput
                  style={styles.input}
                  value={staffName}
                  onChangeText={setStaffName}
                  placeholder="Ex: Beatriz Santos"
                  placeholderTextColor="#71717A"
                />
              </View>

              {/* Código de Acesso PIN */}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Código de Acesso PIN (4 dígitos) *</Text>
                <Text style={styles.modalFieldHint}>
                  Código gerado automaticamente para a especialista aceder ao seu perfil individual e marcações.
                </Text>
                <TextInput
                  style={[styles.input, styles.modalPinInput]}
                  value={staffPin}
                  onChangeText={setStaffPin}
                  placeholder="Ex: 2004"
                  placeholderTextColor="#71717A"
                  keyboardType="number-pad"
                  maxLength={6}
                />
              </View>

              {/* Função / Cargo */}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Função / Especialidade *</Text>
                <View style={styles.modalCatRow}>
                  {['Head-Spa & Terapia', 'Manicure & Pedicure', 'Esteticista / Facial', 'Cabeleireira'].map(role => (
                    <TouchableOpacity
                      key={role}
                      style={[styles.modalCatPill, staffRole === role && styles.modalCatPillActive]}
                      onPress={() => setStaffRole(role)}
                    >
                      <Text
                        style={[
                          styles.modalCatPillText,
                          staffRole === role && styles.modalCatPillTextActive,
                        ]}
                      >
                        {role}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={[styles.input, { marginTop: 6 }]}
                  value={staffRole}
                  onChangeText={setStaffRole}
                  placeholder="Ou introduza outro cargo..."
                  placeholderTextColor="#71717A"
                />
              </View>

              {/* Especialidades / Áreas que a Especialista Domina */}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Especialidades / Categorias que Realiza</Text>
                <Text style={styles.modalFieldHint}>
                  Selecione 1 ou mais especialidades. A cliente só verá esta profissional para os serviços correspondentes.
                </Text>
                <View style={styles.modalCatRow}>
                  {Array.from(
                    new Set([
                      'Manicure / Pedicure',
                      'Head-Spa',
                      'Tratamentos',
                      'Signature',
                      'Estética Facial',
                      'Cabeleireiro',
                      ...services
                        .filter(s => s.branch === 'beauty' && s.category.toLowerCase() !== 'extras')
                        .map(s => s.category),
                      ...staffSpecialties,
                    ])
                  ).map(spec => {
                    const isSpecActive = staffSpecialties.includes(spec);
                    return (
                      <TouchableOpacity
                        key={spec}
                        style={[styles.modalCatPill, isSpecActive && styles.modalCatPillActive]}
                        onPress={() => {
                          setStaffSpecialties(prev =>
                            prev.includes(spec) ? prev.filter(item => item !== spec) : [...prev, spec]
                          );
                        }}
                      >
                        <Text
                          style={[
                            styles.modalCatPillText,
                            isSpecActive && styles.modalCatPillTextActive,
                          ]}
                        >
                          {isSpecActive ? '✓ ' : '+ '}{spec}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={customSpecialtyInput}
                    onChangeText={setCustomSpecialtyInput}
                    placeholder="Adicionar outra especialidade..."
                    placeholderTextColor="#71717A"
                  />
                  <TouchableOpacity
                    style={[styles.applyDateRangeBtn, { flex: 0, paddingHorizontal: 14, justifyContent: 'center' }]}
                    onPress={() => {
                      const val = customSpecialtyInput.trim();
                      if (val && !staffSpecialties.includes(val)) {
                        setStaffSpecialties(prev => [...prev, val]);
                      }
                      setCustomSpecialtyInput('');
                    }}
                  >
                    <Text style={styles.applyDateRangeBtnText}>+ Juntar</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Foto de Perfil / Rosto */}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Foto de Rosto da Especialista</Text>
                <Text style={styles.modalFieldHint}>
                  A foto será visível pelas clientes ao escolher a profissional e no perfil da colaboradora.
                </Text>

                <View style={styles.avatarPickerContainer}>
                  <View style={styles.avatarPreviewBox}>
                    {staffAvatar ? (
                      <Image source={{ uri: staffAvatar }} style={styles.avatarPreviewImg} resizeMode="cover" />
                    ) : (
                      <View style={styles.avatarPreviewPlaceholder}>
                        <Text style={styles.avatarPreviewInitial}>
                          {staffName ? staffName.charAt(0).toUpperCase() : 'B'}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={{ flex: 1, gap: 8 }}>
                    {Platform.OS === 'web' && (
                      <TouchableOpacity style={styles.uploadPhotoBtn} onPress={handlePickAvatarFile}>
                        <Text style={styles.uploadPhotoBtnText}>📷 Carregar Foto do Dispositivo</Text>
                      </TouchableOpacity>
                    )}

                    <Text style={styles.labelMini}>Escolha uma sugestão ou cole URL abaixo:</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={true} contentContainerStyle={{ gap: 8 }}>
                      {BEAUTY_AVATAR_PRESETS.map((preset, idx) => (
                        <TouchableOpacity
                          key={idx}
                          onPress={() => setStaffAvatar(preset)}
                          style={[
                            styles.avatarPresetThumbBtn,
                            staffAvatar === preset && styles.avatarPresetThumbBtnActive,
                          ]}
                        >
                          <Image source={{ uri: preset }} style={styles.avatarPresetThumbImg} resizeMode="cover" />
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                </View>

                <TextInput
                  style={[styles.input, { marginTop: 8, fontSize: 12 }]}
                  value={staffAvatar}
                  onChangeText={setStaffAvatar}
                  placeholder="Ou cole aqui o link (URL) da imagem..."
                  placeholderTextColor="#71717A"
                />
              </View>

              {/* Estado da Funcionária */}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Estado / Disponibilidade Geral</Text>
                <View style={styles.modalCatRow}>
                  {[
                    { key: 'active', label: '● Ativa' },
                    { key: 'inactive', label: '✕ Inativa' },
                  ].map(st => (
                    <TouchableOpacity
                      key={st.key}
                      style={[styles.modalCatPill, staffStatus === st.key && styles.modalCatPillActive]}
                      onPress={() => setStaffStatus(st.key as typeof staffStatus)}
                    >
                      <Text
                        style={[
                          styles.modalCatPillText,
                          staffStatus === st.key && styles.modalCatPillTextActive,
                        ]}
                      >
                        {st.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Gestão de Ausências e Baixas por Intervalo de Datas */}
              <View style={styles.extrasConfigBox}>
                <Text style={styles.extrasSubTitle}>Registar Período de Ausência / Baixa</Text>
                <Text style={styles.extrasSectionNotice}>
                  Selecione a data de início e de fim. As marcações de clientes neste intervalo ficarão bloqueadas automaticamente.
                </Text>

                <View style={styles.rowTwo}>
                  <View style={[styles.fieldGroup, { flex: 1, marginRight: 8 }]}>
                    <Text style={styles.labelMini}>Data Início (AAAA-MM-DD)</Text>
                    <TextInput
                      style={styles.input}
                      value={absenceStartDate}
                      onChangeText={setAbsenceStartDate}
                      placeholder="2026-10-23"
                      placeholderTextColor="#71717A"
                    />
                  </View>

                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <Text style={styles.labelMini}>Data Fim (AAAA-MM-DD)</Text>
                    <TextInput
                      style={styles.input}
                      value={absenceEndDate}
                      onChangeText={setAbsenceEndDate}
                      placeholder="2026-10-25"
                      placeholderTextColor="#71717A"
                    />
                  </View>
                </View>



                {/* Botões de Ação para Ausência */}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                  <TouchableOpacity
                    style={styles.applyDateRangeBtn}
                    onPress={handleApplyDateRangeAbsence}
                  >
                    <Text style={styles.applyDateRangeBtnText}>Bloquear Período Selecionado</Text>
                  </TouchableOpacity>

                  {staffUnavailableDates.length > 0 && (
                    <TouchableOpacity
                      style={styles.clearAbsenceBtn}
                      onPress={handleClearAllAbsences}
                    >
                      <Text style={styles.clearAbsenceBtnText}>Limpar / Reativar</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Visualização do período e das datas bloqueadas */}
                {staffUnavailableDates.length > 0 ? (
                  <View style={styles.blockedDatesContainer}>
                    <Text style={styles.extrasSubTitle}>
                      Período Bloqueado ({staffUnavailableDates.length} {staffUnavailableDates.length === 1 ? 'dia' : 'dias'}):
                    </Text>
                    <Text style={styles.staffBlockedDatesSummary}>
                      De {staffUnavailableDates[0]} até {staffUnavailableDates[staffUnavailableDates.length - 1]}
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
                      {staffUnavailableDates.map(date => (
                        <View key={date} style={styles.blockedDateBadge}>
                          <Text style={styles.blockedDateBadgeText}>{date}</Text>
                          <TouchableOpacity onPress={() => handleRemoveUnavailableDate(date)}>
                            <Text style={styles.blockedDateRemove}>✕</Text>
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : (
                  <Text style={[styles.extrasSectionNotice, { marginTop: 8, fontStyle: 'italic' }]}>
                    Nenhum período de ausência bloqueado atualmente.
                  </Text>
                )}
              </View>

              {/* Horário de Trabalho e Presets */}
              <Text style={styles.presetTitle}>Horário de Expediente & Presets:</Text>
              <View style={styles.presetRow}>
                <TouchableOpacity
                  style={styles.presetBtn}
                  onPress={() => handleApplyWorkingHoursPreset('standard')}
                >
                  <Text style={styles.presetBtnText}>Padrão (09:30-12:30 / 14:00-19:00)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.presetBtn}
                  onPress={() => handleApplyWorkingHoursPreset('morning')}
                >
                  <Text style={styles.presetBtnText}>Só Manhã (09:30-12:30)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.presetBtn}
                  onPress={() => handleApplyWorkingHoursPreset('afternoon')}
                >
                  <Text style={styles.presetBtnText}>Só Tarde (14:00-19:00)</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.formGrid}>
                <View style={styles.formCol}>
                  <Text style={styles.modalLabel}>Hora de Entrada</Text>
                  <TextInput
                    style={styles.modalInput}
                    value={staffStart}
                    onChangeText={setStaffStart}
                    placeholder="09:30"
                    placeholderTextColor="#9CA3AF"
                  />
                </View>

                <View style={styles.formCol}>
                  <Text style={styles.modalLabel}>Hora de Saída</Text>
                  <TextInput
                    style={styles.modalInput}
                    value={staffEnd}
                    onChangeText={setStaffEnd}
                    placeholder="19:00"
                    placeholderTextColor="#9CA3AF"
                  />
                </View>
              </View>

              {staffLunchStart !== staffLunchEnd && staffStart < '13:00' && staffEnd > '13:30' && (
                <View style={styles.formGrid}>
                  <View style={styles.formCol}>
                    <Text style={styles.modalLabel}>Início Almoço</Text>
                    <TextInput
                      style={styles.modalInput}
                      value={staffLunchStart}
                      onChangeText={setStaffLunchStart}
                      placeholder="12:30"
                      placeholderTextColor="#9CA3AF"
                    />
                  </View>

                  <View style={styles.formCol}>
                    <Text style={styles.modalLabel}>Fim Almoço</Text>
                    <TextInput
                      style={styles.modalInput}
                      value={staffLunchEnd}
                      onChangeText={setStaffLunchEnd}
                      placeholder="14:00"
                      placeholderTextColor="#9CA3AF"
                    />
                  </View>
                </View>
              )}

              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Dias de Trabalho</Text>
                <TextInput
                  style={styles.modalInput}
                  value={staffWorkDays}
                  onChangeText={setStaffWorkDays}
                  placeholder="Terça a Sábado"
                  placeholderTextColor="#9CA3AF"
                />
              </View>

              {staffFeedbackMsg ? (
                <Text style={styles.feedbackSuccessText}>{staffFeedbackMsg}</Text>
              ) : null}

              <TouchableOpacity style={styles.modalSaveBtn} onPress={handleSaveStaff}>
                <Text style={styles.modalSaveBtnText}>
                  {editingStaffMember ? 'Guardar Alterações da Especialista' : 'Criar Especialista'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => {
                  setStaffModalVisible(false);
                  setEditingStaffMember(null);
                }}
              >
                <Text style={styles.modalCancelBtnText}>Fechar</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal de Confirmação In-App Universal (Compatível com Web/Android/iOS) */}
      <Modal visible={confirmModalVisible} transparent animationType="fade" onRequestClose={() => setConfirmModalVisible(false)}>
        <Pressable style={styles.confirmModalOverlay} onPress={() => setConfirmModalVisible(false)}>
          <Pressable style={styles.confirmModalBox} onPress={e => e.stopPropagation()}>
            <Text style={styles.confirmModalTitle}>{confirmData.title}</Text>
            <Text style={styles.confirmModalMessage}>{confirmData.message}</Text>
            <View style={styles.confirmModalActions}>
              <TouchableOpacity
                style={styles.confirmCancelBtn}
                onPress={() => setConfirmModalVisible(false)}
              >
                <Text style={styles.confirmCancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmDeleteBtn}
                onPress={async () => {
                  setConfirmModalVisible(false);
                  await confirmData.onConfirm();
                }}
              >
                <Text style={styles.confirmDeleteBtnText}>{confirmData.confirmLabel}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <GestorAppointmentDetailModal
        visible={Boolean(detailTargetApp)}
        appointment={detailTargetApp}
        variant="beauty"
        initialEditing={detailInitialEdit}
        initialConfirmRemove={detailInitialRemove}
        onClose={() => {
          setDetailTargetApp(null);
          setDetailInitialEdit(false);
          setDetailInitialRemove(false);
        }}
        onOpenReschedule={app => setRescheduleTargetApp(app)}
        onOpenCancelRefund={app => setCancelTargetApp(app)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#FAF5F7',
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: '#3B1C26',
    borderBottomWidth: 1,
    borderBottomColor: '#5B2136',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cloudBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  cloudBadgeConnected: {
    backgroundColor: 'rgba(16,185,129,0.2)',
    borderColor: '#10B981',
  },
  cloudBadgeLocal: {
    backgroundColor: 'rgba(245,158,11,0.2)',
    borderColor: '#F59E0B',
  },
  cloudBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFF',
  },
  headerEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  headerEyebrow: {
    color: '#E9D5DD',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  headerPagePill: {
    backgroundColor: 'rgba(212, 175, 55, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(243, 229, 171, 0.6)',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  headerPagePillText: {
    color: '#F3E5AB',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  appCardHighlighted: {
    borderColor: '#D4AF37',
    borderWidth: 2,
    backgroundColor: '#FFFDF5',
  },
  newAppBadge: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  newAppBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  headerTitle: {
    color: '#FBCFE8',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1,
  },
  headerSub: {
    color: '#F472B6',
    fontSize: 11,
    marginTop: 2,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFF',
    padding: 12,
    borderRadius: 12,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#FCE7F3',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 3,
  },
  statNumber: {
    fontSize: 20,
    fontWeight: '900',
    color: '#1F2937',
  },
  statLabel: {
    fontSize: 10,
    color: '#9CA3AF',
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },
  staffSummaryCard: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FBCFE8',
    shadowColor: '#3B1C26',
    shadowOpacity: 0.06,
    shadowRadius: 5,
  },
  staffSummaryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  staffSummaryTitle: {
    color: '#3B1C26',
    fontSize: 14,
    fontWeight: '900',
  },
  staffSummarySub: {
    color: Theme.colors.beauty.badge,
    fontSize: 11,
    marginTop: 2,
    fontWeight: '600',
  },
  clearStaffBtn: {
    backgroundColor: '#FDF2F8',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FBCFE8',
  },
  clearStaffBtnText: {
    color: '#BE185D',
    fontSize: 11,
    fontWeight: '700',
  },
  staffSummaryGrid: {
    flexDirection: 'row',
    backgroundColor: '#FFF5F7',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: '#FCE7F3',
  },
  staffSummaryCol: {
    flex: 1,
    alignItems: 'center',
  },
  staffSummaryNumber: {
    fontSize: 18,
    fontWeight: '900',
    color: '#1F2937',
  },
  staffSummaryLabel: {
    fontSize: 10,
    color: '#9CA3AF',
    fontWeight: '600',
    marginTop: 2,
  },
  toolbar: {
    marginBottom: 16,
  },
  dateFilterScroll: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  dateFilterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#FFF',
    marginRight: 6,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  dateFilterPillActive: {
    backgroundColor: '#FCE7F3',
    borderWidth: 1.5,
    borderColor: '#BE185D',
  },
  dateFilterPillText: {
    color: '#4B5563',
    fontSize: 11,
    fontWeight: '700',
  },
  dateFilterPillTextActive: {
    color: '#111827',
    fontWeight: '900',
  },
  customDateNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFF',
    padding: 8,
    borderRadius: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#FCE7F3',
  },
  customDateNavBtn: {
    backgroundColor: '#FDF2F8',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  customDateNavBtnText: {
    color: '#BE185D',
    fontSize: 11,
    fontWeight: '700',
  },
  customDateCenterBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  customDateCenterText: {
    color: '#3B1C26',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  customDateTodayBadge: {
    backgroundColor: '#D1FAE5',
    color: '#047857',
    fontSize: 9,
    fontWeight: '900',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  staffFilterScroll: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  staffFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#FFF',
    marginRight: 6,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  staffFilterChipActive: {
    backgroundColor: '#FCE7F3',
    borderWidth: 1.5,
    borderColor: '#BE185D',
  },
  staffFilterChipText: {
    color: '#4B5563',
    fontSize: 11,
    fontWeight: '700',
  },
  staffFilterChipTextActive: {
    color: '#111827',
    fontWeight: '900',
  },
  searchInput: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#111827',
    fontSize: 13,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#3B1C26',
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  sectionSub: {
    fontSize: 11,
    color: '#831843',
    marginTop: 2,
    marginBottom: 10,
  },
  emptyState: {
    padding: 30,
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FCE7F3',
  },
  emptyTitle: {
    color: '#1F2937',
    fontSize: 14,
    fontWeight: '800',
  },
  emptySub: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },
  appCard: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#FCE7F3',
  },
  appCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  timeBadge: {
    backgroundColor: '#FCE7F3',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  timeBadgeText: {
    color: Theme.colors.beauty.badge,
    fontSize: 12,
    fontWeight: '800',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  clientName: {
    color: '#1F2937',
    fontSize: 17,
    fontWeight: '800',
  },
  clientPhone: {
    color: '#6B7280',
    fontSize: 13,
    marginTop: 2,
    marginBottom: 10,
  },
  detailsBox: {
    backgroundColor: '#FFF5F7',
    padding: 12,
    borderRadius: 10,
    marginBottom: 12,
  },
  serviceName: {
    color: '#1F2937',
    fontSize: 14,
    fontWeight: '700',
  },
  staffName: {
    color: '#4B5563',
    fontSize: 12,
    marginTop: 4,
  },
  priceDuration: {
    color: '#6B7280',
    fontSize: 11,
    marginTop: 4,
  },
  notesText: {
    color: Theme.colors.beauty.badge,
    fontSize: 12,
    fontStyle: 'italic',
    marginTop: 6,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  completeBtn: {
    backgroundColor: '#10B981',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    marginLeft: 8,
  },
  completeBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '800',
  },
  cancelBtn: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    marginLeft: 8,
  },
  cancelBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '800',
  },
  notifyBtn: {
    backgroundColor: '#25D366',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginLeft: 8,
  },
  notifyBtnText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '800',
  },
  reminderStatusRow: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#FBCFE8',
  },
  reminderStatusText: {
    color: Theme.colors.beauty.badge,
    fontSize: 11,
    fontWeight: '700',
  },
  topTabBar: {
    flexDirection: 'row',
    backgroundColor: '#3B1C26',
    borderBottomWidth: 1,
    borderBottomColor: '#5B2136',
  },
  topTabBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  topTabBtnActive: {
    borderBottomColor: '#FBCFE8',
  },
  topTabBtnText: {
    color: '#E5D5DA',
    fontSize: 12,
    fontWeight: '700',
  },
  topTabBtnTextActive: {
    color: '#FBCFE8',
    fontWeight: '900',
  },
  subTabBar: {
    flexDirection: 'row',
    backgroundColor: '#FCE7F3',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FBCFE8',
  },
  subTabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  subTabBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#F472B6',
  },
  subTabBtnText: {
    color: '#831843',
    fontSize: 13,
    fontWeight: '700',
  },
  subTabBtnTextActive: {
    color: '#111827',
    fontWeight: '900',
  },
  servicesHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  addServiceTopBtn: {
    backgroundColor: '#D4AF37',
    borderWidth: 1,
    borderColor: '#B8860B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addServiceTopBtnText: {
    color: '#111827',
    fontSize: 12,
    fontWeight: '900',
  },
  catFilterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginRight: 6,
  },
  catFilterPillActive: {
    backgroundColor: '#FCE7F3',
    borderWidth: 1.5,
    borderColor: '#BE185D',
  },
  catFilterPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4B5563',
  },
  catFilterPillTextActive: {
    color: '#111827',
    fontWeight: '900',
  },
  serviceManageCard: {
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#F3E8FF',
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  serviceManageName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1F2937',
  },
  serviceManageSub: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.beauty.badge,
    marginTop: 2,
  },
  serviceManageDesc: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 4,
    lineHeight: 15,
  },
  managerDescriptionBox: {
    backgroundColor: '#FAF7F0',
    borderWidth: 1,
    borderColor: '#E8E0CF',
    borderRadius: 8,
    padding: 8,
    marginTop: 6,
  },
  managerDescriptionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  managerDescriptionTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: Theme.colors.beauty.badge,
    letterSpacing: 0.3,
  },
  managerEditDescBtn: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#F3E8FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  managerEditDescBtnText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#6B21A8',
  },
  managerDescriptionContent: {
    fontSize: 11,
    color: '#374151',
    lineHeight: 15,
  },
  managerDescriptionEmpty: {
    color: '#D97706',
    fontStyle: 'italic',
  },
  fieldSubHint: {
    fontSize: 11,
    color: '#6B7280',
    marginBottom: 6,
  },
  serviceAttachedExtrasBox: {
    backgroundColor: '#FFFDF5',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 8,
    padding: 8,
    marginTop: 8,
  },
  serviceAttachedExtrasTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#92400E',
    marginBottom: 4,
  },
  serviceAttachedExtraItem: {
    fontSize: 11,
    color: '#78350F',
    fontWeight: '600',
    lineHeight: 16,
  },
  serviceNoExtrasText: {
    fontSize: 11,
    color: '#9CA3AF',
    fontStyle: 'italic',
    marginTop: 6,
  },
  extraTagBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 6,
  },
  extraTagBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#7C3AED',
  },
  serviceActionsCol: {
    flexDirection: 'column',
    gap: 6,
    marginLeft: 8,
    alignItems: 'flex-end',
  },
  editServiceBtn: {
    backgroundColor: 'rgba(219, 39, 119, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(219, 39, 119, 0.3)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    alignItems: 'center',
    minWidth: 64,
  },
  editServiceBtnText: {
    color: '#DB2777',
    fontSize: 11,
    fontWeight: '700',
  },
  deleteServiceBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    alignItems: 'center',
    minWidth: 64,
  },
  deleteServiceBtnText: {
    color: '#DC2626',
    fontSize: 11,
    fontWeight: '700',
  },
  standardScheduleBanner: {
    backgroundColor: '#FDF2F8',
    borderWidth: 1,
    borderColor: '#FBCFE8',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  standardScheduleLabel: {
    color: '#BE185D',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  standardScheduleTitle: {
    color: '#3B1C26',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 3,
  },
  standardScheduleSub: {
    color: '#831843',
    fontSize: 11,
    marginTop: 2,
  },
  scheduleConfigCard: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#FCE7F3',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  scheduleConfigHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  scheduleConfigName: {
    color: '#3B1C26',
    fontSize: 15,
    fontWeight: '800',
  },
  scheduleConfigRole: {
    color: Theme.colors.beauty.badge,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  editScheduleBtn: {
    backgroundColor: '#FDF2F8',
    borderWidth: 1,
    borderColor: '#FBCFE8',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  editScheduleBtnText: {
    color: '#BE185D',
    fontSize: 11,
    fontWeight: '800',
  },
  scheduleValuesBox: {
    flexDirection: 'row',
    backgroundColor: '#FFF5F7',
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
  scheduleValueCol: {
    flex: 1,
  },
  scheduleValueLabel: {
    color: '#831843',
    fontSize: 10,
    fontWeight: '700',
  },
  scheduleValueText: {
    color: '#1F2937',
    fontSize: 11,
    fontWeight: '800',
    marginTop: 2,
  },
  schedulePauseHint: {
    color: '#9CA3AF',
    fontSize: 10,
    fontStyle: 'italic',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 18,
    width: '100%',
    maxWidth: 460,
    flexShrink: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
  },
  modalBody: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 18,
    width: '100%',
    maxWidth: 460,
    flexShrink: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#3B1C26',
    textAlign: 'center',
    marginBottom: 4,
  },
  modalSub: {
    color: '#6B7280',
    fontSize: 11,
    textAlign: 'center',
    marginBottom: 14,
  },
  presetTitle: {
    color: '#374151',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  presetBtn: {
    backgroundColor: '#FDF2F8',
    borderWidth: 1,
    borderColor: '#FBCFE8',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  presetBtnText: {
    color: '#BE185D',
    fontSize: 10,
    fontWeight: '700',
  },
  formGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  formCol: {
    flex: 1,
  },
  modalLabel: {
    color: '#374151',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  modalInput: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    color: '#111827',
    fontSize: 12,
  },
  modalField: {
    marginBottom: 10,
  },
  feedbackSuccessText: {
    color: '#047857',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    marginVertical: 6,
  },
  saveScheduleBtn: {
    backgroundColor: '#D4AF37',
    borderWidth: 1,
    borderColor: '#B8860B',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 6,
  },
  saveScheduleBtnText: {
    color: '#111827',
    fontSize: 13,
    fontWeight: '900',
  },
  cancelModalBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 2,
  },
  cancelModalBtnText: {
    color: '#6B7280',
    fontSize: 12,
    fontWeight: '700',
  },
  fieldGroup: {
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#374151',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: '#111827',
  },
  modalCatRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  modalCatPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#F3F4F6',
    marginRight: 6,
    marginBottom: 6,
  },
  modalCatPillActive: {
    backgroundColor: '#D4AF37',
    borderWidth: 1,
    borderColor: '#B8860B',
  },
  modalCatPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4B5563',
  },
  modalCatPillTextActive: {
    color: '#111827',
    fontWeight: '900',
  },
  rowTwo: {
    flexDirection: 'row',
  },
  toggleRow: {
    flexDirection: 'row',
  },
  toggleOptionBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    marginRight: 6,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  toggleOptionBtnActive: {
    backgroundColor: '#D4AF37',
    borderColor: '#B8860B',
  },
  toggleOptionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
  },
  toggleOptionTextActive: {
    color: '#111827',
    fontWeight: '900',
  },
  extrasConfigBox: {
    backgroundColor: '#FFFDF5',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  extrasConfigTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#92400E',
    marginBottom: 8,
  },
  noExtrasHelp: {
    fontSize: 12,
    color: '#B45309',
    marginBottom: 8,
  },
  extrasChipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 8,
  },
  extraSelectChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginRight: 6,
    marginBottom: 6,
  },
  extraSelectChipActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  extraSelectChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4B5563',
  },
  extraSelectChipTextActive: {
    color: '#92400E',
    fontWeight: '800',
  },
  inlineCreateExtraBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D97706',
    backgroundColor: '#FFF',
  },
  inlineCreateExtraBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D97706',
  },
  inlineExtraContainer: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 10,
    borderRadius: 8,
    marginTop: 6,
  },
  inlineExtraHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: '#374151',
    marginBottom: 6,
  },
  inlineSaveBtn: {
    flex: 1,
    backgroundColor: '#D4AF37',
    borderWidth: 1,
    borderColor: '#B8860B',
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
    marginRight: 6,
  },
  inlineSaveBtnText: {
    color: '#111827',
    fontSize: 12,
    fontWeight: '900',
  },
  inlineCancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  inlineCancelBtnText: {
    color: '#6B7280',
    fontSize: 12,
  },
  modalSaveBtn: {
    backgroundColor: '#D4AF37',
    borderWidth: 1,
    borderColor: '#B8860B',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 8,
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
    color: '#6B7280',
    fontSize: 13,
  },
  // Staff & Absence Management Styles
  staffStatusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  staffStatusBadgeActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  staffStatusBadgeLeave: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  staffStatusBadgeVacation: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  staffStatusBadgeInactive: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  staffStatusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  staffPhoneSub: {
    color: '#6B7280',
    fontSize: 11,
    marginTop: 2,
  },
  staffAbsenceNoticeBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    padding: 10,
    marginVertical: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  staffAbsenceNoticeTitle: {
    color: '#B45309',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  staffAbsenceNoticeText: {
    color: '#92400E',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  staffBlockedDatesText: {
    color: '#374151',
    fontSize: 11,
    marginTop: 4,
    lineHeight: 16,
  },
  staffBlockedHint: {
    color: '#6B7280',
    fontSize: 10,
    fontStyle: 'italic',
    marginTop: 2,
  },
  staffActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 10,
  },
  editStaffBtn: {
    backgroundColor: '#D4AF37',
    borderWidth: 1,
    borderColor: '#B8860B',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
  },
  editStaffBtnText: {
    color: '#111827',
    fontSize: 11,
    fontWeight: '800',
  },
  deleteStaffBtn: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
  },
  deleteStaffBtnText: {
    color: '#DC2626',
    fontSize: 11,
    fontWeight: '700',
  },
  applyDateRangeBtn: {
    backgroundColor: '#D4AF37',
    borderWidth: 1,
    borderColor: '#B8860B',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    flex: 1,
  },
  applyDateRangeBtnText: {
    color: '#111827',
    fontSize: 12,
    fontWeight: '900',
  },
  clearAbsenceBtn: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  clearAbsenceBtnText: {
    color: '#DC2626',
    fontSize: 11,
    fontWeight: '800',
  },
  staffBlockedDatesSummary: {
    color: '#92400E',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 4,
  },
  quickAbsenceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginVertical: 6,
  },
  quickAbsenceBtn: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  quickAbsenceBtnText: {
    color: '#374151',
    fontSize: 11,
    fontWeight: '700',
  },
  quickAbsenceBtnHighlight: {
    backgroundColor: '#FFFBEB',
    borderColor: '#D4AF37',
  },
  addDatePillBtn: {
    backgroundColor: '#D4AF37',
    borderWidth: 1,
    borderColor: '#B8860B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addDatePillBtnText: {
    color: '#111827',
    fontSize: 11,
    fontWeight: '900',
  },
  blockedDatesContainer: {
    backgroundColor: '#FFF',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: '#F3E8FF',
    marginTop: 8,
  },
  blockedDateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FCE7F3',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 6,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: '#FBCFE8',
  },
  blockedDateBadgeText: {
    color: '#831843',
    fontSize: 11,
    fontWeight: '700',
  },
  blockedDateRemove: {
    color: '#DC2626',
    fontSize: 11,
    fontWeight: '900',
    marginLeft: 6,
  },
  extrasSubTitle: {
    color: '#831843',
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  extrasSectionNotice: {
    color: '#6B7280',
    fontSize: 11,
    lineHeight: 15,
    marginBottom: 8,
  },
  labelMini: {
    fontSize: 11,
    fontWeight: '700',
    color: '#374151',
    marginBottom: 4,
  },
  staffPinDisplayBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FDF2F8',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#FBCFE8',
  },
  staffPinDisplayIcon: {
    fontSize: 12,
    marginRight: 4,
  },
  staffPinDisplayLabel: {
    fontSize: 11,
    color: '#9D174D',
    fontWeight: '600',
    marginRight: 6,
  },
  staffPinValueBox: {
    backgroundColor: '#FCE7F3',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#EC4899',
  },
  staffPinDisplayValue: {
    fontSize: 12,
    color: '#BE185D',
    fontWeight: '900',
    letterSpacing: 2,
  },
  modalPinInput: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 4,
    color: '#BE185D',
    backgroundColor: '#FFF',
  },
  modalFieldHint: {
    fontSize: 11,
    color: '#6B7280',
    marginBottom: 6,
    lineHeight: 15,
  },
  catFilterContainerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 8,
  },
  manageFiltersTopBtn: {
    backgroundColor: '#FDF2F8',
    borderWidth: 1,
    borderColor: '#EC4899',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manageFiltersTopBtnText: {
    color: '#BE185D',
    fontSize: 11,
    fontWeight: '800',
  },
  manageFiltersLinkText: {
    color: '#BE185D',
    fontSize: 11,
    fontWeight: '800',
  },
  addNewFilterBox: {
    backgroundColor: '#FDF2F8',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FCE7F3',
    marginTop: 6,
  },
  filterSectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#831843',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  addFilterBtn: {
    backgroundColor: '#BE185D',
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addFilterBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '900',
  },
  filterRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#F3E8FF',
  },
  filterRowItemName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1F2937',
  },
  filterRowItemSub: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 2,
  },
  editFilterBtn: {
    backgroundColor: '#FCE7F3',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FBCFE8',
  },
  editFilterBtnText: {
    color: '#BE185D',
    fontSize: 11,
    fontWeight: '700',
  },
  deleteFilterBtn: {
    backgroundColor: 'rgba(239,68,68,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.25)',
  },
  deleteFilterBtnText: {
    color: '#DC2626',
    fontSize: 11,
    fontWeight: '700',
  },
  saveFilterNameBtn: {
    backgroundColor: '#10B981',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
  },
  saveFilterNameBtnText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '800',
  },
  cancelFilterNameBtn: {
    backgroundColor: '#E5E7EB',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
  },
  cancelFilterNameBtnText: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '900',
  },
  managerStaffAvatarContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    marginRight: 10,
    borderWidth: 1.5,
    borderColor: '#D4AF37',
    backgroundColor: '#FDF2F8',
  },
  managerStaffAvatarImg: {
    width: '100%',
    height: '100%',
  },
  managerStaffAvatarPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FDF2F8',
  },
  managerStaffAvatarInitial: {
    color: '#831843',
    fontSize: 18,
    fontWeight: '800',
  },
  avatarPickerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 8,
  },
  avatarPreviewBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#D4AF37',
    backgroundColor: '#FDF2F8',
  },
  avatarPreviewImg: {
    width: '100%',
    height: '100%',
  },
  avatarPreviewPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPreviewInitial: {
    color: '#831843',
    fontSize: 24,
    fontWeight: '800',
  },
  uploadPhotoBtn: {
    backgroundColor: 'rgba(212,175,55,0.15)',
    borderWidth: 1,
    borderColor: '#D4AF37',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  uploadPhotoBtnText: {
    color: '#831843',
    fontSize: 12,
    fontWeight: '700',
  },
  avatarPresetThumbBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1.5,
    borderColor: '#FCE7F3',
    overflow: 'hidden',
  },
  avatarPresetThumbBtnActive: {
    borderColor: '#D4AF37',
    borderWidth: 2.5,
  },
  avatarPresetThumbImg: {
    width: '100%',
    height: '100%',
  },
  confirmModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  confirmModalBox: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#FCE7F3',
    borderRadius: 14,
    padding: 20,
    width: '100%',
    maxWidth: 420,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 6,
  },
  confirmModalTitle: {
    color: '#3B1C26',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 10,
  },
  confirmModalMessage: {
    color: '#6B7280',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 20,
  },
  confirmModalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  confirmCancelBtn: {
    backgroundColor: '#F3F4F6',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  confirmCancelBtnText: {
    color: '#4B5563',
    fontSize: 13,
    fontWeight: '600',
  },
  confirmDeleteBtn: {
    backgroundColor: '#DC2626',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  confirmDeleteBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
