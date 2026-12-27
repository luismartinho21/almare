import AsyncStorage from '@react-native-async-storage/async-storage';

export interface FirebaseCredentials {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

const STORAGE_KEY = '@almare_cloud_firebase_config';

/**
 * Credenciais definitivas de Produção do projeto Firebase Firestore (Almare).
 * A aplicação arranca automaticamente ligada a esta base de dados em todos
 * os telemóveis e computadores sem necessidade de configuração manual.
 */
export const DEFAULT_FIREBASE_CONFIG: FirebaseCredentials = {
  apiKey: 'AIzaSyBmW_MhPT22CWpXvQMw-S8fYLjnWUzJuIw',
  authDomain: 'almare-553e8.firebaseapp.com',
  projectId: 'almare-553e8',
  storageBucket: 'almare-553e8.firebasestorage.app',
  messagingSenderId: '982086416122',
  appId: '1:982086416122:web:47ed6463999ae67337fb43',
};

/**
 * Regras de Segurança do Firestore para Produção (substitui o Modo de Teste de 30 dias).
 * Garante acesso exclusivo e validado às coleções: appointments, bookedSlots, services, staff, settings e anamneses.
 */
export const PRODUCTION_FIRESTORE_RULES = `rules_version = '2';

// =============================================================================
// Assumed Data Model (Almare)
// =============================================================================
//
// Collection: appointments
// Document ID: appointmentId (must match data.id)
// Fields:
//   - id: string (required, == docId)
//   - branch: string (required, 'barber' | 'beauty')
//   - clientName: string (required, 1..150 chars)
//   - clientPhone: string (required, 3..50 chars)
//   - serviceId: string (required, 1..150 chars)
//   - serviceName: string (required, 1..500 chars)
//   - servicePrice: number (required, 0..10000)
//   - serviceDuration: number (required, >0..1440)
//   - staffId: string (required, 1..150 chars)
//   - staffName: string (required, 1..150 chars)
//   - date: string (required, YYYY-MM-DD)
//   - timeSlot: string (required, HH:MM)
//   - status: string (required, 'confirmed' | 'completed' | 'cancelled')
//   - notes: string (optional, <= 1000 chars)
//   - paymentStatus / experiencePaymentStatus / amountPaid / stripePaymentIntentId / paidAt:
//       restricted on public client creation to prevent payment spoofing.
//
// Collection: bookedSlots
// Document ID: slotId (must match data.id)
// Fields (strict schema, no PII):
//   - id, branch, staffId, date, timeSlot, serviceDuration, status
//
// Collection: services
// Document ID: serviceId (must match data.id)
// Fields: id, branch, category, name, price, durationMinutes (+ optional extras)
//
// Collection: staff
// Document ID: staffId (must match data.id)
// Fields: id, branch, name, roleTitle, workingHours (+ optional schedule/metadata)
//
// Collection: settings
// Document ID: 'businessConfig'
// Fields: barberShopName, beautyShopName, pins (+ optional config)
// Document ID: 'anamneseTemplate'
// Fields:
//   - questions: list (required, 1..80 items)
//   - consentText: string (required, 20..2000 chars)
//   - updatedAt: string (required, 10..60 chars, ISO timestamp)
//   - updatedBy: string (optional, <= 150 chars)
//
// Collection: anamneses
// Document ID: anamneseId (must match data.id)
// Fields (GDPR / RGPD Special Category Health Data — restricted to staff/gestor/admin):
//   - id: string (required, == docId, 1..150 chars, immutable)
//   - branch: string (required, 'barber' | 'beauty')
//   - clientName: string (required, 1..150 chars)
//   - clientPhone: string (required, 3..50 chars)
//   - staffName: string (required, 1..150 chars)
//   - serviceName: string (required, 1..300 chars)
//   - generalHealth: map (required, <= 50 keys, may be empty {})
//   - barberAnswers: map (optional, <= 50 keys)
//   - beautyAnswers: map (optional, <= 50 keys)
//   - customAnswers: map (optional, <= 80 keys)
//   - questionSnapshot: list (optional, <= 80 items)
//   - consentAccepted: bool (required, must be true)
//   - consentText: string (required, 20..2000 chars)
//   - consentAt: string (required, 10..60 chars, ISO timestamp)
//   - signatureDataUrl: string (required, 50..350000 chars, base64 PNG signature)
//   - createdAt: string (required, 10..60 chars, ISO timestamp, immutable on update)
//   - notes: string (optional, <= 2000 chars)
//   - staffId, appointmentId, clientBirthDate, clientEmail, updatedAt, updatedBy, createdByRole: optional metadata
// =============================================================================

service cloud.firestore {
  match /databases/{database}/documents {

    // =========================================================================
    // FUNÇÕES AUXILIARES DE AUTENTICAÇÃO E RBAC (FIREBASE AUTH CUSTOM CLAIMS)
    // =========================================================================

    function isSignedIn() {
      return request.auth != null;
    }

    function isGestor() {
      return isSignedIn()
        && request.auth.token.role in ['gestor_barber', 'gestor_beauty'];
    }

    function isManagerOrAdmin() {
      return isSignedIn()
        && request.auth.token.role in ['admin', 'gestor_barber', 'gestor_beauty'];
    }

    function isStaffOrAbove() {
      return isSignedIn()
        && request.auth.token.role in ['admin', 'gestor_barber', 'gestor_beauty', 'staff'];
    }

    // =========================================================================
    // FUNÇÕES AUXILIARES DE VALIDAÇÃO DE DADOS (PRODUÇÃO ALMARE)
    // =========================================================================

    function isValidBranch(branch) {
      return branch is string && (branch == 'barber' || branch == 'beauty');
    }

    function isValidAppointmentStatus(status) {
      return status is string && (
        status == 'confirmed' ||
        status == 'completed' ||
        status == 'cancelled'
      );
    }

    function isValidAppointment(data, docId) {
      return data.keys().hasAll([
          'id',
          'branch',
          'clientName',
          'clientPhone',
          'serviceId',
          'serviceName',
          'servicePrice',
          'serviceDuration',
          'staffId',
          'staffName',
          'date',
          'timeSlot',
          'status'
        ])
        && data.id is string && data.id == docId
        && isValidBranch(data.branch)
        && data.clientName is string && data.clientName.size() >= 1 && data.clientName.size() <= 150
        && data.clientPhone is string && data.clientPhone.size() >= 3 && data.clientPhone.size() <= 50
        && data.serviceId is string && data.serviceId.size() >= 1 && data.serviceId.size() <= 150
        && data.serviceName is string && data.serviceName.size() >= 1 && data.serviceName.size() <= 500
        && data.servicePrice is number && data.servicePrice >= 0 && data.servicePrice <= 10000
        && data.serviceDuration is number && data.serviceDuration > 0 && data.serviceDuration <= 1440
        && data.staffId is string && data.staffId.size() >= 1 && data.staffId.size() <= 150
        && data.staffName is string && data.staffName.size() >= 1 && data.staffName.size() <= 150
        && data.date is string && data.date.matches('^\\\\d{4}-\\\\d{2}-\\\\d{2}$')
        && data.timeSlot is string && data.timeSlot.matches('^\\\\d{2}:\\\\d{2}$')
        && isValidAppointmentStatus(data.status)
        && (!('notes' in data) || (data.notes is string && data.notes.size() <= 1000));
    }

    function isValidClientAppointmentCreate(data, docId) {
      return isValidAppointment(data, docId)
        && data.status == 'confirmed'
        && (!('paymentStatus' in data) || data.paymentStatus == 'pending')
        && (!('experiencePaymentStatus' in data) || data.experiencePaymentStatus == 'pending')
        && (!('amountPaid' in data) || data.amountPaid == 0)
        && !('stripePaymentIntentId' in data)
        && !('paidAt' in data)
        && (!('notes' in data) || (data.notes is string && data.notes.size() <= 1000));
    }

    function isValidClientAppointmentReschedule(newData, oldData, docId) {
      return isValidAppointment(newData, docId)
        && oldData.status == 'confirmed'
        && newData.status == 'confirmed'
        && newData.id == oldData.id
        && newData.branch == oldData.branch
        && newData.clientPhone == oldData.clientPhone
        && newData.clientName == oldData.clientName
        && newData.get('rescheduleCount', 0) == oldData.get('rescheduleCount', 0) + 1
        && newData.get('rescheduleCount', 0) <= 1
        && newData.get('rescheduledBy', '') == 'client'
        && newData.get('paymentStatus', null) == oldData.get('paymentStatus', null)
        && newData.get('amountPaid', null) == oldData.get('amountPaid', null)
        && newData.get('depositPercent', null) == oldData.get('depositPercent', null)
        && newData.get('paymentProvider', null) == oldData.get('paymentProvider', null)
        && newData.get('stripeSessionId', null) == oldData.get('stripeSessionId', null)
        && newData.get('stripePaymentIntentId', null) == oldData.get('stripePaymentIntentId', null)
        && newData.get('paidAt', null) == oldData.get('paidAt', null)
        && newData.get('experiencePaymentStatus', null) == oldData.get('experiencePaymentStatus', null);
    }

    function isValidService(data, docId) {
      return data.keys().hasAll([
          'id',
          'branch',
          'category',
          'name',
          'price',
          'durationMinutes'
        ])
        && data.id is string && data.id == docId
        && isValidBranch(data.branch)
        && data.category is string && data.category.size() >= 1 && data.category.size() <= 100
        && data.name is string && data.name.size() >= 1 && data.name.size() <= 200
        && data.price is number && data.price >= 0 && data.price <= 10000
        && data.durationMinutes is number && data.durationMinutes > 0 && data.durationMinutes <= 1440;
    }

    function isValidStaff(data, docId) {
      return data.keys().hasAll([
          'id',
          'branch',
          'name',
          'roleTitle',
          'workingHours'
        ])
        && data.id is string && data.id == docId
        && isValidBranch(data.branch)
        && data.name is string && data.name.size() >= 1 && data.name.size() <= 150
        && data.roleTitle is string && data.roleTitle.size() >= 1 && data.roleTitle.size() <= 150
        && data.workingHours is map;
    }

    function isValidBusinessConfig(data) {
      return data.keys().hasAll([
          'barberShopName',
          'beautyShopName',
          'pins'
        ])
        && data.barberShopName is string && data.barberShopName.size() >= 1 && data.barberShopName.size() <= 150
        && data.beautyShopName is string && data.beautyShopName.size() >= 1 && data.beautyShopName.size() <= 150
        && data.pins is map;
    }

    function isValidAnamneseTemplate(data) {
      return data.keys().hasAll([
          'questions',
          'consentText',
          'updatedAt'
        ])
        && data.keys().size() <= 10
        && data.questions is list && data.questions.size() >= 1 && data.questions.size() <= 80
        && data.consentText is string && data.consentText.size() >= 20 && data.consentText.size() <= 2000
        && data.updatedAt is string && data.updatedAt.size() >= 10 && data.updatedAt.size() <= 60
        && (!('updatedBy' in data) || data.updatedBy == null || (data.updatedBy is string && data.updatedBy.size() <= 150));
    }

    function isValidBookedSlot(data, docId) {
      return data.keys().hasOnly([
          'id',
          'branch',
          'staffId',
          'date',
          'timeSlot',
          'serviceDuration',
          'status'
        ])
        && data.keys().hasAll([
          'id',
          'branch',
          'staffId',
          'date',
          'timeSlot',
          'serviceDuration',
          'status'
        ])
        && data.id is string && data.id == docId
        && isValidBranch(data.branch)
        && data.staffId is string && data.staffId.size() >= 1 && data.staffId.size() <= 150
        && data.date is string && data.date.matches('^\\\\d{4}-\\\\d{2}-\\\\d{2}$')
        && data.timeSlot is string && data.timeSlot.matches('^\\\\d{2}:\\\\d{2}$')
        && data.serviceDuration is number && data.serviceDuration > 0 && data.serviceDuration <= 1440
        && isValidAppointmentStatus(data.status);
    }

    function isValidAnamnese(data, docId) {
      return data.keys().hasAll([
          'id',
          'branch',
          'clientName',
          'clientPhone',
          'staffName',
          'serviceName',
          'generalHealth',
          'consentAccepted',
          'consentText',
          'consentAt',
          'signatureDataUrl',
          'createdAt'
        ])
        && data.keys().size() <= 30
        && data.id is string && data.id == docId && data.id.size() >= 1 && data.id.size() <= 150
        && isValidBranch(data.branch)
        && data.clientName is string && data.clientName.size() >= 1 && data.clientName.size() <= 150
        && data.clientPhone is string && data.clientPhone.size() >= 3 && data.clientPhone.size() <= 50
        && data.staffName is string && data.staffName.size() >= 1 && data.staffName.size() <= 150
        && data.serviceName is string && data.serviceName.size() >= 1 && data.serviceName.size() <= 300
        && data.generalHealth is map && data.generalHealth.size() <= 50
        && (!('barberAnswers' in data) || data.barberAnswers == null || (data.barberAnswers is map && data.barberAnswers.size() <= 50))
        && (!('beautyAnswers' in data) || data.beautyAnswers == null || (data.beautyAnswers is map && data.beautyAnswers.size() <= 50))
        && (!('customAnswers' in data) || data.customAnswers == null || (data.customAnswers is map && data.customAnswers.size() <= 80))
        && (!('questionSnapshot' in data) || data.questionSnapshot == null || (data.questionSnapshot is list && data.questionSnapshot.size() <= 80))
        && data.consentAccepted is bool && data.consentAccepted == true
        && data.consentText is string && data.consentText.size() >= 20 && data.consentText.size() <= 2000
        && data.consentAt is string && data.consentAt.size() >= 10 && data.consentAt.size() <= 60
        && data.signatureDataUrl is string && data.signatureDataUrl.size() >= 50 && data.signatureDataUrl.size() <= 350000
        && data.createdAt is string && data.createdAt.size() >= 10 && data.createdAt.size() <= 60
        && (!('notes' in data) || data.notes == null || (data.notes is string && data.notes.size() <= 2000))
        && (!('staffId' in data) || data.staffId == null || (data.staffId is string && data.staffId.size() <= 150))
        && (!('appointmentId' in data) || data.appointmentId == null || (data.appointmentId is string && data.appointmentId.size() <= 150))
        && (!('clientBirthDate' in data) || data.clientBirthDate == null || (data.clientBirthDate is string && data.clientBirthDate.size() <= 50))
        && (!('clientEmail' in data) || data.clientEmail == null || (data.clientEmail is string && data.clientEmail.size() <= 200))
        && (!('updatedAt' in data) || data.updatedAt == null || (data.updatedAt is string && data.updatedAt.size() <= 60))
        && (!('updatedBy' in data) || data.updatedBy == null || (data.updatedBy is string && data.updatedBy.size() <= 150))
        && (!('createdByRole' in data) || data.createdByRole == null || (data.createdByRole is string && data.createdByRole.size() <= 50));
    }

    // =========================================================================
    // 1. COLEÇÃO: appointments (Marcações Completas — Gestor / Staff)
    // - Leitura restrita a staff ou superior (proteção PII / RGPD)
    // - Criação pública permitida apenas com validação estrita anti-spoofing
    // - Eliminação física restrita exclusivamente a Gestores/Admin (isManagerOrAdmin())
    // =========================================================================
    match /appointments/{appointmentId} {
      allow read: if isStaffOrAbove();
      allow create: if isValidClientAppointmentCreate(request.resource.data, appointmentId)
        || (isStaffOrAbove() && isValidAppointment(request.resource.data, appointmentId));
      allow update: if (isStaffOrAbove() && isValidAppointment(request.resource.data, appointmentId))
        || isValidClientAppointmentReschedule(request.resource.data, resource.data, appointmentId);
      allow delete: if isManagerOrAdmin();
    }

    // =========================================================================
    // 1B. COLEÇÃO: bookedSlots (Vagas Ocupadas Anónimas — Modo Cliente RGPD)
    // - Apenas data, hora, duração, staffId e estado (PROIBIDO guardar nomes ou telemóveis)
    // =========================================================================
    match /bookedSlots/{slotId} {
      allow read: if true;
      allow create: if isValidBookedSlot(request.resource.data, slotId)
        && request.resource.data.status == 'confirmed';
      allow update: if (isStaffOrAbove() && isValidBookedSlot(request.resource.data, slotId))
        || (isValidBookedSlot(request.resource.data, slotId)
          && resource.data.status == 'confirmed'
          && request.resource.data.status == 'confirmed'
          && request.resource.data.branch == resource.data.branch);
      allow delete: if isManagerOrAdmin();
    }

    // =========================================================================
    // 2. COLEÇÃO: services (Catálogo de Serviços, Preços, Extras & Experiências)
    // =========================================================================
    match /services/{serviceId} {
      allow read: if true;
      allow create, update: if isGestor() && isValidService(request.resource.data, serviceId);
      allow delete: if isGestor();
    }

    // =========================================================================
    // 3. COLEÇÃO: staff (Equipa, Horários, Ausências & PINs Individuais)
    // =========================================================================
    match /staff/{staffId} {
      allow read: if true;
      allow create, update: if isGestor() && isValidStaff(request.resource.data, staffId);
      allow delete: if isGestor();
    }

    // =========================================================================
    // 4. COLEÇÃO: settings (Configurações Globais do Estabelecimento)
    // - 'businessConfig': leitura pública, escrita exclusiva para Gestores/Admin
    // - 'anamneseTemplate': leitura para Staff/Gestores/Admin, escrita exclusiva para Gestores/Admin
    // - Eliminação física bloqueada
    // =========================================================================
    match /settings/{settingId} {
      allow read: if settingId == 'businessConfig'
        || (settingId == 'anamneseTemplate' && isStaffOrAbove());
      allow create, update: if (settingId == 'businessConfig'
          && isManagerOrAdmin()
          && isValidBusinessConfig(request.resource.data))
        || (settingId == 'anamneseTemplate'
          && isManagerOrAdmin()
          && isValidAnamneseTemplate(request.resource.data));
      allow delete: if false;
    }

    // =========================================================================
    // 5. COLEÇÃO: anamneses (Fichas de Anamnese — Dados de Saúde RGPD Art. 9.º)
    // - ESTRITAMENTE PRIVADA: proibida leitura ou escrita pública (apenas staff/gestor/admin autenticados)
    // - Exige consentimento explícito assinado (consentAccepted == true + assinatura digital)
    // - Eliminação física permitida a profissionais autorizados para cumprir direito ao apagamento (RGPD)
    // =========================================================================
    match /anamneses/{anamneseId} {
      allow read: if isStaffOrAbove();
      allow create: if isStaffOrAbove()
        && isValidAnamnese(request.resource.data, anamneseId);
      allow update: if isStaffOrAbove()
        && isValidAnamnese(request.resource.data, anamneseId)
        && request.resource.data.createdAt == resource.data.createdAt;
      allow delete: if isStaffOrAbove();
    }

    // =========================================================================
    // BLOQUEIO TOTAL DE QUALQUER OUTRA COLEÇÃO NÃO AUTORIZADA
    // =========================================================================
    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;

const normalizeCredentials = (rawConfig: Partial<FirebaseCredentials> | null | undefined): FirebaseCredentials => {
  if (!rawConfig || !rawConfig.projectId || !rawConfig.apiKey) {
    return DEFAULT_FIREBASE_CONFIG;
  }

  const projectId = rawConfig.projectId.trim();
  const apiKey = rawConfig.apiKey.trim();

  if (!projectId || !apiKey) {
    return DEFAULT_FIREBASE_CONFIG;
  }

  // Se for o projeto de produção padrão, garante todos os campos preenchidos
  if (projectId === DEFAULT_FIREBASE_CONFIG.projectId) {
    return {
      apiKey: apiKey || DEFAULT_FIREBASE_CONFIG.apiKey,
      projectId: DEFAULT_FIREBASE_CONFIG.projectId,
      authDomain: rawConfig.authDomain?.trim() || DEFAULT_FIREBASE_CONFIG.authDomain,
      storageBucket: rawConfig.storageBucket?.trim() || DEFAULT_FIREBASE_CONFIG.storageBucket,
      messagingSenderId: rawConfig.messagingSenderId?.trim() || DEFAULT_FIREBASE_CONFIG.messagingSenderId,
      appId: rawConfig.appId?.trim() || DEFAULT_FIREBASE_CONFIG.appId,
    };
  }

  return {
    apiKey,
    projectId,
    authDomain: rawConfig.authDomain?.trim() || `${projectId}.firebaseapp.com`,
    storageBucket: rawConfig.storageBucket?.trim() || `${projectId}.firebasestorage.app`,
    messagingSenderId: rawConfig.messagingSenderId?.trim() || '',
    appId: rawConfig.appId?.trim() || '',
  };
};

export const loadStoredFirebaseConfig = async (): Promise<FirebaseCredentials> => {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (isFirebaseConfigured(parsed)) {
        return normalizeCredentials(parsed);
      }
    }
  } catch {
    // Fallback para localStorage na Web se AsyncStorage falhar
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isFirebaseConfigured(parsed)) {
          return normalizeCredentials(parsed);
        }
      }
    } catch {
      // ignore
    }
  }

  return DEFAULT_FIREBASE_CONFIG;
};

export const saveStoredFirebaseConfig = async (config: FirebaseCredentials): Promise<void> => {
  const normalized = normalizeCredentials(config);
  const serialized = JSON.stringify(normalized);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, serialized);
  } catch (e) {
    console.warn('Failed to save Firebase credentials to AsyncStorage:', e);
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // ignore
    }
  }
};

export const resetToDefaultFirebaseConfig = async (): Promise<FirebaseCredentials> => {
  await saveStoredFirebaseConfig(DEFAULT_FIREBASE_CONFIG);
  return DEFAULT_FIREBASE_CONFIG;
};

export const isFirebaseConfigured = (config: Partial<FirebaseCredentials> | null | undefined): boolean => {
  return Boolean(
    config &&
    typeof config.apiKey === 'string' &&
    typeof config.projectId === 'string' &&
    config.apiKey.trim().length > 10 &&
    config.projectId.trim().length > 2
  );
};
