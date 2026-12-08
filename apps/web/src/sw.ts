// scripts/build-sw.mjs が esbuild で public/sw.js にまとめる。Next のビルドには含めない
import { ExpirationPlugin, NetworkFirst, Serwist } from "serwist"

const serwist = new Serwist({
   skipWaiting: true,
   clientsClaim: true,
   runtimeCaching: [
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
