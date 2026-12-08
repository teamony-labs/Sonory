/**
 * 本番ビルドでだけ /sw.js を登録する（開発中はキャッシュが邪魔になるので登録しない）
 */
export function registerServiceWorker(): void {
   if (process.env.NODE_ENV !== "production") return
   if (!("serviceWorker" in navigator)) return

   navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
      console.error("Service Worker の登録に失敗:", error)
   })
}
