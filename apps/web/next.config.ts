import { createRequire } from "node:module"
import type { NextConfig } from "next"

const require = createRequire(import.meta.url)
const onVercel = process.env.VERCEL !== undefined && process.env.VERCEL !== ""

// リアルタイム通知はブラウザから API へ直接 WebSocket を張るので、その origin を CSP に足す
function apiOrigin(): string | null {
   const url = process.env.NEXT_PUBLIC_API_URL
   if (!url) return null
   try {
      const parsed = new URL(url)
      return `${parsed.protocol}//${parsed.host}`
   } catch {
      return null
   }
}

// 全レスポンスに付けるセキュリティヘッダー。
// CSP は Mapbox GL（blob: の worker / style / connect）と MediaPipe（wasm / worker）を許可する。
const SECURITY_HEADERS = [
   { key: "X-Content-Type-Options", value: "nosniff" },
   { key: "X-Frame-Options", value: "DENY" },
   { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
   {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(self), geolocation=(self)",
   },
   {
      key: "Content-Security-Policy",
      value: [
         "default-src 'self'",
         "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
         "style-src 'self' 'unsafe-inline'",
         "img-src 'self' data: blob: https://*.mapbox.com https://*.tiles.mapbox.com",
         "font-src 'self' data:",
         `connect-src 'self' https://api.mapbox.com https://events.mapbox.com https://*.tiles.mapbox.com https://api.open-meteo.com${apiOrigin() ? ` ${apiOrigin()}` : ""}`,
         "worker-src 'self' blob:",
         "child-src 'self' blob:",
         "frame-ancestors 'none'",
         "base-uri 'self'",
         "form-action 'self'",
      ].join("; "),
   },
] as const

const nextConfig: NextConfig = {
   reactStrictMode: true,
   poweredByHeader: false,
   async headers() {
      return [{ source: "/:path*", headers: [...SECURITY_HEADERS] }]
   },
   // next dev / upwind dev による AGENTS.md の自動生成を無効化
   agentRules: false,
   // Next.js 16 Turbopack 対応
   turbopack: {},
   // Arkor Upwind アダプター（.arkor/ にデプロイバンドルを出力）
   ...(onVercel
      ? {}
      : {
           adapterPath: require.resolve("@stayingupwind/adapter"),
        }),
   env: {
      NEXT_PUBLIC_MAPBOX_TOKEN: process.env.NEXT_PUBLIC_MAPBOX_TOKEN,
      // クライアントから package.json を読めないためここでバージョンを渡す
      NEXT_PUBLIC_APP_VERSION: require("./package.json").version,
   },
   // /api/* の API への中継は src/app/api/[...path]/route.ts が行う（同一オリジンで Better Auth Cookie を通す）
}

export default nextConfig
