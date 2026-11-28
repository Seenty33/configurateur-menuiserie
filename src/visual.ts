import { create } from 'zustand';
import type { Config } from './model/types';

/**
 * État du « Chez vous » : photo de la pièce et rendu IA.
 * Volontairement non persisté : la photo du client ne reste que dans l'onglet ouvert.
 */
interface VisualState {
  photo: string | null; // data URL JPEG, déjà réduite
  /** Incrémenté pour demander à la caméra de se recadrer. */
  recenter: number;
  status: 'idle' | 'pending' | 'done' | 'error';
  message: string | null;
  before: string | null;
  after: string | null;
  remaining: number | null;
  /** Empreinte du dernier montage envoyé, pour ne pas payer deux fois le même rendu. */
  lastKey: string | null;
  setPhoto: (p: string | null) => void;
  requestRecenter: () => void;
  set: (patch: Partial<VisualState>) => void;
}

export const useVisual = create<VisualState>((set, get) => ({
  photo: null,
  recenter: 0,
  status: 'idle',
  message: null,
  before: null,
  after: null,
  remaining: null,
  lastKey: null,
  setPhoto: (photo) => set({ photo, recenter: get().recenter + 1, status: 'idle', message: null, before: null, after: null }),
  requestRecenter: () => set({ recenter: get().recenter + 1 }),
  set: (patch) => set(patch),
}));

/** Fonction de capture du photomontage, fournie par la scène 3D. */
export const capture: { current: null | ((maxSide: number) => Promise<string>) } = { current: null };

/** Réduit une photo (garde-fou : on ne manipule jamais l'original de 10 Mo). */
export async function loadPhoto(file: File, maxSide = 1600): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Ce fichier n’est pas une image.');
  if (file.size > 25 * 1024 * 1024) throw new Error('Photo trop lourde (25 Mo maximum).');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function digest(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const CLIENT_TIMEOUT_MS = 90_000;

/** Capture le montage et demande le rendu réaliste au serveur. */
export async function generateRender(config: Config) {
  const v = useVisual.getState();
  if (v.status === 'pending' || !capture.current) return;
  const montage = await capture.current(1024);
  const payload = {
    image: montage.split(',')[1],
    type: config.type,
    carcass: config.finishes.carcass,
    fronts: config.finishes.fronts,
    handle: config.finishes.handle,
  };
  const key = await digest(JSON.stringify(payload));
  // Garde-fou client : rien n'a bougé depuis le dernier rendu réussi → on le réaffiche.
  if (key === v.lastKey && v.after) {
    v.set({ status: 'done', message: 'Rien n’a changé depuis le dernier rendu.' });
    return;
  }
  v.set({ status: 'pending', message: null, before: montage, after: null });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CLIENT_TIMEOUT_MS);
  try {
    const res = await fetch('/api/render', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      image?: string;
      mime?: string;
      error?: string;
      remaining?: number | null;
      mock?: boolean;
      cached?: boolean;
    };
    if (!res.ok || !data.image) {
      v.set({ status: 'error', message: data.error ?? 'Service de rendu indisponible.' });
      return;
    }
    v.set({
      status: 'done',
      after: `data:${data.mime ?? 'image/jpeg'};base64,${data.image}`,
      remaining: data.remaining ?? v.remaining,
      lastKey: key,
      message: data.mock ? 'Mode test : aucune IA appelée, le montage est renvoyé tel quel.' : null,
    });
  } catch (err) {
    v.set({
      status: 'error',
      message: err instanceof DOMException && err.name === 'AbortError' ? 'Le rendu a pris trop de temps.' : 'Service de rendu indisponible.',
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Télécharge le photomontage brut (gratuit, sans IA). */
export async function downloadMontage(name: string) {
  if (!capture.current) return;
  const url = await capture.current(1600);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}-montage.jpg`;
  a.click();
}
