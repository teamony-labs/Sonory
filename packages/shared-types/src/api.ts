/**
 * API成功レスポンスの型定義
 */
export interface APIResponse<T = unknown> {
   success: true
   data: T
}

/**
 * 標準エラーコード定数
 */
export const ERROR_CODES = {
   // 音声関連
   AUDIO_TOO_LARGE: "AUDIO_TOO_LARGE",
   INVALID_AUDIO_FORMAT: "INVALID_AUDIO_FORMAT",
   AUDIO_DURATION_INVALID: "AUDIO_DURATION_INVALID",

   // 位置関連
   INVALID_LOCATION: "INVALID_LOCATION",
   LOCATION_OUT_OF_BOUNDS: "LOCATION_OUT_OF_BOUNDS",

   // システム関連
   RATE_LIMIT_EXCEEDED: "RATE_LIMIT_EXCEEDED",
   INTERNAL_SERVER_ERROR: "INTERNAL_SERVER_ERROR",
   DATABASE_ERROR: "DATABASE_ERROR",
   STORAGE_ERROR: "STORAGE_ERROR",

   // 認証関連
   UNAUTHORIZED: "UNAUTHORIZED",
   FORBIDDEN: "FORBIDDEN",
} as const

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES]

/**
 * Web の /api 中継が、利用者の IP を API に伝えるヘッダー。
 * 中継を通ると API から見える接続元は Web のホストになるため、共有シークレットで
 * 署名した値と組で渡す。シークレットそのものは送らず、IP と時刻の HMAC を送る。
 */
export const PROXY_HEADERS = {
   CLIENT_IP: "x-sonory-client-ip",
   TIMESTAMP: "x-sonory-proxy-timestamp",
   SIGNATURE: "x-sonory-proxy-signature",
} as const

/** 中継の署名が有効な時間（ミリ秒）。リプレイの窓を狭める */
export const PROXY_SIGNATURE_TTL_MS = 60_000
