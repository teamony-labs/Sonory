import { app } from "./app"
import type { Env } from "./types/env"

export type { Env, Variables } from "./types/env"

/**
 * Cloudflare Workers エクスポート。
 */
export default {
   async fetch(request: Request, env: Env, ctx: ExecutionContext) {
      return app.fetch(request, env, ctx)
   },
}
