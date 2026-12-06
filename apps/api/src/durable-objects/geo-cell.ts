/**
 * WebSocket 経由で配信する新ピン作成イベント
 */
export interface PinCreatedBroadcastPayload {
   type: "new_pin"
   pin: {
      id: string
      location: { lat: number; lng: number }
      title?: string
      primaryLabel?: string
      confidence?: number
      createdAt: string
   }
}

/**
 * 緯度経度から地理セルの Durable Object 名を算出する（約1度≒100km単位）
 */
export function getGeoCellName(lat: number, lng: number): string {
   return `cell:${Math.floor(lat)}:${Math.floor(lng)}`
}

function normalizeLng(lng: number): number {
   if (lng < -180) {
      return lng + 360
   }
   if (lng >= 180) {
      return lng - 360
   }
   return lng
}

function clampLat(lat: number): number {
   return Math.max(-90, Math.min(89.999999, lat))
}

/**
 * セル境界付近のクライアントにも届くよう、配信先となる地理セル一覧を返す。
 * 境界から bufferDegrees（既定 0.05 度 ≒ 約 5.5km）以内の場合は隣接セルも含める。
 */
export function getBroadcastGeoCellNames(
   lat: number,
   lng: number,
   bufferDegrees = 0.05,
): string[] {
   const latCells = new Set([
      Math.floor(clampLat(lat - bufferDegrees)),
      Math.floor(clampLat(lat)),
      Math.floor(clampLat(lat + bufferDegrees)),
   ])
   const lngCells = new Set([
      Math.floor(normalizeLng(lng - bufferDegrees)),
      Math.floor(normalizeLng(lng)),
      Math.floor(normalizeLng(lng + bufferDegrees)),
   ])

   const names: string[] = []
   for (const latCell of latCells) {
      for (const lngCell of lngCells) {
         names.push(`cell:${latCell}:${lngCell}`)
      }
   }

   return names
}
