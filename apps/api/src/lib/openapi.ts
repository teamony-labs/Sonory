import { z } from "@hono/zod-openapi"
import { ApiErrorResponseSchema } from "@sonory/shared-types"

const ERROR_DESCRIPTIONS = {
   400: "リクエスト不正",
   401: "認証が必要",
   403: "操作が許可されていない",
   404: "対象が見つからない",
   429: "レート制限超過",
   500: "サーバーエラー",
} as const

type ErrorStatus = keyof typeof ERROR_DESCRIPTIONS

type ErrorResponse = {
   readonly content: {
      readonly "application/json": {
         readonly schema: typeof ApiErrorResponseSchema
      }
   }
   readonly description: string
}

/**
 * ルートが返しうるエラーステータスの OpenAPI レスポンス定義を作る。
 * ミドルウェアが投げるもの（レート制限の 429、認証の 401、Origin 検査の 403）も含めて列挙する。
 */
export function errorResponses<const Statuses extends readonly ErrorStatus[]>(
   ...statuses: Statuses
): Record<Statuses[number], ErrorResponse> {
   return Object.fromEntries(
      statuses.map((status) => [
         status,
         {
            content: { "application/json": { schema: ApiErrorResponseSchema } },
            description: ERROR_DESCRIPTIONS[status],
         },
      ]),
   ) as Record<Statuses[number], ErrorResponse>
}

/** multipart で受け取る音声ファイル。OpenAPI 上は binary として出す */
export const AudioFileSchema = z
   .custom<File>((value) => value instanceof File, {
      message: "音声ファイルが必要です",
   })
   .openapi({ type: "string", format: "binary" })
