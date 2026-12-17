"use client"

import { motion, useTransform } from "motion/react"
import type { CompassIconProps } from "./types"

/** 地図の回転に直接追従し、常に北を指す。 */
export function CompassIcon({
   className = "",
   size = 20,
   mapBearing,
}: CompassIconProps) {
   const rotation = useTransform(mapBearing, (bearing) => -bearing)

   return (
      <motion.svg
         width={size}
         height={size}
         viewBox="0 0 24 24"
         fill="none"
         xmlns="http://www.w3.org/2000/svg"
         className={className}
         style={{ rotate: rotation }}
         role="img"
         aria-label="コンパス - 北を指す方向インジケーター"
      >
         {/* コンパスの外枠 */}
         <circle
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="1.5"
            fill="none"
         />

         {/* 北を指す針（赤色） */}
         <path d="M12 4 L10 8 L12 7 L14 8 Z" fill="#FF3B30" />

         {/* 南を指す針（白色/透明） */}
         <path
            d="M12 20 L10 16 L12 17 L14 16 Z"
            fill="currentColor"
            opacity="0.3"
         />

         {/* 中心点 */}
         <circle cx="12" cy="12" r="1.5" fill="currentColor" opacity="0.8" />
      </motion.svg>
   )
}
