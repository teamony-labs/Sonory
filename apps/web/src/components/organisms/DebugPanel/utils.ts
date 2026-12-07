import { getLightPreset, type LightPreset } from "@/domain/daylight"
import type { DebugPanelProps } from "./types"

const PRESET_LABELS: Record<LightPreset, string> = {
   day: "昼 (day)",
   dusk: "夕方 (dusk)",
   night: "夜 (night)",
   dawn: "早朝 (dawn)",
}

/**
 * 時間帯を判定
 */
export function getTimeOfDay(hour: number): string {
   return PRESET_LABELS[getLightPreset(hour)]
}

/**
 * メインデバッグ情報の表示内容を生成
 */
export function formatMainDebugInfo(
   position: DebugPanelProps["position"],
   permissionStatus: string,
   isMapboxPosition: boolean,
   geolocateInitialized: boolean,
   geolocateAttempted: boolean,
   debugTimeOverride: number | null,
): string {
   if (!position) {
      return "位置情報: 取得中..."
   }

   const hour =
      debugTimeOverride !== null ? debugTimeOverride : new Date().getHours()
   const timeOfDay = getTimeOfDay(hour)
   const currentTimeStr =
      debugTimeOverride !== null
         ? `${debugTimeOverride}時 (デバッグ)`
         : `${new Date().getHours()}時 (実時間)`

   return `位置: ${position.latitude.toFixed(6)}, ${position.longitude.toFixed(6)}
精度: ${position.accuracy.toFixed(1)}m
更新: ${new Date(position.timestamp).toLocaleTimeString()}
権限: ${permissionStatus}
ソース: ${isMapboxPosition ? "Mapbox (高精度)" : "カスタム"}
初期化: ${geolocateInitialized ? "完了" : "未完了"}
試行: ${geolocateAttempted ? "完了" : "未完了"}

現在時間: ${currentTimeStr}
時間帯: ${timeOfDay}`
}
