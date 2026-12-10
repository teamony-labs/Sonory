import { app } from "./app"
import type { Env } from "./types/env"

export { PinBroadcaster } from "./durable-objects/pin-broadcaster"
export { StrictRateLimiter } from "./durable-objects/strict-rate-limiter"
export type { Env, Variables } from "./types/env"

/**
 * Cloudflare Workers エクスポート。
 */
export default {
   async fetch(request: Request, env: Env, ctx: ExecutionContext) {
      return app.fetch(request, env, ctx)
   },
}
