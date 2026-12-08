// Service Worker を public/sw.js に出力する。Upwind はサーバー関数に esbuild を持ち込めないため、ルートではなくビルド前に作る
import { build } from "esbuild"

await build({
   entryPoints: ["src/sw.ts"],
   outfile: "public/sw.js",
   bundle: true,
   format: "iife",
   minify: true,
   target: "es2020",
   define: { "process.env.NODE_ENV": '"production"' },
})
