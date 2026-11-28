import type { User } from 'firebase/auth';
import { services } from '../lib/firebase';
import type { HistoryEntry, Note, Project, Status } from '../model/project';
import { computeTotals, DEFAULT_TARIFS, type Quote, type Tarifs } from '../model/quote';

export type AuthState =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  /** missing : pas de document admins/{uid} ; rules : lecture refusée (règles non publiées) ; error : autre. */
  | { kind: 'forbidden'; user: User; reason: 'missing' | 'rules' | 'error'; detail?: string }
  | { kind: 'admin'; user: User };

const toDate = (v: unknown): Date =>
  v && typeof (v as { toDate?: () => Date }).toDate === 'function' ? (v as { toDate: () => Date }).toDate() : new Date((v as string) ?? Date.now());

function toProject(id: string, d: Record<string, unknown>): Project {
  const history = ((d.history as Record<string, unknown>[]) ?? []).map((h) => ({ ...h, at: toDate(h.at) }) as HistoryEntry);
  const notes = ((d.notes as Record<string, unknown>[]) ?? []).map((n) => ({ ...n, at: toDate(n.at) }) as Note);
  const quote = d.quote as (Quote & { updatedAt?: unknown }) | undefined;
  return {
    id,
    reference: (d.reference as string) ?? id.slice(0, 8),
    ownerUid: d.ownerUid as string,
    status: (d.status as Status) ?? 'nouveau',
    config: d.config as Project['config'],
    contact: d.contact as Project['contact'],
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt ?? d.createdAt),
    history,
    notes,
    quote: quote ? { ...quote, updatedAt: quote.updatedAt ? toDate(quote.updatedAt) : undefined } : undefined,
  };
}

/** Suit la connexion et vérifie que le compte figure dans la collection `admins`. */
export async function watchAuth(cb: (s: AuthState) => void): Promise<() => void> {
  const { auth, db } = await services();
  const { onAuthStateChanged } = await import('firebase/auth');
  const { doc, getDoc } = await import('firebase/firestore');
  return onAuthStateChanged(auth, async (user) => {
    if (!user || user.isAnonymous) return cb({ kind: 'signedOut' });
    try {
      const snap = await getDoc(doc(db, 'admins', user.uid));
      cb(snap.exists() ? { kind: 'admin', user } : { kind: 'forbidden', user, reason: 'missing' });
    } catch (e) {
      const code = (e as { code?: string }).code;
      cb({
        kind: 'forbidden',
        user,
        reason: code === 'permission-denied' ? 'rules' : 'error',
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  });
}

export async function signIn(email: string, password: string) {
  const { auth } = await services();
  const { signInWithEmailAndPassword } = await import('firebase/auth');
  await signInWithEmailAndPassword(auth, email, password);
}

export async function resetPassword(email: string) {
  const { auth } = await services();
  const { sendPasswordResetEmail } = await import('firebase/auth');
  await sendPasswordResetEmail(auth, email);
}

export async function signOut() {
  const { auth } = await services();
  await auth.signOut();
}

/** Liste des projets en temps réel (les 300 plus récents). */
export async function watchProjects(cb: (p: Project[]) => void, onError: (e: Error) => void): Promise<() => void> {
  const { db } = await services();
  const { collection, limit, onSnapshot, orderBy, query } = await import('firebase/firestore');
  const q = query(collection(db, 'configurations'), orderBy('createdAt', 'desc'), limit(300));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => toProject(d.id, d.data()))),
    (e) => onError(e),
  );
}

async function by() {
  const { auth } = await services();
  return auth.currentUser?.email ?? 'atelier';
}

export async function setStatus(id: string, status: Status, note?: string) {
  const { db } = await services();
  const { arrayUnion, doc, serverTimestamp, Timestamp, updateDoc } = await import('firebase/firestore');
  const entry: Record<string, unknown> = { status, at: Timestamp.now(), by: await by() };
  if (note) entry.note = note;
  await updateDoc(doc(db, 'configurations', id), { status, history: arrayUnion(entry), updatedAt: serverTimestamp() });
}

export async function saveQuote(id: string, quote: Quote) {
  const { db } = await services();
  const { doc, serverTimestamp, updateDoc } = await import('firebase/firestore');
  const totals = computeTotals(quote.lines, quote.discountPct, quote.vatRate, quote.depositPct);
  await updateDoc(doc(db, 'configurations', id), {
    quote: { ...quote, totals, updatedAt: serverTimestamp() },
    updatedAt: serverTimestamp(),
  });
}

export async function addNote(id: string, text: string) {
  const { db } = await services();
  const { arrayUnion, doc, serverTimestamp, Timestamp, updateDoc } = await import('firebase/firestore');
  await updateDoc(doc(db, 'configurations', id), {
    notes: arrayUnion({ text, at: Timestamp.now(), by: await by() }),
    updatedAt: serverTimestamp(),
  });
}

export async function loadTarifs(): Promise<Tarifs> {
  const { db } = await services();
  const { doc, getDoc } = await import('firebase/firestore');
  const snap = await getDoc(doc(db, 'settings', 'tarifs'));
  if (!snap.exists()) return DEFAULT_TARIFS;
  const d = snap.data() as Partial<Tarifs>;
  // Fusion avec les valeurs par défaut : une nouvelle finition du catalogue a toujours un prix.
  return {
    ...DEFAULT_TARIFS,
    ...d,
    materials: { ...DEFAULT_TARIFS.materials, ...d.materials },
    hardware: { ...DEFAULT_TARIFS.hardware, ...d.hardware },
    company: { ...DEFAULT_TARIFS.company, ...d.company },
  };
}

export async function saveTarifs(t: Tarifs) {
  const { db } = await services();
  const { doc, setDoc } = await import('firebase/firestore');
  await setDoc(doc(db, 'settings', 'tarifs'), t);
}
