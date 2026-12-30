// @vitest-environment node
import { signProxyIp } from "@sonory/shared-types"
import { NextRequest } from "next/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { GET, POST } from "./route"

describe("/api/[...path] の中継", () => {
   afterEach(() => {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
   })

   function stubUpstream(response: Response) {
      const fetchMock = vi.fn<typeof fetch>(async () => response)
      vi.stubGlobal("fetch", fetchMock)
      return fetchMock
   }

   it("クエリを保ったまま API に中継する", async () => {
      vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example/")
      const fetchMock = stubUpstream(new Response("{}", { status: 200 }))

      await GET(
         new NextRequest(
            "https://web.example/api/pins/nearby?north=36&south=35&categories=a&categories=b",
         ),
      )

      expect(fetchMock).toHaveBeenCalledWith(
         "https://api.example/api/pins/nearby?north=36&south=35&categories=a&categories=b",
         expect.objectContaining({ method: "GET", redirect: "manual" }),
      )
   })

   it("本文と Cookie を API に渡し、host は渡さない", async () => {
      vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example")
      const fetchMock = stubUpstream(new Response(null, { status: 201 }))

      await POST(
         new NextRequest("https://web.example/api/pins", {
            method: "POST",
            body: JSON.stringify({ title: "test" }),
            headers: {
               "content-type": "application/json",
               cookie: "session=abc",
            },
         }),
      )

      const init = fetchMock.mock.calls[0]?.[1]
      const headers = new Headers(init?.headers)
      expect(headers.get("cookie")).toBe("session=abc")
      expect(headers.get("host")).toBeNull()
      expect(await new Response(init?.body).text()).toBe('{"title":"test"}')
   })

   it("複数の Set-Cookie と Range 応答をそのまま返し、API の Access の Cookie と content-encoding は外す", async () => {
      const upstreamHeaders = new Headers({
         "content-type": "audio/mp4",
         "content-range": "bytes 0-1/1000",
         "content-encoding": "gzip",
      })
      upstreamHeaders.append("set-cookie", "a=1; Path=/; HttpOnly")
      upstreamHeaders.append(
         "set-cookie",
         "CF_Authorization=api-jwt; Path=/; Secure; HttpOnly",
      )
      upstreamHeaders.append("set-cookie", "b=2; Path=/; HttpOnly")
      stubUpstream(
         new Response("ab", { status: 206, headers: upstreamHeaders }),
      )

      const res = await GET(
         new NextRequest("https://web.example/api/pins/x/audio", {
            headers: { range: "bytes=0-1" },
         }),
      )

      expect(res.status).toBe(206)
      expect(res.headers.get("content-range")).toBe("bytes 0-1/1000")
      expect(res.headers.getSetCookie()).toEqual([
         "a=1; Path=/; HttpOnly",
         "b=2; Path=/; HttpOnly",
      ])
      expect(res.headers.get("content-encoding")).toBeNull()
      expect(await res.text()).toBe("ab")
   })

   it("圧縮されていない応答は Content-Length を保ち、圧縮された応答では外す", async () => {
      stubUpstream(
         new Response("ab", {
            status: 206,
            headers: {
               "content-length": "2",
               "content-range": "bytes 0-1/1000",
            },
         }),
      )
      const plain = await GET(
         new NextRequest("https://web.example/api/pins/x/audio"),
      )
      expect(plain.headers.get("content-length")).toBe("2")

      stubUpstream(
         new Response("{}", {
            headers: { "content-length": "30", "content-encoding": "gzip" },
         }),
      )
      const encoded = await GET(
         new NextRequest("https://web.example/api/health"),
      )
      expect(encoded.headers.get("content-length")).toBeNull()
      expect(encoded.headers.get("content-encoding")).toBeNull()
   })

   it("x-forwarded-for の先頭を利用者の IP として、署名と一緒に渡す", async () => {
      vi.stubEnv("API_PROXY_SECRET", "s3cret")
      const fetchMock = stubUpstream(new Response("{}"))

      await GET(
         new NextRequest("https://web.example/api/health", {
            headers: {
               "x-forwarded-for": "203.0.113.7, 10.0.0.1",
               "x-sonory-client-ip": "1.2.3.4",
               "x-sonory-proxy-signature": "guess",
            },
         }),
      )

      const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
      expect(headers.get("x-sonory-client-ip")).toBe("203.0.113.7")
      const timestamp = Number(headers.get("x-sonory-proxy-timestamp"))
      expect(Number.isFinite(timestamp)).toBe(true)
      expect(headers.get("x-sonory-proxy-signature")).toBe(
         await signProxyIp("s3cret", "203.0.113.7", timestamp),
      )
      // シークレットそのものは送らない
      expect(headers.get("x-sonory-proxy-secret")).toBeNull()
   })

   it("シークレットが無ければ、利用者が付けた中継用ヘッダーも渡さない", async () => {
      vi.stubEnv("API_PROXY_SECRET", "")
      const fetchMock = stubUpstream(new Response("{}"))

      await GET(
         new NextRequest("https://web.example/api/health", {
            headers: {
               "x-forwarded-for": "203.0.113.7",
               "x-sonory-client-ip": "1.2.3.4",
               "x-sonory-proxy-signature": "guess",
            },
         }),
      )

      const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
      expect(headers.get("x-sonory-client-ip")).toBeNull()
      expect(headers.get("x-sonory-proxy-timestamp")).toBeNull()
      expect(headers.get("x-sonory-proxy-signature")).toBeNull()
   })

   it("Access のサービストークンを付け、Web 側の Access の Cookie は外す", async () => {
      vi.stubEnv("ACCESS_CLIENT_ID", "id.access")
      vi.stubEnv("ACCESS_CLIENT_SECRET", "secret")
      const fetchMock = stubUpstream(new Response("{}"))

      await GET(
         new NextRequest("https://web.example/api/health", {
            headers: {
               cookie: "CF_Authorization=web-jwt; session=abc",
               "cf-access-client-id": "guess",
            },
         }),
      )

      const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
      expect(headers.get("cf-access-client-id")).toBe("id.access")
      expect(headers.get("cf-access-client-secret")).toBe("secret")
      expect(headers.get("cookie")).toBe("session=abc")
   })

   it("サービストークンが無ければ、利用者が付けた Access のヘッダーも渡さない", async () => {
      vi.stubEnv("ACCESS_CLIENT_ID", "")
      vi.stubEnv("ACCESS_CLIENT_SECRET", "")
      const fetchMock = stubUpstream(new Response("{}"))

      await GET(
         new NextRequest("https://web.example/api/health", {
            headers: {
               cookie: "CF_Authorization=web-jwt",
               "cf-access-client-id": "guess",
               "cf-access-client-secret": "guess",
            },
         }),
      )

      const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
      expect(headers.get("cf-access-client-id")).toBeNull()
      expect(headers.get("cf-access-client-secret")).toBeNull()
      expect(headers.get("cookie")).toBeNull()
   })

   it("API に接続できなければ 502 を返す", async () => {
      vi.stubGlobal(
         "fetch",
         vi.fn<typeof fetch>(async () => {
            throw new TypeError("fetch failed")
         }),
      )

      const res = await GET(new NextRequest("https://web.example/api/health"))

      expect(res.status).toBe(502)
   })
})
