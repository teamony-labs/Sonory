// /api/* を API へ中継する。next.config の外部 rewrite は @next/routing（アダプター）経由だとクエリを落とすため使わない
import { PROXY_HEADERS, signProxyIp } from "@sonory/shared-types"
import type { NextRequest } from "next/server"

// 中継で引き継がない接続単位のヘッダー
const HOP_BY_HOP_HEADERS = [
   "connection",
   "keep-alive",
   "proxy-connection",
   "transfer-encoding",
   "upgrade",
   "te",
   "trailer",
   "host",
   "content-length",
] as const

const ACCESS_HEADERS = {
   CLIENT_ID: "cf-access-client-id",
   CLIENT_SECRET: "cf-access-client-secret",
} as const
const ACCESS_COOKIE = "CF_Authorization"

function apiBaseUrl(): string {
   return (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787").replace(
      /\/$/,
      "",
   )
}

async function forwardRequestHeaders(source: Headers): Promise<Headers> {
   const headers = new Headers(source)
   for (const name of HOP_BY_HOP_HEADERS) headers.delete(name)
   // 利用者が自分で付けた値は信用しない
   headers.delete(PROXY_HEADERS.CLIENT_IP)
   headers.delete(PROXY_HEADERS.TIMESTAMP)
   headers.delete(PROXY_HEADERS.SIGNATURE)

   // ホスト（Arkor のエッジ / next dev）が x-forwarded-for を実際の接続元で付け直している
   const clientIp = source.get("x-forwarded-for")?.split(",")[0]?.trim()
   const secret = process.env.API_PROXY_SECRET
   if (clientIp && secret) {
      const timestamp = Date.now()
      headers.set(PROXY_HEADERS.CLIENT_IP, clientIp)
      headers.set(PROXY_HEADERS.TIMESTAMP, String(timestamp))
      headers.set(
         PROXY_HEADERS.SIGNATURE,
         await signProxyIp(secret, clientIp, timestamp),
      )
   }

   setAccessCredentials(headers)
   return headers
}

// API の前に Cloudflare Access がある環境では、サービストークンで通る。
// Web 側の Access の Cookie は別アプリ宛てで、API の Access に渡すと拒否されるので外す
function setAccessCredentials(headers: Headers): void {
   headers.delete(ACCESS_HEADERS.CLIENT_ID)
   headers.delete(ACCESS_HEADERS.CLIENT_SECRET)

   const cookie = headers.get("cookie")
   if (cookie !== null) {
      const rest = cookie
         .split(";")
         .map((pair) => pair.trim())
         .filter((pair) => pair !== "" && !pair.startsWith(`${ACCESS_COOKIE}=`))
      if (rest.length > 0) headers.set("cookie", rest.join("; "))
      else headers.delete("cookie")
   }

   const clientId = process.env.ACCESS_CLIENT_ID
   const clientSecret = process.env.ACCESS_CLIENT_SECRET
   if (clientId && clientSecret) {
      headers.set(ACCESS_HEADERS.CLIENT_ID, clientId)
      headers.set(ACCESS_HEADERS.CLIENT_SECRET, clientSecret)
   }
}

function forwardResponseHeaders(source: Headers): Headers {
   const headers = new Headers(source)
   const contentLength = headers.get("content-length")
   for (const name of HOP_BY_HOP_HEADERS) headers.delete(name)
   if (headers.has("content-encoding")) {
      // fetch が本文を展開済みなので、圧縮の指定と圧縮後の長さは本文と合わない
      headers.delete("content-encoding")
   } else if (contentLength !== null) {
      // 本文はそのまま流すので長さも正しい。音声の 200 / 206 で総サイズを伝えるために残す
      headers.set("content-length", contentLength)
   }

   // API の Access がサービストークンに返す Cookie は Domain が無く、そのまま返すと Web の Access の Cookie を上書きする
   headers.delete("set-cookie")
   for (const cookie of source.getSetCookie()) {
      if (!cookie.startsWith(`${ACCESS_COOKIE}=`)) {
         headers.append("set-cookie", cookie)
      }
   }
   return headers
}

async function proxy(request: NextRequest): Promise<Response> {
   const { pathname, search } = new URL(request.url)
   const target = `${apiBaseUrl()}${pathname}${search}`
   const hasBody = request.method !== "GET" && request.method !== "HEAD"

   const init: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers: await forwardRequestHeaders(request.headers),
      redirect: "manual",
   }
   if (hasBody) {
      init.body = request.body
      init.duplex = "half"
   }

   let upstream: Response
   try {
      upstream = await fetch(target, init)
   } catch {
      return Response.json(
         {
            success: false,
            error: {
               code: "UPSTREAM_UNAVAILABLE",
               message: "API に接続できませんでした",
            },
         },
         { status: 502 },
      )
   }

   return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: forwardResponseHeaders(upstream.headers),
   })
}

export const GET = proxy
export const HEAD = proxy
export const POST = proxy
export const PUT = proxy
export const PATCH = proxy
export const DELETE = proxy
export const OPTIONS = proxy
