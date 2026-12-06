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
