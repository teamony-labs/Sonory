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
      (ok: unknown, fail: (error: { code: number }) => void) => number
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
   expect(watchPosition).toHaveBeenCalledTimes(2)
   unmount()
})
