import { z } from "zod"

/**
 * 音声フォーマットスキーマ
 */
export const AudioFormatSchema = z.enum([
   "webm",
   "mp3",
   "wav",
   "mp4",
   "m4a",
   "flac",
   "ogg",
])
export type AudioFormat = z.infer<typeof AudioFormatSchema>

/**
 * AI推論結果のスキーマ
 *
 * YAMNetまたはフォールバック分類の1件分の結果
 */
export const InferenceResultSchema = z.object({
   label: z.string(),
   confidence: z.number().min(0).max(1),
})
export type InferenceResult = z.infer<typeof InferenceResultSchema>

/**
 * 音声メタデータ（アップロード後のサーバー側メタデータ）
 */
export interface AudioMetadata {
   id: string
   filename: string
   size: number
   format: AudioFormat
   duration: number
   url: string
   uploadedAt: string
}

/**
 * 音声アップロード結果
 */
export interface AudioUploadResult {
   audioId: string
   audioUrl: string
   audioFilePath: string
   metadata: AudioMetadata
}
