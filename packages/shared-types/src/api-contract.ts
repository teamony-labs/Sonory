import { z } from "zod"
import { AudioFormatSchema } from "./audio.js"
import {
   LocationCoordinatesSchema,
   MapBoundsSchema,
   TimeTagSchema,
} from "./location.js"

export const ApiWeatherDataSchema = z.object({
   temperature: z.number(),
   condition: z.string().optional().nullable(),
   windSpeed: z.number().optional().nullable(),
   humidity: z.number().min(0).max(100).optional().nullable(),
})

export const AiAnalysisSchema = z.object({
   transcription: z.string().max(2000),
   categories: z.object({
      emotion: z.string().max(100),
      topic: z.string().max(200),
      language: z.string().max(20),
      confidence: z.number().min(0).max(1),
   }),
   summary: z.string().max(2000).optional(),
})

export const SoundPinAudioSchema = z.object({
   duration: z.number(),
   format: AudioFormatSchema,
})

export const ApiErrorSchema = z.object({
   code: z.string(),
   message: z.string(),
   details: z.unknown().optional(),
   timestamp: z.string(),
   requestId: z.string(),
})

export const ApiErrorResponseSchema = z.object({
   success: z.literal(false),
   error: ApiErrorSchema,
})

export const ApiSuccessResponseSchema = <T extends z.ZodType>(data: T) =>
   z.object({
      success: z.literal(true),
      data,
   })

export const ApiSuccessWithMetaResponseSchema = <T extends z.ZodType>(
   data: T,
) =>
   z.object({
      success: z.literal(true),
      data,
      meta: z.record(z.string(), z.unknown()).optional(),
   })

export const SoundPinApiSchema = z.object({
   id: z.string(),
   // userId は意図的に公開しない。所有者 UUID が見えると、位置と時刻から
   // ピンを束ねて特定個人の行動範囲を推測できてしまうため。
   // 所有者かどうかだけをリクエストの検証済み JWT と突き合わせて boolean で返す。
   isOwner: z.boolean().optional(),
   location: LocationCoordinatesSchema,
   audio: SoundPinAudioSchema,
   weather: ApiWeatherDataSchema.optional(),
   timeTag: TimeTagSchema.optional(),
   aiAnalysis: AiAnalysisSchema.optional(),
   status: z.enum(["active", "processing", "deleted", "reported"]),
   title: z.string().optional(),
   metadata: z
      .object({
         deviceInfo: z.string().optional(),
      })
      .optional(),
   createdAt: z.string(),
   updatedAt: z.string(),
})

export const CreatePinRequestSchema = z.object({
   location: LocationCoordinatesSchema,
   audio: z
      .object({
         url: z.string().url(),
         duration: z.number().min(9.9).max(600),
         format: z.enum(["webm", "mp3", "wav"]),
         filePath: z.string().optional(),
      })
      .optional(),
   audio_file_path: z.string().optional(),
   metadata: z
      .object({
         duration: z.number().positive().optional(),
         timeTag: TimeTagSchema.optional(),
         title: z.string().max(200).optional(),
         deviceInfo: z.string().max(500).optional(),
         weather: ApiWeatherDataSchema.optional(),
      })
      .optional(),
   weather: ApiWeatherDataSchema.optional(),
   timeTag: TimeTagSchema.optional(),
   title: z.string().max(200).optional(),
   // クライアントが取得済みの解析結果。ピン配置はユーザーが結果を見てから
   // 行うため、作成時点で結果が揃っている。渡さないと ai_analysis_result が
   // null のままになり、カテゴリ絞り込み（ai_analysis_result->>topic）が効かない
   aiAnalysis: AiAnalysisSchema.optional(),
   deviceInfo: z.string().max(500).optional(),
})

/**
 * multipart の `metadata` フィールド（JSON 文字列）を展開した後のスキーマ。
 * `POST /api/pins/upload` は `CreatePinRequestSchema` を通らないため、ここで同じ制約を課す。
 */
export const UploadPinMetadataSchema = z.object({
   duration: z.number().positive().max(600).optional(),
   timeTag: TimeTagSchema.optional(),
   title: z.string().max(200).optional(),
   deviceInfo: z.string().max(500).optional(),
   weather: ApiWeatherDataSchema.optional(),
   aiAnalysis: AiAnalysisSchema.optional(),
})

// D1 のバインド上限（100）に収まるよう、カテゴリは 20 件まで。
// リポジトリは 1 カテゴリにつき 2 回バインドする（topic と title）ため、5 + 2 * 20 = 45。
export const MAX_CATEGORIES = 20

export const NearbyPinsQueryParamsSchema = z.object({
   north: z.coerce.number().min(-90).max(90),
   south: z.coerce.number().min(-90).max(90),
   east: z.coerce.number().min(-180).max(180),
   west: z.coerce.number().min(-180).max(180),
   limit: z.coerce.number().positive().max(100).optional(),
   categories: z.array(z.string().max(200)).max(MAX_CATEGORIES).optional(),
})

export const NearbyPinsQuerySchema = z.object({
   bounds: MapBoundsSchema,
   limit: z.number().positive().max(100).default(50),
   categories: z.array(z.string().max(200)).max(MAX_CATEGORIES).optional(),
})

export const PinAudioUrlSchema = z.object({
   url: z.string(),
   expiresAt: z.string(),
})

export const AudioMetadataSchema = z.object({
   id: z.string(),
   filename: z.string(),
   size: z.number(),
   format: AudioFormatSchema,
   duration: z.number(),
   url: z.string().optional(),
   uploadedAt: z.string(),
})

export const AudioUploadResultSchema = z.object({
   audioId: z.string(),
   audioUrl: z.string(),
   audioFilePath: z.string(),
   metadata: AudioMetadataSchema,
})

export type ApiWeatherData = z.infer<typeof ApiWeatherDataSchema>
export type ApiError = z.infer<typeof ApiErrorSchema>
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>
export type CreatePinRequest = z.infer<typeof CreatePinRequestSchema>
export type UploadPinMetadata = z.infer<typeof UploadPinMetadataSchema>
export type NearbyPinsQuery = z.infer<typeof NearbyPinsQuerySchema>
