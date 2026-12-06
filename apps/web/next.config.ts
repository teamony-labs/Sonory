import { createRequire } from "node:module"
import type { NextConfig } from "next"

const require = createRequire(import.meta.url)
const onVercel = process.env.VERCEL !== undefined && process.env.VERCEL !== ""

const withPWA = require("@ducanh2912/next-pwa").default({
   dest: "public",
   register: true,
   skipWaiting: true,
   runtimeCaching: [
      {
         urlPattern: /^https?:\/\/(?!.*\/api\/).*/,
         handler: "NetworkFirst",
         options: {
            cacheName: "offlineCache",
            expiration: {
               maxEntries: 200,
               maxAgeSeconds: 24 * 60 * 60, // 24 hours
            },
         },
      },
   ],
   disable: process.env.NODE_ENV === "development",
})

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
   // API プロキシ設定（同一オリジンで Better Auth Cookie を通す）
   async rewrites() {
      const apiBaseUrl = (
         process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787"
      ).replace(/\/$/, "")
      return [
         {
            source: "/api/:path*",
            destination: `${apiBaseUrl}/api/:path*`,
         },
      ]
   },
}

export default withPWA(nextConfig)
