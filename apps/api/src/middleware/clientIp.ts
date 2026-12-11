import { PROXY_HEADERS } from "@sonory/shared-types"
import type { AppContext } from "../types/api"

// 長さ以外で処理時間が変わらないように、全バイトを比べてから判定する
function constantTimeEqual(a: string, b: string): boolean {
   const encoder = new TextEncoder()
   const left = encoder.encode(a)
   const right = encoder.encode(b)
   let diff = left.length ^ right.length
   const length = Math.max(left.length, right.length)
   for (let i = 0; i < length; i++) {
      diff |= (left[i] ?? 0) ^ (right[i] ?? 0)
   }
   return diff === 0
}

/**
 * レート制限で利用者を数えるための IP。
 * Web の中継が正しい共有シークレットを付けたときだけ、中継が伝えた IP を信用する。
 */
export function clientIp(c: AppContext): string {
   const secret = c.env.API_PROXY_SECRET
   const presented = c.req.header(PROXY_HEADERS.SECRET)
   const proxiedIp = c.req.header(PROXY_HEADERS.CLIENT_IP)
   if (
      secret &&
      presented &&
      proxiedIp &&
      constantTimeEqual(secret, presented)
   ) {
      return proxiedIp
   }
   return c.req.header("cf-connecting-ip") || "unknown"
}
