import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi"
import type { APIResponse } from "@sonory/shared-types"
import type { Env, Variables } from "../index"
import { errorResponses } from "../lib/openapi"
import { rateLimits } from "../middleware/rateLimit"
import { logger } from "../utils/logger"

const ServiceStatusSchema = z.object({
   database: z.enum(["connected", "disconnected"]),
   storage: z.enum(["connected", "disconnected"]),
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
   }
   uptime: number
}

const startTime = Date.now()

const healthRoute = createRoute({
   method: "get",
   path: "/",
   middleware: [rateLimits.default],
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
      ...errorResponses(429),
   },
})

const healthDetailedRoute = createRoute({
   method: "get",
   path: "/detailed",
   middleware: [rateLimits.default],
   tags: ["Health"],
   summary: "詳細ヘルスチェック",
   description: "D1 / R2 の詳細ヘルスチェック",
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
      ...errorResponses(429),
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
         },
         uptime: Date.now() - startTime,
      },
   }

   return c.json(response, 200)
})

healthRoutes.openapi(healthDetailedRoute, async (c) => {
   const { database, storage } = await checkBindings(c.env)
   const dbOk = database === "connected"
   const storageOk = storage === "connected"
   const allHealthy = dbOk && storageOk

   const response: APIResponse<HealthCheckResponse> = {
      success: true,
      data: {
         status: allHealthy ? "healthy" : "unhealthy",
         timestamp: new Date().toISOString(),
         version: "0.1.0",
         services: { database, storage },
         uptime: Date.now() - startTime,
      },
   }

   return c.json(response, allHealthy ? 200 : 503)
})
