import { describe, expect, it } from "vitest"
import { getBroadcastGeoCellNames, getGeoCellName } from "./geo-cell"

describe("geo-cell", () => {
   it("セル中央付近の座標では単一セルのみ返す", () => {
      expect(getGeoCellName(35.5, 139.5)).toBe("cell:35:139")
      expect(getBroadcastGeoCellNames(35.5, 139.5)).toEqual(["cell:35:139"])
   })

   it("経度境界付近（東経 140 度付近）では隣接セルも含めて返す", () => {
      const cells = getBroadcastGeoCellNames(35.6, 139.98)
      expect(cells).toHaveLength(2)
      expect(cells).toContain("cell:35:139")
      expect(cells).toContain("cell:35:140")
   })

   it("緯度・経度の四隅付近では 4 セルすべてを返す", () => {
      const cells = getBroadcastGeoCellNames(35.99, 139.99)
      expect(cells).toHaveLength(4)
      expect(cells).toEqual(
         expect.arrayContaining([
            "cell:35:139",
            "cell:35:140",
            "cell:36:139",
            "cell:36:140",
         ]),
      )
   })

   it("日付変更線付近では経度が折り返される", () => {
      const cells = getBroadcastGeoCellNames(35.5, 179.98)
      expect(cells).toHaveLength(2)
      expect(cells).toContain("cell:35:179")
      expect(cells).toContain("cell:35:-180")
   })
})
