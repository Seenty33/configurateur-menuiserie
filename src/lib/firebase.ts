import type { Config } from '../model/types';

export interface Contact {
  name: string;
  email: string;
  phone: string;
  city: string;
  message: string;
}

const env = import.meta.env;
export const firebaseEnabled = Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID);

/** Chargement paresseux du SDK Firebase : il n'alourdit pas le premier affichage. */
async function services() {
  const [{ initializeApp, getApps }, { getAuth, signInAnonymously }, { getFirestore }] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
    import('firebase/firestore'),
  ]);
  const app =
    getApps()[0] ??
    initializeApp({
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    });
  const auth = getAuth(app);
  if (!auth.currentUser) await signInAnonymously(auth);
  return { db: getFirestore(app), uid: auth.currentUser!.uid };
}

/** Envoie le projet à l'atelier. Retourne l'identifiant du projet. */
export async function submitProject(config: Config, contact: Contact): Promise<{ id: string; remote: boolean }> {
  if (!firebaseEnabled) {
    const id = `local-${Date.now().toString(36)}`;
    try {
      const all = JSON.parse(localStorage.getItem('configurateur:envois') ?? '[]');
      all.push({ id, config, contact, createdAt: new Date().toISOString() });
      localStorage.setItem('configurateur:envois', JSON.stringify(all));
    } catch {
      /* stockage indisponible */
    }
    return { id, remote: false };
  }
  const { db, uid } = await services();
  const { addDoc, collection, serverTimestamp } = await import('firebase/firestore');
  const ref = await addDoc(collection(db, 'configurations'), {
    ownerUid: uid,
    status: 'nouveau',
    config,
    contact,
    createdAt: serverTimestamp(),
  });
  return { id: ref.id, remote: true };
}
