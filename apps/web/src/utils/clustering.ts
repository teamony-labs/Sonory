/**
 * ピンクラスタリング・重なり散らしユーティリティ
 *
 * @description 広域では近接ピンをクラスタ化し、ある程度ズームインしたら
 * 重なるピン同士を決定論的ランダム＋衝突解消で重ならないように散らす（元座標は変更しない）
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

/**
 * 重なるピン同士をピンID由来の決定論的ランダム配置と反発計算で互いに重ならないよう散らす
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
   const basePositions = ordered.map((pin) =>
      latLngToPixel(map, pin.latitude, pin.longitude),
   )

   // まずは重なり合う連結成分を見つける
   const visited = Array.from({ length: ordered.length }, () => false)
   const components: number[][] = []

   for (let i = 0; i < ordered.length; i++) {
      if (visited[i]) continue
      visited[i] = true
      const queue = [i]
      const component: number[] = []

      while (queue.length > 0) {
         const current = queue.shift()
         if (current === undefined) continue
         component.push(current)
         const currentPos = basePositions[current]
         if (!currentPos) continue

         for (let j = 0; j < ordered.length; j++) {
            if (visited[j]) continue
            const otherPos = basePositions[j]
            if (!otherPos) continue
            if (
               calculatePixelDistance(currentPos, otherPos) < minSeparationPx
            ) {
               visited[j] = true
               queue.push(j)
            }
         }
      }

      components.push(component)
   }

   if (components.length === ordered.length) {
      for (const pin of ordered) offsets.set(pin.id, { x: 0, y: 0 })
      return offsets
   }

   const positions = basePositions.map((pos) => ({ x: pos.x, y: pos.y }))

   // 重なりがある成分に対してのみ、IDシード由来のランダム初期ジッターを与える
   for (const component of components) {
      if (component.length < 2) continue

      const ranked = [...component].sort((a, b) => {
         const pinA = ordered[a]
         const pinB = ordered[b]
         if (!pinA || !pinB) return 0
         return hash32(pinA.id) - hash32(pinB.id)
      })
      const anchorPin = ordered[component[0] ?? 0]
      const baseAngle = seededUnit(anchorPin?.id ?? "", 0) * 2 * Math.PI
      const count = ranked.length
      const scaleFactor = count <= 5 ? 1 : Math.sqrt(count / 5)

      for (let rank = 0; rank < count; rank++) {
         const idx = ranked[rank]
         if (idx === undefined) continue
         const pin = ordered[idx]
         const pos = positions[idx]
         if (!pin || !pos) continue

         const jitterAngle = (seededUnit(pin.id, 1) - 0.5) * 0.75
         const angle = baseAngle + ((2 * Math.PI) / count) * rank + jitterAngle
         const radius =
            minSeparationPx *
            (0.32 + 0.28 * seededUnit(pin.id, 2)) *
            scaleFactor

         pos.x += Math.cos(angle) * radius
         pos.y += Math.sin(angle) * radius
      }
   }

   // 全ピン間で衝突解消を反復し、散らしたピンが隣接ピンにぶつかるのも防ぐ
   const totalIterations = 40
   const pullEndIteration = 25

   for (let iter = 0; iter < totalIterations; iter++) {
      let moved = false

      for (let i = 0; i < ordered.length; i++) {
         const posA = positions[i]
         const pinA = ordered[i]
         if (!posA || !pinA) continue

         for (let j = i + 1; j < ordered.length; j++) {
            const posB = positions[j]
            const pinB = ordered[j]
            if (!posB || !pinB) continue

            const dx = posB.x - posA.x
            const dy = posB.y - posA.y
            const dist = Math.hypot(dx, dy)

            if (dist < minSeparationPx) {
               moved = true
               let ux: number
               let uy: number
               if (dist < 0.001) {
                  const angle =
                     seededUnit(`${pinA.id}|${pinB.id}`, 3) * 2 * Math.PI
                  ux = Math.cos(angle)
                  uy = Math.sin(angle)
               } else {
                  ux = dx / dist
                  uy = dy / dist
               }

               const push = (minSeparationPx - dist) * 0.52
               posA.x -= ux * push
               posA.y -= uy * push
               posB.x += ux * push
               posB.y += uy * push
            }
         }
      }

      if (iter < pullEndIteration) {
         // 元の実座標から離れすぎないよう弱く引き戻す
         for (let i = 0; i < ordered.length; i++) {
            const pos = positions[i]
            const base = basePositions[i]
            if (!pos || !base) continue
            pos.x += (base.x - pos.x) * 0.08
            pos.y += (base.y - pos.y) * 0.08
         }
      } else if (!moved) {
         break
      }
   }

   for (let i = 0; i < ordered.length; i++) {
      const pin = ordered[i]
      const pos = positions[i]
      const base = basePositions[i]
      if (!pin || !pos || !base) continue

      const dx = Math.round(pos.x - base.x)
      const dy = Math.round(pos.y - base.y)
      offsets.set(pin.id, {
         x: dx === 0 ? 0 : dx,
         y: dy === 0 ? 0 : dy,
      })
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
