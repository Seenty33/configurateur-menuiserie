import { create } from 'zustand';
import type { Config } from './model/types';
import { outer } from './model/layout';
import { drawPlan } from './plan';

export type Placement = 'fond' | 'gauche' | 'droite' | 'niche';

export const PLACEMENT_LABELS: Record<Placement, string> = {
  fond: 'Mur du fond',
  gauche: 'Mur de gauche',
  droite: 'Mur de droite',
  niche: 'Dans la niche',
};

/**
 * État de l'étape « Chez vous » : photo de la pièce et projection IA.
 * Volontairement non persisté : la photo du client ne reste que dans l'onglet ouvert.
 */
interface VisualState {
  photo: string | null; // data URL JPEG, réduite pour l'affichage
  placement: Placement;
  status: 'idle' | 'pending' | 'done' | 'error';
  message: string | null;
  before: string | null;
  after: string | null;
  furniture: string | null; // dernière image du meuble envoyée
  plan: string | null; // dernier plan coté envoyé
  remaining: number | null;
  /** Empreinte de la dernière demande réussie, pour ne pas payer deux fois la même projection. */
  lastKey: string | null;
  setPhoto: (p: string | null) => void;
  set: (patch: Partial<VisualState>) => void;
}

export const useVisual = create<VisualState>((set) => ({
  photo: null,
  placement: 'fond',
  status: 'idle',
  message: null,
  before: null,
  after: null,
  furniture: null,
  plan: null,
  remaining: null,
  lastKey: null,
  setPhoto: (photo) => set({ photo, status: 'idle', message: null, before: null, after: null }),
  set: (patch) => set(patch),
}));

/** Capture du meuble seul (fond blanc), fournie par la scène 3D. */
export const capture: { current: null | ((maxSide: number) => Promise<string>) } = { current: null };

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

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

/** Met la photo au format attendu par le modèle : JPEG ≤ 1024 px, côtés multiples de 16. */
async function toModelJpeg(dataUrl: string, maxSide = 1024): Promise<string> {
  const img = await loadImage(dataUrl);
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(256, Math.floor((img.width * scale) / 16) * 16);
  const h = Math.max(256, Math.floor((img.height * scale) / 16) * 16);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function digest(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Caractéristiques transmises à l'IA (le serveur les borne et rédige lui-même le prompt). */
export function furnitureSpec(c: Config) {
  const o = outer(c);
  let drawers = 0;
  let shelves = 0;
  let rods = 0;
  let doors = 0;
  for (const col of c.columns) {
    doors += col.door === 'double' ? 2 : col.door === 'aucune' ? 0 : 1;
    for (const z of col.zones) {
      if (z.kind === 'tiroirs') drawers += z.drawers;
      if (z.kind === 'etageres') shelves += z.shelves;
      if (z.kind === 'penderie') rods++;
    }
    shelves += col.zones.length - 1; // tablettes fixes
  }
  return { width: o.width, height: o.height, depth: o.depth, columns: c.columns.length, doors, drawers, shelves, rods };
}

const CLIENT_TIMEOUT_MS = 120_000;

/** Envoie la photo de la pièce + l'image du meuble, et récupère la projection. */
export async function generateRender(config: Config) {
  const v = useVisual.getState();
  if (v.status === 'pending') return;
  if (!v.photo) return v.set({ status: 'error', message: 'Ajoutez d’abord une photo de votre pièce.' });
  if (!capture.current) return v.set({ status: 'error', message: 'La vue 3D n’est pas encore prête, réessayez dans un instant.' });
  v.set({ status: 'pending', message: 'Préparation des images…', after: null });

  let room: string;
  let furniture: string;
  let plan: string;
  let payload: Record<string, unknown>;
  let key: string;
  try {
    [room, furniture] = await Promise.all([toModelJpeg(v.photo), capture.current(1024)]);
    plan = drawPlan(config);
    payload = {
      room: room.split(',')[1],
      furniture: furniture.split(',')[1],
      plan: plan.split(',')[1],
      type: config.type,
      carcass: config.finishes.carcass,
      fronts: config.finishes.fronts,
      handle: config.finishes.handle,
      placement: v.placement,
      spec: furnitureSpec(config),
    };
    key = await digest(JSON.stringify(payload));
  } catch (err) {
    console.error('Préparation de la projection', err);
    return v.set({ status: 'error', message: `Impossible de préparer les images (${err instanceof Error ? err.message : String(err)}).` });
  }

  // Garde-fou client : rien n'a changé depuis la dernière projection réussie → on la réaffiche.
  const last = useVisual.getState();
  if (key === last.lastKey && last.after) {
    v.set({ status: 'done', before: room, message: 'Rien n’a changé depuis la dernière projection.' });
    return;
  }
  v.set({ message: 'Envoi à l’intelligence artificielle…', before: room, furniture, plan });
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
      code?: string;
      detail?: string;
      remaining?: number | null;
      mock?: boolean;
    };
    if (!res.ok || !data.image) {
      console.error('Projection refusée', res.status, data);
      v.set({
        status: 'error',
        message: `${data.error ?? 'Service de projection indisponible.'} (code ${data.code ?? `HTTP ${res.status}`}${data.detail ? ` : ${data.detail}` : ''})`,
      });
      return;
    }
    v.set({
      status: 'done',
      after: `data:${data.mime ?? 'image/jpeg'};base64,${data.image}`,
      remaining: data.remaining ?? v.remaining,
      lastKey: key,
      message: data.mock ? 'Mode test : aucune IA appelée, la photo est renvoyée telle quelle.' : null,
    });
  } catch (err) {
    console.error('Projection', err);
    v.set({
      status: 'error',
      message:
        err instanceof DOMException && err.name === 'AbortError'
          ? 'La projection a pris trop de temps.'
          : `Service de projection injoignable (${err instanceof Error ? err.message : String(err)}).`,
    });
  } finally {
    clearTimeout(timer);
  }
}
