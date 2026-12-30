import { OpenAPIHono } from "@hono/zod-openapi"
import { requestId } from "hono/request-id"
import { timing } from "hono/timing"
import { createAuth } from "./lib/auth"
import { SESSION_COOKIE_SECURITY_SCHEME } from "./lib/openapi"
import { clientIp } from "./middleware/clientIp"
import { rateLimits } from "./middleware/rateLimit"
import { checkWriteOrigin, getCorsMiddleware } from "./middleware/cors"
import { errorHandler } from "./middleware/error"
import { openApiDocumentConfig } from "./openapi-config"
import audioRoutes from "./routes/audio"
import { healthRoutes } from "./routes/health"
import pinsRoutes from "./routes/pins"
import realtimeRoutes from "./routes/realtime"
import type { Env, Variables } from "./types/env"
import type { AppMiddleware } from "./types/api"
import { logger } from "./utils/logger"

const developmentOnly: AppMiddleware = async (c, next) => {
   if (c.env.ENVIRONMENT !== "development") {
      return c.notFound()
   }
   await next()
}

/**
 * OpenAPIHono アプリケーションを構築する。
 */
export function createApp(): OpenAPIHono<{
   Bindings: Env
   Variables: Variables
}> {
   const app = new OpenAPIHono<{ Bindings: Env; Variables: Variables }>()

   // クライアントが付けた X-Request-ID は信用せず、常にサーバーで採番する。
   // ログ相関 ID を攻撃者に固定させないため、headerName を渡さず生成値だけを使う
   app.use("*", requestId({ headerName: "" }))
   app.use("*", async (c, next) => {
      c.header("X-Request-ID", c.get("requestId"))
      await next()
   })
   app.use("*", timing())
   app.onError(errorHandler)

   app.use("*", async (c, next) => {
      const corsMiddleware = getCorsMiddleware(c.env)
      return corsMiddleware(c, next)
   })

   app.use("*", async (c, next) => {
      const start = Date.now()
      const method = c.req.method
      const url = new URL(c.req.url)

      logger.info("Request received", {
         requestId: c.get("requestId"),
         method,
         path: url.pathname,
         userAgent: c.req.header("user-agent"),
      })

      await next()

      const duration = Date.now() - start
      const status = c.res.status

      logger.info("Request completed", {
         requestId: c.get("requestId"),
         method,
         path: url.pathname,
         status,
         duration,
      })
   })

   app.get("/", (c) => {
      return c.json({
         success: true,
         data: {
            name: "Sonory API",
            version: "0.1.0",
            environment: c.env.ENVIRONMENT,
            timestamp: new Date().toISOString(),
         },
      })
   })

   // Better Auth（匿名ログイン・Google OAuth・セッション管理）
   app.use("/api/auth/*", rateLimits.default)
   app.on(["GET", "POST"], "/api/auth/*", async (c) => {
      const auth = createAuth(c.env)
      const headers = new Headers(c.req.raw.headers)
      headers.set("cf-connecting-ip", await clientIp(c))
      return auth.handler(new Request(c.req.raw, { headers }))
   })

   app.route("/api/health", healthRoutes)
   app.use("/api/audio/*", checkWriteOrigin)
   app.use("/api/pins/*", checkWriteOrigin)
   app.route("/api/audio", audioRoutes)
   app.route("/api/pins", pinsRoutes)
   app.route("/api/realtime", realtimeRoutes)

   app.openAPIRegistry.registerComponent(
      "securitySchemes",
      "sessionCookie",
      SESSION_COOKIE_SECURITY_SCHEME,
   )

   // ルート構成を外に見せないよう、Spec と Swagger UI はローカル開発でだけ返す
   app.use("/api/openapi.json", developmentOnly)
   app.use("/api/docs", developmentOnly)
   app.doc("/api/openapi.json", openApiDocumentConfig)

   app.get("/api/docs", (c) => {
      return c.html(`<!DOCTYPE html>
<html>
<head>
  <title>Sonory API Docs</title>
  <meta charset="utf-8"/>
  <link rel="stylesheet" type="text/css" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" >
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"> </script>
  <script>
    SwaggerUIBundle({ url: "/api/openapi.json", dom_id: '#swagger-ui' })
  </script>
</body>
</html>`)
   })

   app.notFound((c) => {
      return c.json(
         {
            success: false,
            error: {
               code: "NOT_FOUND",
               message: "The requested resource was not found",
               timestamp: new Date().toISOString(),
               requestId: c.get("requestId"),
            },
         },
         404,
      )
   })

   return app
}

export const app = createApp()
