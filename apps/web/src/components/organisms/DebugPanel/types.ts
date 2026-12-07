import type { LocationData } from "@/components/organisms/MapComponent/mapbox.types"
import type { UseRealtimeReturn } from "@/hooks/useRealtime"
import type { SoundPin } from "@/store/useSoundPinStore"

/**
 * DebugPanelコンポーネントのProps
 */
export type DebugPanelProps = {
   position: LocationData | null
   permissionStatus: string
   isMapboxPosition: boolean
   geolocateInitialized: boolean
   geolocateAttempted: boolean
   debugTimeOverride: number | null
   onTimeChange: (time: number | null) => void
   onUpdateLighting: () => void
   map?: mapboxgl.Map | null
   mapStyleLoaded?: boolean
   pins?: SoundPin[]
   realtime?: UseRealtimeReturn
}

/**
 * DebugPanelのタブ定義
 */
export const DEBUG_TABS = [
   { id: "main", label: "Main" },
   { id: "map", label: "Map" },
] as const

/**
 * DebugPanelのタブタイプ
 */
export type TabType = (typeof DEBUG_TABS)[number]["id"]
