import { PROXY_HEADERS, signProxyIp } from "@sonory/shared-types"
import { Hono } from "hono"
import { describe, expect, it } from "vitest"
import type { Env, Variables } from "../types/api"
import { clientIp, rateLimitKey } from "./clientIp"

function appWith(secret: string | undefined, key = clientIp) {
   const app = new Hono<{
      Bindings: Env
      Variables: Variables & { requestId: string }
   }>()
   app.get("/", async (c) => c.text(await key(c)))
   return (headers: Record<string, string>) =>
      app.request("/", { headers }, { API_PROXY_SECRET: secret } as never)
}

async function signedHeaders(
   secret: string,
   ip: string,
   timestamp = Date.now(),
): Promise<Record<string, string>> {
   return {
      "cf-connecting-ip": "2a06:98c0:3600::103",
      [PROXY_HEADERS.CLIENT_IP]: ip,
      [PROXY_HEADERS.TIMESTAMP]: String(timestamp),
      [PROXY_HEADERS.SIGNATURE]: await signProxyIp(secret, ip, timestamp),
   }
}

describe("clientIp", () => {
   it("正しい署名なら、中継が伝えた IP を使う", async () => {
      const request = appWith("s3cret")
      const res = await request(await signedHeaders("s3cret", "203.0.113.7"))
      expect(await res.text()).toBe("203.0.113.7")
   })

   it("署名が違えば、中継が伝えた IP を無視する", async () => {
      const request = appWith("s3cret")
      const res = await request({
         "cf-connecting-ip": "198.51.100.1",
         [PROXY_HEADERS.CLIENT_IP]: "203.0.113.7",
         [PROXY_HEADERS.TIMESTAMP]: String(Date.now()),
         [PROXY_HEADERS.SIGNATURE]: "guess",
      })
      expect(await res.text()).toBe("198.51.100.1")
   })

   it("IP を差し替えると署名が合わず、中継の IP を使わない", async () => {
      const request = appWith("s3cret")
      const headers = await signedHeaders("s3cret", "203.0.113.7")
      headers[PROXY_HEADERS.CLIENT_IP] = "198.51.100.99"
      const res = await request(headers)
      expect(await res.text()).toBe("2a06:98c0:3600::103")
   })

   it("時刻が古すぎる署名は使わない（リプレイ防止）", async () => {
      const request = appWith("s3cret")
      const old = Date.now() - 120_000
      const res = await request(
         await signedHeaders("s3cret", "203.0.113.7", old),
      )
      expect(await res.text()).toBe("2a06:98c0:3600::103")
   })

   it("API にシークレットが設定されていなければ、中継の IP を使わない", async () => {
      const request = appWith(undefined)
      const res = await request({
         "cf-connecting-ip": "198.51.100.1",
         [PROXY_HEADERS.CLIENT_IP]: "203.0.113.7",
         [PROXY_HEADERS.TIMESTAMP]: String(Date.now()),
         [PROXY_HEADERS.SIGNATURE]: "x",
      })
      expect(await res.text()).toBe("198.51.100.1")
   })

   it("接続元が分からなければ unknown にする", async () => {
      const request = appWith("s3cret")
      const res = await request({})
      expect(await res.text()).toBe("unknown")
   })
})

describe("rateLimitKey", () => {
   it.each([
      ["198.51.100.1", "198.51.100.1"],
      ["240b:12:9a65:a900:b433:4aa:9246:4f98", "240b:12:9a65:a900::/64"],
      ["240b:12:9a65:a900::1", "240b:12:9a65:a900::/64"],
      ["2001:db8::", "2001:db8:0:0::/64"],
      ["::ffff:203.0.113.7", "203.0.113.7"],
      ["unknown", "unknown"],
   ])("%s は %s として数える", async (ip, expected) => {
      const request = appWith(undefined, rateLimitKey)
      const res = await request({ "cf-connecting-ip": ip })
      expect(await res.text()).toBe(expected)
   })
})
