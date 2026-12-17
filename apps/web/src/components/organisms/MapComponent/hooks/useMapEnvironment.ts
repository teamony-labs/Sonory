import type mapboxgl from "mapbox-gl"
import { useCallback, useEffect } from "react"
import { getLightPreset } from "@/domain/daylight"

export type UseMapLightingProps = {
   map: mapboxgl.Map | null
   mapStyleLoaded: boolean
   debugTimeOverride: number | null
}

export type UseMapLightingReturn = {
   updateLightingAndShadows: () => void
}

export function useMapEnvironment({
   map,
   mapStyleLoaded,
   debugTimeOverride,
}: UseMapLightingProps): UseMapLightingReturn {
   const updateLightingAndShadows = useCallback(() => {
      // Fast Refresh で effect が一斉に再実行されると、破棄済みの地図がここに届く
      if (!map || !mapStyleLoaded || map._removed) return

      const preset = getLightPreset(debugTimeOverride ?? new Date().getHours())
      if (map.getConfigProperty("basemap", "lightPreset") !== preset) {
         map.setConfigProperty("basemap", "lightPreset", preset)
      }
   }, [map, mapStyleLoaded, debugTimeOverride])

   useEffect(() => {
      if (!map || !mapStyleLoaded) return

      updateLightingAndShadows()
      if (debugTimeOverride !== null) return

      const interval = setInterval(updateLightingAndShadows, 5 * 60 * 1000)
      return () => clearInterval(interval)
   }, [map, mapStyleLoaded, debugTimeOverride, updateLightingAndShadows])

   return { updateLightingAndShadows }
}
