import { describe, expect, it, vi } from 'vitest';
import { buildPrompt, handleRender, jpegSize, RENDER_LIMITS, type RenderEnv } from './render';

const ORIGIN = 'https://atelier.example';

/** JPEG minimal (en-tête SOF0 seul) aux dimensions voulues. */
function fakeJpeg(width: number, height: number, padding = 0): string {
  const bytes = [
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255,
    3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, ...new Array(padding).fill(0), 0xff, 0xd9,
  ];
  return btoa(String.fromCharCode(...bytes));
}

const body = (over: Record<string, unknown> = {}) => ({
  image: fakeJpeg(1024, 768),
  type: 'dressing',
  carcass: 'mela-blanc',
  fronts: 'plaque-chene',
  handle: 'barre',
  ...over,
});

const req = (data: unknown, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/render`, {
    method: 'POST',
    headers: { origin: ORIGIN, 'cf-connecting-ip': '1.2.3.4', 'content-type': 'application/json', ...headers },
    body: typeof data === 'string' ? data : JSON.stringify(data),
  });

function memoryKV() {
  const store = new Map<string, string>();
  return {
    store,
    get: async (k: string) => store.get(k) ?? null,
    put: async (k: string, v: string) => void store.set(k, v),
  };
}

function aiMock(fail = false) {
  return {
    run: vi.fn(async () => {
      if (fail) throw new Error('boom');
      return { image: 'UkVOREVS' };
    }),
  };
}

const env = (over: Partial<RenderEnv> = {}): RenderEnv => ({
  AI_PROVIDER: 'cloudflare',
  AI: aiMock(),
  RENDER_KV: memoryKV(),
  AI_DAILY_LIMIT_PER_USER: '2',
  AI_DAILY_LIMIT_GLOBAL: '3',
  ...over,
});

/** Lève l'anti-rafale entre deux appels pour tester les quotas journaliers. */
const clearLocks = (e: RenderEnv) => {
  const s = (e.RENDER_KV as ReturnType<typeof memoryKV>).store;
  for (const k of [...s.keys()]) if (k.startsWith('lock:')) s.delete(k);
};

describe('garde-fous du rendu IA', () => {
  it('lit les dimensions JPEG', () => {
    const b = Uint8Array.from(atob(fakeJpeg(800, 600)), (c) => c.charCodeAt(0));
    expect(jpegSize(b)).toEqual({ width: 800, height: 600 });
  });

  it('rend une image et décompte le quota', async () => {
    const e = env();
    const res = await handleRender(req(body()), e);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { image: string; remaining: number };
    expect(data.image).toBe('UkVOREVS');
    expect(data.remaining).toBe(1);
    expect(e.AI!.run).toHaveBeenCalledOnce();
  });

  it('interrupteur général : AI_PROVIDER=off ou absent', async () => {
    for (const p of ['off', undefined]) {
      const e = env({ AI_PROVIDER: p });
      expect((await handleRender(req(body()), e)).status).toBe(503);
      expect(e.AI!.run).not.toHaveBeenCalled();
    }
  });

  it('refuse les autres sites et les appels sans origine', async () => {
    const e = env();
    expect((await handleRender(req(body(), { origin: 'https://pirate.example' }), e)).status).toBe(403);
    const noOrigin = new Request(`${ORIGIN}/api/render`, { method: 'POST', body: JSON.stringify(body()) });
    expect((await handleRender(noOrigin, e)).status).toBe(403);
    expect(e.AI!.run).not.toHaveBeenCalled();
  });

  it('refuse les corps trop lourds', async () => {
    const big = 'x'.repeat(RENDER_LIMITS.maxBodyBytes + 10);
    expect((await handleRender(req(big), env())).status).toBe(413);
  });

  it('refuse les images hors format', async () => {
    const e = env();
    expect((await handleRender(req(body({ image: fakeJpeg(2048, 1024) })), e)).status).toBe(400);
    expect((await handleRender(req(body({ image: fakeJpeg(100, 100) })), e)).status).toBe(400);
    expect((await handleRender(req(body({ image: btoa('pas un jpeg') })), e)).status).toBe(400);
    expect(e.AI!.run).not.toHaveBeenCalled();
  });

  it('refuse toute valeur hors catalogue (pas de prompt libre)', async () => {
    const e = env();
    expect((await handleRender(req(body({ fronts: 'a cat riding a horse' })), e)).status).toBe(400);
    expect((await handleRender(req(body({ prompt: 'anything' , type: 'voiture' })), e)).status).toBe(400);
    expect(buildPrompt({ type: 'dressing', carcass: 'mela-blanc', fronts: 'plaque-noyer', handle: 'bouton' })).toContain('walnut');
  });

  it('échoue fermé sans stockage des quotas', async () => {
    const e = env({ RENDER_KV: undefined });
    expect((await handleRender(req(body()), e)).status).toBe(503);
    expect(e.AI!.run).not.toHaveBeenCalled();
  });

  it('anti-rafale : un rendu par minute', async () => {
    const e = env();
    expect((await handleRender(req(body()), e)).status).toBe(200);
    const second = await handleRender(req(body({ image: fakeJpeg(1024, 512) })), e);
    expect(second.status).toBe(429);
    expect(((await second.json()) as { code: string }).code).toBe('too_fast');
  });

  it('quota journalier par visiteur puis global', async () => {
    const e = env();
    for (let i = 0; i < 2; i++) {
      clearLocks(e);
      expect((await handleRender(req(body({ image: fakeJpeg(1024, 512 + i * 16) })), e)).status).toBe(200);
    }
    clearLocks(e);
    const r = await handleRender(req(body({ image: fakeJpeg(1024, 800) })), e);
    expect(((await r.json()) as { code: string }).code).toBe('user_quota');

    // Un autre visiteur passe, puis le plafond global (3) bloque tout le monde.
    clearLocks(e);
    expect((await handleRender(req(body({ image: fakeJpeg(1024, 640) }), { 'cf-connecting-ip': '5.6.7.8' }), e)).status).toBe(200);
    clearLocks(e);
    const g = await handleRender(req(body({ image: fakeJpeg(1024, 656) }), { 'cf-connecting-ip': '9.9.9.9' }), e);
    expect(((await g.json()) as { code: string }).code).toBe('global_quota');
    expect(e.AI!.run).toHaveBeenCalledTimes(3);
  });

  it('cache : une demande identique ne rappelle pas l’IA ni ne consomme de quota', async () => {
    const e = env();
    await handleRender(req(body()), e);
    const again = await handleRender(req(body()), e); // même pendant l'anti-rafale
    expect(again.status).toBe(200);
    expect(((await again.json()) as { cached: boolean }).cached).toBe(true);
    expect(e.AI!.run).toHaveBeenCalledOnce();
  });

  it('en cas d’erreur IA, le visiteur récupère son essai', async () => {
    const e = env({ AI: aiMock(true) });
    expect((await handleRender(req(body()), e)).status).toBe(502);
    const s = (e.RENDER_KV as ReturnType<typeof memoryKV>).store;
    const userKey = [...s.keys()].find((k) => k.includes(':u:'))!;
    expect(s.get(userKey)).toBe('0');
  });

  it('mode mock : aucun appel IA', async () => {
    const e = env({ AI_PROVIDER: 'mock', RENDER_KV: undefined });
    const res = await handleRender(req(body()), e);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { mock: boolean }).mock).toBe(true);
    expect(e.AI!.run).not.toHaveBeenCalled();
  });
});
