import { act, cleanup, fireEvent, render } from "@testing-library/react"
import type mapboxgl from "mapbox-gl"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { SoundPin } from "@/store/useSoundPinStore"
import { SoundPinMarkers } from "."

const markerContainer = document.createElement("div")
const markerOffsets = new WeakMap<HTMLElement, { x: number; y: number }>()

vi.mock("mapbox-gl", () => {
   class FakeLngLatBounds {
      points: [number, number][] = []
      extend(coord: [number, number]): this {
         this.points.push(coord)
         return this
      }
   }

   class FakeMarker {
      private element: HTMLElement
      private lngLat: { lng: number; lat: number } = { lng: 0, lat: 0 }
      private offset: { x: number; y: number } = { x: 0, y: 0 }

      constructor(options?: {
         element?: HTMLElement
         offset?: [number, number]
      }) {
         this.element = options?.element ?? document.createElement("div")
         // Mapbox GL JS 実体と同じく位置決め用クラスを付与する
         this.element.classList.add(
            "mapboxgl-marker",
            "mapboxgl-marker-anchor-center",
         )
         if (options?.offset) {
            this.setOffset(options.offset)
         } else {
            markerOffsets.set(this.element, { x: 0, y: 0 })
         }
      }

      setLngLat([lng, lat]: [number, number]): this {
         this.lngLat = { lng, lat }
         return this
      }

      getLngLat(): { lng: number; lat: number } {
         return this.lngLat
      }

      setOffset([x, y]: [number, number]): this {
         this.offset = { x, y }
         markerOffsets.set(this.element, { x, y })
         return this
      }

      getOffset(): { x: number; y: number } {
         return this.offset
      }

      getElement(): HTMLElement {
         return this.element
      }

      addTo(): this {
         markerContainer.appendChild(this.element)
         return this
      }

      remove(): void {
         this.element.remove()
      }
   }

   return {
      default: {
         Marker: FakeMarker,
         LngLatBounds: FakeLngLatBounds,
      },
   }
})

function createDummyPin(
   overrides: Partial<SoundPin> & { id: string },
): SoundPin {
   return {
      latitude: 35.0,
      longitude: 139.0,
      audioData: {
         blob: new Blob(),
         recordedAt: new Date("2026-01-01T10:00:00.000Z"),
         id: `audio-${overrides.id}`,
         duration: 10,
      },
      classificationResults: [{ label: "鳥の鳴き声", confidence: 0.9 }],
      recordedAt: new Date("2026-01-01T10:00:00.000Z"),
      primaryLabel: "鳥の鳴き声",
      primaryConfidence: 0.9,
      isPersisted: true,
      isOwner: true,
      environment: "鳥の鳴き声",
      ...overrides,
   }
}

function createFakeMap(initialZoom: number) {
   let zoom = initialZoom
   const fitBounds = vi.fn<(bounds: unknown, options?: unknown) => void>()
   const easeTo = vi.fn<(options?: unknown) => void>()
   const listeners = new Map<string, Set<() => void>>()

   const map = {
      getZoom: () => zoom,
      project: () => ({ x: 500, y: 500 }),
      fitBounds,
      easeTo,
      on: (event: string, cb: () => void) => {
         const set = listeners.get(event) ?? new Set()
         set.add(cb)
         listeners.set(event, set)
      },
      off: (event: string, cb: () => void) => {
         listeners.get(event)?.delete(cb)
      },
   } as unknown as mapboxgl.Map

   const setZoom = (nextZoom: number): void => {
      zoom = nextZoom
      for (const cb of listeners.get("zoom") ?? []) {
         cb()
      }
      for (const cb of listeners.get("moveend") ?? []) {
         cb()
      }
   }

   return { map, fitBounds, easeTo, setZoom }
}

async function flushMarkerUpdates(): Promise<void> {
   await act(async () => {
      vi.advanceTimersByTime(150)
   })
}

beforeEach(() => {
   vi.useFakeTimers()
   markerContainer.innerHTML = ""
   document.body.appendChild(markerContainer)
})

afterEach(() => {
   cleanup()
   act(() => {
      vi.runOnlyPendingTimers()
   })
   vi.useRealTimers()
   markerContainer.remove()
})

describe("SoundPinMarkers", () => {
   it("選択と無関係なマーカーのDOMは更新しない", async () => {
      const { map } = createFakeMap(18)
      const props = {
         map,
         mapStyleLoaded: true,
         pins: [createDummyPin({ id: "a" }), createDummyPin({ id: "b" })],
         onPinSelect: vi.fn(),
      }
      const { rerender } = render(
         <SoundPinMarkers {...props} selectedPinId={null} />,
      )
      await flushMarkerUpdates()
      const other = markerContainer.querySelector('[data-pin-ids="b"]')
      if (!other) throw new Error("マーカーがありません")
      const changed = vi.fn()
      const observer = new MutationObserver(changed)
      observer.observe(other, {
         attributes: true,
         childList: true,
         subtree: true,
      })
      rerender(<SoundPinMarkers {...props} selectedPinId="a" />)
      await flushMarkerUpdates()
      observer.disconnect()
      expect(changed).not.toHaveBeenCalled()
      expect(
         markerContainer.querySelector('[data-pin-ids="a"] button')?.className,
      ).toContain("border-green-400")
   })

   it("ズーム18以上で同座標ピンを互いに重ならないオフセットで個別展開し、増減・0件時に既存マーカーを正しく更新する", async () => {
      const { map } = createFakeMap(18)
      const onPinSelect =
         vi.fn<(pinId: string | null, trigger?: HTMLElement | null) => void>()

      const pinA = createDummyPin({ id: "pin-a", primaryLabel: "鳥の鳴き声" })
      const pinB = createDummyPin({ id: "pin-b", primaryLabel: "風の音" })
      const pinC = createDummyPin({ id: "pin-c", primaryLabel: "雨音" })

      const { rerender } = render(
         <SoundPinMarkers
            map={map}
            mapStyleLoaded={true}
            pins={[pinA, pinB]}
            selectedPinId={null}
            onPinSelect={onPinSelect}
         />,
      )
      await flushMarkerUpdates()

      const pinAMarker = markerContainer.querySelector<HTMLElement>(
         '[data-pin-ids="pin-a"]',
      )
      const pinBMarker = markerContainer.querySelector<HTMLElement>(
         '[data-pin-ids="pin-b"]',
      )
      expect(pinAMarker).not.toBeNull()
      expect(pinBMarker).not.toBeNull()

      const offsetA = markerOffsets.get(pinAMarker as HTMLElement)
      const offsetB = markerOffsets.get(pinBMarker as HTMLElement)
      expect(offsetA).toBeDefined()
      expect(offsetB).toBeDefined()
      const distAB = Math.hypot(
         (offsetA?.x ?? 0) - (offsetB?.x ?? 0),
         (offsetA?.y ?? 0) - (offsetB?.y ?? 0),
      )
      expect(distAB).toBeGreaterThanOrEqual(54)

      // 展開された個別ピンをクリックするとそのまま選択される
      const pinBButton = pinBMarker?.querySelector<HTMLButtonElement>("button")
      fireEvent.click(pinBButton as HTMLButtonElement)
      expect(onPinSelect).toHaveBeenCalledWith("pin-b", pinBButton)

      // 3件に増えても既存マーカーは Mapbox クラスを保ったまま再利用される
      rerender(
         <SoundPinMarkers
            map={map}
            mapStyleLoaded={true}
            pins={[pinA, pinB, pinC]}
            selectedPinId={null}
            onPinSelect={onPinSelect}
         />,
      )
      await flushMarkerUpdates()

      expect(
         markerContainer.querySelector<HTMLElement>('[data-pin-ids="pin-a"]'),
      ).toBe(pinAMarker)
      expect(pinAMarker?.classList.contains("mapboxgl-marker")).toBe(true)
      expect(
         pinAMarker?.classList.contains("mapboxgl-marker-anchor-center"),
      ).toBe(true)
      expect(markerContainer.querySelectorAll(".cluster-marker")).toHaveLength(
         3,
      )

      // 1件に戻るとオフセット [0, 0] へ戻る
      rerender(
         <SoundPinMarkers
            map={map}
            mapStyleLoaded={true}
            pins={[pinA]}
            selectedPinId={null}
            onPinSelect={onPinSelect}
         />,
      )
      await flushMarkerUpdates()
      expect(markerOffsets.get(pinAMarker as HTMLElement)).toEqual({
         x: 0,
         y: 0,
      })

      // 0件になったら古いマーカーも消える
      rerender(
         <SoundPinMarkers
            map={map}
            mapStyleLoaded={true}
            pins={[]}
            selectedPinId={null}
            onPinSelect={onPinSelect}
         />,
      )
      await flushMarkerUpdates()
      expect(markerContainer.querySelectorAll(".cluster-marker")).toHaveLength(
         0,
      )
   })

   it("広域ズームでは件数バッジを表示し、再利用時の件数更新・タップ拡大・ズーム18超えでの自動展開が動作する", async () => {
      const { map, fitBounds, easeTo, setZoom } = createFakeMap(13)

      const sameA = createDummyPin({ id: "pin-a" })
      const sameB = createDummyPin({ id: "pin-b" })
      const sameC = createDummyPin({ id: "pin-c" })

      const { rerender } = render(
         <SoundPinMarkers
            map={map}
            mapStyleLoaded={true}
            pins={[sameA, sameB]}
            selectedPinId={null}
            onPinSelect={vi.fn<() => void>()}
         />,
      )
      await flushMarkerUpdates()

      const badgeMarker = markerContainer.querySelector(".cluster-marker")
      expect(
         markerContainer.querySelector<HTMLButtonElement>("button")
            ?.textContent,
      ).toBe("2")

      // 同じクラスタIDのまま3件に増えたら件数が3へ更新される
      rerender(
         <SoundPinMarkers
            map={map}
            mapStyleLoaded={true}
            pins={[sameA, sameB, sameC]}
            selectedPinId={null}
            onPinSelect={vi.fn<() => void>()}
         />,
      )
      await flushMarkerUpdates()
      expect(markerContainer.querySelector(".cluster-marker")).toBe(badgeMarker)
      expect(
         markerContainer.querySelector<HTMLButtonElement>("button")
            ?.textContent,
      ).toBe("3")

      badgeMarker?.querySelector("button")?.focus()
      // 同座標クラスタのタップは easeTo で 18.5 へズームイン
      fireEvent.click(
         markerContainer.querySelector<HTMLButtonElement>(
            "button",
         ) as HTMLButtonElement,
      )
      expect(fitBounds).not.toHaveBeenCalled()
      expect(easeTo).toHaveBeenCalledWith({
         center: [139.0, 35.0],
         zoom: 18.5,
         duration: 500,
      })

      // ズームが 18 以上になるとタップ無しで自動で3件に散らばる
      await act(async () => {
         setZoom(18.2)
      })
      await flushMarkerUpdates()
      expect(document.activeElement).toBe(
         markerContainer.querySelector("button"),
      )
      expect(markerContainer.querySelectorAll(".cluster-marker")).toHaveLength(
         3,
      )
   })

   it("広域ズームで離れたクラスタをタップすると fitBounds を呼ぶ", async () => {
      const { map, fitBounds, easeTo } = createFakeMap(13)
      const pinA = createDummyPin({
         id: "pin-a",
         latitude: 35.0,
         longitude: 139.0,
      })
      const pinB = createDummyPin({
         id: "pin-b",
         latitude: 35.001,
         longitude: 139.0,
      })

      render(
         <SoundPinMarkers
            map={map}
            mapStyleLoaded={true}
            pins={[pinA, pinB]}
            selectedPinId={null}
            onPinSelect={vi.fn<() => void>()}
         />,
      )
      await flushMarkerUpdates()

      fireEvent.click(
         markerContainer.querySelector<HTMLButtonElement>(
            "button",
         ) as HTMLButtonElement,
      )
      expect(fitBounds).toHaveBeenCalledTimes(1)
      expect(easeTo).not.toHaveBeenCalled()
   })

   it("単独ピンは選択状態の変更を既存マーカーへ反映し、従来通り onPinSelect を呼ぶ", async () => {
      const { map } = createFakeMap(18)
      const onPinSelect =
         vi.fn<(pinId: string | null, trigger?: HTMLElement | null) => void>()
      const pin = createDummyPin({ id: "pin-solo", primaryLabel: "風の音" })

      const { rerender } = render(
         <SoundPinMarkers
            map={map}
            mapStyleLoaded={true}
            pins={[pin]}
            selectedPinId={null}
            onPinSelect={onPinSelect}
         />,
      )
      await flushMarkerUpdates()

      const button = markerContainer.querySelector<HTMLButtonElement>("button")
      expect(button?.getAttribute("aria-label")).toContain("風の音")
      expect(button?.className).not.toContain("border-green-400")

      fireEvent.click(button as HTMLButtonElement)
      expect(onPinSelect).toHaveBeenCalledWith("pin-solo", button)

      rerender(
         <SoundPinMarkers
            map={map}
            mapStyleLoaded={true}
            pins={[pin]}
            selectedPinId="pin-solo"
            onPinSelect={onPinSelect}
         />,
      )
      await flushMarkerUpdates()

      expect(
         markerContainer.querySelector<HTMLButtonElement>("button")?.className,
      ).toContain("border-green-400")
   })
})
