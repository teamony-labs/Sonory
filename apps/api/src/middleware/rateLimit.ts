import type { AppMiddleware } from "../types/api"
import { rateLimitKey } from "./clientIp"
import { APIException, ERROR_CODES } from "./error"

type RateLimitBinding = "RL_GET_PINS" | "RL_GET_AUDIO_URL" | "RL_DEFAULT"

// wrangler.jsonc の ratelimits の period と揃える
const BINDING_PERIOD_SECONDS = 60

function rateLimitExceeded(retryAfterSeconds: number): APIException {
   return new APIException(
      ERROR_CODES.RATE_LIMIT_EXCEEDED,
      `Rate limit exceeded. Please retry after ${retryAfterSeconds} seconds.`,
      429,
      undefined,
      { "Retry-After": retryAfterSeconds.toString() },
   )
}

/**
 * Cloudflare の Rate Limiting バインディングで、利用者（rateLimitKey）ごとに大まかに数える。
 * 上限は wrangler.jsonc の ratelimits に書く。マシンごとに数えるため、接続を張り直されるとすり抜けられる
 */
export const rateLimit = (binding: RateLimitBinding): AppMiddleware => {
   return async (c, next) => {
      const { success } = await c.env[binding].limit({ key: rateLimitKey(c) })
      if (!success) throw rateLimitExceeded(BINDING_PERIOD_SECONDS)
      await next()
   }
}

/**
 * Durable Object で利用者ごとに厳密に数える。R2 や解析サーバーに負荷のかかる操作に使う
 */
export const strictRateLimit = (
   name: string,
   limit: number,
   windowMs: number,
): AppMiddleware => {
   return async (c, next) => {
      const limiter = c.env.STRICT_RATE_LIMITER.getByName(
         `${name}:${rateLimitKey(c)}`,
      )
      const { allowed, retryAfterSeconds } = await limiter.hit(limit, windowMs)
      if (!allowed) throw rateLimitExceeded(retryAfterSeconds)
      await next()
   }
}

/**
 * エンドポイント別のレート制限
 */
export const rateLimits = {
   // 音声アップロード: 5リクエスト/分（厳密）
   audioUpload: strictRateLimit("audioUpload", 5, 60_000),
   // 音声解析: 10リクエスト/分（厳密）
   analyze: strictRateLimit("analyze", 10, 60_000),
   // ピン作成: 20リクエスト/分（厳密）
   createPin: strictRateLimit("createPin", 20, 60_000),
   // ピン取得: 100リクエスト/分
   getPins: rateLimit("RL_GET_PINS"),
   // ピン音声URL取得: 60リクエスト/分
   getAudioUrl: rateLimit("RL_GET_AUDIO_URL"),
   // デフォルト: 60リクエスト/分
   default: rateLimit("RL_DEFAULT"),
}
