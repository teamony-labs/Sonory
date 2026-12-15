import { describe, expect, it } from "vitest"
import { healthRoutes } from "./health"

describe("GET /health/detailed", () => {
   it("D1 と R2 に接続できれば正常と判定する", async () => {
      const response = await healthRoutes.request(
         "/detailed",
         {},
         {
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
})
