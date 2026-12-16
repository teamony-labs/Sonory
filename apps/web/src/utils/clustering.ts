/**
 * ピンクラスタリング・重なり散らしユーティリティ
 *
 * @description 広域では近接ピンをクラスタ化し、ある程度ズームインしたら
 * 重なるピン同士を同地点ごとの固定配置と衝突解消で重ならないように散らす（元座標は変更しない）
 */

import type mapboxgl from "mapbox-gl"
import { calculateDistanceMeters } from "@/domain/geo"
import type { SoundPin } from "@/store/useSoundPinStore"

/** クラスタリング設定 */
export type ClusteringConfig = {
   /** 広域クラスタリング距離（ピクセル単位） */
   clusterRadius: number
   /** 最小クラスタサイズ */
   minClusterSize: number
   /** これ以上のズームではクラスタ化せず個別ピンを展開する */
   maxZoom: number
   /** 広域クラスタタップ時の最大ズームレベル */
   expandMaxZoom: number
   /** 個別ピン展開時に互いに重ならないよう保つ最小間隔（ピクセル単位） */
   scatterMinDistance: number
}

/** クラスタ情報 */
export type PinCluster = {
   /** クラスタID */
   id: string
   /** 中心座標（単一ピンの場合は元の座標をそのまま保持） */
   center: {
      latitude: number
      longitude: number
   }
   /** 画面上の表示オフセット（ピクセル単位・重なり回避時のみ非ゼロ） */
   offset: {
      x: number
      y: number
   }
   /** クラスタに含まれるピンの配列 */
   pins: SoundPin[]
   /** ピン数 */
   count: number
   /** 単一ピンかどうか */
   isSingle: boolean
   /** 広域クラスタが拡大で地理的に分離可能かどうか */
   canSeparateByZoom: boolean
}

/** デフォルトクラスタリング設定 */
export const DEFAULT_CLUSTERING_CONFIG: ClusteringConfig = {
   clusterRadius: 54,
   minClusterSize: 2,
   maxZoom: 18,
   expandMaxZoom: 18.5,
   scatterMinDistance: 56,
}

const EARTH_CIRCUMFERENCE_METERS = 40_075_016.686
const MAPBOX_TILE_SIZE = 512

/**
 * 地図座標をピクセル座標に変換
 * @param map - Mapboxマップインスタンス
 * @param lat - 緯度
 * @param lng - 経度
 * @returns ピクセル座標
 */
export function latLngToPixel(
   map: mapboxgl.Map,
   lat: number,
   lng: number,
): { x: number; y: number } {
   const point = map.project([lng, lat])
   return { x: point.x, y: point.y }
}

/**
 * ピクセル座標間の距離を計算
 * @param p1 - ピクセル座標1
 * @param p2 - ピクセル座標2
 * @returns ピクセル距離
 */
export function calculatePixelDistance(
   p1: { x: number; y: number },
   p2: { x: number; y: number },
): number {
   const dx = p1.x - p2.x
   const dy = p1.y - p2.y
   return Math.sqrt(dx * dx + dy * dy)
}

function hash32(input: string): number {
   let h = 2_166_136_261
   for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i)
      h = Math.imul(h, 16_777_619) >>> 0
   }
   return h >>> 0
}

function seededUnit(seed: string, salt: number): number {
   return (hash32(`${seed}:${salt}`) % 100_000) / 100_000
}

function latLngToWorldPixel(
   lat: number,
   lng: number,
   zoom: number,
): { x: number; y: number } {
   const scale = MAPBOX_TILE_SIZE * 2 ** zoom
   const x = ((lng + 180) / 360) * scale
   const sinLat = Math.max(
      -0.9999,
      Math.min(0.9999, Math.sin((lat * Math.PI) / 180)),
   )
   const y =
      (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale
   return { x, y }
}

function createSinglePinCluster(
   pin: SoundPin,
   offset: { x: number; y: number } = { x: 0, y: 0 },
): PinCluster {
   return {
      id: pin.id,
      center: {
         latitude: pin.latitude,
         longitude: pin.longitude,
      },
      offset,
      pins: [pin],
      count: 1,
      isSingle: true,
      canSeparateByZoom: false,
   }
}

function findNearbyPins(
   pinPixel: { x: number; y: number },
   pins: SoundPin[],
   pinPixels: Map<string, { x: number; y: number }>,
   processed: Set<string>,
   radius: number,
): SoundPin[] {
   const nearbyPins: SoundPin[] = []

   for (const otherPin of pins) {
      if (processed.has(otherPin.id)) continue

      const otherPixel = pinPixels.get(otherPin.id)
      if (!otherPixel) continue

      const pixelDistance = calculatePixelDistance(pinPixel, otherPixel)
      if (pixelDistance <= radius) {
         nearbyPins.push(otherPin)
         processed.add(otherPin.id)
      }
   }

   return nearbyPins
}

function calculateClusterCenter(pins: SoundPin[]): {
   latitude: number
   longitude: number
} {
   const totalLat = pins.reduce((sum, p) => sum + p.latitude, 0)
   const totalLng = pins.reduce((sum, p) => sum + p.longitude, 0)
   return {
      latitude: totalLat / pins.length,
      longitude: totalLng / pins.length,
   }
}

function getClusterAnchorId(pins: SoundPin[]): string {
   let anchorId = pins[0]?.id ?? ""
   for (const pin of pins) {
      if (pin.id < anchorId) {
         anchorId = pin.id
      }
   }
   return anchorId
}

function metersPerPixelAtZoom(latitude: number, zoom: number): number {
   const cosLat = Math.max(Math.cos((latitude * Math.PI) / 180), 0.01)
   return (EARTH_CIRCUMFERENCE_METERS * cosLat) / (MAPBOX_TILE_SIZE * 2 ** zoom)
}

function canSeparateAtExpandZoom(
   pins: SoundPin[],
   centerLatitude: number,
   expandMaxZoom: number,
   minSeparationPx: number,
): boolean {
   const firstPin = pins[0]
   if (!firstPin) return false

   let minLat = firstPin.latitude
   let maxLat = firstPin.latitude
   let minLng = firstPin.longitude
   let maxLng = firstPin.longitude

   for (const pin of pins) {
      if (pin.latitude < minLat) minLat = pin.latitude
      if (pin.latitude > maxLat) maxLat = pin.latitude
      if (pin.longitude < minLng) minLng = pin.longitude
      if (pin.longitude > maxLng) maxLng = pin.longitude
   }

   const diagonalMeters = calculateDistanceMeters(
      minLat,
      minLng,
      maxLat,
      maxLng,
   )
   const projectedSpanPx =
      diagonalMeters / metersPerPixelAtZoom(centerLatitude, expandMaxZoom)

   return projectedSpanPx > minSeparationPx
}

// 1周に収まらない場合は同心円に分け、同地点の録音が増えても広がりすぎないようにする。
function createSlots(members: SoundPin[], spacing: number) {
   const slots: { id: string; x: number; y: number }[] = []
   const angle = seededUnit(members[0].id, 0) * 2 * Math.PI
   let radius = 0
   if (members.length === 1 || members.length > 6) {
      slots.push({ id: members[0].id, x: 0, y: 0 })
   }
   for (let ring = 1; slots.length < members.length; ring++) {
      const count = Math.min(6 * ring, members.length - slots.length)
      radius =
         members.length <= 6
            ? spacing / (2 * Math.sin(Math.PI / count))
            : spacing * ring
      for (let rank = 0; rank < count; rank++) {
         const direction = angle + (2 * Math.PI * rank) / count
         slots.push({
            id: members[slots.length].id,
            x: Math.cos(direction) * radius,
            y: Math.sin(direction) * radius,
         })
      }
   }
   return { slots, radius }
}

/**
 * 重なるピン同士をピンID由来の固定配置と反発計算で互いに重ならないよう散らす
 *
 * 他のピンと重ならない単独ピンは `{ x: 0, y: 0 }` のまま返す。
 */
export function resolveScatteredOffsets(
   pins: readonly SoundPin[],
   map: mapboxgl.Map,
   minSeparationPx: number = DEFAULT_CLUSTERING_CONFIG.scatterMinDistance,
): Map<string, { x: number; y: number }> {
   const offsets = new Map<string, { x: number; y: number }>()
   if (pins.length === 0) return offsets

   const ordered = [...pins].sort((a, b) => a.id.localeCompare(b.id))
   // 同地点ごとに並びを固定し、周囲とは円の中心同士を離す。
   const byLocation = new Map<string, SoundPin[]>()
   for (const pin of ordered) {
      const key = `${pin.latitude}:${pin.longitude}`
      const group = byLocation.get(key) ?? []
      group.push(pin)
      byLocation.set(key, group)
   }
   const groups = Array.from(byLocation.values(), (members) => {
      const [anchor] = members
      const base = latLngToPixel(map, anchor.latitude, anchor.longitude)
      const slots = createSlots(members, minSeparationPx)
      return { base, ...base, id: anchor.id, ...slots }
   })

   // 別地点のピンが円の中を通り抜けて反対側へ飛ばないようにする
   const totalIterations = 96
   const pullEndIteration = 25

   for (let iter = 0; iter < totalIterations; iter++) {
      let moved = false

      for (const [i, posA] of groups.entries()) {
         for (let j = i + 1; j < groups.length; j++) {
            const posB = groups[j]
            const separation = minSeparationPx + posA.radius + posB.radius
            const dx = posB.base.x - posA.base.x
            const dy = posB.base.y - posA.base.y
            const dist = Math.sqrt(dx * dx + dy * dy)
            let ux: number
            let uy: number
            if (dist === 0) {
               const angle =
                  seededUnit(`${posA.id}|${posB.id}`, 3) * 2 * Math.PI
               ux = Math.cos(angle)
               uy = Math.sin(angle)
            } else {
               ux = dx / dist
               uy = dy / dist
            }

            // 元の2地点を結ぶ軸に沿った間隔を保ち、近隣の反発で並びが反転するのを防ぐ。
            const gap = (posB.x - posA.x) * ux + (posB.y - posA.y) * uy
            if (gap < separation - 0.1) {
               moved = true
               const push =
                  (separation - gap) * (iter < pullEndIteration ? 0.5 : 0.75)
               posA.x -= ux * push
               posA.y -= uy * push
               posB.x += ux * push
               posB.y += uy * push
            }
         }
      }

      if (!moved) break
      if (iter < pullEndIteration) {
         for (const pos of groups) {
            pos.x += (pos.base.x - pos.x) * 0.08
            pos.y += (pos.base.y - pos.y) * 0.08
         }
      }
   }

   for (const group of groups) {
      for (const slot of group.slots) {
         offsets.set(slot.id, {
            x: Math.round(group.x - group.base.x + slot.x) || 0,
            y: Math.round(group.y - group.base.y + slot.y) || 0,
         })
      }
   }

   return offsets
}

/**
 * ピンをクラスタリングする（高ズーム時は重ならないよう散らした単一ピン一覧を返す）
 * @param pins - ピンの配列
 * @param map - Mapboxマップインスタンス
 * @param config - クラスタリング設定
 * @returns クラスタの配列
 */
export function clusterPins(
   pins: SoundPin[],
   map: mapboxgl.Map,
   config: ClusteringConfig = DEFAULT_CLUSTERING_CONFIG,
): PinCluster[] {
   if (pins.length === 0) {
      return []
   }

   const currentZoom = map.getZoom()
   // 画面移動や再取得でピン配列の順番が変わっても同じ配置になるようID順で走査する
   const orderedPins = [...pins].sort((a, b) => a.id.localeCompare(b.id))

   if (currentZoom >= config.maxZoom) {
      const offsets = resolveScatteredOffsets(
         orderedPins,
         map,
         config.scatterMinDistance,
      )
      return orderedPins.map((pin) =>
         createSinglePinCluster(pin, offsets.get(pin.id) ?? { x: 0, y: 0 }),
      )
   }

   const clusters: PinCluster[] = []
   const processed = new Set<string>()

   // pitch やパン位置による投影歪みでクラスタが揺れないよう、ズーム基準のワールドピクセル座標を使う
   const pinPixels = new Map<string, { x: number; y: number }>()
   for (const pin of orderedPins) {
      pinPixels.set(
         pin.id,
         latLngToWorldPixel(pin.latitude, pin.longitude, currentZoom),
      )
   }

   for (const pin of orderedPins) {
      if (processed.has(pin.id)) continue

      const pinPixel = pinPixels.get(pin.id)
      if (!pinPixel) continue

      processed.add(pin.id)

      const nearbyPins = findNearbyPins(
         pinPixel,
         orderedPins,
         pinPixels,
         processed,
         config.clusterRadius,
      )
      const groupedPins = [pin, ...nearbyPins]

      if (groupedPins.length < config.minClusterSize) {
         clusters.push(createSinglePinCluster(pin))
         continue
      }

      const center = calculateClusterCenter(groupedPins)
      const canSeparateByZoom = canSeparateAtExpandZoom(
         groupedPins,
         center.latitude,
         config.expandMaxZoom,
         config.scatterMinDistance,
      )

      clusters.push({
         id: `cluster-${getClusterAnchorId(groupedPins)}`,
         center,
         offset: { x: 0, y: 0 },
         pins: groupedPins,
         count: groupedPins.length,
         isSingle: false,
         canSeparateByZoom,
      })
   }

   return clusters
}
