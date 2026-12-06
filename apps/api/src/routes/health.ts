import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi"
import type { APIResponse } from "@sonory/shared-types"
import type { Env, Variables } from "../index"
import { logger } from "../utils/logger"

const ServiceStatusSchema = z.object({
   database: z.enum(["connected", "disconnected"]),
   storage: z.enum(["connected", "disconnected"]),
   ai: z.enum(["available", "unavailable"]),
})

const HealthCheckResponseSchema = z.object({
   status: z.enum(["healthy", "degraded", "unhealthy"]),
   timestamp: z.string(),
   version: z.string(),
   services: ServiceStatusSchema,
   uptime: z.number(),
})

interface HealthCheckResponse {
   status: "healthy" | "degraded" | "unhealthy"
   timestamp: string
   version: string
   services: {
      database: "connected" | "disconnected"
      storage: "connected" | "disconnected"
      ai: "available" | "unavailable"
   }
   uptime: number
}

const startTime = Date.now()

const healthRoute = createRoute({
   method: "get",
   path: "/",
   tags: ["Health"],
   summary: "基本ヘルスチェック",
   description: "D1 / R2 接続確認付きの基本的なヘルスチェック",
   responses: {
      200: {
         content: {
            "application/json": {
               schema: z.object({
                  success: z.literal(true),
                  data: HealthCheckResponseSchema,
               }),
            },
         },
         description: "サービス状態",
      },
   },
})

const healthDetailedRoute = createRoute({
   method: "get",
   path: "/detailed",
   tags: ["Health"],
   summary: "詳細ヘルスチェック",
   description: "D1 / R2 / Audio Analyzer の詳細ヘルスチェック",
   responses: {
      200: {
         content: {
            "application/json": {
               schema: z.object({
                  success: z.literal(true),
                  data: HealthCheckResponseSchema,
               }),
            },
         },
         description: "詳細サービス状態（正常時）",
      },
      503: {
         content: {
            "application/json": {
               schema: z.object({
                  success: z.literal(true),
                  data: HealthCheckResponseSchema,
               }),
            },
         },
         description: "サービス異常時",
      },
   },
})

async function checkBindings(env: Env): Promise<{
   database: "connected" | "disconnected"
   storage: "connected" | "disconnected"
}> {
   let database: "connected" | "disconnected" = "disconnected"
   let storage: "connected" | "disconnected" = "disconnected"

   try {
      await env.DB.prepare("SELECT 1").first()
      database = "connected"
   } catch (error) {
      logger.error("D1 health check error", {
         error: error instanceof Error ? error.message : String(error),
      })
   }

   try {
      await env.AUDIO_BUCKET.list({ limit: 1 })
      storage = "connected"
   } catch (error) {
      logger.error("R2 health check error", {
         error: error instanceof Error ? error.message : String(error),
      })
   }

   return { database, storage }
}

export const healthRoutes = new OpenAPIHono<{
   Bindings: Env
   Variables: Variables
}>()

healthRoutes.openapi(healthRoute, async (c) => {
   const { database, storage } = await checkBindings(c.env)
   const allHealthy = database === "connected" && storage === "connected"

   const response: APIResponse<HealthCheckResponse> = {
      success: true,
      data: {
         status: allHealthy ? "healthy" : "degraded",
         timestamp: new Date().toISOString(),
         version: "0.1.0",
         services: {
            database,
            storage,
            ai: c.env.PYTHON_AUDIO_ANALYZER_URL ? "available" : "unavailable",
         },
         uptime: Date.now() - startTime,
      },
   }

   return c.json(response)
})

healthRoutes.openapi(healthDetailedRoute, async (c) => {
   const { database, storage } = await checkBindings(c.env)
   let ai: "available" | "unavailable" = "unavailable"

   if (c.env.PYTHON_AUDIO_ANALYZER_URL) {
      try {
         const res = await fetch(
            `${c.env.PYTHON_AUDIO_ANALYZER_URL.replace(/\/$/, "")}/api/v1/health`,
            { signal: AbortSignal.timeout(3000) },
         )
         if (res.ok) {
            ai = "available"
         }
      } catch {
         ai = "unavailable"
      }
   }

   const dbOk = database === "connected"
   const storageOk = storage === "connected"
   const allHealthy = dbOk && storageOk && ai === "available"
   const status = allHealthy
      ? "healthy"
      : dbOk && storageOk
        ? "degraded"
        : "unhealthy"

   const response: APIResponse<HealthCheckResponse> = {
      success: true,
      data: {
         status,
         timestamp: new Date().toISOString(),
         version: "0.1.0",
         services: { database, storage, ai },
         uptime: Date.now() - startTime,
      },
   }

   return c.json(response, dbOk && storageOk ? 200 : 503)
})
