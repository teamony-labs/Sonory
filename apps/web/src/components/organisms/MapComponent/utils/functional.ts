/**
 * 位置情報の選択・バリデーション用純粋関数群
 */

export type LocationData = {
   readonly latitude: number
   readonly longitude: number
   readonly accuracy: number
   readonly timestamp: number
}

/** 1970-01-01 から 2001-01-01 までのミリ秒 */
const APPLE_EPOCH_OFFSET_MS = 978_307_200_000

/**
 * 測位結果を LocationData にする
 *
 * macOS の Safari は `timestamp` を 2001 年基準で返す。そのままだと約31年前の測位として捨てられるため、
 * 2001 年より前を指す値は 1970 年基準に直す。
 */
export const toLocationData = (
   geo: Pick<GeolocationPosition, "coords" | "timestamp">,
): LocationData => ({
   latitude: geo.coords.latitude,
   longitude: geo.coords.longitude,
   accuracy: geo.coords.accuracy,
   timestamp:
      geo.timestamp < APPLE_EPOCH_OFFSET_MS
         ? geo.timestamp + APPLE_EPOCH_OFFSET_MS
         : geo.timestamp,
})

/**
 * 位置情報の優先順位付き選択
 *
 * mapbox（その場の一回測位）と browser（継続監視）は新しいほうを、どちらも無ければ saved を返す。
 * 一回測位を常に優先すると、一度呼んだだけで継続監視の更新が反映されなくなる。
 * 精度では捨てない。Wi-Fi しか無い Mac では誤差が1kmを超えることがあり、捨てると現在地が出なくなる。
 */
export const selectBestPosition = (
   mapboxPos: LocationData | null | undefined,
   browserPos: LocationData | null | undefined,
   savedPos: LocationData | null | undefined,
): LocationData | null => {
   const live = [mapboxPos, browserPos].filter(
      (pos): pos is LocationData => pos != null,
   )
   const latest = live.reduce<LocationData | null>(
      (best, pos) => (best && best.timestamp >= pos.timestamp ? best : pos),
      null,
   )
   if (latest) return latest

   return savedPos ?? null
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
