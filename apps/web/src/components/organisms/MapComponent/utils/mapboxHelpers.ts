/**
 * Mapboxヘルパー関数
 */

import type {
   MapboxExtendedMap,
   MapboxNonStandardMethods,
} from "../mapbox.types"
import { supportsMethod } from "./mapboxSupport"

function safelyExecuteMapboxMethod<T extends keyof MapboxExtendedMap>(
   map: MapboxExtendedMap,
   methodName: T,
   methodCall: (extendedMap: MapboxExtendedMap) => void,
): void {
   const isSupported = supportsMethod(map, methodName)
   if (!isSupported || !map.isStyleLoaded()) {
      return
   }

   try {
      methodCall(map)
   } catch (error) {
      if (process.env.NODE_ENV === "development") {
         console.warn(`${methodName}実行エラー:`, error)
      }
   }
}

export const createMapboxHelpers = (): MapboxNonStandardMethods => ({
   setConfigProperty: (map, namespace, property, value) => {
      safelyExecuteMapboxMethod(
         map as MapboxExtendedMap,
         "setConfigProperty",
         (extendedMap) => {
            if (extendedMap.setConfigProperty) {
               extendedMap.setConfigProperty(namespace, property, value)
            }
         },
      )
   },

   setTerrain: (map, config) => {
      safelyExecuteMapboxMethod(
         map as MapboxExtendedMap,
         "setTerrain",
         (extendedMap) => {
            if (extendedMap.setTerrain) {
               extendedMap.setTerrain(config)
            }
         },
      )
   },
})

export const mapboxHelpers = createMapboxHelpers()
