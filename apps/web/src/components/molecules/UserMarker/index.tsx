/**
 * ユーザーマーカー管理コンポーネント
 *
 * @description 地図上のユーザー位置を描くレイヤーの作成・更新を管理
 * @example
 * ```tsx
 * <UserMarker
 *   map={mapInstance}
 *   mapStyleLoaded={mapStyleLoaded}
 *   position={userPosition}
 * />
 * ```
 */

"use client"

import type mapboxgl from "mapbox-gl"
import { useEffect, useRef } from "react"
import type { LocationData } from "@/components/organisms/MapComponent/mapbox.types"
import { calculateDistanceMeters, getPositionTransitionMs } from "@/domain/geo"
import {
   POSITION_JUMP_METERS,
   USER_LOCATION_ACCURACY_LAYER_ID,
   USER_LOCATION_LAYERS,
   USER_LOCATION_SOURCE_ID,
} from "./constants"
import {
   type Coordinate,
   createAccuracyRadiusExpression,
   interpolateCoordinate,
} from "./utils"

export type UserMarkerProps = {
   /** Mapboxマップインスタンス */
   map: mapboxgl.Map | null
   /** マップスタイルの読み込み状態 */
   mapStyleLoaded: boolean
   /** ユーザーの位置情報 */
   position: LocationData | null
}

export function UserMarker({
   map,
   mapStyleLoaded,
   position,
}: UserMarkerProps): null {
   // 現在地は DOM マーカーではなくレイヤーで描く。
   // DOM マーカーは常に画面の正面を向くため、傾けた地図から浮いて見えるため。
   useEffect(() => {
      if (!map || !mapStyleLoaded) return

      if (!map.getSource(USER_LOCATION_SOURCE_ID)) {
         map.addSource(USER_LOCATION_SOURCE_ID, {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
         })
      }

      for (const layer of USER_LOCATION_LAYERS) {
         if (!map.getLayer(layer.id)) {
            map.addLayer(layer)
         }
      }

      return () => {
         for (const layer of USER_LOCATION_LAYERS) {
            if (map.getLayer(layer.id)) {
               map.removeLayer(layer.id)
            }
         }
         if (map.getSource(USER_LOCATION_SOURCE_ID)) {
            map.removeSource(USER_LOCATION_SOURCE_ID)
         }
      }
   }, [map, mapStyleLoaded])

   // いま描いている座標。測位の途中で次が届いたら、ここから次へ動かし始める
   const drawnRef = useRef<Coordinate | null>(null)

   const lastTimestampRef = useRef<number | undefined>(undefined)

   // 位置情報が更新されたら、前の位置から等速で動かす。
   // フレームごとの座標は React の state に載せず、ソースを直接書き換える
   useEffect(() => {
      if (!map || !mapStyleLoaded) return

      const source = map.getSource(USER_LOCATION_SOURCE_ID)
      if (source?.type !== "geojson") return

      const previousTimestamp = lastTimestampRef.current
      lastTimestampRef.current = position?.timestamp
      if (!position) {
         source.setData({ type: "FeatureCollection", features: [] })
         drawnRef.current = null
         return
      }

      map.setPaintProperty(
         USER_LOCATION_ACCURACY_LAYER_ID,
         "circle-radius",
         createAccuracyRadiusExpression(position.latitude, position.accuracy),
      )

      const draw = (coordinate: Coordinate): void => {
         drawnRef.current = coordinate
         source.setData({
            type: "Feature",
            properties: {},
            geometry: { type: "Point", coordinates: [...coordinate] },
         })
      }

      const from = drawnRef.current
      const to: Coordinate = [position.longitude, position.latitude]

      if (
         !from ||
         calculateDistanceMeters(from[1], from[0], to[1], to[0]) >
            POSITION_JUMP_METERS ||
         window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
         draw(to)
         return
      }

      const duration = getPositionTransitionMs(
         previousTimestamp,
         position.timestamp,
      )
      const startedAt = performance.now()
      let frame = 0
      const step = (now: number): void => {
         const progress = Math.min((now - startedAt) / duration, 1)
         draw(interpolateCoordinate(from, to, progress))
         if (progress < 1) {
            frame = requestAnimationFrame(step)
         }
      }
      frame = requestAnimationFrame(step)

      return () => cancelAnimationFrame(frame)
   }, [map, mapStyleLoaded, position])

   return null
}
