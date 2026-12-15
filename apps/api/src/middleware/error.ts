import type { ApiError } from "@sonory/shared-types"
import { ERROR_CODES } from "@sonory/shared-types"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import { logger } from "../utils/logger"

// ERROR_CODESを再エクスポート
export { ERROR_CODES }

// 追加のエラーコード（バックエンド固有）
// 認証関連のコード（UNAUTHORIZED / FORBIDDEN）は @sonory/shared-types の
// ERROR_CODES に統合済み。こちらにはバックエンド固有のコードのみを残す。
export const BACKEND_ERROR_CODES = {
   // バリデーション関連
   INVALID_REQUEST: "INVALID_REQUEST",
} as const

/**
 * カスタムAPIエラークラス
 */
export class APIException extends Error {
   constructor(
      public code: string,
      public message: string,
      public statusCode = 400,
      public details?: unknown,
      /** エラー応答に付けるヘッダー。c.header() で付けた値はエラー応答に残らない */
      public headers?: Record<string, string>,
   ) {
      super(message)
      this.name = "APIException"
   }
}

/**
 * エラーハンドラ
 *
 * すべてのエラーを統一フォーマットの JSON で返す。
 *
 * ⚠️ ミドルウェア (`app.use`) として登録してはいけない。Hono の compose は
 * ハンドラが投げた例外をアプリの onError に回すため、外側ミドルウェアの
 * try/catch には届かず、既定の平文 "Internal Server Error" が返ってしまう。
 * 必ず `app.onError(errorHandler)` で登録すること。
 */
export const errorHandler = (error: Error, c: Context): Response => {
   const requestId = c.get("requestId") || crypto.randomUUID()
   const timestamp = new Date().toISOString()

   const status =
      error instanceof APIException
         ? error.statusCode
         : error instanceof HTTPException
           ? error.status
           : 500
   const serverError = status >= 500
   if (serverError) {
      logger.error("Server error", { requestId, status, name: error.name })
   }

   const apiError: ApiError = {
      code:
         error instanceof APIException
            ? error.code
            : error instanceof HTTPException
              ? "HTTP_ERROR"
              : ERROR_CODES.INTERNAL_SERVER_ERROR,
      message: serverError ? "An unexpected error occurred" : error.message,
      details:
         !serverError && error instanceof APIException
            ? error.details
            : undefined,
      timestamp,
      requestId,
   }

   return new Response(JSON.stringify({ success: false, error: apiError }), {
      status,
      headers: {
         ...(error instanceof APIException ? error.headers : {}),
         "Content-Type": "application/json",
      },
   })
}
