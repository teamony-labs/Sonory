import { describe, expect, it } from "vitest"
import { FixedWindowRateLimiter } from "./rate-limit"

describe("FixedWindowRateLimiter", () => {
   it("上限までは通し、超えたら拒否する", () => {
      const limiter = new FixedWindowRateLimiter(3, 60_000)
      const now = 1_000_000

      expect(limiter.hit("a", now).allowed).toBe(true)
      expect(limiter.hit("a", now).allowed).toBe(true)
      expect(limiter.hit("a", now).allowed).toBe(true)
      const denied = limiter.hit("a", now)
      expect(denied.allowed).toBe(false)
      expect(denied.retryAfterSeconds).toBe(60)
   })

   it("キーごとに独立して数える", () => {
      const limiter = new FixedWindowRateLimiter(1, 60_000)
      const now = 1_000_000

      expect(limiter.hit("a", now).allowed).toBe(true)
      expect(limiter.hit("a", now).allowed).toBe(false)
      expect(limiter.hit("b", now).allowed).toBe(true)
   })

   it("窓が過ぎたら数え直す", () => {
      const limiter = new FixedWindowRateLimiter(1, 60_000)
      const now = 1_000_000

      expect(limiter.hit("a", now).allowed).toBe(true)
      expect(limiter.hit("a", now + 60_000).allowed).toBe(true)
   })

   it("キーが上限を超えたら古いものを捨てる", () => {
      const limiter = new FixedWindowRateLimiter(1, 60_000, 2)
      const now = 1_000_000

      limiter.hit("a", now)
      limiter.hit("b", now)
      limiter.hit("c", now)

      // 古い "a" は捨てられ、新しい窓として扱われる
      expect(limiter.hit("a", now).allowed).toBe(true)
   })
})
