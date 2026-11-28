/**
 * Tests des règles Firestore sur l'émulateur : `npm run test:rules`.
 * Chaque cas utilise le vrai SDK client, comme le navigateur.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInAnonymously } from 'firebase/auth';
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { defaultConfig } from '../src/model/layout';

const PROJECT = 'demo-configurateur';
const apps: FirebaseApp[] = [];

async function client(name: string, kind: 'anon' | { email: string }) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT, authDomain: 'demo' }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const cred = kind === 'anon' ? await signInAnonymously(auth) : await createUserWithEmailAndPassword(auth, kind.email, 'motdepasse123');
  return { db, uid: cred.user.uid };
}

/** Écriture « propriétaire » : contourne les règles, comme la console Firebase. */
async function seedAdmin(uid: string) {
  const res = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/admins/${uid}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'content-type': 'application/json' },
    body: JSON.stringify({ fields: { role: { stringValue: 'atelier' } } }),
  });
  expect(res.ok).toBe(true);
}

const project = (ownerUid: string, over: Record<string, unknown> = {}) => ({
  ownerUid,
  reference: 'MS-261128-TEST',
  status: 'nouveau',
  config: defaultConfig('dressing'),
  contact: { name: 'Jeanne Test', email: 'jeanne@example.com', phone: '', city: 'Lyon', message: '' },
  history: [{ status: 'nouveau', at: Timestamp.now(), by: 'client' }],
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...over,
});

let alice: { db: Firestore; uid: string };
let bob: { db: Firestore; uid: string };
let atelier: { db: Firestore; uid: string };
let intrus: { db: Firestore; uid: string };
let aliceProject: string;

beforeAll(async () => {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  alice = await client('alice', 'anon');
  bob = await client('bob', 'anon');
  atelier = await client('atelier', { email: 'atelier@example.com' });
  intrus = await client('intrus', { email: 'intrus@example.com' });
  await seedAdmin(atelier.uid);
});

afterAll(async () => {
  await Promise.all(apps.map((a) => deleteApp(a)));
});

describe('client anonyme', () => {
  it('crée son projet', async () => {
    const ref = await addDoc(collection(alice.db, 'configurations'), project(alice.uid));
    aliceProject = ref.id;
    expect((await getDoc(ref)).exists()).toBe(true);
  });

  it('ne peut pas créer un projet au nom d’un autre', async () => {
    await expect(addDoc(collection(alice.db, 'configurations'), project(bob.uid))).rejects.toThrow();
  });

  it('ne peut pas imposer un statut ni ajouter un devis', async () => {
    await expect(addDoc(collection(alice.db, 'configurations'), project(alice.uid, { status: 'accepte' }))).rejects.toThrow();
    await expect(addDoc(collection(alice.db, 'configurations'), project(alice.uid, { quote: { total: 1 } }))).rejects.toThrow();
  });

  it('refuse un contact invalide ou trop long', async () => {
    const bad = (contact: Record<string, string>) =>
      addDoc(collection(alice.db, 'configurations'), project(alice.uid, { contact: { name: 'A', email: 'a@b.fr', phone: '', city: '', message: '', ...contact } }));
    await expect(bad({ email: 'pas-un-email' })).rejects.toThrow();
    await expect(bad({ name: '' })).rejects.toThrow();
    await expect(bad({ message: 'x'.repeat(3001) })).rejects.toThrow();
  });

  it('ne peut pas antidater sa demande', async () => {
    await expect(addDoc(collection(alice.db, 'configurations'), project(alice.uid, { createdAt: Timestamp.fromDate(new Date(2020, 0, 1)) }))).rejects.toThrow();
  });

  it('ne peut ni modifier ni supprimer son projet', async () => {
    const ref = doc(alice.db, 'configurations', aliceProject);
    await expect(updateDoc(ref, { status: 'accepte' })).rejects.toThrow();
    await expect(deleteDoc(ref)).rejects.toThrow();
  });

  it('ne voit pas les projets des autres', async () => {
    await expect(getDoc(doc(bob.db, 'configurations', aliceProject))).rejects.toThrow();
    await expect(getDocs(collection(bob.db, 'configurations'))).rejects.toThrow();
  });

  it('n’a pas accès aux tarifs ni aux comptes atelier', async () => {
    await expect(getDoc(doc(alice.db, 'settings', 'tarifs'))).rejects.toThrow();
    await expect(setDoc(doc(alice.db, 'admins', alice.uid), { role: 'atelier' })).rejects.toThrow();
  });
});

describe('compte connecté non autorisé', () => {
  it('ne lit pas les projets et ne peut pas se déclarer atelier', async () => {
    await expect(getDocs(collection(intrus.db, 'configurations'))).rejects.toThrow();
    await expect(setDoc(doc(intrus.db, 'admins', intrus.uid), { role: 'atelier' })).rejects.toThrow();
  });
});

describe('atelier', () => {
  it('liste tous les projets', async () => {
    const snap = await getDocs(collection(atelier.db, 'configurations'));
    expect(snap.size).toBeGreaterThanOrEqual(1);
  });

  it('change le statut, ajoute un devis et des notes', async () => {
    const ref = doc(atelier.db, 'configurations', aliceProject);
    await updateDoc(ref, { status: 'etude', quote: { lines: [] }, notes: [{ text: 'Appeler la cliente', at: Timestamp.now(), by: 'atelier' }] });
    expect((await getDoc(ref)).data()?.status).toBe('etude');
  });

  it('ne réécrit jamais la demande du client', async () => {
    const ref = doc(atelier.db, 'configurations', aliceProject);
    await expect(updateDoc(ref, { 'contact.email': 'autre@example.com' })).rejects.toThrow();
    await expect(updateDoc(ref, { 'config.depth': 400 })).rejects.toThrow();
  });

  it('gère les tarifs', async () => {
    await setDoc(doc(atelier.db, 'settings', 'tarifs'), { hourlyRate: 60 });
    expect((await getDoc(doc(atelier.db, 'settings', 'tarifs'))).data()?.hourlyRate).toBe(60);
  });

  it('le client voit l’avancement de son propre projet', async () => {
    expect((await getDoc(doc(alice.db, 'configurations', aliceProject))).data()?.status).toBe('etude');
  });
});
