import type mapboxgl from "mapbox-gl"
import { describe, expect, it } from "vitest"
import type { SoundPin } from "@/store/useSoundPinStore"
import {
   calculatePixelDistance,
   clusterPins,
   DEFAULT_CLUSTERING_CONFIG,
   resolveScatteredOffsets,
} from "./clustering"

function createDummyPin(
   overrides: Partial<SoundPin> & { id: string },
): SoundPin {
   return {
      latitude: 35.0,
      longitude: 139.0,
      audioData: {
         blob: new Blob(),
         recordedAt: new Date("2026-01-01T10:00:00.000Z"),
         id: `audio-${overrides.id}`,
         duration: 10,
      },
      classificationResults: [{ label: "鳥の鳴き声", confidence: 0.9 }],
      recordedAt: new Date("2026-01-01T10:00:00.000Z"),
      primaryLabel: "鳥の鳴き声",
      primaryConfidence: 0.9,
      isPersisted: true,
      isOwner: false,
      environment: "鳥の鳴き声",
      ...overrides,
   }
}

function createFakeMap(zoom: number, scale = 400000): mapboxgl.Map {
   return {
      getZoom: () => zoom,
      project: ([lng, lat]: [number, number]) => ({
         x: lng * scale,
         y: -lat * scale,
      }),
   } as unknown as mapboxgl.Map
}

describe("clusterPins", () => {
   it("ピンが空なら空配列を返す", () => {
      const clusters = clusterPins([], createFakeMap(18))
      expect(clusters).toEqual([])
   })

   it("広域ズーム（18未満）では2件からクラスタ化する", () => {
      const pinA = createDummyPin({
         id: "pin-a",
         latitude: 35.0,
         longitude: 139.0,
      })
      const pinB = createDummyPin({
         id: "pin-b",
         latitude: 35.0,
         longitude: 139.0,
      })

      const clusters = clusterPins([pinA, pinB], createFakeMap(17.5))

      expect(clusters).toHaveLength(1)
      expect(clusters[0]).toMatchObject({
         id: "cluster-pin-a",
         count: 2,
         isSingle: false,
         canSeparateByZoom: false,
         offset: { x: 0, y: 0 },
      })
   })

   it("広域ズームで離れた2件は拡大分離可能（canSeparateByZoom: true）になる", () => {
      const pinA = createDummyPin({
         id: "pin-a",
         latitude: 35.0,
         longitude: 139.0,
      })
      const pinB = createDummyPin({
         id: "pin-b",
         latitude: 35.001,
         longitude: 139.0,
      })

      const clusters = clusterPins([pinA, pinB], createFakeMap(13))

      expect(clusters).toHaveLength(1)
      expect(clusters[0]?.count).toBe(2)
      expect(clusters[0]?.canSeparateByZoom).toBe(true)
   })

   it("ズーム18以上では同座標ピンを元座標不変のまま重ならないオフセットで個別展開する", () => {
      const pins = Array.from({ length: 5 }, (_, index) =>
         createDummyPin({
            id: `pin-${index + 1}`,
            latitude: 35.0,
            longitude: 139.0,
         }),
      )

      const clusters = clusterPins(pins, createFakeMap(18))

      expect(clusters).toHaveLength(5)
      expect(clusters.every((c) => c.isSingle)).toBe(true)
      expect(
         clusters.every(
            (c) => c.center.latitude === 35.0 && c.center.longitude === 139.0,
         ),
      ).toBe(true)

      for (let i = 0; i < clusters.length; i++) {
         for (let j = i + 1; j < clusters.length; j++) {
            const a = clusters[i]
            const b = clusters[j]
            if (!a || !b) continue
            const dist = calculatePixelDistance(a.offset, b.offset)
            expect(dist).toBeGreaterThanOrEqual(
               DEFAULT_CLUSTERING_CONFIG.scatterMinDistance - 2,
            )
         }
      }
   })

   it("ズーム18以上で十分に離れた単独ピンはオフセット [0, 0] の正確な実座標に置かれる", () => {
      const pinA = createDummyPin({
         id: "pin-a",
         latitude: 35.0,
         longitude: 139.0,
      })
      const pinB = createDummyPin({
         id: "pin-b",
         latitude: 35.002,
         longitude: 139.0,
      })

      const clusters = clusterPins([pinA, pinB], createFakeMap(18))

      expect(clusters).toHaveLength(2)
      expect(clusters[0]?.offset).toEqual({ x: 0, y: 0 })
      expect(clusters[1]?.offset).toEqual({ x: 0, y: 0 })
   })

   it("寄って隣のピンが離れても同じ地点の2本は並び直さない", () => {
      const pins = [
         createDummyPin({ id: "a", longitude: 139.0001 }),
         createDummyPin({ id: "b" }),
         createDummyPin({ id: "c" }),
      ]
      const layouts = [18, 18.5, 19, 19.5, 20, 19, 18].map((zoom) => {
         const map = createFakeMap(zoom, 400000 * 2 ** (zoom - 18))
         const [neighbor, left, right] = clusterPins(pins, map)
         if (!neighbor || !left || !right)
            throw new Error("ピンが不足しています")
         const positions = [neighbor, left, right].map(({ center, offset }) => {
            const point = map.project([center.longitude, center.latitude])
            return { x: point.x + offset.x, y: point.y + offset.y }
         })
         for (const [i, point] of positions.entries()) {
            for (const other of positions.slice(i + 1)) {
               expect(
                  calculatePixelDistance(point, other),
               ).toBeGreaterThanOrEqual(54)
            }
         }
         return {
            x: right.offset.x - left.offset.x,
            y: right.offset.y - left.offset.y,
         }
      })

      const [initial] = layouts
      if (!initial) throw new Error("配置がありません")
      for (const layout of layouts) {
         expect(calculatePixelDistance(layout, initial)).toBeLessThan(2)
      }
   })

   it("近接している別地点の2本も周囲のピンに押されて反転しない", () => {
      const pins = [
         createDummyPin({ id: "c", longitude: 139, latitude: 35 }),
         createDummyPin({
            id: "a",
            longitude: 139.0000025,
            latitude: 34.9999975,
         }),
         createDummyPin({
            id: "b",
            longitude: 139.00009575,
            latitude: 34.99991965,
         }),
      ]
      for (const zoom of [18, 18.5, 19, 19.5, 20, 18.5, 18]) {
         const map = createFakeMap(zoom, 400000 * 2 ** (zoom - 18))
         const [a, , c] = clusterPins(pins, map)
         if (!a || !c) throw new Error("ピンが不足しています")
         const dx = a.offset.x - c.offset.x
         const dy = a.offset.y - c.offset.y
         expect(dx + dy).toBeGreaterThan(0)
      }
   })

   it("一直線に密集した別地点でも並び順とタップ間隔を保つ", () => {
      const pins = Array.from({ length: 12 }, (_, index) =>
         createDummyPin({ id: String(index), longitude: 139 + index / 400000 }),
      )
      const map = createFakeMap(18)
      const offsets = resolveScatteredOffsets(pins, map)
      let previousX = -Infinity
      for (const pin of pins) {
         const point = map.project([pin.longitude, pin.latitude])
         const x = point.x + (offsets.get(pin.id)?.x ?? 0)
         expect(x - previousX).toBeGreaterThanOrEqual(54)
         previousX = x
      }
   })

   it("地図の傾きで画面上だけ近くなったピンを離す", () => {
      const pins = [
         createDummyPin({ id: "a" }),
         createDummyPin({ id: "b", latitude: 35.0002 }),
      ]
      const map = createFakeMap(18, 100000)
      const [a, b] = clusterPins(pins, map)
      if (!a || !b) throw new Error("ピンが不足しています")
      expect(
         calculatePixelDistance(a.offset, {
            x: b.offset.x,
            y: b.offset.y - 20,
         }),
      ).toBeGreaterThanOrEqual(54)
   })

   it("入力ピン順や画面投影が変わっても同じズームなら決定論的に同一配置を返す", () => {
      const pins = [
         createDummyPin({ id: "pin-a", latitude: 35.0, longitude: 139.0 }),
         createDummyPin({ id: "pin-b", latitude: 35.0, longitude: 139.0 }),
         createDummyPin({ id: "pin-c", latitude: 35.0, longitude: 139.0 }),
      ]

      const mapA = createFakeMap(18)
      const mapB = {
         getZoom: () => 18,
         project: () => ({ x: 9999, y: -9999 }),
      } as unknown as mapboxgl.Map

      const clusters1 = clusterPins(pins, mapA)
      const clusters2 = clusterPins([...pins].reverse(), mapB)

      expect(clusters2.map((c) => ({ id: c.id, offset: c.offset }))).toEqual(
         clusters1.map((c) => ({ id: c.id, offset: c.offset })),
      )
   })
})

describe("resolveScatteredOffsets", () => {
   it("2件・4件・8件の同座標ピンで全ペアが最小距離以上離れる", () => {
      const minSep = 56
      for (const count of [2, 4, 8]) {
         const pins = Array.from({ length: count }, (_, index) =>
            createDummyPin({ id: `scatter-pin-${index + 1}` }),
         )
         const offsets = resolveScatteredOffsets(
            pins,
            createFakeMap(18),
            minSep,
         )

         const points = pins.map((pin) => offsets.get(pin.id) ?? { x: 0, y: 0 })
         for (let i = 0; i < points.length; i++) {
            for (let j = i + 1; j < points.length; j++) {
               const a = points[i]
               const b = points[j]
               if (!a || !b) continue
               expect(calculatePixelDistance(a, b)).toBeGreaterThanOrEqual(
                  minSep - 2,
               )
            }
         }
      }
   })
})
