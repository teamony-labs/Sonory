import { describe, expect, it } from "vitest"
import { type LocationData, selectBestPosition } from "./functional"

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

   it("精度が1km以上の位置は使わない", () => {
      const saved = at(0)
      expect(selectBestPosition(at(5000, 1500), null, saved)).toBe(saved)
   })
})
