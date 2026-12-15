import type { MiddlewareHandler } from "hono"
import { cors } from "hono/cors"
import type { AppMiddleware } from "../types/api"
import { APIException, ERROR_CODES } from "./error"

export function allowedOrigins(env: { CORS_ORIGIN?: string }): string[] {
   return (env.CORS_ORIGIN || "http://localhost:3000")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)
}

// Better Auth は OAuth コールバックを含め独自に検証する。
export const checkWriteOrigin: AppMiddleware = async (c, next) => {
   if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
      const origin = c.req.header("Origin")
      if (
         origin === undefined
            ? c.req.header("Cookie") !== undefined
            : !allowedOrigins(c.env).includes(origin)
      ) {
         throw new APIException(ERROR_CODES.FORBIDDEN, "Invalid origin", 403)
      }
   }
   await next()
}

/**
 * CORS設定を環境に応じて返す
 * @param env - 環境変数
 * @returns CORSミドルウェア
 */
export const getCorsMiddleware = (env: {
   CORS_ORIGIN?: string
}): MiddlewareHandler => {
   return cors({
      origin: allowedOrigins(env),
      allowHeaders: ["Content-Type", "Authorization", "X-Request-ID"],
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      exposeHeaders: ["X-Request-ID"],
      maxAge: 600,
      credentials: true,
   })
}
