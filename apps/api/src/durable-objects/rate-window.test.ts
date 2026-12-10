import { describe, expect, it } from "vitest"
import { countRequest } from "./rate-window"

describe("countRequest", () => {
   it("窓が無ければ新しく始めて 1 件目を通す", () => {
      const result = countRequest(undefined, 1_000, 2, 60_000)
      expect(result).toEqual({
         allowed: true,
         window: { count: 1, resetAt: 61_000 },
         started: true,
         retryAfterSeconds: 60,
      })
   })

   it("上限に達したら拒否し、数を増やさない", () => {
      const result = countRequest(
         { count: 2, resetAt: 61_000 },
         31_000,
         2,
         60_000,
      )
      expect(result.allowed).toBe(false)
      expect(result.window).toEqual({ count: 2, resetAt: 61_000 })
      expect(result.started).toBe(false)
      expect(result.retryAfterSeconds).toBe(30)
   })

   it("期限が過ぎた窓は数え直す", () => {
      const result = countRequest(
         { count: 2, resetAt: 61_000 },
         61_000,
         2,
         60_000,
      )
      expect(result.allowed).toBe(true)
      expect(result.window).toEqual({ count: 1, resetAt: 121_000 })
      expect(result.started).toBe(true)
   })
})
