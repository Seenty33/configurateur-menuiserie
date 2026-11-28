/**
 * Configuration web Firebase.
 *
 * Ces valeurs sont publiques par nature (elles sont visibles dans le navigateur) :
 * la sécurité repose sur les règles `firestore.rules` et l'authentification,
 * pas sur le secret de cette configuration. On peut donc les versionner ici.
 * Les variables VITE_FIREBASE_* (fichier .env.local) ont priorité si elles existent.
 */
const PUBLIC_CONFIG = {
  apiKey: 'AIzaSyD5TzrLy12fz8xB9aHSULXb2aX5L_HFiDM',
  authDomain: 'configurateur-menuiserie.firebaseapp.com',
  projectId: 'configurateur-menuiserie',
  storageBucket: 'configurateur-menuiserie.firebasestorage.app',
  messagingSenderId: '556320921499',
  appId: '1:556320921499:web:1e6650ef77cbdecca2733e',
};

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || PUBLIC_CONFIG.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || PUBLIC_CONFIG.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || PUBLIC_CONFIG.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || PUBLIC_CONFIG.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || PUBLIC_CONFIG.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || PUBLIC_CONFIG.appId,
};

/** Émulateurs locaux (tests) : VITE_FIREBASE_EMULATOR=true. */
export const useEmulator = env.VITE_FIREBASE_EMULATOR === 'true';

export const firebaseEnabled = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
