import { PROXY_HEADERS } from "@sonory/shared-types"
import { Hono } from "hono"
import { describe, expect, it } from "vitest"
import type { Env, Variables } from "../types/api"
import { clientIp } from "./clientIp"

function appWith(secret: string | undefined) {
   const app = new Hono<{
      Bindings: Env
      Variables: Variables & { requestId: string }
   }>()
   app.get("/", (c) => c.text(clientIp(c)))
   return (headers: Record<string, string>) =>
      app.request("/", { headers }, { API_PROXY_SECRET: secret } as never)
}

describe("clientIp", () => {
   it("共有シークレットが一致すれば、中継が伝えた IP を使う", async () => {
      const request = appWith("s3cret")
      const res = await request({
         "cf-connecting-ip": "2a06:98c0:3600::103",
         [PROXY_HEADERS.CLIENT_IP]: "203.0.113.7",
         [PROXY_HEADERS.SECRET]: "s3cret",
      })
      expect(await res.text()).toBe("203.0.113.7")
   })

   it("共有シークレットが違えば、中継が伝えた IP を無視する", async () => {
      const request = appWith("s3cret")
      const res = await request({
         "cf-connecting-ip": "198.51.100.1",
         [PROXY_HEADERS.CLIENT_IP]: "203.0.113.7",
         [PROXY_HEADERS.SECRET]: "guess",
      })
      expect(await res.text()).toBe("198.51.100.1")
   })

   it("API にシークレットが設定されていなければ、中継の IP を使わない", async () => {
      const request = appWith(undefined)
      const res = await request({
         "cf-connecting-ip": "198.51.100.1",
         [PROXY_HEADERS.CLIENT_IP]: "203.0.113.7",
         [PROXY_HEADERS.SECRET]: "",
      })
      expect(await res.text()).toBe("198.51.100.1")
   })

   it("接続元が分からなければ unknown にする", async () => {
      const request = appWith("s3cret")
      const res = await request({})
      expect(await res.text()).toBe("unknown")
   })
})
