import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi"
import {
   ApiSuccessResponseSchema,
   AudioUploadResultSchema,
   ERROR_CODES,
} from "@sonory/shared-types"
import type { Context } from "hono"
import type { Env, Variables } from "../index"
import {
   AudioFileSchema,
   errorResponses,
   requiresSession,
} from "../lib/openapi"
import { requireAuth } from "../middleware/auth"
import { APIException } from "../middleware/error"
import { rateLimits } from "../middleware/rateLimit"
import { onOpenAPIValidationError } from "../middleware/validation"
import { AudioService } from "../services/audio.service"

const app = new OpenAPIHono<{ Bindings: Env; Variables: Variables }>({
   defaultHook: onOpenAPIValidationError,
})

const uploadRoute = createRoute({
   method: "post",
   path: "/upload",
   tags: ["Audio"],
   summary: "音声ファイルアップロード",
   description: "音声ファイルを直接アップロード（FormData）",
   middleware: [rateLimits.audioUpload, requireAuth],
   security: requiresSession,
   request: {
      body: {
         required: true,
         content: {
            "multipart/form-data": {
               schema: z.object({
                  audio: AudioFileSchema,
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
      ...errorResponses(400, 401, 403, 429, 500),
   },
})

app.openapi(uploadRoute, async (c) => {
   const audioService = new AudioService(
      c as unknown as Context<{ Bindings: Env; Variables: Variables }>,
   )

   try {
      const file = c.req.valid("form").audio

      if (file.size === 0) {
         throw new APIException(
            ERROR_CODES.INVALID_AUDIO_FORMAT,
            "Audio file cannot be empty",
            400,
         )
      }

      const result = await audioService.uploadAudio(file)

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

export default app
