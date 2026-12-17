/**
 * MapComponent統合管理フック
 *
 * @description MapComponentの主要なロジックを統合管理するカスタムフック
 */

import mapboxgl from "mapbox-gl"
import { useEffect, useEffectEvent, useMemo, useRef } from "react"
import { getLightPreset } from "@/domain/daylight"
import { convertDbPinToSoundPin } from "@/domain/pin-converter"
import { useNearbyPins } from "@/hooks/useNearbyPins"
import { useSoundPinStore } from "@/store/useSoundPinStore"
import { useBrowserGeolocation } from "./hooks/useBrowserGeolocation"
import { useLocationIntegration } from "./hooks/useLocationIntegration"
import { useLocationStorage } from "./hooks/useLocationStorage"
import { useMapBoundsManager } from "./hooks/useMapBoundsManager"
import { useMapControls } from "./hooks/useMapControls"
import { useMapDebug } from "./hooks/useMapDebug"
import { useMapEnvironment } from "./hooks/useMapEnvironment"
import { useFollowUser } from "./hooks/useFollowUser"
import { useMapState } from "./hooks/useMapState"
import { useNewPinHandler } from "./hooks/useNewPinHandler"
import type { LocationData, MapboxMapOptions } from "./mapbox.types"
import type {
   MapBounds,
   UseMapComponentProps,
   UseMapComponentReturn,
} from "./types"
import { isValidPosition, selectBestPosition } from "./utils/functional"
import {
   getInitialCamera,
   LAST_POSITION_STORAGE_KEY,
} from "./utils/initialCamera"

// 型をre-export
export type { MapBounds } from "./types"

/**
 * 周辺ピンを統合するフック
 * @param bounds - マップの境界
 * @returns 統合されたピン
 */
export const useIntegratedPins = (bounds: MapBounds | null) => {
   const { persistedPins, tempPins } = useSoundPinStore()

   const nearbyPinsResult = useNearbyPins({
      bounds,
      limit: 50,
      categories: undefined,
   })

   const allPins = useMemo(() => {
      if (!bounds) return [...persistedPins, ...tempPins]

      const convertedApiPins = nearbyPinsResult.pins.map(convertDbPinToSoundPin)

      const combined = [...persistedPins, ...tempPins, ...convertedApiPins]

      const seen = new Set<string>()
      return combined.filter((pin) => {
         if (seen.has(pin.id)) return false
         seen.add(pin.id)
         return true
      })
   }, [persistedPins, tempPins, nearbyPinsResult.pins, bounds])

   return {
      pins: allPins,
      isLoading: nearbyPinsResult.isLoading && !!bounds, // Only show loading if bounds exist
      error: nearbyPinsResult.error,
      refetch: nearbyPinsResult.refetch,
   }
}

/**
 * MapComponent統合管理フック
 */
function readLastPosition(): string | null {
   try {
      return localStorage.getItem(LAST_POSITION_STORAGE_KEY)
   } catch {
      return null
   }
}

export function useMapComponent({
   onGeolocationReady,
   onReturnToLocationReady,
   onBearingChange,
}: UseMapComponentProps): UseMapComponentReturn {
   // Refs
   const mapContainerRef = useRef<HTMLDivElement | null>(null)
   const geolocateControlRef = useRef<mapboxgl.GeolocateControl | null>(null)

   // カスタムフック: 状態管理
   const {
      map,
      setMap,
      mapStyleLoaded,
      setMapStyleLoaded,
      mapBounds,
      setMapBounds,
      geolocateInitialized,
      setGeolocateInitialized,
   } = useMapState()

   // カスタムフック: デバッグ機能
   const {
      debugMode,
      toggleDebugMode,
      debugTimeOverride,
      setDebugTimeOverride,
   } = useMapDebug()

   const {
      selectedPinId,
      selectPin,
      lastCreatedPinId,
      persistedPins,
      tempPins,
   } = useSoundPinStore()

   // カスタムフック
   const { position: customPosition, permissionStatus } =
      useBrowserGeolocation()
   const { savedPosition, savePosition, clearSavedPosition } =
      useLocationStorage()

   // React Queryで周辺ピンを取得
   const { pins: nearbyPins } = useIntegratedPins(mapBounds)

   // 位置情報統合
   const {
      mapboxPosition,
      geolocateAttempted,
      attemptGeolocation,
      resetGeolocation,
   } = useLocationIntegration({
      geolocateControl: geolocateControlRef.current,
      geolocateInitialized,
      map,
   })

   const position = useMemo((): LocationData | null => {
      const best = selectBestPosition(
         mapboxPosition,
         customPosition,
         savedPosition,
      )
      if (best != null && isValidPosition(best)) {
         return best
      }
      return null
   }, [mapboxPosition, customPosition, savedPosition])

   // 次に開いたときの初期位置には、実際に採用した測位を使う
   useEffect(() => {
      if (position && position !== savedPosition) {
         savePosition(position)
      }
   }, [position, savedPosition, savePosition])

   // 位置情報の状態を管理
   const positionState = useMemo(
      () => ({
         hasMapboxPosition: mapboxPosition != null,
         hasValidPosition: position !== null,
         positionSource: mapboxPosition
            ? ("mapbox" as const)
            : customPosition
              ? ("browser" as const)
              : savedPosition
                ? ("saved" as const)
                : ("none" as const),
      }),
      [mapboxPosition, customPosition, savedPosition, position],
   )

   // 環境設定
   const { updateLightingAndShadows } = useMapEnvironment({
      map,
      mapStyleLoaded,
      debugTimeOverride,
   })

   // キーボードショートカット
   useMapControls({
      map,
      debugMode,
      onToggleDebugMode: toggleDebugMode,
      onGeolocationRetry: attemptGeolocation,
      onGeolocationReset: () => {
         clearSavedPosition()
         resetGeolocation()
      },
      onDebugTimeChange: setDebugTimeOverride,
      onUpdateLighting: () => updateLightingAndShadows(),
   })

   // 現在地への追従
   const { followUser } = useFollowUser({ map, position, mapStyleLoaded })

   // マップの初期化時に一度だけ親へ渡すため、呼ばれた時点の最新の関数へ転送する
   const returnToLocationRef = useRef<() => void>(() => {})
   useEffect(() => {
      returnToLocationRef.current = () => {
         if (!followUser()) {
            attemptGeolocation()
         }
      }
   })

   const notifyReady = useEffectEvent(() => {
      onGeolocationReady?.(attemptGeolocation)
      onReturnToLocationReady?.(() => returnToLocationRef.current())
   })
   const notifyBearing = useEffectEvent((bearing: number) => {
      onBearingChange?.(bearing)
   })
   const initialHour = useEffectEvent(
      () => debugTimeOverride ?? new Date().getHours(),
   )

   useEffect(() => {
      if (!mapContainerRef.current) return

      const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN

      if (!mapboxToken) {
         return
      }

      mapboxgl.accessToken = mapboxToken

      try {
         const initialLightPreset = getLightPreset(initialHour())

         const mapOptions: MapboxMapOptions = {
            container: mapContainerRef.current,
            style: "mapbox://styles/mapbox/standard",
            ...getInitialCamera(readLastPosition()),
            // iPhone 実機で地形と MSAA を切ると 20ms 超のフレームが 44% から 5% に減った
            antialias: false,
            // Standard Style の初期設定（現在時刻に基づく）
            config: {
               basemap: {
                  lightPreset: initialLightPreset,
                  showPlaceLabels: true,
                  showPointOfInterestLabels: true,
                  showRoadLabels: true,
                  showTransitLabels: true,
               },
            },
         }

         const mapInstance = new mapboxgl.Map(mapOptions)

         // Geolocationコントロールを追加
         const geolocateControl = new mapboxgl.GeolocateControl({
            positionOptions: {
               enableHighAccuracy: true,
               timeout: 10000,
               maximumAge: 60000,
            },
            fitBoundsOptions: {
               maxZoom: 18,
               pitch: 50,
               bearing: -20,
            },
            trackUserLocation: false,
            showAccuracyCircle: false,
            showUserHeading: false,
            showUserLocation: false,
         })

         mapInstance.addControl(geolocateControl, "bottom-right")
         geolocateControlRef.current = geolocateControl

         // イベントリスナー設定
         mapInstance.on("load", () => {
            setMapStyleLoaded(true)
         })

         mapInstance.on("rotate", () => {
            notifyBearing(mapInstance.getBearing())
         })

         // Geolocationコントロールのイベント
         geolocateControl.on("geolocate", (e) => {
            const newPosition = {
               latitude: e.coords.latitude,
               longitude: e.coords.longitude,
               accuracy: e.coords.accuracy,
               timestamp: e.timestamp,
            }
            savePosition(newPosition)
         })

         geolocateControl.on("trackuserlocationstart", () => {
            setGeolocateInitialized(true)
         })

         geolocateControl.on("trackuserlocationend", () => {
            // 位置追跡終了
         })

         setMap(mapInstance)
         notifyBearing(mapInstance.getBearing())
         notifyReady()

         return () => {
            geolocateControlRef.current = null
            mapInstance.remove()
            setMap(null)
            setMapStyleLoaded(false)
         }
      } catch (error) {
         console.error("マップの初期化に失敗:", error)
      }
   }, [savePosition, setMap, setMapStyleLoaded, setGeolocateInitialized])

   // マップ境界の管理
   useMapBoundsManager({ map, mapStyleLoaded, setMapBounds })

   // 新しいピンが作成されたときの処理
   useNewPinHandler({
      map,
      mapStyleLoaded,
      lastCreatedPinId,
      allPins: [...persistedPins, ...tempPins],
   })

   return {
      mapContainerRef,
      map,
      mapStyleLoaded,
      position,
      debugMode,
      pins: nearbyPins,
      selectedPinId,
      permissionStatus,
      geolocateInitialized,
      geolocateAttempted,
      debugTimeOverride,
      isMapboxPosition: positionState.hasMapboxPosition,
      selectPin,
      setDebugTimeOverride,
      updateLightingAndShadows,
   }
}
