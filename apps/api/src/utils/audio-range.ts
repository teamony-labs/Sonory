/**
 * 解決済みのバイト範囲（両端含む、0-indexed）
 */
export interface ByteRangeBounds {
   start: number
   end: number
}

/**
 * R2Object.range と総サイズから HTTP Content-Range 用の開始・終了位置を計算する
 */
export function resolveR2RangeBounds(
   range: R2Range | undefined,
   totalSize: number,
): ByteRangeBounds | null {
   if (!range || totalSize <= 0) {
      return null
   }

   if ("suffix" in range && typeof range.suffix === "number") {
      const suffix = Math.min(range.suffix, totalSize)
      if (suffix <= 0) {
         return null
      }
      return { start: totalSize - suffix, end: totalSize - 1 }
   }

   const start =
      "offset" in range && typeof range.offset === "number" ? range.offset : 0
   if (start < 0 || start >= totalSize) {
      return null
   }

   const length =
      "length" in range && typeof range.length === "number"
         ? range.length
         : undefined
   const end =
      length !== undefined
         ? Math.min(start + length - 1, totalSize - 1)
         : totalSize - 1

   if (end < start) {
      return null
   }

   return { start, end }
}

/**
 * 単一 byte-range の Range ヘッダーがファイルサイズに対して充足不能かを判定する
 */
export function isUnsatisfiableByteRange(
   rangeHeader: string,
   totalSize: number,
): boolean {
   const match = rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/i)
   if (!match) {
      return false
   }

   const [, startStr, endStr] = match
   if (!startStr && !endStr) {
      return false
   }

   if (totalSize <= 0) {
      return true
   }

   if (!startStr && endStr) {
      return Number.parseInt(endStr, 10) <= 0
   }

   const start = Number.parseInt(startStr ?? "", 10)
   if (Number.isNaN(start) || start >= totalSize) {
      return true
   }

   if (endStr) {
      const end = Number.parseInt(endStr, 10)
      if (Number.isNaN(end) || end < start) {
         return true
      }
   }

   return false
}

/**
 * 416 Range Not Satisfiable レスポンスを組み立てる
 */
export function buildRangeNotSatisfiableResponse(totalSize: number): Response {
   return new Response(null, {
      status: 416,
      headers: {
         "Content-Range": `bytes */${totalSize}`,
         "Accept-Ranges": "bytes",
      },
   })
}

const SERVABLE_AUDIO_TYPES: ReadonlySet<string> = new Set([
   "audio/webm",
   "audio/mpeg",
   "audio/wav",
])

// 旧データの contentType はクライアント申告のままなので、既知の音声型以外は返さない
function resolveServedContentType(stored: string | undefined): string {
   const base = stored?.split(";")[0]?.trim().toLowerCase()
   return base && SERVABLE_AUDIO_TYPES.has(base) ? base : "audio/webm"
}

/**
 * R2ObjectBody から Range 対応の音声配信レスポンス（200 / 206 / 416）を組み立てる
 */
export function buildAudioStreamResponse(
   object: R2ObjectBody,
   rangeHeader?: string,
): Response {
   const headers = new Headers()
   headers.set(
      "Content-Type",
      resolveServedContentType(object.httpMetadata?.contentType),
   )
   headers.set("X-Content-Type-Options", "nosniff")
   headers.set("Accept-Ranges", "bytes")
   headers.set("Cache-Control", "private, max-age=3600")

   if (rangeHeader) {
      if (isUnsatisfiableByteRange(rangeHeader, object.size)) {
         void object.body.cancel().catch(() => undefined)
         return buildRangeNotSatisfiableResponse(object.size)
      }

      const bounds = resolveR2RangeBounds(object.range, object.size)
      if (bounds) {
         headers.set(
            "Content-Range",
            `bytes ${bounds.start}-${bounds.end}/${object.size}`,
         )
         headers.set("Content-Length", String(bounds.end - bounds.start + 1))

         return new Response(object.body, {
            status: 206,
            headers,
         })
      }
   }

   headers.set("Content-Length", String(object.size))

   return new Response(object.body, {
      status: 200,
      headers,
   })
}
