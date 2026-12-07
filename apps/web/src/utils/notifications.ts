/**
 * PWA通知機能ユーティリティ
 *
 * @description
 * ブラウザの通知API権限要求と新ピン通知送信を管理します。
 */

/**
 * 通知権限の状態型定義
 */
export type NotificationPermissionStatus = "granted" | "denied" | "default"

/**
 * 通知オプションの型定義
 */
export interface SonoryNotificationOptions extends NotificationOptions {
   tag?: string
   vibrate?: number[]
   data?: {
      pinId?: string
      type?: "new_pin"
      location?: { lat: number; lng: number }
   }
}

/**
 * Push通知権限を要求します
 */
export async function requestNotificationPermission(): Promise<boolean> {
   if (!("Notification" in window)) {
      return false
   }

   if (Notification.permission === "granted") {
      return true
   }

   if (Notification.permission === "denied") {
      return false
   }

   try {
      const permission = await Notification.requestPermission()
      return permission === "granted"
   } catch (error) {
      console.error("通知権限要求エラー:", error)
      return false
   }
}

/**
 * 通知権限の現在の状態を取得します
 */
export function getNotificationPermission(): NotificationPermissionStatus {
   if (!("Notification" in window)) {
      return "denied"
   }
   return Notification.permission as NotificationPermissionStatus
}

/**
 * 通知を送信します
 */
export function sendNotification(
   title: string,
   options: SonoryNotificationOptions = {},
): Notification | null {
   if (getNotificationPermission() !== "granted") {
      return null
   }

   try {
      const defaultOptions: SonoryNotificationOptions = {
         icon: "/icons/icon-192x192.png",
         badge: "/icons/icon-72x72.png",
         vibrate: [200, 100, 200],
         tag: "sonory-notification",
         requireInteraction: false,
         silent: false,
         ...options,
      }

      const notification = new Notification(title, defaultOptions)

      notification.onclick = (event) => {
         event.preventDefault()

         if (window.parent) {
            window.parent.focus()
         } else {
            window.focus()
         }

         if (options.data?.pinId) {
            window.dispatchEvent(
               new CustomEvent("sonory-notification-click", {
                  detail: options.data,
               }),
            )
         }

         notification.close()
      }

      notification.onerror = (error) => {
         console.error("通知エラー:", error)
      }

      setTimeout(() => {
         notification.close()
      }, 5000)

      return notification
   } catch (error) {
      console.error("通知送信エラー:", error)
      return null
   }
}

/**
 * 新ピン通知を送信します
 */
export function sendNewPinNotification(
   pinData: {
      id: string
      title?: string
      primaryLabel?: string
      location: { lat: number; lng: number }
   },
   distance: number,
   silent = false,
): void {
   const distanceText =
      distance < 1000
         ? `${Math.round(distance)}m先`
         : `${(distance / 1000).toFixed(1)}km先`

   const title = "新しい音声ピンが投稿されました"
   const body = `${distanceText}に新しい音声が投稿されました`
   const soundLabel = pinData.primaryLabel ? `🎵 ${pinData.primaryLabel}` : ""

   sendNotification(title, {
      body: `${body}\n${soundLabel}`,
      tag: `new-pin-${pinData.id}`,
      silent,
      data: {
         pinId: pinData.id,
         type: "new_pin",
         location: pinData.location,
      },
   })
}

/**
 * Service Workerの通知ハンドラーを登録します
 */
export function initializeNotifications(): void {
   if (!("serviceWorker" in navigator)) {
      return
   }

   navigator.serviceWorker.addEventListener("message", (event) => {
      const { type, payload } = event.data ?? {}

      if (
         type === "NEW_PIN_NOTIFICATION" &&
         payload?.pinData &&
         payload?.distance
      ) {
         sendNewPinNotification(payload.pinData, payload.distance)
      }
   })
}
