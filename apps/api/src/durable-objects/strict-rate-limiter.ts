import { DurableObject } from "cloudflare:workers"
import type { Env } from "../types/env"
import { countRequest, type RateWindow } from "./rate-window"

const WINDOW_KEY = "window"

/**
 * 「制限名:利用者の IP」ごとに 1 つ作る、厳密な固定窓のレートリミッター。
 * Rate Limiting バインディングは場所ごと・マシンごとに数えてすり抜けられるため、重い操作だけこちらで数える
 */
export class StrictRateLimiter extends DurableObject<Env> {
   /**
    * 1 回分を数え、上限内なら allowed を返す。読み書きの間に外部 I/O が無いので他の要求と混ざらない
    */
   async hit(
      limit: number,
      windowMs: number,
   ): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
      const current = await this.ctx.storage.get<RateWindow>(WINDOW_KEY)
      const decision = countRequest(current, Date.now(), limit, windowMs)
      if (decision.allowed) {
         await this.ctx.storage.put(WINDOW_KEY, decision.window)
      }
      if (decision.started) {
         await this.ctx.storage.setAlarm(decision.window.resetAt)
      }
      return {
         allowed: decision.allowed,
         retryAfterSeconds: decision.retryAfterSeconds,
      }
   }

   // 窓が終わったら記録ごと消し、利用者ごとのオブジェクトにデータを残さない
   override async alarm(): Promise<void> {
      await this.ctx.storage.deleteAll()
   }
}
