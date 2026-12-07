import { useState } from "react"
import type { DebugPanelProps, TabType } from "./types"

/**
 * DebugPanelの状態管理用カスタムフック
 */
export function useDebugPanelState() {
   const [isExpanded, setIsExpanded] = useState(false)
   const [selectedTab, setSelectedTab] = useState<TabType>("main")

   const toggleExpanded = () => {
      setIsExpanded((prev) => !prev)
   }

   return {
      isExpanded,
      selectedTab,
      setSelectedTab,
      toggleExpanded,
   }
}

export function useDebugPanel({
   onTimeChange,
   onUpdateLighting,
}: Pick<DebugPanelProps, "onTimeChange" | "onUpdateLighting">): {
   handleTimeChange: (time: number | null) => void
   handlePWADebugShow: (expanded: boolean) => void
   handlePWADebugHide: () => void
} {
   const handleTimeChange = (time: number | null): void => {
      onTimeChange(time)
      onUpdateLighting()
   }

   const handlePWADebugShow = (expanded: boolean): void => {
      window.dispatchEvent(
         new CustomEvent("pwa-debug-show", {
            detail: { expanded },
         }),
      )
   }

   const handlePWADebugHide = (): void => {
      window.dispatchEvent(new CustomEvent("pwa-debug-hide"))
   }

   return {
      handleTimeChange,
      handlePWADebugShow,
      handlePWADebugHide,
   }
}
