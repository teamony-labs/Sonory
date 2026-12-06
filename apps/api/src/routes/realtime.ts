import { OpenAPIHono } from "@hono/zod-openapi"
import { getGeoCellName } from "../durable-objects/geo-cell"
import { optionalAuth } from "../middleware/auth"
import { rateLimits } from "../middleware/rateLimit"
import type { Env, Variables } from "../types/env"

const app = new OpenAPIHono<{ Bindings: Env; Variables: Variables }>()

/**
 * 地理セル単位の Durable Object へ WebSocket 接続を中継する
 */
app.get("/ws", rateLimits.default, optionalAuth, async (c) => {
   const latRaw = c.req.query("lat")
   const lngRaw = c.req.query("lng")
   const lat = latRaw !== undefined ? Number(latRaw) : Number.NaN
   const lng = lngRaw !== undefined ? Number(lngRaw) : Number.NaN

   if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
   ) {
      return c.json(
         {
            success: false,
            error: {
               code: "INVALID_LOCATION",
               message: "Valid lat and lng query parameters are required",
            },
         },
         400,
      )
   }

   const cellName = getGeoCellName(lat, lng)
   const stub = c.env.PIN_BROADCASTER.getByName(cellName)
   return stub.fetch(c.req.raw)
})

export default app
