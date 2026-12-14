// scripts/build-sw.mjs が esbuild で public/sw.js にまとめる。Next のビルドには含めない
import { CacheFirst, ExpirationPlugin, NetworkFirst, Serwist } from "serwist"

const serwist = new Serwist({
   skipWaiting: true,
   clientsClaim: true,
   runtimeCaching: [
      {
         // 音の分類の WASM とモデル（約 10MB）。版ごとに置き場所が変わるので、一度取れば取り直さない
         matcher: ({ url }) =>
            url.pathname.startsWith("/mediapipe/") ||
            url.pathname.startsWith("/models/"),
         handler: new CacheFirst({
            cacheName: "audioClassifier",
            plugins: [new ExpirationPlugin({ maxEntries: 4 })],
         }),
      },
      {
         // API は Cookie で利用者ごとに応答が変わるのでキャッシュしない
         matcher: ({ url }) => !url.pathname.startsWith("/api/"),
         handler: new NetworkFirst({
            cacheName: "offlineCache",
            plugins: [
               new ExpirationPlugin({
                  maxEntries: 200,
                  maxAgeSeconds: 24 * 60 * 60,
               }),
            ],
         }),
      },
   ],
})

serwist.addEventListeners()
