import { renderHook } from "@testing-library/react"
import type mapboxgl from "mapbox-gl"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { LocationData } from "../mapbox.types"
import { useFollowUser } from "./useFollowUser"

type Listener = (event: object) => void

function createFakeMap() {
   const listeners = new Map<string, Listener>()
   const fake = {
      getCenter: () => ({ lat: 35.68, lng: 139.7 }),
      flyTo: vi.fn<(options: object) => void>(),
      easeTo: vi.fn<(options: object) => void>(),
      isMoving: () => true,
      isZooming: vi.fn<() => boolean>(() => false),
      isRotating: vi.fn<() => boolean>(() => false),
      on: (type: string, listener: Listener) => listeners.set(type, listener),
      off: (type: string) => listeners.delete(type),
      emit: (type: string, event: object = {}) => listeners.get(type)?.(event),
   }
   return { fake, map: fake as unknown as mapboxgl.Map }
}

const at = (longitude: number): LocationData => ({
   latitude: 35.68,
   longitude,
   accuracy: 10,
   timestamp: Date.now(),
})

function renderFollow(
   map: mapboxgl.Map,
   initialPosition: LocationData | null = at(139.7),
) {
   return renderHook(
      ({ position }: { position: LocationData | null }) =>
         useFollowUser({ map, position, mapStyleLoaded: true }),
      { initialProps: { position: initialPosition } },
   )
}

afterEach(() => {
   vi.useRealTimers()
})

describe("useFollowUser", () => {
   it("静止中の測位の揺れを無視し、中心から離れたら追従する", () => {
      const { fake, map } = createFakeMap()
      const { rerender } = renderFollow(map)
      fake.emit("moveend")
      rerender({ position: at(139.700005) })
      expect(fake.easeTo).not.toHaveBeenCalled()
      rerender({ position: at(139.700015) })
      expect(fake.easeTo).toHaveBeenCalledOnce()
   })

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
         duration: 3000,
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

   it("初回測位の前にドラッグしたら、現在地ボタンを押すまで閲覧中の場所を保つ", () => {
      vi.useFakeTimers()
      const { fake, map } = createFakeMap()
      const { result, rerender } = renderFollow(map, null)

      fake.emit("dragstart", { originalEvent: {} })
      fake.emit("moveend")
      rerender({ position: at(139.7) })
      vi.advanceTimersByTime(3000)
      rerender({ position: at(139.701) })
      expect(fake.flyTo).not.toHaveBeenCalled()
      expect(fake.easeTo).not.toHaveBeenCalled()

      expect(result.current.followUser()).toBe(true)
      expect(fake.flyTo).toHaveBeenCalledOnce()
      expect(fake.flyTo).toHaveBeenCalledWith(
         expect.objectContaining({ center: [139.701, 35.68] }),
      )
   })

   it("ドラッグしたら追従をやめ、followUser で再開する", () => {
      vi.useFakeTimers()
      const { fake, map } = createFakeMap()
      const { result, rerender } = renderFollow(map)
      vi.advanceTimersByTime(3000)

      fake.emit("dragstart", { originalEvent: {} })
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

   it("短い間隔で測位が続いても最初の終了時刻を延ばさない", () => {
      vi.useFakeTimers()
      const { fake, map } = createFakeMap()
      const { rerender } = renderFollow(map)
      for (let i = 1; i <= 4; i++) {
         vi.advanceTimersByTime(600)
         rerender({ position: at(139.7 + i * 0.001) })
         expect(fake.flyTo).toHaveBeenLastCalledWith(
            expect.objectContaining({ duration: 2500 - i * 600 }),
         )
      }
      vi.advanceTimersByTime(600)
      rerender({ position: at(139.705) })
      expect(fake.easeTo).toHaveBeenCalledOnce()
   })

   it("初回の飛行中にズームしたら、操作終了後に最新の測位だけを反映する", () => {
      vi.useFakeTimers()
      const { fake, map } = createFakeMap()
      const { rerender } = renderFollow(map)
      vi.advanceTimersByTime(500)
      fake.emit("zoomstart", { originalEvent: {} })
      rerender({ position: at(139.701) })
      rerender({ position: at(139.702) })
      expect(fake.flyTo).toHaveBeenCalledTimes(1)
      expect(fake.easeTo).not.toHaveBeenCalled()

      fake.emit("moveend")
      fake.emit("moveend")
      expect(fake.easeTo).toHaveBeenCalledOnce()
      expect(fake.easeTo).toHaveBeenCalledWith({
         center: [139.702, 35.68],
         duration: 1000,
         easing: expect.any(Function),
      })
   })

   it("保留中にドラッグしたら操作終了時も追従しない", () => {
      vi.useFakeTimers()
      const { fake, map } = createFakeMap()
      const { rerender } = renderFollow(map)
      vi.advanceTimersByTime(3000)
      fake.isZooming.mockReturnValue(true)
      rerender({ position: at(139.701) })
      fake.emit("dragstart", { originalEvent: {} })
      fake.isZooming.mockReturnValue(false)
      fake.emit("moveend")
      expect(fake.easeTo).not.toHaveBeenCalled()
   })
})
