/**
 * 位置情報統合管理フック
 *
 * @description
 * 複数の位置情報ソース（Mapbox、ブラウザ、保存済み）を統合管理し、
 * 段階的フォールバック戦略で最適な位置情報を提供する
 */

import type mapboxgl from "mapbox-gl"
import { useCallback, useState } from "react"
import type { LocationData } from "../mapbox.types"

export type UseMapGeolocationProps = {
   geolocateControl: mapboxgl.GeolocateControl | null
   geolocateInitialized: boolean
   onPositionUpdate: (position: LocationData) => void
   map: mapboxgl.Map | null
}

export type UseMapGeolocationReturn = {
   mapboxPosition: LocationData | null
   geolocateAttempted: boolean
   attemptGeolocation: () => void
   resetGeolocation: () => void
}

export function useLocationIntegration({
   geolocateControl,
   geolocateInitialized,
   onPositionUpdate,
   map,
}: UseMapGeolocationProps): UseMapGeolocationReturn {
   const [mapboxPosition, setMapboxPosition] = useState<LocationData | null>(
      null,
   )
   const [geolocateAttempted, setGeolocateAttempted] = useState<boolean>(false)

   const updatePositionAndMap = useCallback(
      (newPosition: LocationData): void => {
         setMapboxPosition(newPosition)
         onPositionUpdate(newPosition)

         if (map) {
            map.flyTo({
               center: [newPosition.longitude, newPosition.latitude],
               zoom: 18,
               pitch: 50,
               bearing: -20,
               essential: true,
               duration: 2000,
            })
         }
      },
      [map, onPositionUpdate],
   )

   const loadSavedPosition = useCallback((): boolean => {
      const savedPosition = localStorage.getItem("sonory_last_position")
      if (!savedPosition) {
         return false
      }

      try {
         const parsed = JSON.parse(savedPosition) as LocationData
         setMapboxPosition(parsed)
         onPositionUpdate(parsed)
         return true
      } catch (parseError) {
         console.error("保存された位置情報の解析エラー:", parseError)
         return false
      }
   }, [onPositionUpdate])

   const tryMapboxGeolocation = useCallback((): void => {
      if (!geolocateControl || !geolocateInitialized) {
         return
      }

      try {
         geolocateControl.trigger()
      } catch (triggerError) {
         console.error("Mapbox trigger失敗:", triggerError)
      }
   }, [geolocateControl, geolocateInitialized])

   const handleFallbackLevel2 = useCallback((): void => {
      if (loadSavedPosition()) {
         return
      }
      tryMapboxGeolocation()
   }, [tryMapboxGeolocation, loadSavedPosition])

   const attemptGeolocation = useCallback((): void => {
      setGeolocateAttempted(true)

      if (!("geolocation" in navigator)) {
         loadSavedPosition()
         return
      }

      const tryGeolocation = (
         options: PositionOptions,
         fallbackLevel: number,
      ): void => {
         navigator.geolocation.getCurrentPosition(
            (position) => {
               const newPosition: LocationData = {
                  latitude: position.coords.latitude,
                  longitude: position.coords.longitude,
                  accuracy: position.coords.accuracy,
                  timestamp: Date.now(),
               }
               updatePositionAndMap(newPosition)
            },
            (error) => {
               if (fallbackLevel === 1 && error.code === 3) {
                  tryGeolocation(
                     {
                        enableHighAccuracy: false,
                        timeout: 15000,
                        maximumAge: 300000,
                     },
                     2,
                  )
               } else if (fallbackLevel === 2) {
                  handleFallbackLevel2()
               }
            },
            options,
         )
      }

      tryGeolocation(
         {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 60000,
         },
         1,
      )
   }, [handleFallbackLevel2, updatePositionAndMap, loadSavedPosition])

   const resetGeolocation = useCallback((): void => {
      localStorage.removeItem("sonory_last_position")

      setMapboxPosition(null)
      setGeolocateAttempted(false)

      const currentCenter = map?.getCenter()
      const currentZoom = map?.getZoom()
      const currentBearing = map?.getBearing()

      setTimeout(() => {
         if (map && currentCenter) {
            map.flyTo({
               center: [currentCenter.lng, currentCenter.lat],
               zoom: currentZoom || 18,
               pitch: 50,
               bearing: currentBearing || -20,
               essential: true,
               duration: 1000,
            })
         }
         attemptGeolocation()
      }, 500)
   }, [map, attemptGeolocation])

   return {
      mapboxPosition,
      geolocateAttempted,
      attemptGeolocation,
      resetGeolocation,
   }
}
