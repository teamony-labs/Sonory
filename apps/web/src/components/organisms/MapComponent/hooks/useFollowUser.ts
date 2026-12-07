"use client"

import type mapboxgl from "mapbox-gl"
import { useCallback, useEffect, useRef } from "react"
import { POSITION_TRANSITION_MS } from "@/components/molecules/UserMarker/constants"
import type { LocationData } from "../mapbox.types"

/** 現在地に寄ったときのカメラ。初回と「現在地に戻る」で使う */
const FOCUS_CAMERA = { zoom: 18, pitch: 50, bearing: -20 } as const
const INITIAL_FLY_MS = 2500
const RETURN_FLY_MS = 1500

const linear = (t: number): number => t

type UseFollowUserOptions = {
   map: mapboxgl.Map | null
   position: LocationData | null
   mapStyleLoaded: boolean
}

type UseFollowUserResult = {
   /** 追従を再開して現在地へ寄る。現在地が無ければ `false` */
   followUser: () => boolean
}

/**
 * 地図を現在地に追従させる
 *
 * 追従中は測位のたびに中心だけを動かし、ズーム・傾き・向きはユーザーのものを残す。
 * 地図をドラッグすると追従をやめ、`followUser` を呼ぶまで再開しない
 */
export function useFollowUser({
   map,
   position,
   mapStyleLoaded,
}: UseFollowUserOptions): UseFollowUserResult {
   const followingRef = useRef<boolean>(true)
   const hasFocusedRef = useRef<boolean>(false)
   const positionRef = useRef<LocationData | null>(null)
   // flyTo の途中で easeTo を呼ぶと、ズームや傾きの変化がそこで止まる
   const flyingUntilRef = useRef<number>(0)

   const flyToPosition = useCallback(
      (target: mapboxgl.Map, to: LocationData, duration: number): void => {
         target.flyTo({
            center: [to.longitude, to.latitude],
            ...FOCUS_CAMERA,
            essential: true,
            duration,
         })
         flyingUntilRef.current = Date.now() + duration
      },
      [],
   )

   useEffect(() => {
      if (!map) return

      const handleDragStart = (event: object): void => {
         // プログラム的なカメラ移動のイベントはユーザー操作とみなさない
         if (!("originalEvent" in event) || !event.originalEvent) return
         followingRef.current = false
      }

      map.on("dragstart", handleDragStart)

      return () => {
         map.off("dragstart", handleDragStart)
         followingRef.current = true
         hasFocusedRef.current = false
      }
   }, [map])

   useEffect(() => {
      positionRef.current = position
      if (!map || !position || !mapStyleLoaded) return

      if (!hasFocusedRef.current) {
         hasFocusedRef.current = true
         flyToPosition(map, position, INITIAL_FLY_MS)
         return
      }

      if (!followingRef.current) return

      // 寄っている途中に届いた測位は、残りの時間で行き先だけ差し替える
      const remaining = flyingUntilRef.current - Date.now()
      if (remaining > 0) {
         flyToPosition(
            map,
            position,
            Math.max(remaining, POSITION_TRANSITION_MS),
         )
         return
      }

      // ホイールやダブルタップのズーム中に中心を動かすと、操作が止まる
      if (map.isZooming() || map.isRotating()) return

      // essential を付けないので、prefers-reduced-motion では Mapbox が即座に移す
      map.easeTo({
         center: [position.longitude, position.latitude],
         duration: POSITION_TRANSITION_MS,
         easing: linear,
      })
   }, [map, position, mapStyleLoaded, flyToPosition])

   const followUser = useCallback((): boolean => {
      followingRef.current = true
      const current = positionRef.current
      if (!map || !current) return false

      flyToPosition(map, current, RETURN_FLY_MS)
      return true
   }, [map, flyToPosition])

   return { followUser }
}
