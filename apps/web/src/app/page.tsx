"use client"

import dynamic from "next/dynamic"
import type { ReactElement } from "react"
import { UIOverlay } from "@/components/organisms/UIOverlay"
import { useHomePage } from "./hooks/useHomePage"

// MapComponentをクライアントサイドのみでロードするために動的インポート（SSRなし）
const MapComponent = dynamic(
   () =>
      import("@/components/organisms/MapComponent").then(
         (mod) => mod.MapComponent,
      ),
   { ssr: false },
)

/**
 * Sonoryのホーム画面コンポーネント
 *
 * フルスクリーンマップとUIオーバーレイを表示する
 *
 * @returns ホーム画面のJSX要素
 */
export default function Home(): ReactElement {
   const {
      position,
      debugTimeOverride,
      mapBearing,
      isSettingsOpen,
      isAppInfoOpen,
      handleSettingsClick,
      handleSettingsClose,
      handleAppInfoClick,
      handleAppInfoClose,
      handleCompassClick,
      handleGeolocationReady,
      handleReturnToLocationReady,
      handleBearingChange,
   } = useHomePage()

   return (
      <div className="relative h-screen w-screen overflow-hidden">
         <div className="pointer-events-auto absolute inset-0 z-map">
            <MapComponent
               onGeolocationReady={handleGeolocationReady}
               onReturnToLocationReady={handleReturnToLocationReady}
               onBearingChange={handleBearingChange}
            />
         </div>
         <div className="pointer-events-none absolute inset-0 z-overlay">
            <UIOverlay
               onSettingsClick={handleSettingsClick}
               onAppInfoClick={handleAppInfoClick}
               onCompassClick={handleCompassClick}
               latitude={position?.latitude}
               longitude={position?.longitude}
               debugTimeOverride={debugTimeOverride}
               mapBearing={mapBearing}
               isSettingsOpen={isSettingsOpen}
               onSettingsClose={handleSettingsClose}
               isAppInfoOpen={isAppInfoOpen}
               onAppInfoClose={handleAppInfoClose}
            />
         </div>
      </div>
   )
}
