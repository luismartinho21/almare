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
 * Acesso às coleções appointments, services, staff e settings, sem validação de esquema:
 * o gestor guarda e o Firestore aceita.
 */
export const PRODUCTION_FIRESTORE_RULES = `rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {

    // Sem validação de esquema: o gestor guarda e o Firestore aceita.
    // (O acesso de gestor é controlado por PIN na app; não há Firebase Auth.)

    match /appointments/{appointmentId} {
      allow read, create, update: if true;
      allow delete: if false;
    }

    match /services/{serviceId} {
      allow read, create, update, delete: if true;
    }

    match /staff/{staffId} {
      allow read, create, update, delete: if true;
    }

    match /settings/{settingId} {
      allow read, create, update: if settingId == 'businessConfig';
      allow delete: if false;
    }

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
