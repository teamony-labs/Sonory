import { describe, expect, it, vi } from "vitest"

vi.mock("../lib/auth", () => ({
   createAuth: () => ({
      api: {
         getSession: async () => null,
      },
   }),
}))

const { createApp } = await import("../app")

const allowAll = { limit: async () => ({ success: true }) }
const env = {
   RL_GET_PINS: allowAll,
   RL_GET_AUDIO_URL: allowAll,
   RL_DEFAULT: allowAll,
   STRICT_RATE_LIMITER: {
      getByName: () => ({
         hit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
      }),
   },
} as never

const app = createApp()

function nearbyUrl(categories: string[]): string {
   const params = new URLSearchParams({
      north: "38",
      south: "37",
      east: "140",
      west: "139",
      limit: "1",
   })
   for (const category of categories) {
      params.append("categories", category)
   }
   return `/api/pins/nearby?${params}`
}

describe("GET /api/pins/nearby の categories 上限", () => {
   it("20 件までは受け付ける（DB に到達する）", async () => {
      const categories = Array.from({ length: 20 }, (_, i) => `c${i}`)
      const res = await app.request(nearbyUrl(categories), {}, env)

      // DB が無いテスト環境では 500 になるが、バリデーションは通っている
      expect(res.status).not.toBe(400)
   })

   it("21 件以上は 400 で拒否する", async () => {
      const categories = Array.from({ length: 21 }, (_, i) => `c${i}`)
      const res = await app.request(nearbyUrl(categories), {}, env)

      expect(res.status).toBe(400)
   })

   it("48 件（D1 バインド上限を超える件数）でも 400 で拒否する", async () => {
      const categories = Array.from({ length: 48 }, (_, i) => `c${i}`)
      const res = await app.request(nearbyUrl(categories), {}, env)

      expect(res.status).toBe(400)
   })

   it("1 件のカテゴリが 200 文字を超えるなら 400 で拒否する", async () => {
      const res = await app.request(nearbyUrl(["a".repeat(201)]), {}, env)

      expect(res.status).toBe(400)
   })
})
