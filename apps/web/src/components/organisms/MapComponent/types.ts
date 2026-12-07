/**
 * MapComponent型定義
 */

import type { MapBounds } from "@sonory/shared-types"
import type mapboxgl from "mapbox-gl"
import type { RefObject } from "react"
import type { SoundPin } from "@/store/useSoundPinStore"
import type { LocationData } from "./mapbox.types"

export type { MapBounds }

export type UseMapComponentProps = {
   onGeolocationReady?: (attemptGeolocation: () => void) => void
   onReturnToLocationReady?: (returnToLocation: () => void) => void
   onBearingChange?: (bearing: number) => void
}

export type UseMapComponentReturn = {
   mapContainerRef: RefObject<HTMLDivElement | null>
   map: mapboxgl.Map | null
   mapStyleLoaded: boolean
   position: LocationData | null
   debugMode: boolean
   pins: SoundPin[]
   selectedPinId: string | null
   permissionStatus: string
   geolocateInitialized: boolean
   geolocateAttempted: boolean
   debugTimeOverride: number | null
   isMapboxPosition: boolean
   selectPin: (pinId: string | null) => void
   setDebugTimeOverride: (time: number | null) => void
   updateLightingAndShadows: () => void
}
