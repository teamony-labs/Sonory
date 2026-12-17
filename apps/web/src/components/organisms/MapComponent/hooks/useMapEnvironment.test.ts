import { renderHook } from "@testing-library/react"
import type mapboxgl from "mapbox-gl"
import { afterEach, expect, it, vi } from "vitest"
import { useMapEnvironment } from "./useMapEnvironment"

afterEach(() => {
   vi.useRealTimers()
})

it("時間帯が変わったときだけ地図の照明を更新し、離脱後は停止する", () => {
   vi.useFakeTimers()
   vi.setSystemTime(new Date(2026, 0, 1, 16, 50))
   let preset = "day"
   const setConfigProperty = vi.fn((_: string, key: string, value: string) => {
      if (key === "lightPreset") preset = value
   })
   const map = {
      getConfigProperty: () => preset,
      setConfigProperty,
   } as unknown as mapboxgl.Map
   const { unmount } = renderHook(() =>
      useMapEnvironment({ map, mapStyleLoaded: true, debugTimeOverride: null }),
   )

   vi.advanceTimersByTime(5 * 60 * 1000)
   expect(setConfigProperty).not.toHaveBeenCalled()
   vi.advanceTimersByTime(10 * 60 * 1000)
   expect(setConfigProperty).toHaveBeenCalledTimes(1)
   expect(preset).toBe("dusk")
   unmount()
   vi.advanceTimersByTime(6 * 60 * 60 * 1000)
   expect(setConfigProperty).toHaveBeenCalledTimes(1)
})

it("破棄済みの地図には触れない", () => {
   const getConfigProperty = vi.fn<() => string>(() => "day")
   const map = {
      _removed: true,
      getConfigProperty,
      setConfigProperty: vi.fn<() => void>(),
   } as unknown as mapboxgl.Map
   renderHook(() =>
      useMapEnvironment({ map, mapStyleLoaded: true, debugTimeOverride: 0 }),
   )
   expect(getConfigProperty).not.toHaveBeenCalled()
})
