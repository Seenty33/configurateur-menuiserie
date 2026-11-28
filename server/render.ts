/**
 * Projection photoréaliste par IA : le client envoie une photo de sa pièce,
 * l'application y joint un rendu 3D du meuble, son plan de façade coté et ses
 * caractéristiques, et le modèle compose une image du meuble installé dans la pièce.
 * Fournisseurs : Gemini (Google), Workers AI (Cloudflare) ou « mock » pour les tests.
 *
 * Garde-fous (tous côté serveur, le navigateur ne peut pas les contourner) :
 *  1. Interrupteur général : AI_PROVIDER = "off" coupe tout.
 *  2. Origine : seules les pages du site peuvent appeler l'API.
 *  3. Taille : corps de requête plafonné, JPEG uniquement, 256 à 1024 px de côté.
 *  4. Prompt construit par le serveur à partir de valeurs connues ou bornées :
 *     l'API ne peut pas servir de générateur d'images généraliste gratuit.
 *  5. Quotas journaliers par visiteur et global (stockés dans KV). Sans KV,
 *     le service refuse de consommer de l'IA (on échoue fermé).
 *  6. Anti-rafale : une génération par visiteur et par minute.
 *  7. Cache : une demande identique est resservie sans nouvel appel IA.
 *  8. Délai maximal d'attente du modèle.
 */
import { FINISHES, HANDLE_EN } from '../src/model/catalog';
import type { HandleKind } from '../src/model/types';

export interface KVLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

export interface AiLike {
  run(model: string, input: unknown): Promise<unknown>;
}

export interface RenderEnv {
  AI?: AiLike;
  RENDER_KV?: KVLike;
  /** "gemini", "cloudflare" (Workers AI), "mock" (aucun appel IA, pour les tests) ou "off". */
  AI_PROVIDER?: string;
  /** Clé de l'API Gemini : secret Cloudflare, jamais dans le code. */
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  AI_MODEL?: string;
  /** Préfixe des champs multipart des images de référence (FLUX.2 : input_image_0, input_image_1…). */
  AI_IMAGE_FIELD_PREFIX?: string;
  AI_STEPS?: string;
  AI_DAILY_LIMIT_PER_USER?: string;
  AI_DAILY_LIMIT_GLOBAL?: string;
  /** Origines autorisées en plus du domaine courant, séparées par des virgules. */
  AI_ALLOWED_ORIGINS?: string;
  /** Sel pour anonymiser les adresses IP dans les compteurs. */
  QUOTA_SALT?: string;
}

export const RENDER_LIMITS = {
  maxBodyBytes: 4_000_000,
  maxImageBytes: 1_200_000,
  maxSide: 1024,
  minSide: 256,
  timeoutMs: 90_000,
  cacheTtl: 24 * 3600,
  burstTtl: 60, // minimum accepté par Cloudflare KV
  counterTtl: 2 * 24 * 3600,
};

const DEFAULTS = {
  model: '@cf/black-forest-labs/flux-2-klein-4b',
  geminiModel: 'gemini-3.1-flash-image',
  imageFieldPrefix: 'input_image_',
  perUser: 3,
  global: 30,
};

export const PLACEMENTS = {
  fond: 'against the wall facing the camera',
  gauche: 'against the wall on the left side of the photo',
  droite: 'against the wall on the right side of the photo',
  niche: 'built into the alcove or recess visible in the photo, filling it from wall to wall',
} as const;
export type Placement = keyof typeof PLACEMENTS;

export interface FurnitureSpec {
  width: number;
  height: number;
  depth: number;
  columns: number;
  doors: number;
  drawers: number;
  shelves: number;
  rods: number;
}

export interface RenderRequest {
  room: string; // JPEG base64 de la pièce
  furniture: string; // JPEG base64 du rendu 3D du meuble
  plan: string; // JPEG base64 du plan de façade coté
  type: 'dressing' | 'bibliotheque';
  carcass: string;
  fronts: string;
  handle: HandleKind;
  placement: Placement;
  spec: FurnitureSpec;
}

export type ErrorCode =
  | 'method'
  | 'origin'
  | 'disabled'
  | 'too_large'
  | 'bad_request'
  | 'bad_image'
  | 'quota_unavailable'
  | 'too_fast'
  | 'user_quota'
  | 'global_quota'
  | 'ai_error'
  | 'timeout';

const MESSAGES: Record<ErrorCode, string> = {
  method: 'Méthode non autorisée.',
  origin: 'Origine non autorisée.',
  disabled: 'La projection réaliste est momentanément désactivée.',
  too_large: 'Images trop lourdes.',
  bad_request: 'Requête invalide.',
  bad_image: 'Image invalide (JPEG de 256 à 1024 px attendu).',
  quota_unavailable: 'Service de projection non configuré.',
  // (utilisé aussi quand la clé du fournisseur IA est absente)
  too_fast: 'Merci de patienter une minute entre deux projections.',
  user_quota: 'Vous avez atteint le nombre de projections pour aujourd’hui. Revenez demain !',
  global_quota: 'Victime de son succès, la projection réaliste est épuisée pour aujourd’hui. Revenez demain !',
  ai_error: 'La projection a échoué, réessayez dans quelques instants.',
  timeout: 'La projection a pris trop de temps, réessayez plus tard.',
};

const STATUS: Record<ErrorCode, number> = {
  method: 405,
  origin: 403,
  disabled: 503,
  too_large: 413,
  bad_request: 400,
  bad_image: 400,
  quota_unavailable: 503,
  too_fast: 429,
  user_quota: 429,
  global_quota: 429,
  ai_error: 502,
  timeout: 504,
};

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

const fail = (code: ErrorCode) => json({ error: MESSAGES[code], code }, STATUS[code]);

const int = (v: string | undefined, d: number) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Lit le corps sans dépasser `max` octets (même sans en-tête Content-Length). */
async function readCapped(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > max) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    all.set(c, o);
    o += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** Dimensions d'un JPEG lues dans son en-tête (segment SOF). */
export function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    const len = (b[i + 2] << 8) | b[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
    }
    i += 2 + len;
  }
  return null;
}

/** Prompt construit uniquement à partir de valeurs du catalogue ou de nombres bornés. */
export function buildPrompt(r: Omit<RenderRequest, 'room' | 'furniture' | 'plan'>): string {
  const carcass = FINISHES.find((f) => f.id === r.carcass)!.en;
  const fronts = FINISHES.find((f) => f.id === r.fronts)!.en;
  const piece = r.type === 'dressing' ? 'built-in wardrobe' : 'built-in bookcase';
  const s = r.spec;
  const content = [
    `${s.columns} vertical section${s.columns > 1 ? 's' : ''}`,
    s.doors ? `${s.doors} door${s.doors > 1 ? 's' : ''}` : 'open front without doors',
    s.drawers ? `${s.drawers} drawer${s.drawers > 1 ? 's' : ''}` : '',
    s.shelves ? `${s.shelves} shelves` : '',
    s.rods ? `${s.rods} hanging rail${s.rods > 1 ? 's' : ''}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return [
    `Image 1 is a photo of a real room. Image 2 is a 3D design render of a custom ${piece} made to measure by a cabinetmaker.`,
    `Create a photorealistic photograph of the room from image 1, seen from exactly the same viewpoint, with the ${piece} from image 2 installed ${PLACEMENTS[r.placement]}.`,
    `The ${piece} is ${s.width} mm wide, ${s.height} mm high and ${s.depth} mm deep, with ${content}. Scale it realistically relative to the room, a standard ceiling being about 2500 mm high.`,
    `Keep the exact design, layout and proportions of image 2: cabinet body in ${carcass}, doors and drawer fronts in ${fronts}, with ${HANDLE_EN[r.handle]}.`,
    'Keep the walls, floor, ceiling, windows, existing furniture, lighting and camera angle of image 1 unchanged.',
    'Realistic materials and textures, crisp edges, soft natural shadows, interior design magazine quality.',
  ].join(' ');
}

const PLACEMENTS_FR: Record<Placement, string> = {
  fond: 'contre le mur face à l’objectif',
  gauche: 'contre le mur de gauche de la photo',
  droite: 'contre le mur de droite de la photo',
  niche: 'encastré dans la niche visible sur la photo, d’un mur à l’autre',
};

/** Prompt Gemini (en français), construit uniquement à partir de valeurs connues ou bornées. */
export function buildGeminiPrompt(r: Omit<RenderRequest, 'room' | 'furniture' | 'plan'>): string {
  const carcass = FINISHES.find((f) => f.id === r.carcass)!;
  const fronts = FINISHES.find((f) => f.id === r.fronts)!;
  const piece = r.type === 'dressing' ? 'dressing' : 'bibliothèque';
  const s = r.spec;
  const content = [
    `${s.columns} colonne${s.columns > 1 ? 's' : ''}`,
    s.doors ? `${s.doors} porte${s.doors > 1 ? 's' : ''}` : 'façade ouverte sans porte',
    s.drawers ? `${s.drawers} tiroir${s.drawers > 1 ? 's' : ''}` : '',
    s.shelves ? `${s.shelves} étagères` : '',
    s.rods ? `${s.rods} penderie${s.rods > 1 ? 's' : ''}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return [
    'Aide-moi à me projeter avec ce meuble dans cette pièce.',
    `Image 1 : photo de ma pièce. Image 2 : rendu 3D du ${piece} sur mesure que je fais fabriquer. Image 3 : son plan de façade coté (intérieur, portes ouvertes).`,
    `Génère une photo réaliste de ma pièce, exactement du même point de vue que l’image 1, avec ce ${piece} installé ${PLACEMENTS_FR[r.placement]}.`,
    `Il mesure ${s.width} mm de large, ${s.height} mm de haut et ${s.depth} mm de profondeur, avec ${content}. Respecte cette échelle par rapport à la pièce (un plafond standard mesure environ 2500 mm).`,
    `Respecte fidèlement le dessin, l’agencement et les proportions des images 2 et 3 : caisson en ${carcass.name.toLowerCase()} (${carcass.en}), portes et façades de tiroirs en ${fronts.name.toLowerCase()} (${fronts.en}), avec ${HANDLE_EN[r.handle]}.`,
    'Ne modifie pas le reste de la pièce : murs, sol, plafond, fenêtres, meubles existants, lumière et cadrage.',
    'Rendu photographique naturel, matériaux et ombres réalistes, qualité magazine de décoration.',
  ].join(' ');
}

/** Rapport d'aspect Gemini le plus proche de la photo (le résultat garde son cadrage). */
const GEMINI_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'];
export function nearestRatio(w: number, h: number): string {
  const r = w / h;
  return GEMINI_RATIOS.reduce((best, cur) => {
    const [a, b] = cur.split(':').map(Number);
    const [c, d] = best.split(':').map(Number);
    return Math.abs(Math.log(a / b / r)) < Math.abs(Math.log(c / d / r)) ? cur : best;
  });
}

const between = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

function validateBody(raw: unknown): RenderRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const finishIds = new Set(FINISHES.map((f) => f.id));
  const b64 = /^[A-Za-z0-9+/]+=*$/;
  if (typeof r.room !== 'string' || !b64.test(r.room)) return null;
  if (typeof r.furniture !== 'string' || !b64.test(r.furniture)) return null;
  if (typeof r.plan !== 'string' || !b64.test(r.plan)) return null;
  if (r.type !== 'dressing' && r.type !== 'bibliotheque') return null;
  if (typeof r.carcass !== 'string' || !finishIds.has(r.carcass)) return null;
  if (typeof r.fronts !== 'string' || !finishIds.has(r.fronts)) return null;
  if (typeof r.handle !== 'string' || !(r.handle in HANDLE_EN)) return null;
  if (typeof r.placement !== 'string' || !(r.placement in PLACEMENTS)) return null;
  const s = r.spec as Record<string, unknown> | undefined;
  if (
    !s ||
    typeof s !== 'object' ||
    !between(s.width, 300, 6000) ||
    !between(s.height, 300, 3200) ||
    !between(s.depth, 200, 1000) ||
    !between(s.columns, 1, 30) ||
    !between(s.doors, 0, 60) ||
    !between(s.drawers, 0, 120) ||
    !between(s.shelves, 0, 300) ||
    !between(s.rods, 0, 30)
  ) {
    return null;
  }
  return {
    room: r.room,
    furniture: r.furniture,
    plan: r.plan,
    type: r.type,
    carcass: r.carcass,
    fronts: r.fronts,
    handle: r.handle as HandleKind,
    placement: r.placement as Placement,
    spec: {
      width: s.width as number,
      height: s.height as number,
      depth: s.depth as number,
      columns: s.columns as number,
      doors: s.doors as number,
      drawers: s.drawers as number,
      shelves: s.shelves as number,
      rods: s.rods as number,
    },
  };
}

function originAllowed(req: Request, env: RenderEnv): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  const self = new URL(req.url).origin;
  const extra = (env.AI_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return origin === self || extra.includes(origin);
}

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

interface Img {
  b64: string;
  bytes: Uint8Array;
  size: { width: number; height: number };
}

function checkImage(b64: string): Img | 'too_large' | 'bad_image' {
  const bytes = base64ToBytes(b64);
  if (!bytes) return 'bad_image';
  if (bytes.byteLength > RENDER_LIMITS.maxImageBytes) return 'too_large';
  const size = jpegSize(bytes);
  if (
    !size ||
    Math.max(size.width, size.height) > RENDER_LIMITS.maxSide ||
    Math.min(size.width, size.height) < RENDER_LIMITS.minSide
  ) {
    return 'bad_image';
  }
  return { b64, bytes, size };
}

interface Output {
  image: string;
  mime: string;
}

async function runGemini(env: RenderEnv, body: RenderRequest, room: Img, furniture: Img, plan: Img, signal: AbortSignal): Promise<Output> {
  const model = env.GEMINI_MODEL || DEFAULTS.geminiModel;
  const jpeg = (img: Img) => ({ inlineData: { mimeType: 'image/jpeg', data: img.b64 } });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: buildGeminiPrompt(body) },
            { text: 'Image 1 — ma pièce :' },
            jpeg(room),
            { text: 'Image 2 — le meuble (rendu 3D) :' },
            jpeg(furniture),
            { text: 'Image 3 — le plan coté du meuble :' },
            jpeg(plan),
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio: nearestRatio(room.size.width, room.size.height) },
      },
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    promptFeedback?: { blockReason?: string };
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; inlineData?: { mimeType?: string; data?: string } }[] } }[];
  };
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status} : ${data.error?.message ?? 'réponse invalide'}`);
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const img = parts.find((p) => p.inlineData?.data);
  if (img?.inlineData?.data) return { image: img.inlineData.data, mime: img.inlineData.mimeType ?? 'image/png' };
  const said = parts.map((p) => p.text).filter(Boolean).join(' ');
  throw new Error(
    `Gemini n’a pas renvoyé d’image (${data.promptFeedback?.blockReason ?? data.candidates?.[0]?.finishReason ?? 'sans motif'})${said ? ` : ${said}` : ''}`,
  );
}

async function runProvider(env: RenderEnv, provider: string, body: RenderRequest, room: Img, furniture: Img, plan: Img, prompt: string, signal: AbortSignal): Promise<Output> {
  if (provider === 'gemini') return runGemini(env, body, room, furniture, plan, signal);
  if (provider === 'mock') {
    // Aucun appel IA : renvoie la photo de la pièce (pour tester l'interface gratuitement).
    await new Promise((r) => setTimeout(r, 800));
    return { image: room.b64, mime: 'image/jpeg' };
  }
  if (!env.AI) throw new Error('AI binding manquant');
  const prefix = env.AI_IMAGE_FIELD_PREFIX || DEFAULTS.imageFieldPrefix;
  const form = new FormData();
  form.append('prompt', prompt);
  form.append(`${prefix}0`, new Blob([room.bytes], { type: 'image/jpeg' }), 'room.jpg');
  form.append(`${prefix}1`, new Blob([furniture.bytes], { type: 'image/jpeg' }), 'furniture.jpg');
  form.append(`${prefix}2`, new Blob([plan.bytes], { type: 'image/jpeg' }), 'plan.jpg');
  // L'image produite reprend le cadrage de la photo de la pièce.
  form.append('width', String(room.size.width));
  form.append('height', String(room.size.height));
  if (env.AI_STEPS) form.append('steps', env.AI_STEPS);
  const packed = new Response(form);
  const out = (await env.AI.run(env.AI_MODEL || DEFAULTS.model, {
    multipart: { body: packed.body, contentType: packed.headers.get('content-type') },
  })) as { image?: string };
  if (!out?.image) throw new Error('Réponse IA sans image');
  return { image: out.image, mime: 'image/jpeg' };
}

export async function handleRender(req: Request, env: RenderEnv): Promise<Response> {
  if (req.method !== 'POST') return fail('method');
  if (!originAllowed(req, env)) return fail('origin');

  const provider = (env.AI_PROVIDER ?? 'off').toLowerCase();
  if (provider !== 'gemini' && provider !== 'cloudflare' && provider !== 'mock') return fail('disabled');
  if (provider === 'gemini' && !env.GEMINI_API_KEY) {
    console.error('render error: secret GEMINI_API_KEY absent');
    return fail('quota_unavailable');
  }

  const text = await readCapped(req, RENDER_LIMITS.maxBodyBytes);
  if (text === null) return fail('too_large');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail('bad_request');
  }
  const body = validateBody(parsed);
  if (!body) return fail('bad_request');

  const room = checkImage(body.room);
  if (typeof room === 'string') return fail(room);
  const furniture = checkImage(body.furniture);
  if (typeof furniture === 'string') return fail(furniture);
  const plan = checkImage(body.plan);
  if (typeof plan === 'string') return fail(plan);

  const prompt = provider === 'gemini' ? buildGeminiPrompt(body) : buildPrompt(body);
  const model =
    provider === 'mock' ? 'mock' : provider === 'gemini' ? env.GEMINI_MODEL || DEFAULTS.geminiModel : env.AI_MODEL || DEFAULTS.model;
  const kv = env.RENDER_KV;

  // Cache : mêmes images + même prompt + même modèle = même résultat, sans coût.
  const cacheKey = `cache2:${await sha256(`${model}|${prompt}|${body.room}|${body.furniture}|${body.plan}`)}`;
  if (kv) {
    const hit = await kv.get(cacheKey);
    if (hit) {
      const cached = JSON.parse(hit) as Output;
      return json({ image: cached.image, mime: cached.mime, cached: true });
    }
  }

  // Quotas : sans stockage de compteurs, on refuse de consommer de l'IA réelle.
  if (!kv && provider !== 'mock') return fail('quota_unavailable');

  const perUser = int(env.AI_DAILY_LIMIT_PER_USER, DEFAULTS.perUser);
  const global = int(env.AI_DAILY_LIMIT_GLOBAL, DEFAULTS.global);
  const day = new Date().toISOString().slice(0, 10);
  const ip = req.headers.get('cf-connecting-ip') ?? 'inconnu';
  const client = (await sha256(`${env.QUOTA_SALT ?? 'configurateur'}|${ip}`)).slice(0, 24);
  const userKey = `quota:${day}:u:${client}`;
  const globalKey = `quota:${day}:global`;
  const lockKey = `lock:${client}`;
  let used = 0;

  if (kv) {
    if (await kv.get(lockKey)) return fail('too_fast');
    used = int((await kv.get(userKey)) ?? '0', 0);
    const usedGlobal = int((await kv.get(globalKey)) ?? '0', 0);
    if (used >= perUser) return fail('user_quota');
    if (usedGlobal >= global) return fail('global_quota');
    // Réservation avant l'appel : une erreur ou une coupure ne permet pas de dépasser.
    await kv.put(lockKey, '1', { expirationTtl: RENDER_LIMITS.burstTtl });
    await kv.put(userKey, String(used + 1), { expirationTtl: RENDER_LIMITS.counterTtl });
    await kv.put(globalKey, String(usedGlobal + 1), { expirationTtl: RENDER_LIMITS.counterTtl });
  }

  try {
    const ctrl = new AbortController();
    const out = await withTimeout(runProvider(env, provider, body, room, furniture, plan, prompt, ctrl.signal), RENDER_LIMITS.timeoutMs).finally(
      () => ctrl.abort(),
    );
    if (kv) await kv.put(cacheKey, JSON.stringify(out), { expirationTtl: RENDER_LIMITS.cacheTtl });
    return json(
      { image: out.image, mime: out.mime, cached: false, mock: provider === 'mock', remaining: kv ? perUser - used - 1 : null },
      200,
      kv ? { 'x-render-remaining': String(perUser - used - 1) } : {},
    );
  } catch (err) {
    // Le visiteur récupère son essai ; le compteur global reste prudent.
    if (kv) await kv.put(userKey, String(used), { expirationTtl: RENDER_LIMITS.counterTtl });
    console.error('render error', err);
    if (err instanceof Error && err.message === 'timeout') return fail('timeout');
    // Raison technique courte (message du modèle), pour diagnostiquer sans fouiller les journaux.
    const detail = (err instanceof Error ? err.message : String(err)).replace(/\s+/g, ' ').slice(0, 300);
    return json({ error: MESSAGES.ai_error, code: 'ai_error', detail }, STATUS.ai_error);
  }
}
