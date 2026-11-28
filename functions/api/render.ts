// Point d'entrée Cloudflare Pages Functions : POST /api/render
import { handleRender, type RenderEnv } from '../../server/render';

export const onRequest: PagesFunction<RenderEnv> = (ctx) => handleRender(ctx.request, ctx.env);
