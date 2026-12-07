/**
 * マップ環境効果管理フック
 *
 * @description
 * Mapbox Standard Style の lightPreset（時間帯）と 3D 地形を管理する。
 */

import type mapboxgl from "mapbox-gl"
import { useCallback, useEffect, useEffectEvent, useRef } from "react"
import { getLightPreset, type LightPreset } from "@/domain/daylight"
import type {
   MapboxExtendedMap,
   MapboxNonStandardMethods,
   MapboxSetStyleOptions,
} from "../mapbox.types"

export type UseMapLightingProps = {
   map: mapboxgl.Map | null
   mapStyleLoaded: boolean
   debugTimeOverride: number | null
   mapboxHelpers: MapboxNonStandardMethods
}

export type UseMapLightingReturn = {
   updateLightingAndShadows: (mapInstance?: mapboxgl.Map) => void
}

function setMapboxLightPreset(
   map: mapboxgl.Map,
   lightPreset: LightPreset,
): void {
   try {
      if (!map.isStyleLoaded()) {
         return
      }

      const extendedMap = map as MapboxExtendedMap

      if (
         "setConfigProperty" in extendedMap &&
         typeof extendedMap.setConfigProperty === "function"
      ) {
         extendedMap.setConfigProperty("basemap", "lightPreset", lightPreset)
         return
      }

      const currentStyle = map.getStyle()
      if (currentStyle) {
         const setStyleOptions: MapboxSetStyleOptions = {
            config: {
               basemap: {
                  lightPreset,
                  showPlaceLabels: true,
                  showPointOfInterestLabels: true,
                  showRoadLabels: true,
                  showTransitLabels: true,
               },
            },
         }

         const mapWithSetStyle = map as mapboxgl.Map & {
            setStyle(
               style: string,
               options?: MapboxSetStyleOptions,
            ): mapboxgl.Map
         }
         mapWithSetStyle.setStyle(
            "mapbox://styles/mapbox/standard",
            setStyleOptions,
         )
      }
   } catch (error) {
      if (process.env.NODE_ENV === "development") {
         console.warn("setStyle実行エラー:", error)
      }
   }
}

export function useMapEnvironment({
   map,
   mapStyleLoaded,
   debugTimeOverride,
   mapboxHelpers,
}: UseMapLightingProps): UseMapLightingReturn {
   const terrainInitializedRef = useRef(false)

   const initializeTerrain = useCallback(
      (targetMap: mapboxgl.Map): void => {
         if (terrainInitializedRef.current) {
            return
         }

         try {
            if (!targetMap.getSource("mapbox-dem")) {
               targetMap.addSource("mapbox-dem", {
                  type: "raster-dem",
                  url: "mapbox://mapbox.mapbox-terrain-dem-v1",
                  tileSize: 512,
                  maxzoom: 12,
               })
            }

            mapboxHelpers.setTerrain(targetMap, {
               source: "mapbox-dem",
               exaggeration: 1.2,
            })
            terrainInitializedRef.current = true
         } catch (error) {
            if (process.env.NODE_ENV === "development") {
               console.warn("地形設定エラー:", error)
            }
         }
      },
      [mapboxHelpers],
   )

   const updateLightingAndShadows = useCallback(
      (mapInstance?: mapboxgl.Map): void => {
         const targetMap = mapInstance || map
         if (!targetMap || !mapStyleLoaded) return

         const currentHour = debugTimeOverride ?? new Date().getHours()
         setMapboxLightPreset(targetMap, getLightPreset(currentHour))
         initializeTerrain(targetMap)
      },
      [map, mapStyleLoaded, debugTimeOverride, initializeTerrain],
   )

   const updateEvent = useEffectEvent((mapInstance: mapboxgl.Map) => {
      updateLightingAndShadows(mapInstance)
   })

   useEffect(() => {
      if (!map || !mapStyleLoaded) return

      const checkStyleAndUpdate = (): void => {
         if (map.isStyleLoaded()) {
            updateEvent(map)
         } else {
            setTimeout(checkStyleAndUpdate, 200)
         }
      }

      const initialTimer = setTimeout(checkStyleAndUpdate, 500)

      const interval = setInterval(
         () => {
            if (map.isStyleLoaded()) {
               updateEvent(map)
            }
         },
         5 * 60 * 1000,
      )

      return () => {
         clearTimeout(initialTimer)
         clearInterval(interval)
      }
   }, [map, mapStyleLoaded])

   useEffect(() => {
      if (!map || !mapStyleLoaded) return
      if (map.isStyleLoaded()) {
         updateEvent(map)
      }
   }, [map, mapStyleLoaded, debugTimeOverride])

   return {
      updateLightingAndShadows,
   }
}
