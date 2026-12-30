import { PROXY_HEADERS, verifyProxyIp } from "@sonory/shared-types"
import type { AppContext } from "../types/api"

/**
 * レート制限で利用者を数えるための IP。
 * Web の中継が IP と時刻に正しい HMAC を付けたときだけ、中継が伝えた IP を信用する。
 * シークレットそのものは送らないので、ヘッダーが漏れても IP を詐称できない。
 */
export async function clientIp(
   c: Pick<AppContext, "req" | "env">,
): Promise<string> {
   const secret = c.env.API_PROXY_SECRET
   const proxiedIp = c.req.header(PROXY_HEADERS.CLIENT_IP)
   const timestampRaw = c.req.header(PROXY_HEADERS.TIMESTAMP)
   const signature = c.req.header(PROXY_HEADERS.SIGNATURE)
   if (secret && proxiedIp && timestampRaw && signature) {
      const timestamp = Number(timestampRaw)
      if (await verifyProxyIp(secret, proxiedIp, timestamp, signature)) {
         return proxiedIp
      }
   }
   return c.req.header("cf-connecting-ip") || "unknown"
}

// IPv6 は 1 回線に /64 が丸ごと割り当てられ、アドレスを変えながら送れば数をすり抜けられるため /64 単位にまとめる
function rateLimitAddress(ip: string): string {
   if (!ip.includes(":")) return ip
   const address = ip.split("%")[0] ?? ip
   const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address)?.[1]
   if (mapped) return mapped

   const [head = "", tail] = address.split("::")
   const leading = head === "" ? [] : head.split(":")
   const trailing = tail === undefined || tail === "" ? [] : tail.split(":")
   const groups =
      tail === undefined
         ? leading
         : [
              ...leading,
              ...Array<string>(8 - leading.length - trailing.length).fill("0"),
              ...trailing,
           ]
   const prefix = groups.slice(0, 4).map((group) => Number.parseInt(group, 16))
   if (groups.length !== 8 || prefix.some(Number.isNaN)) return ip
   return `${prefix.map((n) => n.toString(16)).join(":")}::/64`
}

/**
 * レート制限で数える単位。IPv4 はアドレス、IPv6 は先頭 /64
 */
export async function rateLimitKey(
   c: Pick<AppContext, "req" | "env">,
): Promise<string> {
   return rateLimitAddress(await clientIp(c))
}
