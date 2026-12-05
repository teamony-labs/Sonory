import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi"
import {
   ApiErrorResponseSchema,
   ApiSuccessResponseSchema,
   AudioUploadResultSchema,
   ERROR_CODES,
   PythonAnalysisResultSchema,
} from "@sonory/shared-types"
import type { Context } from "hono"
import type { Env, Variables } from "../index"
import { requireAuth } from "../middleware/auth"
import { APIException } from "../middleware/error"
import { rateLimits } from "../middleware/rateLimit"
import { onOpenAPIValidationError } from "../middleware/validation"
import { AudioService } from "../services/audio.service"

const app = new OpenAPIHono<{ Bindings: Env; Variables: Variables }>({
   defaultHook: onOpenAPIValidationError,
})

const standardErrorResponses = {
   400: {
      content: { "application/json": { schema: ApiErrorResponseSchema } },
      description: "リクエスト不正",
   },
   500: {
      content: { "application/json": { schema: ApiErrorResponseSchema } },
      description: "サーバーエラー",
   },
}

const uploadRoute = createRoute({
   method: "post",
   path: "/upload",
   tags: ["Audio"],
   summary: "音声ファイルアップロード",
   description: "音声ファイルを直接アップロード（FormData）",
   middleware: [rateLimits.audioUpload, requireAuth],
   request: {
      body: {
         required: true,
         content: {
            "multipart/form-data": {
               schema: z.object({
                  audio: z.any(),
                  userId: z.string().optional(),
               }),
            },
         },
      },
   },
   responses: {
      200: {
         content: {
            "application/json": {
               schema: ApiSuccessResponseSchema(AudioUploadResultSchema),
            },
         },
         description: "アップロード結果",
      },
      ...standardErrorResponses,
   },
})

const analyzeAudioRoute = createRoute({
   method: "post",
   path: "/{audioId}/analyze",
   tags: ["Audio"],
   summary: "音声分析実行",
   description: "アップロード済みの音声を YAMNet で同期分析して結果を返す",
   middleware: [rateLimits.default, requireAuth],
   request: {
      params: z.object({
         audioId: z.string(),
      }),
      body: {
         required: true,
         content: {
            "application/json": {
               schema: z.object({
                  audioUrl: z.string().url(),
                  audioFilePath: z.string().optional(),
                  topK: z.number().int().min(1).max(20).optional(),
               }),
            },
         },
      },
   },
   responses: {
      200: {
         content: {
            "application/json": {
               schema: ApiSuccessResponseSchema(PythonAnalysisResultSchema),
            },
         },
         description: "YAMNet 分析結果",
      },
      ...standardErrorResponses,
   },
})

app.openapi(uploadRoute, async (c) => {
   const audioService = new AudioService(
      c as unknown as Context<{ Bindings: Env; Variables: Variables }>,
   )

   try {
      const formData = c.req.valid("form") as {
         audio?: File | string
         userId?: string
      }
      const fileEntry = formData.audio
      const userIdEntry = formData.userId

      const file =
         fileEntry && typeof fileEntry === "object" && "name" in fileEntry
            ? (fileEntry as File)
            : null
      const userId = typeof userIdEntry === "string" ? userIdEntry : null

      if (!file) {
         throw new APIException(
            ERROR_CODES.INVALID_AUDIO_FORMAT,
            "Audio file is required",
            400,
         )
      }

      if (file.size === 0) {
         throw new APIException(
            ERROR_CODES.INVALID_AUDIO_FORMAT,
            "Audio file cannot be empty",
            400,
         )
      }

      const result = await audioService.uploadAudio(file, userId || undefined)

      return c.json(
         {
            success: true as const,
            data: result,
         },
         200,
      )
   } catch (error) {
      if (error instanceof APIException) {
         throw error
      }

      throw new APIException(
         ERROR_CODES.STORAGE_ERROR,
         "Failed to upload audio file",
         500,
         error instanceof Error ? { message: error.message } : undefined,
      )
   }
})

app.openapi(analyzeAudioRoute, async (c) => {
   const audioService = new AudioService(
      c as unknown as Context<{ Bindings: Env; Variables: Variables }>,
   )
   const { audioId } = c.req.valid("param")

   try {
      if (!audioId) {
         throw new APIException(
            ERROR_CODES.INVALID_AUDIO_FORMAT,
            "Audio ID is required",
            400,
         )
      }

      const body = c.req.valid("json")
      const result = await audioService.analyzeAudio(
         body.audioUrl,
         body.audioFilePath,
         body.topK,
      )

      return c.json(
         {
            success: true as const,
            data: result,
         },
         200,
      )
   } catch (error) {
      if (error instanceof APIException) {
         throw error
      }

      throw new APIException(
         ERROR_CODES.AI_ANALYSIS_FAILED,
         "Failed to analyze audio",
         500,
         error instanceof Error ? { message: error.message } : undefined,
      )
   }
})

export default app
