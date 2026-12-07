/**
 * 現在地を描くレイヤーの定義
 */

import type { CircleLayerSpecification } from "mapbox-gl"

export const USER_LOCATION_SOURCE_ID = "user-location"
export const USER_LOCATION_ACCURACY_LAYER_ID = "user-location-accuracy"

/**
 * 現在地が新しい測位へ移るのにかける時間（ミリ秒）
 *
 * 測位はおよそ1秒ごとに届くため、同じ長さを等速で動かすと歩いている間は途切れずに進む。
 * 追従中のカメラも同じ時間で動かし、ドットが画面の中心からずれないようにする
 */
export const POSITION_TRANSITION_MS = 1000

/** これより遠くへ飛んだ測位はアニメーションさせずに置く（メートル） */
export const POSITION_JUMP_METERS = 500

const LOCATION_COLOR = "#3b82f6"
const RING_COLOR = "#ffffff"
const SHADOW_COLOR = "#0f172a"

/**
 * 精度円・影・ドットの3枚。描画順は配列の順。
 *
 * `circle-pitch-alignment: "map"` で地面に伏せて描くため、地図を傾けると楕円になる。
 * ドットと影は `circle-pitch-scale: "viewport"` を併用し、遠近で大きさが変わらないようにする。
 *
 * Standard Style はカスタムレイヤーにも照明を当てる。`circle-emissive-strength` の既定は 0 で、
 * 夜の lightPreset では色が沈んで黒く見える。現在地は時刻によらず同じ色で読めるべきなので
 * 自ら光らせる。影だけは環境光に従わせる。
 */
export const USER_LOCATION_LAYERS: CircleLayerSpecification[] = [
   {
      id: USER_LOCATION_ACCURACY_LAYER_ID,
      type: "circle",
      source: USER_LOCATION_SOURCE_ID,
      slot: "top",
      paint: {
         "circle-pitch-alignment": "map",
         "circle-emissive-strength": 1,
         "circle-color": LOCATION_COLOR,
         "circle-opacity": 0.15,
         "circle-stroke-color": LOCATION_COLOR,
         "circle-stroke-opacity": 0.5,
         "circle-stroke-width": 2,
         // 実際の半径は測位精度から算出して差し替える
         "circle-radius": 0,
      },
   },
   {
      id: "user-location-shadow",
      type: "circle",
      source: USER_LOCATION_SOURCE_ID,
      slot: "top",
      paint: {
         "circle-pitch-alignment": "map",
         "circle-pitch-scale": "viewport",
         "circle-color": SHADOW_COLOR,
         "circle-opacity": 0.25,
         "circle-blur": 0.6,
         "circle-radius": 14,
         "circle-translate": [0, 2],
         "circle-translate-anchor": "viewport",
      },
   },
   {
      id: "user-location-dot",
      type: "circle",
      source: USER_LOCATION_SOURCE_ID,
      slot: "top",
      paint: {
         "circle-pitch-alignment": "map",
         "circle-pitch-scale": "viewport",
         "circle-emissive-strength": 1,
         "circle-color": LOCATION_COLOR,
         "circle-radius": 11,
         "circle-stroke-color": RING_COLOR,
         "circle-stroke-width": 6,
      },
   },
]
