import { renderHook } from "@testing-library/react"
import type mapboxgl from "mapbox-gl"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { LocationData } from "../mapbox.types"
import { useFollowUser } from "./useFollowUser"

type Listener = (event: object) => void

function createFakeMap() {
   const listeners = new Map<string, Listener>()
   const fake = {
      flyTo: vi.fn<(options: object) => void>(),
      easeTo: vi.fn<(options: object) => void>(),
      isZooming: vi.fn<() => boolean>(() => false),
      isRotating: vi.fn<() => boolean>(() => false),
      on: (type: string, listener: Listener) => listeners.set(type, listener),
      off: (type: string) => listeners.delete(type),
      drag: () => listeners.get("dragstart")?.({ originalEvent: {} }),
   }
   return { fake, map: fake as unknown as mapboxgl.Map }
}

const at = (longitude: number): LocationData => ({
   latitude: 35.68,
   longitude,
   accuracy: 10,
   timestamp: Date.now(),
})

function renderFollow(map: mapboxgl.Map) {
   return renderHook(
      ({ position }: { position: LocationData | null }) =>
         useFollowUser({ map, position, mapStyleLoaded: true }),
      { initialProps: { position: at(139.7) } },
   )
}

afterEach(() => {
   vi.useRealTimers()
})

describe("useFollowUser", () => {
   it("最初の測位で現在地に寄り、以降は中心だけを動かす", () => {
      vi.useFakeTimers()
      const { fake, map } = createFakeMap()
      const { rerender } = renderFollow(map)
      expect(fake.flyTo).toHaveBeenCalledTimes(1)

      vi.advanceTimersByTime(3000)
      rerender({ position: at(139.701) })

      expect(fake.easeTo).toHaveBeenCalledTimes(1)
      expect(fake.easeTo.mock.calls[0]?.[0]).toEqual({
         center: [139.701, 35.68],
         duration: 1000,
         easing: expect.any(Function),
      })
   })

   it("寄っている途中の測位は行き先を差し替える", () => {
      vi.useFakeTimers()
      const { fake, map } = createFakeMap()
      const { rerender } = renderFollow(map)

      vi.advanceTimersByTime(500)
      rerender({ position: at(139.701) })

      expect(fake.easeTo).not.toHaveBeenCalled()
      expect(fake.flyTo).toHaveBeenLastCalledWith(
         expect.objectContaining({ center: [139.701, 35.68], duration: 2000 }),
      )
   })

   it("ドラッグしたら追従をやめ、followUser で再開する", () => {
      vi.useFakeTimers()
      const { fake, map } = createFakeMap()
      const { result, rerender } = renderFollow(map)
      vi.advanceTimersByTime(3000)

      fake.drag()
      rerender({ position: at(139.701) })
      expect(fake.easeTo).not.toHaveBeenCalled()

      expect(result.current.followUser()).toBe(true)
      expect(fake.flyTo).toHaveBeenLastCalledWith(
         expect.objectContaining({ center: [139.701, 35.68] }),
      )

      vi.advanceTimersByTime(2000)
      rerender({ position: at(139.702) })
      expect(fake.easeTo).toHaveBeenCalledTimes(1)
   })

   it("ズーム操作中は中心を動かさない", () => {
      vi.useFakeTimers()
      const { fake, map } = createFakeMap()
      const { rerender } = renderFollow(map)
      vi.advanceTimersByTime(3000)

      fake.isZooming.mockReturnValue(true)
      rerender({ position: at(139.701) })
      expect(fake.easeTo).not.toHaveBeenCalled()
   })
})
