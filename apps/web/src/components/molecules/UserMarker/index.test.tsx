import { render } from "@testing-library/react"
import type mapboxgl from "mapbox-gl"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { LocationData } from "@/components/organisms/MapComponent/mapbox.types"
import { UserMarker } from "."

type Drawn = { geometry?: { coordinates: number[] } }

function createFakeMap() {
   const source = { type: "geojson", setData: vi.fn<(data: Drawn) => void>() }
   let added = false
   const fake = {
      getSource: () => (added ? source : undefined),
      addSource: () => {
         added = true
      },
      getLayer: () => undefined,
      addLayer: vi.fn<() => void>(),
      removeLayer: vi.fn<() => void>(),
      removeSource: vi.fn<() => void>(),
      setPaintProperty: vi.fn<() => void>(),
   }
   const drawn = (): unknown =>
      source.setData.mock.lastCall?.[0]?.geometry?.coordinates
   return { map: fake as unknown as mapboxgl.Map, drawn }
}

const at = (longitude: number, timestamp = 0): LocationData => ({
   latitude: 35,
   longitude,
   accuracy: 10,
   timestamp,
})

function stubReducedMotion(reduce: boolean): void {
   vi.stubGlobal("matchMedia", () => ({ matches: reduce }))
}

afterEach(() => {
   vi.useRealTimers()
   vi.unstubAllGlobals()
})

describe("UserMarker", () => {
   it("新しい測位へ等速で動き、途中で次が届いたらその地点から動き直す", () => {
      vi.useFakeTimers({ toFake: ["requestAnimationFrame", "performance"] })
      stubReducedMotion(false)
      const { map, drawn } = createFakeMap()
      const props = { map, mapStyleLoaded: true }

      const { rerender } = render(<UserMarker {...props} position={at(139)} />)
      expect(drawn()).toEqual([139, 35])

      rerender(<UserMarker {...props} position={at(139.001)} />)
      vi.advanceTimersByTime(500)
      const [midway] = drawn() as [number, number]
      expect(midway).toBeGreaterThan(139.0004)
      expect(midway).toBeLessThan(139.0006)

      rerender(<UserMarker {...props} position={at(139.002)} />)
      vi.advanceTimersByTime(16)
      const [restarted] = drawn() as [number, number]
      expect(restarted).toBeGreaterThanOrEqual(midway)
      expect(restarted).toBeLessThan(139.0007)

      vi.advanceTimersByTime(1000)
      expect(drawn()).toEqual([139.002, 35])
   })

   it.each([1, -1])(
      "3秒間隔の測位で経度180度を短い方向へ越える (%i)",
      (direction) => {
         vi.useFakeTimers({ toFake: ["requestAnimationFrame", "performance"] })
         stubReducedMotion(false)
         const { map, drawn } = createFakeMap()
         const props = { map, mapStyleLoaded: true }
         const from = direction * 179.999
         const to = -from
         const { rerender } = render(
            <UserMarker {...props} position={at(from)} />,
         )
         rerender(<UserMarker {...props} position={at(to, 3000)} />)
         vi.advanceTimersByTime(1500)
         const [midway] = drawn() as [number, number]
         expect(Math.abs(midway)).toBeCloseTo(180, 4)
         vi.advanceTimersByTime(1520)
         expect(drawn()).toEqual([to, 35])
      },
   )

   it("動きを減らす設定ではすぐに置く", () => {
      stubReducedMotion(true)
      const { map, drawn } = createFakeMap()
      const props = { map, mapStyleLoaded: true }

      const { rerender } = render(<UserMarker {...props} position={at(139)} />)
      rerender(<UserMarker {...props} position={at(139.001)} />)
      expect(drawn()).toEqual([139.001, 35])
   })
})
