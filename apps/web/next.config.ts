import { createRequire } from "node:module"
import type { NextConfig } from "next"

const require = createRequire(import.meta.url)
const onVercel = process.env.VERCEL !== undefined && process.env.VERCEL !== ""

const nextConfig: NextConfig = {
   reactStrictMode: true,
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
