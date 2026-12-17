import { act, renderHook } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { useBrowserGeolocation } from "./useBrowserGeolocation"

type Options = { action?: { onClick: () => void } }
const errorToast = vi.hoisted(() =>
   vi.fn<(message: string, options: Options) => void>(),
)
vi.mock("sonner", () => ({
   toast: { error: errorToast, dismiss: vi.fn<() => void>() },
}))

afterEach(() => {
   vi.unstubAllGlobals()
   vi.clearAllMocks()
})

function simulateError(code: number) {
   const watchPosition = vi.fn<
      (
         ok: unknown,
         fail: (error: { code: number }) => void,
         options?: PositionOptions,
      ) => number
   >(() => 7)
   const clearWatch = vi.fn<(id: number) => void>()
   vi.stubGlobal("navigator", { geolocation: { watchPosition, clearWatch } })
   const { unmount } = renderHook(() => useBrowserGeolocation())
   const fail = watchPosition.mock.calls[0]?.[1]
   act(() => {
      fail?.({ code })
      fail?.({ code })
   })
   return { watchPosition, clearWatch, unmount }
}

it.each([
   [1, "許可"],
   [2, "取得できません"],
   [3, "タイムアウト"],
] as const)("監視エラー %i は一度だけ通知する", (code, message) => {
   const { unmount } = simulateError(code)
   expect(errorToast).toHaveBeenCalledTimes(1)
   expect(errorToast.mock.calls[0]?.[0]).toContain(message)
   unmount()
})

it("タイムアウト後の再試行で古い監視を解除して再開する", () => {
   const { watchPosition, clearWatch, unmount } = simulateError(3)
   errorToast.mock.calls[0]?.[1].action?.onClick()
   expect(clearWatch).toHaveBeenCalledWith(7)
   expect(watchPosition).toHaveBeenCalledTimes(3)
   expect(watchPosition.mock.calls[2]?.[2]?.enableHighAccuracy).toBe(true)
   unmount()
})

it.each([2, 3])(
   "位置が取れないまま高精度の監視がエラー %i になったら低精度で張り直す",
   (code) => {
      const watchPosition = vi.fn<
         (
            ok: unknown,
            fail: (error: { code: number }) => void,
            options?: PositionOptions,
         ) => number
      >(() => 7)
      vi.stubGlobal("navigator", {
         geolocation: {
            watchPosition,
            clearWatch: vi.fn<(id: number) => void>(),
         },
      })
      const { unmount } = renderHook(() => useBrowserGeolocation())
      act(() => watchPosition.mock.calls[0]?.[1]({ code }))
      expect(errorToast).not.toHaveBeenCalled()
      expect(watchPosition.mock.calls[1]?.[2]?.enableHighAccuracy).toBe(false)
      unmount()
   },
)

it.each([2, 3])("位置が取れたあとの監視エラー %i は通知しない", (code) => {
   const watchPosition = vi.fn<
      (
         ok: (geo: { coords: object; timestamp: number }) => void,
         fail: (error: { code: number }) => void,
      ) => number
   >(() => 7)
   vi.stubGlobal("navigator", {
      geolocation: { watchPosition, clearWatch: vi.fn<(id: number) => void>() },
   })
   const { unmount } = renderHook(() => useBrowserGeolocation())
   const [ok, fail] = watchPosition.mock.calls[0] ?? []
   act(() => {
      ok?.({
         coords: { latitude: 35.68, longitude: 139.76, accuracy: 1500 },
         timestamp: 1,
      })
      fail?.({ code })
   })
   expect(errorToast).not.toHaveBeenCalled()
   unmount()
})
