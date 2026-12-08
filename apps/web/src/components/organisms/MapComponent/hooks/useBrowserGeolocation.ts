import { useEffect, useRef, useState } from "react"
import { calculateDistanceMeters } from "@/domain/geo"

type Position = {
   latitude: number
   longitude: number
   accuracy: number
   timestamp: number
}

type GeolocationInstance = {
   position: Position | null
   subscribers: Set<(position: Position | null) => void>
   watchId: number | null
   error: GeolocationPositionError | null
}

// シングルトンインスタンス
let geolocationInstance: GeolocationInstance | null = null

// 位置情報の更新条件。止まっているときの GPS の揺れだけを捨て、歩く程度の移動は毎回反映する
const UPDATE_CONDITIONS = {
   DISTANCE_THRESHOLD: 3, // メートル
   TIME_THRESHOLD: 10000, // ミリ秒
} as const

/**
 * 位置情報の更新が必要かどうかを判定
 */
function shouldUpdatePosition(
   lastPosition: Position | null,
   newPosition: Position,
): boolean {
   if (!lastPosition) return true

   const distance = calculateDistanceMeters(
      lastPosition.latitude,
      lastPosition.longitude,
      newPosition.latitude,
      newPosition.longitude,
   )

   const timeDiff = Math.abs(newPosition.timestamp - lastPosition.timestamp)

   return (
      distance > UPDATE_CONDITIONS.DISTANCE_THRESHOLD ||
      timeDiff > UPDATE_CONDITIONS.TIME_THRESHOLD
   )
}

/**
 * ブラウザのGeolocation APIを使用して位置情報を取得するフック
 *
 * Geolocation APIを使用して現在の位置情報を取得する
 * 高精度モードを有効にし、位置情報の更新を継続的に監視
 * @returns 現在位置と取得エラー
 */
export function useBrowserGeolocation() {
   const [position, setPosition] = useState<Position | null>(
      () => geolocationInstance?.position ?? null,
   )
   const [error, setError] = useState<GeolocationPositionError | null>(
      () => geolocationInstance?.error ?? null,
   )
   const [permissionStatus, setPermissionStatus] = useState<string>("pending")
   const subscriberRef = useRef<((pos: Position | null) => void) | null>(null)

   useEffect(() => {
      // シングルトンインスタンスの初期化
      if (!geolocationInstance) {
         geolocationInstance = {
            position: null,
            subscribers: new Set(),
            watchId: null,
            error: null,
         }

         // 位置情報取得成功時のコールバック
         const handleSuccess = (geo: GeolocationPosition) => {
            if (!geolocationInstance) return

            const newPos: Position = {
               latitude: geo.coords.latitude,
               longitude: geo.coords.longitude,
               accuracy: geo.coords.accuracy,
               timestamp: geo.timestamp,
            }

            if (shouldUpdatePosition(geolocationInstance.position, newPos)) {
               geolocationInstance.position = newPos
               geolocationInstance.error = null
               for (const subscriber of geolocationInstance.subscribers) {
                  subscriber(newPos)
               }
            }
         }

         // エラー時のコールバック
         const handleError = (err: GeolocationPositionError) => {
            if (!geolocationInstance) return
            geolocationInstance.error = err
         }

         // 位置情報の監視を開始
         if ("geolocation" in navigator) {
            geolocationInstance.watchId = navigator.geolocation.watchPosition(
               handleSuccess,
               handleError,
               {
                  enableHighAccuracy: true,
                  maximumAge: 0,
                  timeout: 27000,
               },
            )
         }
      }

      // このコンポーネント用のサブスクライバーを登録
      const subscriber = (pos: Position | null) => {
         setPosition(pos)
         setError(null)
      }
      subscriberRef.current = subscriber
      geolocationInstance.subscribers.add(subscriber)

      // 権限状態を確認
      if ("permissions" in navigator) {
         navigator.permissions
            .query({ name: "geolocation" as PermissionName })
            .then((result) => {
               setPermissionStatus(result.state)
            })
            .catch(() => {
               // 権限APIがサポートされていない場合
               setPermissionStatus("prompt")
            })
      }

      // クリーンアップ関数
      return () => {
         // サブスクライバーを削除
         if (geolocationInstance && subscriberRef.current) {
            geolocationInstance.subscribers.delete(subscriberRef.current)
            subscriberRef.current = null

            // 最後のサブスクライバーの場合は監視を停止
            if (geolocationInstance.subscribers.size === 0) {
               if (
                  geolocationInstance.watchId !== null &&
                  "geolocation" in navigator
               ) {
                  navigator.geolocation.clearWatch(geolocationInstance.watchId)
               }
               geolocationInstance = null
            }
         }
      }
   }, [])

   return {
      position,
      error,
      permissionStatus,
   }
}
