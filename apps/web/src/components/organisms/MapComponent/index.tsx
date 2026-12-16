"use client"

import type { ReactElement } from "react"
import "mapbox-gl/dist/mapbox-gl.css"
import { useCallback, useEffect, useRef, useState } from "react"
import { UserMarker } from "@/components/molecules/UserMarker"
import { DebugPanel } from "@/components/organisms/DebugPanel"
import { PinAudioPlayer } from "@/components/organisms/PinAudioPlayer"
import { SoundPinMarkers } from "@/components/organisms/SoundPinMarkers"
import { useMapRealtime } from "@/hooks/useRealtime"
import type { MapBounds, SoundPin } from "@/store/useSoundPinStore"
import { useMapComponent } from "./hooks"
import type { MapComponentProps } from "./mapbox.types"

type FocusReturnTarget = {
   element: HTMLElement | null
   pinId: string
}

function findSurvivingPinButton(
   container: HTMLElement | null,
   pinId: string,
): HTMLButtonElement | null {
   if (!container) return null

   const markerElements =
      container.querySelectorAll<HTMLElement>(".cluster-marker")

   for (const markerElement of markerElements) {
      const markerPinIds = markerElement.dataset.pinIds?.split(",") ?? []
      if (markerPinIds.includes(pinId)) {
         const button = markerElement.querySelector<HTMLButtonElement>("button")
         if (button) return button
      }
   }

   return null
}

/**
 * Mapbox GLを使用したマップコンポーネント
 *
 * Zenlyスタイルのシンプルな地図表示と、時間帯に応じた色変化を提供
 * 3D建物表示機能を含む
 * Phase 5Cでリアルタイム通知機能を統合
 */
export function MapComponent({
   onGeolocationReady,
   onReturnToLocationReady,
   onBearingChange,
}: MapComponentProps): ReactElement {
   const [playingPin, setPlayingPin] = useState<SoundPin | null>(null)
   const focusReturnTargetRef = useRef<FocusReturnTarget | null>(null)

   const {
      mapContainerRef,
      map,
      mapStyleLoaded,
      position,
      debugMode,
      pins,
      selectedPinId,
      permissionStatus,
      geolocateInitialized,
      geolocateAttempted,
      debugTimeOverride,
      isMapboxPosition,
      selectPin,
      setDebugTimeOverride,
      updateLightingAndShadows,
   } = useMapComponent({
      onGeolocationReady,
      onReturnToLocationReady,
      onBearingChange,
   })

   const realtime = useMapRealtime(position)

   const handleMapBoundsChange = useCallback(
      (bounds: MapBounds): void => {
         if (position && realtime.isConnected) {
            realtime.updateSubscription(bounds)
         }
      },
      [position, realtime],
   )

   useEffect(() => {
      if (!map || !mapStyleLoaded) return

      const handleMoveEnd = (): void => {
         const bounds = map.getBounds()
         if (bounds) {
            const mapBounds: MapBounds = {
               north: bounds.getNorth(),
               south: bounds.getSouth(),
               east: bounds.getEast(),
               west: bounds.getWest(),
            }
            handleMapBoundsChange(mapBounds)
         }
      }

      map.on("moveend", handleMoveEnd)

      if (position) {
         handleMoveEnd()
      }

      return () => {
         map.off("moveend", handleMoveEnd)
      }
   }, [map, mapStyleLoaded, position, handleMapBoundsChange])

   const restoreMarkerFocus = useCallback(
      (target: FocusReturnTarget | null): boolean => {
         if (!target) return false

         const buttonToFocus = target.element?.isConnected
            ? target.element
            : findSurvivingPinButton(mapContainerRef.current, target.pinId)

         if (!buttonToFocus) return false

         buttonToFocus.focus({ preventScroll: true })
         return true
      },
      [mapContainerRef],
   )

   const handleSheetCloseAutoFocus = useCallback(
      (event: Event): void => {
         if (restoreMarkerFocus(focusReturnTargetRef.current)) {
            event.preventDefault()
         }
      },
      [restoreMarkerFocus],
   )

   const handlePinSelect = useCallback(
      (pinId: string | null, triggerElement?: HTMLElement | null): void => {
         selectPin(pinId)

         if (pinId) {
            const selectedPin = pins.find((pin) => pin.id === pinId)
            if (selectedPin?.isPersisted) {
               focusReturnTargetRef.current = {
                  element: triggerElement ?? null,
                  pinId,
               }
               setPlayingPin(selectedPin)
            }
         } else {
            setPlayingPin(null)
         }
      },
      [pins, selectPin],
   )

   const handleCloseAudioPlayer = useCallback((): void => {
      setPlayingPin(null)
      selectPin(null)
      const target = focusReturnTargetRef.current
      queueMicrotask(() => {
         if (
            document.activeElement === null ||
            document.activeElement === document.body
         ) {
            restoreMarkerFocus(target)
         }
         if (focusReturnTargetRef.current === target) {
            focusReturnTargetRef.current = null
         }
      })
   }, [selectPin, restoreMarkerFocus])

   return (
      <>
         <div
            ref={mapContainerRef}
            className="absolute top-0 left-0 z-0 h-full w-full"
         />

         {/* 音声ピンマーカー */}
         <SoundPinMarkers
            map={map}
            mapStyleLoaded={mapStyleLoaded}
            pins={pins}
            selectedPinId={selectedPinId}
            onPinSelect={handlePinSelect}
         />

         {/* ユーザーマーカー */}
         <UserMarker
            map={map}
            mapStyleLoaded={mapStyleLoaded}
            position={position}
         />

         {/* デバッグ情報表示（開発環境のみ） */}
         {process.env.NODE_ENV === "development" && debugMode && (
            <DebugPanel
               position={position}
               permissionStatus={permissionStatus}
               isMapboxPosition={isMapboxPosition}
               geolocateInitialized={geolocateInitialized}
               geolocateAttempted={geolocateAttempted}
               debugTimeOverride={debugTimeOverride}
               onTimeChange={setDebugTimeOverride}
               onUpdateLighting={updateLightingAndShadows}
               map={map}
               mapStyleLoaded={mapStyleLoaded}
               pins={pins}
               realtime={realtime}
            />
         )}

         {/* 音声ピン再生 */}
         {playingPin && (
            <PinAudioPlayer
               pin={playingPin}
               onClose={handleCloseAudioPlayer}
               onCloseAutoFocus={handleSheetCloseAutoFocus}
            />
         )}
      </>
   )
}

// next/dynamicで使用するためにデフォルトエクスポートを追加
export default MapComponent
