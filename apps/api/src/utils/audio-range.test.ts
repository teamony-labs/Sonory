import { describe, expect, it, vi } from "vitest"
import {
   buildAudioStreamResponse,
   isUnsatisfiableByteRange,
   resolveR2RangeBounds,
} from "./audio-range"

function createFakeR2Object(options: {
   size: number
   range?: R2Range
   contentType?: string
   bodyBytes?: Uint8Array
}): {
   object: R2ObjectBody
   cancelSpy: ReturnType<typeof vi.fn<() => Promise<void>>>
} {
   const cancelSpy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
   const stream = new ReadableStream<Uint8Array>({
      start(controller) {
         controller.enqueue(options.bodyBytes ?? new Uint8Array([1, 2]))
         controller.close()
      },
      cancel: cancelSpy,
   })

   const object = {
      size: options.size,
      range: options.range,
      httpMetadata: options.contentType
         ? { contentType: options.contentType }
         : undefined,
      body: stream,
   } as unknown as R2ObjectBody

   return { object, cancelSpy }
}

describe("resolveR2RangeBounds", () => {
   it("offset と length から開始・終了バイトを算出する", () => {
      expect(resolveR2RangeBounds({ offset: 0, length: 2 }, 1000)).toEqual({
         start: 0,
         end: 1,
      })
   })

   it("offset のみの場合は末尾までを返す", () => {
      expect(resolveR2RangeBounds({ offset: 500 }, 1000)).toEqual({
         start: 500,
         end: 999,
      })
   })

   it("suffix 指定の場合は末尾からのバイト範囲を返す", () => {
      expect(resolveR2RangeBounds({ suffix: 100 }, 1000)).toEqual({
         start: 900,
         end: 999,
      })
   })

   it("Workers/Miniflare が suffix: undefined を含むオブジェクトを返しても offset/length を正しく扱う", () => {
      const workersLikeRange = {
         offset: 0,
         length: 2,
         suffix: undefined,
      } as unknown as R2Range

      expect(resolveR2RangeBounds(workersLikeRange, 100)).toEqual({
         start: 0,
         end: 1,
      })
   })
})

describe("isUnsatisfiableByteRange", () => {
   it("ファイルサイズ以上の開始位置は充足不能と判定する", () => {
      expect(isUnsatisfiableByteRange("bytes=1000-", 1000)).toBe(true)
      expect(isUnsatisfiableByteRange("bytes=2000-2500", 1000)).toBe(true)
   })

   it("正常な範囲は充足可能と判定する", () => {
      expect(isUnsatisfiableByteRange("bytes=0-1", 1000)).toBe(false)
      expect(isUnsatisfiableByteRange("bytes=-100", 1000)).toBe(false)
   })
})

describe("buildAudioStreamResponse", () => {
   it("Range なしの場合は 200 と全体の Content-Length を返す", () => {
      const { object } = createFakeR2Object({
         size: 1000,
         contentType: "audio/webm",
      })

      const res = buildAudioStreamResponse(object)

      expect(res.status).toBe(200)
      expect(res.headers.get("Content-Type")).toBe("audio/webm")
      expect(res.headers.get("Content-Length")).toBe("1000")
      expect(res.headers.get("Accept-Ranges")).toBe("bytes")
      expect(res.headers.get("Content-Range")).toBeNull()
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff")
   })

   it.each([
      ["audio/webm;codecs=opus", "audio/webm"],
      ["audio/webm,text/html", "audio/webm"],
      ["audio/", "audio/webm"],
      ["text/html", "audio/webm"],
      ["audio/mpeg", "audio/mpeg"],
      ["audio/mp4", "audio/mp4"],
      ["audio/mp4;codecs=mp4a.40.2", "audio/mp4"],
   ])("保存済み contentType %s は %s として配信する", (stored, expected) => {
      const { object } = createFakeR2Object({ size: 10, contentType: stored })

      const res = buildAudioStreamResponse(object)

      expect(res.headers.get("Content-Type")).toBe(expected)
   })

   it("MP4 の Range 応答も audio/mp4 と nosniff を保つ", () => {
      const { object } = createFakeR2Object({
         size: 1000,
         range: { offset: 0, length: 2 },
         contentType: "audio/mp4;codecs=mp4a.40.2",
      })

      const res = buildAudioStreamResponse(object, "bytes=0-1")

      expect(res.status).toBe(206)
      expect(res.headers.get("Content-Type")).toBe("audio/mp4")
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff")
   })

   it("iOS Safari の bytes=0-1 プローブに対して 206 と Content-Range を返す", () => {
      const { object } = createFakeR2Object({
         size: 1000,
         range: { offset: 0, length: 2 },
         contentType: "audio/webm",
      })

      const res = buildAudioStreamResponse(object, "bytes=0-1")

      expect(res.status).toBe(206)
      expect(res.headers.get("Content-Range")).toBe("bytes 0-1/1000")
      expect(res.headers.get("Content-Length")).toBe("2")
      expect(res.headers.get("Accept-Ranges")).toBe("bytes")
   })

   it("充足不能な Range では R2 がクランプ済み range を返しても 416 を返し本文ストリームをキャンセルする", () => {
      const { object, cancelSpy } = createFakeR2Object({
         size: 1000,
         range: { offset: 0, length: 1000 },
      })

      const res = buildAudioStreamResponse(object, "bytes=2000-")

      expect(res.status).toBe(416)
      expect(res.headers.get("Content-Range")).toBe("bytes */1000")
      expect(cancelSpy).toHaveBeenCalledTimes(1)
   })
})
