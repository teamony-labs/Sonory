/**
 * デバッグ情報表示パネル
 */

"use client"

import { Bug, ChevronDown, ChevronUp } from "lucide-react"
import { motion } from "motion/react"
import type { ReactElement } from "react"
import { DebugTabSelector } from "./tabs/DebugTabSelector"
import { MainTab } from "./tabs/MainTab"
import { MapTab } from "./tabs/MapTab"
import type { DebugPanelProps } from "./types"
import { useDebugPanel, useDebugPanelState } from "./useDebugPanel"
import { formatMainDebugInfo } from "./utils"

export function DebugPanel({
   position,
   permissionStatus,
   isMapboxPosition,
   geolocateInitialized,
   geolocateAttempted,
   debugTimeOverride,
   onTimeChange,
   onUpdateLighting,
   map,
   mapStyleLoaded,
   pins,
   realtime,
}: DebugPanelProps): ReactElement {
   const { isExpanded, selectedTab, toggleExpanded, setSelectedTab } =
      useDebugPanelState()

   const { handleTimeChange, handlePWADebugShow, handlePWADebugHide } =
      useDebugPanel({
         onTimeChange,
         onUpdateLighting,
      })

   if (process.env.NODE_ENV === "production") {
      return <></>
   }

   return (
      <motion.div
         initial={{ opacity: 0, y: 20 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: 20 }}
         className="absolute right-4 bottom-4 z-panel max-w-sm rounded-md bg-black/70 p-3 text-white text-xs"
      >
         <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
               <Bug aria-hidden="true" className="size-4 text-yellow-400" />
               <span className="font-bold">Debug Panel</span>
            </div>
            <button
               type="button"
               onClick={toggleExpanded}
               className="rounded p-1 transition-colors hover:bg-white/10"
            >
               {isExpanded ? (
                  <ChevronDown aria-hidden="true" className="size-4" />
               ) : (
                  <ChevronUp aria-hidden="true" className="size-4" />
               )}
            </button>
         </div>

         {isExpanded && (
            <DebugTabSelector
               selectedTab={selectedTab}
               onSelectTab={setSelectedTab}
            />
         )}

         {(!isExpanded || selectedTab === "main") && (
            <div className="pointer-events-none mb-3">
               <pre style={{ margin: 0 }}>
                  {formatMainDebugInfo(
                     position,
                     permissionStatus,
                     isMapboxPosition,
                     geolocateInitialized,
                     geolocateAttempted,
                     debugTimeOverride,
                  )}
               </pre>
            </div>
         )}

         {isExpanded && (
            <>
               {selectedTab === "main" && (
                  <MainTab
                     debugTimeOverride={debugTimeOverride}
                     onTimeChange={handleTimeChange}
                     onPWADebugShow={handlePWADebugShow}
                     onPWADebugHide={handlePWADebugHide}
                  />
               )}

               {selectedTab === "map" && (
                  <MapTab
                     map={map}
                     mapStyleLoaded={mapStyleLoaded}
                     pins={pins}
                     realtime={realtime}
                  />
               )}
            </>
         )}
      </motion.div>
   )
}
