import { describe, expect, it, vi } from "vitest"
import { createApp } from "../app"
import { healthRoutes } from "./health"

describe("GET /health/detailed", () => {
   it("D1 と R2 に接続できれば正常と判定する", async () => {
      const response = await healthRoutes.request(
         "/detailed",
         {},
         {
            RL_DEFAULT: { limit: async () => ({ success: true }) },
            DB: { prepare: () => ({ first: async () => ({}) }) },
            AUDIO_BUCKET: { list: async () => ({ objects: [] }) },
         },
      )

      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({
         data: {
            status: "healthy",
            services: { database: "connected", storage: "connected" },
         },
      })
   })

   it("制限を超えたら D1 と R2 に触れずに 429 を返す", async () => {
      const prepare = vi.fn<() => void>()
      const response = await createApp().request(
         "/api/health/detailed",
         {},
         {
            RL_DEFAULT: { limit: async () => ({ success: false }) },
            DB: { prepare },
            AUDIO_BUCKET: { list: vi.fn<() => void>() },
         },
      )

      expect(response.status).toBe(429)
      expect(prepare).not.toHaveBeenCalled()
   })
})
