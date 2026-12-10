/**
 * 固定窓のカウンタ。StrictRateLimiter が保存する値。
 */
export interface RateWindow {
   readonly count: number
   readonly resetAt: number
}

export interface RateDecision {
   readonly allowed: boolean
   /** 次に保存する窓。拒否したときは数を増やさない */
   readonly window: RateWindow
   /** 新しい窓を始めたか。始めたときは resetAt にアラームを掛け直す */
   readonly started: boolean
   readonly retryAfterSeconds: number
}

/**
 * 1 回分の要求を数え、上限内なら通す。期限切れの窓は新しく始める
 */
export function countRequest(
   current: RateWindow | undefined,
   now: number,
   limit: number,
   windowMs: number,
): RateDecision {
   const started = current === undefined || current.resetAt <= now
   const window = started ? { count: 0, resetAt: now + windowMs } : current
   const retryAfterSeconds = Math.ceil((window.resetAt - now) / 1000)

   if (window.count >= limit) {
      return { allowed: false, window, started, retryAfterSeconds }
   }
   return {
      allowed: true,
      window: { count: window.count + 1, resetAt: window.resetAt },
      started,
      retryAfterSeconds,
   }
}
