import { ERROR_CODES } from "@sonory/shared-types"
import { createAuth } from "../lib/auth"
import type { AppMiddleware } from "../types/api"
import { APIException } from "./error"

/**
 * 認証必須ミドルウェア。
 * Better Auth のセッション Cookie を検証し、有効なユーザーIDを `c.set("userId", ...)` する。
 * セッションが無い/無効な場合は 401 を投げる。
 */
export const requireAuth: AppMiddleware = async (c, next) => {
   const auth = createAuth(c.env)
   const session = await auth.api.getSession({
      headers: c.req.raw.headers,
   })

   if (!session?.user?.id) {
      throw new APIException(
         ERROR_CODES.UNAUTHORIZED,
         "認証セッションが必要です",
         401,
      )
   }

   c.set("userId", session.user.id)
   await next()
}

/**
 * 認証任意ミドルウェア。
 * セッションがあれば `userId` をセットし、無ければ未認証のまま続行する。
 */
export const optionalAuth: AppMiddleware = async (c, next) => {
   try {
      const auth = createAuth(c.env)
      const session = await auth.api.getSession({
         headers: c.req.raw.headers,
      })

      if (session?.user?.id) {
         c.set("userId", session.user.id)
      }
   } catch {
      // セッション取得失敗時は未認証扱いで閲覧を継続する
   }

   await next()
}
