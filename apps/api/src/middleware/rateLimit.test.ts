import { Hono } from "hono"
import { describe, expect, it, vi } from "vitest"
import type { Env, Variables } from "../types/api"
import { errorHandler } from "./error"
import { rateLimit, strictRateLimit } from "./rateLimit"

function appWith(limit: RateLimit["limit"]) {
   const app = new Hono<{
      Bindings: Env
      Variables: Variables & { requestId: string }
   }>()
   app.onError(errorHandler)
   app.get("/", rateLimit("RL_DEFAULT"), (c) => c.text("ok"))
   return (headers: Record<string, string> = {}) =>
      app.request("/", { headers }, { RL_DEFAULT: { limit } } as never)
}

describe("rateLimit", () => {
   it("利用者の IP をキーにして数え、枠内なら通す", async () => {
      const limit = vi.fn<RateLimit["limit"]>(async () => ({ success: true }))
      const res = await appWith(limit)({ "cf-connecting-ip": "198.51.100.1" })

      expect(res.status).toBe(200)
      expect(limit).toHaveBeenCalledWith({ key: "198.51.100.1" })
   })

   it("厳密な制限は「制限名:IP」の Durable Object で数え、拒否されたら残り秒数を Retry-After に入れる", async () => {
      const getByName = vi.fn<
         (name: string) => {
            hit: () => Promise<{ allowed: boolean; retryAfterSeconds: number }>
         }
      >(() => ({
         hit: async () => ({ allowed: false, retryAfterSeconds: 42 }),
      }))
      const app = new Hono<{
         Bindings: Env
         Variables: Variables & { requestId: string }
      }>()
      app.onError(errorHandler)
      app.post("/", strictRateLimit("audioUpload", 5, 60_000), (c) =>
         c.text("ok"),
      )

      const res = await app.request(
         "/",
         { method: "POST", headers: { "cf-connecting-ip": "198.51.100.1" } },
         { STRICT_RATE_LIMITER: { getByName } } as never,
      )

      expect(getByName).toHaveBeenCalledWith("audioUpload:198.51.100.1")
      expect(res.status).toBe(429)
      expect(res.headers.get("Retry-After")).toBe("42")
   })

   it("枠を超えたら 429 と Retry-After を返す", async () => {
      const limit = vi.fn<RateLimit["limit"]>(async () => ({ success: false }))
      const res = await appWith(limit)({ "cf-connecting-ip": "198.51.100.1" })

      expect(res.status).toBe(429)
      expect(res.headers.get("Retry-After")).toBe("60")
   })
})
