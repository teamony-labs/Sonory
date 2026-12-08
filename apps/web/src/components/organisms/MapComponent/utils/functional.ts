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
 * mapbox（その場の一回測位）と browser（継続監視）は新しいほうを、どちらも無ければ saved を返す。
 * 一回測位を常に優先すると、一度呼んだだけで継続監視の更新が反映されなくなる。
 * 精度が1km以内のもののみ有効。
 */
export const selectBestPosition = (
   mapboxPos: LocationData | null | undefined,
   browserPos: LocationData | null | undefined,
   savedPos: LocationData | null | undefined,
): LocationData | null => {
   const usable = (pos: LocationData | null | undefined): pos is LocationData =>
      pos != null && pos.accuracy < 1000

   const live = [mapboxPos, browserPos].filter(usable)
   const latest = live.reduce<LocationData | null>(
      (best, pos) => (best && best.timestamp >= pos.timestamp ? best : pos),
      null,
   )
   if (latest) return latest

   return usable(savedPos) ? savedPos : null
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
