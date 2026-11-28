/**
 * Worker Cloudflare : sert le site statique (dist/) et l'API de rendu IA.
 * Seules les routes /api/* passent par ce script (voir run_worker_first dans
 * wrangler.toml) ; tout le reste est servi directement depuis les fichiers statiques.
 */
import { handleRender, type RenderEnv } from '../server/render';

interface Env extends RenderEnv {
  ASSETS: Fetcher;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/render') return handleRender(request, env);
    if (pathname.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'Introuvable.' }), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
