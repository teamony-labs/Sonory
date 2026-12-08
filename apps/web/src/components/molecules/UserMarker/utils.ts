/**
 * 現在地マーカーの計算ヘルパー
 */

/** ズーム0・赤道上での1ピクセルあたりのメートル数 */
const METERS_PER_PIXEL_AT_ZOOM_0 = 156543.03392

/**
 * 精度円として描く半径の下限・上限（メートル）
 *
 * 下限は音声ピン（56px）より外側に円が出る大きさにしてある。現在地のドットは
 * ピンより下に描かれる（DOM マーカーは必ず地図のレイヤーより上）ため、
 * 円が小さいとピンに完全に隠れて自分の位置が分からなくなる
 */
const MIN_ACCURACY_METERS = 15
const MAX_ACCURACY_METERS = 120

/** ズームに応じて半径が変わる `circle-radius` の式 */
export type AccuracyRadiusExpression = [
   "interpolate",
   ["exponential", 2],
   ["zoom"],
   number,
   number,
   number,
   number,
]

/**
 * 精度円の半径を `circle-radius` の式として組み立てる
 *
 * `circle-radius` はピクセル指定のため、そのままでは地面に固定されず
 * ズームしても大きさが変わらない。メートルからピクセルへの換算は
 * ズームが1上がるごとにちょうど2倍になるので、指数2の補間で全ズームを表現できる。
 *
 * @param latitude - 緯度（メルカトル図法の歪みの補正に使う）
 * @param accuracyMeters - 測位精度（メートル）
 */
export function createAccuracyRadiusExpression(
   latitude: number,
   accuracyMeters: number,
): AccuracyRadiusExpression {
   const meters = Math.min(
      Math.max(accuracyMeters, MIN_ACCURACY_METERS),
      MAX_ACCURACY_METERS,
   )
   const metersPerPixel =
      METERS_PER_PIXEL_AT_ZOOM_0 * Math.cos((latitude * Math.PI) / 180)
   const radiusAtZoom0 = meters / metersPerPixel

   return [
      "interpolate",
      ["exponential", 2],
      ["zoom"],
      0,
      radiusAtZoom0,
      22,
      radiusAtZoom0 * 2 ** 22,
   ]
}

/** `[経度, 緯度]` */
export type Coordinate = readonly [number, number]

/**
 * 2点間を線形補間する
 *
 * 経度180度をまたぐときも短い方向へ進む
 *
 * @param progress - 0 で `from`、1 で `to`
 */
export function interpolateCoordinate(
   from: Coordinate,
   to: Coordinate,
   progress: number,
): Coordinate {
   if (progress === 1) return to
   const delta = to[0] - from[0]
   let longitude = from[0] + (delta - 360 * Math.round(delta / 360)) * progress
   if (longitude > 180) longitude -= 360
   if (longitude < -180) longitude += 360
   return [longitude, from[1] + (to[1] - from[1]) * progress]
}
