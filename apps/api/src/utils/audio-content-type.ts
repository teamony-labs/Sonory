// Web の録音は webm を使えないブラウザ（Safari など）で audio/mp4 にフォールバックする
const ALLOWED_AUDIO_CONTENT_TYPES: ReadonlySet<string> = new Set([
   "audio/webm",
   "audio/mp4",
   "audio/mpeg",
   "audio/wav",
])

/**
 * クライアント申告の MIME 型からパラメーターを外し、許可した音声型なら返す。それ以外は null
 */
export function normalizeAudioContentType(
   type: string | undefined,
): string | null {
   const base = type?.split(";")[0]?.trim().toLowerCase()
   return base && ALLOWED_AUDIO_CONTENT_TYPES.has(base) ? base : null
}
