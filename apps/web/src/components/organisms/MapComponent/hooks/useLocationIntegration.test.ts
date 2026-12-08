import { act, renderHook } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { selectBestPosition } from "../utils/functional"
import { useLocationIntegration } from "./useLocationIntegration"

afterEach(() => vi.unstubAllGlobals())

it("キャッシュされた一回測位より新しい継続監視の結果を採用する", () => {
   const coords = { latitude: 35, longitude: 139, accuracy: 10 }
   const cached = { coords, timestamp: Date.now() - 60_000 }
   const watched = { ...coords, longitude: 140, timestamp: Date.now() - 1000 }
   vi.stubGlobal("navigator", {
      geolocation: {
         getCurrentPosition: (success: (position: typeof cached) => void) =>
            success(cached),
      },
   })
   const { result } = renderHook(() =>
      useLocationIntegration({
         geolocateControl: null,
         geolocateInitialized: false,
         map: null,
      }),
   )
   act(() => result.current.attemptGeolocation())
   expect(result.current.mapboxPosition?.timestamp).toBe(cached.timestamp)
   expect(
      selectBestPosition(result.current.mapboxPosition, watched, null),
   ).toBe(watched)
})
