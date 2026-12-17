import { describe, expect, it } from "vitest"
import {
   type LocationData,
   selectBestPosition,
   toLocationData,
} from "./functional"

const at = (timestamp: number, accuracy = 10): LocationData => ({
   latitude: 35.68,
   longitude: 139.76,
   accuracy,
   timestamp,
})

describe("selectBestPosition", () => {
   it("一回測位より新しい継続監視の位置を選ぶ", () => {
      const browser = at(2000)
      expect(selectBestPosition(at(1000), browser, at(0))).toBe(browser)
   })

   it("継続監視より新しい一回測位の位置を選ぶ", () => {
      const mapbox = at(3000)
      expect(selectBestPosition(mapbox, at(2000), null)).toBe(mapbox)
   })

   it("測位が無ければ保存済みの位置を使う", () => {
      const saved = at(0)
      expect(selectBestPosition(null, undefined, saved)).toBe(saved)
   })

   it("精度が1km以上でも測位した位置を使う", () => {
      const coarse = at(5000, 1500)
      expect(selectBestPosition(coarse, null, at(0))).toBe(coarse)
   })
})

describe("toLocationData", () => {
   const coords = { latitude: 35.68, longitude: 139.76, accuracy: 73 }

   it("2001 年基準の timestamp を 1970 年基準に直す", () => {
      // macOS の Safari が実際に返した値
      const geo = { coords, timestamp: 819_161_904_381 } as GeolocationPosition
      expect(toLocationData(geo).timestamp).toBe(1_797_469_104_381)
   })

   it("1970 年基準の timestamp はそのまま使う", () => {
      const geo = {
         coords,
         timestamp: 1_797_473_036_375,
      } as GeolocationPosition
      expect(toLocationData(geo).timestamp).toBe(1_797_473_036_375)
   })
})
