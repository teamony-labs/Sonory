/**
 * MapComponentのProps型定義
 */
import type { LightPreset } from "@/domain/daylight"

export type MapComponentProps = {
   /** 位置情報取得関数への参照を受け取るコールバック */
   onGeolocationReady?: (triggerGeolocation: () => void) => void
   /** 現在位置に戻る関数への参照を受け取るコールバック */
   onReturnToLocationReady?: (returnToLocation: () => void) => void
   /** マップのbearing（回転角度）が変更された時のコールバック */
   onBearingChange?: (bearing: number) => void
}

/**
 * 位置情報の型定義
 */
export type LocationData = {
   latitude: number
   longitude: number
   accuracy: number
   timestamp: number
}

/**
 * Mapbox Standard Style設定プロパティの型定義
 */
export type MapboxStandardStyleConfig = {
   basemap: {
      lightPreset: LightPreset
      showPlaceLabels: boolean
      showPointOfInterestLabels: boolean
      showRoadLabels: boolean
      showTransitLabels: boolean
   }
}

/**
 * Mapboxマップ初期化オプションの型定義
 */
export type MapboxMapOptions = {
   container: HTMLElement
   style: string
   center: [number, number]
   zoom: number
   pitch: number
   bearing: number
   antialias: boolean
   config: MapboxStandardStyleConfig
}
