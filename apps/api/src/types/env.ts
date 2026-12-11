import type { PinBroadcaster } from "../durable-objects/pin-broadcaster"
import type { StrictRateLimiter } from "../durable-objects/strict-rate-limiter"

/**
 * Cloudflare Workers バインディングと環境変数の型定義。
 */
export interface Env {
   DB: D1Database
   AUDIO_BUCKET: R2Bucket
   PIN_BROADCASTER: DurableObjectNamespace<PinBroadcaster>
   STRICT_RATE_LIMITER: DurableObjectNamespace<StrictRateLimiter>
   RL_GET_PINS: RateLimit
   RL_GET_AUDIO_URL: RateLimit
   RL_DEFAULT: RateLimit
   ENVIRONMENT: "development" | "staging" | "production"
   CORS_ORIGIN?: string
   BETTER_AUTH_URL?: string
   BETTER_AUTH_SECRET?: string
   GOOGLE_CLIENT_ID?: string
   GOOGLE_CLIENT_SECRET?: string
   /** Web の /api 中継と共有するシークレット。中継が伝える利用者の IP を信用するのに使う */
   API_PROXY_SECRET?: string
   PYTHON_AUDIO_ANALYZER_URL: string
   PYTHON_AUDIO_ANALYZER_TIMEOUT: string
}

/**
 * Hono コンテキスト変数の型定義。
 *
 * 認証ミドルウェアが検証済みユーザーの ID をここにセットする。
 */
export interface Variables {
   /** 認証済みユーザーID。未認証時は undefined */
   userId?: string
}
