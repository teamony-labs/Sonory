/**
 * 位置情報の選択・バリデーション用純粋関数群
 */

export type LocationData = {
   readonly latitude: number
   readonly longitude: number
   readonly accuracy: number
   readonly timestamp: number
}

/**
 * 位置情報の優先順位付き選択
 *
 * mapbox → browser → saved の順で最初の非null値を返す。
 * 精度が1km以内のもののみ有効。
 */
export const selectBestPosition = (
   mapboxPos: LocationData | null | undefined,
   browserPos: LocationData | null | undefined,
   savedPos: LocationData | null | undefined,
): LocationData | null => {
   const candidates = [mapboxPos, browserPos, savedPos]
   for (const pos of candidates) {
      if (pos != null && pos.accuracy < 1000) {
         return pos
      }
   }
   return null
}

/**
 * 位置情報の有効性チェック
 */
export const isValidPosition = (position: LocationData): boolean =>
   position.latitude >= -90 &&
   position.latitude <= 90 &&
   position.longitude >= -180 &&
   position.longitude <= 180 &&
   position.accuracy > 0 &&
   Date.now() - position.timestamp < 24 * 60 * 60 * 1000
