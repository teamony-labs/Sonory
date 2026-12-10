// /api/* を API へ中継する。next.config の外部 rewrite は @next/routing（アダプター）経由だとクエリを落とすため使わない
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

function apiBaseUrl(): string {
   return (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787").replace(
      /\/$/,
      "",
   )
}

function forwardRequestHeaders(source: Headers): Headers {
   const headers = new Headers(source)
   for (const name of HOP_BY_HOP_HEADERS) headers.delete(name)
   return headers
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
   return headers
}

async function proxy(request: NextRequest): Promise<Response> {
   const { pathname, search } = new URL(request.url)
   const target = `${apiBaseUrl()}${pathname}${search}`
   const hasBody = request.method !== "GET" && request.method !== "HEAD"

   const init: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers: forwardRequestHeaders(request.headers),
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
