import { fireEvent, render } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { ClusterBadge } from "./index"

describe("ClusterBadge", () => {
   it("描画した直後から見える", () => {
      const { container, getByRole } = render(
         <ClusterBadge count={11} onClick={vi.fn<() => void>()} />,
      )

      expect(
         getByRole("button", { name: "11個のピンが集まったクラスタ" }),
      ).toBeDefined()

      // 地図のマーカーは document に繋がっていない要素へ別の React ルートから描かれる。
      // 入りを JS のアニメーションに任せると、不透明度 0 のまま止まって見えなくなる
      const hidden = [
         ...container.querySelectorAll<HTMLElement>("[style]"),
      ].filter(
         (element) =>
            element.style.opacity !== "" && Number(element.style.opacity) === 0,
      )
      expect(hidden).toHaveLength(0)
   })

   it("件数に応じて大きさと色が変わる", () => {
      const { getByRole, rerender } = render(
         <ClusterBadge count={3} onClick={vi.fn<() => void>()} />,
      )
      expect(getByRole("button").className).toContain("w-10")
      expect(getByRole("button").className).toContain("from-blue-500")

      rerender(<ClusterBadge count={25} onClick={vi.fn<() => void>()} />)
      expect(getByRole("button").className).toContain("w-14")
      expect(getByRole("button").className).toContain("from-red-500")
      expect(getByRole("button").textContent).toBe("25")
   })

   it("99件を超えたら 99+ と出す", () => {
      const { getByRole } = render(
         <ClusterBadge count={120} onClick={vi.fn<() => void>()} />,
      )
      expect(getByRole("button").textContent).toBe("99+")
   })

   it("クリック時にボタン要素を渡す", () => {
      const handleClick = vi.fn<(trigger: HTMLButtonElement) => void>()
      const { getByRole } = render(
         <ClusterBadge count={3} onClick={handleClick} />,
      )

      const button = getByRole("button", {
         name: "3個のピンが集まったクラスタ",
      })
      fireEvent.click(button)
      expect(handleClick).toHaveBeenCalledWith(button)
   })
})
