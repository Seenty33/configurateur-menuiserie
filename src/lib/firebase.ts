import type { Config } from '../model/types';
import { makeReference, type Contact } from '../model/project';
import { firebaseConfig, firebaseEnabled, useEmulator } from './firebase-config';

export type { Contact };
export { firebaseEnabled };

/** Chargement paresseux du SDK Firebase : il n'alourdit pas le premier affichage. */
let cached: Promise<{
  app: import('firebase/app').FirebaseApp;
  auth: import('firebase/auth').Auth;
  db: import('firebase/firestore').Firestore;
}> | null = null;

export function services() {
  cached ??= (async () => {
    const [{ initializeApp }, authMod, fsMod] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
    ]);
    const app = initializeApp(firebaseConfig);
    const auth = authMod.getAuth(app);
    const db = fsMod.getFirestore(app);
    if (useEmulator) {
      authMod.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      fsMod.connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }
    await auth.authStateReady();
    return { app, auth, db };
  })();
  return cached;
}

/** Envoie le projet à l'atelier. Retourne la référence du projet. */
export async function submitProject(config: Config, contact: Contact): Promise<{ id: string; reference: string; remote: boolean }> {
  const reference = makeReference();
  if (!firebaseEnabled) {
    try {
      const all = JSON.parse(localStorage.getItem('configurateur:envois') ?? '[]');
      all.push({ reference, config, contact, createdAt: new Date().toISOString() });
      localStorage.setItem('configurateur:envois', JSON.stringify(all));
    } catch {
      /* stockage indisponible */
    }
    return { id: reference, reference, remote: false };
  }
  const { auth, db } = await services();
  const { signInAnonymously } = await import('firebase/auth');
  const { addDoc, collection, serverTimestamp, Timestamp } = await import('firebase/firestore');
  // Un visiteur reste anonyme ; un compte atelier connecté dans le même navigateur est réutilisé.
  if (!auth.currentUser) await signInAnonymously(auth);
  const ref = await addDoc(collection(db, 'configurations'), {
    ownerUid: auth.currentUser!.uid,
    reference,
    status: 'nouveau',
    config,
    contact,
    history: [{ status: 'nouveau', at: Timestamp.now(), by: 'client' }],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return { id: ref.id, reference, remote: true };
}
