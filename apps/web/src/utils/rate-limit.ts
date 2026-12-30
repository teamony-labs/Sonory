/**
 * プロセス内の固定窓レートリミッター。
 * Cloudflare Workers の isolate ごとに数えるため厳密ではないが、単一 isolate への
 * 連続アクセスは抑えられる。外部 API を叩くルートの保護に使う。
 */
export interface RateLimitDecision {
   readonly allowed: boolean
   readonly retryAfterSeconds: number
}

interface Window {
   count: number
   resetAt: number
}

export class FixedWindowRateLimiter {
   private readonly windows = new Map<string, Window>()

   constructor(
      private readonly limit: number,
      private readonly windowMs: number,
      private readonly maxKeys = 10_000,
   ) {}

   hit(key: string, now: number = Date.now()): RateLimitDecision {
      const current = this.windows.get(key)
      const started = current === undefined || current.resetAt <= now
      const window = started
         ? { count: 0, resetAt: now + this.windowMs }
         : current
      const retryAfterSeconds = Math.max(
         1,
         Math.ceil((window.resetAt - now) / 1000),
      )

      if (window.count >= this.limit) {
         return { allowed: false, retryAfterSeconds }
      }

      this.windows.set(key, {
         count: window.count + 1,
         resetAt: window.resetAt,
      })
      this.evictIfNeeded(now)
      return { allowed: true, retryAfterSeconds }
   }

   private evictIfNeeded(now: number): void {
      if (this.windows.size <= this.maxKeys) return
      for (const [key, window] of this.windows) {
         if (window.resetAt <= now) this.windows.delete(key)
      }
      // それでも溢れるなら古いものから捨てる
      while (this.windows.size > this.maxKeys) {
         const oldest = this.windows.keys().next().value
         if (oldest === undefined) break
         this.windows.delete(oldest)
      }
   }
}
