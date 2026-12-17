"use client"

import type mapboxgl from "mapbox-gl"
import { useCallback, useEffect, useRef } from "react"
import { calculateDistanceMeters, getPositionTransitionMs } from "@/domain/geo"
import type { LocationData } from "../mapbox.types"

/** 現在地に寄ったときのカメラ。初回と「現在地に戻る」で使う */
const FOCUS_CAMERA = { zoom: 18, pitch: 50, bearing: -20 } as const
const INITIAL_FLY_MS = 2500
const RETURN_FLY_MS = 1500

const linear = (t: number): number => t

function centerOnPosition(
   map: mapboxgl.Map,
   position: LocationData,
   duration: number,
): void {
   // 静止時の測位更新でカメラを動かさない。微小な移動は地図中心からの累積で判定する。
   const center = map.getCenter()
   if (
      calculateDistanceMeters(
         center.lat,
         center.lng,
         position.latitude,
         position.longitude,
      ) < 1
   )
      return

   map.easeTo({
      center: [position.longitude, position.latitude],
      duration,
      easing: linear,
   })
}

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
 * 初回測位を待つ間も、ドラッグ後は閲覧中の場所を保ち、`followUser` で追従を再開する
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

   const interactingRef = useRef(false)
   const pendingDurationRef = useRef<number | null>(null)

   const flyToPosition = useCallback(
      (target: mapboxgl.Map, to: LocationData, deadline: number): void => {
         target.flyTo({
            center: [to.longitude, to.latitude],
            ...FOCUS_CAMERA,
            duration: Math.max(0, deadline - Date.now()),
         })
         flyingUntilRef.current = target.isMoving() ? deadline : 0
      },
      [],
   )

   useEffect(() => {
      if (!map) return

      const handleDragStart = (event: object): void => {
         // プログラム的なカメラ移動のイベントはユーザー操作とみなさない
         if (!("originalEvent" in event) || !event.originalEvent) return
         followingRef.current = false
         flyingUntilRef.current = 0
         pendingDurationRef.current = null
      }

      const handleGestureStart = (event: object): void => {
         if (!("originalEvent" in event) || !event.originalEvent) return
         flyingUntilRef.current = 0
         interactingRef.current = true
      }
      const handleMoveEnd = (): void => {
         flyingUntilRef.current = 0
         interactingRef.current = false
         const duration = pendingDurationRef.current
         pendingDurationRef.current = null
         if (duration !== null && followingRef.current && positionRef.current) {
            hasFocusedRef.current = true
            centerOnPosition(map, positionRef.current, duration)
         }
      }

      map.on("dragstart", handleDragStart)
      map.on("zoomstart", handleGestureStart)
      map.on("rotatestart", handleGestureStart)
      map.on("pitchstart", handleGestureStart)
      map.on("moveend", handleMoveEnd)

      return () => {
         map.off("dragstart", handleDragStart)
         map.off("zoomstart", handleGestureStart)
         map.off("rotatestart", handleGestureStart)
         map.off("pitchstart", handleGestureStart)
         map.off("moveend", handleMoveEnd)
         flyingUntilRef.current = 0
         interactingRef.current = false
         pendingDurationRef.current = null
         followingRef.current = true
         hasFocusedRef.current = false
      }
   }, [map])

   useEffect(() => {
      const previous = positionRef.current
      positionRef.current = position
      if (!map || !position || !mapStyleLoaded) return

      if (!followingRef.current) return
      const duration = getPositionTransitionMs(
         previous?.timestamp,
         position.timestamp,
      )
      const deadline = flyingUntilRef.current
      const isFlying = Date.now() < deadline
      if (
         interactingRef.current ||
         (!isFlying && (map.isZooming() || map.isRotating()))
      ) {
         pendingDurationRef.current = duration
         return
      }

      if (!hasFocusedRef.current) {
         hasFocusedRef.current = true
         flyToPosition(map, position, Date.now() + INITIAL_FLY_MS)
         return
      }

      if (isFlying) {
         flyToPosition(map, position, deadline)
         return
      }

      pendingDurationRef.current = null
      centerOnPosition(map, position, duration)
   }, [map, position, mapStyleLoaded, flyToPosition])

   const followUser = useCallback((): boolean => {
      followingRef.current = true
      const current = positionRef.current
      if (!map || !current) return false

      hasFocusedRef.current = true
      pendingDurationRef.current = null
      flyToPosition(map, current, Date.now() + RETURN_FLY_MS)
      return true
   }, [map, flyToPosition])

   return { followUser }
}
