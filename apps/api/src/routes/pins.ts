import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi"
import {
   ApiSuccessResponseSchema,
   ApiSuccessWithMetaResponseSchema,
   CreatePinRequestSchema,
   ERROR_CODES,
   LocationCoordinatesSchema,
   type NearbyPinsQuery,
   NearbyPinsQueryParamsSchema,
   PinAudioUrlSchema,
   SoundPinApiSchema,
   UploadPinMetadataSchema,
} from "@sonory/shared-types"
import {
   AudioFileSchema,
   acceptsSession,
   errorResponses,
   requiresSession,
} from "../lib/openapi"
import { optionalAuth, requireAuth } from "../middleware/auth"
import { APIException, BACKEND_ERROR_CODES } from "../middleware/error"
import { rateLimits } from "../middleware/rateLimit"
import { onOpenAPIValidationError } from "../middleware/validation"
import { AudioService } from "../services/audio.service"
import { PinService } from "../services/pin.service"
import type { Env, Variables } from "../types/api"
import {
   buildAudioStreamResponse,
   buildRangeNotSatisfiableResponse,
} from "../utils/audio-range"
import { logger } from "../utils/logger"

type CreatePinRequest = Parameters<PinService["createPin"]>[0]

/**
 * multipart の JSON 文字列フィールドをパースして zod で検証する。
 * パース失敗も検証失敗も 400 にまとめ、入力値や内部の例外メッセージを返さない。
 */
function parseJsonField<T>(
   raw: string | undefined,
   schema: {
      safeParse: (
         value: unknown,
      ) => { success: true; data: T } | { success: false; error: unknown }
   },
   field: string,
   code: string,
): T {
   let parsed: unknown
   try {
      parsed = raw === undefined || raw === "" ? {} : JSON.parse(raw)
   } catch {
      throw new APIException(code, `${field} が JSON として不正です`, 400)
   }

   const result = schema.safeParse(parsed)
   if (!result.success) {
      throw new APIException(code, `${field} の形式が不正です`, 400)
   }
   return result.data
}

const app = new OpenAPIHono<{ Bindings: Env; Variables: Variables }>({
   defaultHook: onOpenAPIValidationError,
})

const createPinRoute = createRoute({
   method: "post",
   path: "/",
   middleware: [rateLimits.createPin, requireAuth],
   security: requiresSession,
   tags: ["Pins"],
   summary: "ピン作成",
   description: "新しい音声ピンを作成",
   request: {
      body: {
         required: true,
         content: {
            "application/json": { schema: CreatePinRequestSchema },
         },
      },
   },
   responses: {
      200: {
         content: {
            "application/json": {
               schema: ApiSuccessResponseSchema(SoundPinApiSchema),
            },
         },
         description: "作成されたピン",
      },
      ...errorResponses(400, 401, 403, 429, 500),
   },
})

const uploadPinRoute = createRoute({
   method: "post",
   path: "/upload",
   middleware: [rateLimits.audioUpload, requireAuth],
   security: requiresSession,
   tags: ["Pins"],
   summary: "音声アップロード付きピン作成",
   description: "音声ファイルをアップロードしてピンを作成",
   request: {
      body: {
         required: true,
         content: {
            "multipart/form-data": {
               schema: z.object({
                  audio: AudioFileSchema,
                  location: z.string(),
                  metadata: z.string().optional(),
               }),
            },
         },
      },
   },
   responses: {
      200: {
         content: {
            "application/json": {
               schema: ApiSuccessResponseSchema(SoundPinApiSchema),
            },
         },
         description: "作成されたピン",
      },
      ...errorResponses(400, 401, 403, 429, 500),
   },
})

const nearbyPinsRoute = createRoute({
   method: "get",
   path: "/nearby",
   middleware: [rateLimits.getPins, optionalAuth],
   security: acceptsSession,
   tags: ["Pins"],
   summary: "周辺ピン取得",
   description: "指定された境界内のピンを取得",
   request: {
      query: NearbyPinsQueryParamsSchema,
   },
   responses: {
      200: {
         content: {
            "application/json": {
               schema: ApiSuccessWithMetaResponseSchema(
                  z.array(SoundPinApiSchema),
               ),
            },
         },
         description: "周辺ピン一覧",
      },
      ...errorResponses(400, 429, 500),
   },
})

const getAudioUrlRoute = createRoute({
   method: "get",
   path: "/{id}/audio-url",
   middleware: [rateLimits.getAudioUrl, optionalAuth],
   security: acceptsSession,
   tags: ["Pins"],
   summary: "音声URL取得",
   description: "ピンの音声配信URLを取得",
   request: {
      params: z.object({
         id: z.string().uuid(),
      }),
   },
   responses: {
      200: {
         content: {
            "application/json": {
               schema: ApiSuccessResponseSchema(PinAudioUrlSchema),
            },
         },
         description: "音声の配信URL",
      },
      ...errorResponses(400, 404, 429, 500),
   },
})

const streamAudioRoute = createRoute({
   method: "get",
   path: "/{id}/audio",
   middleware: [rateLimits.getAudioUrl, optionalAuth],
   security: acceptsSession,
   tags: ["Pins"],
   summary: "音声ファイル配信",
   description: "R2 に保存されたピンの音声データを配信する",
   request: {
      params: z.object({
         id: z.string().uuid(),
      }),
   },
   responses: {
      200: {
         description: "音声データ",
      },
      206: {
         description: "音声データ（部分取得）",
      },
      416: {
         description: "要求されたバイト範囲が不正",
      },
      ...errorResponses(400, 404, 429, 500),
   },
})

const deletePinRoute = createRoute({
   method: "delete",
   path: "/{id}",
   middleware: [rateLimits.default, requireAuth],
   security: requiresSession,
   tags: ["Pins"],
   summary: "ピン削除",
   description: "ピンを削除",
   request: {
      params: z.object({
         id: z.string(),
      }),
   },
   responses: {
      200: {
         content: {
            "application/json": {
               schema: ApiSuccessResponseSchema(
                  z.object({ deleted: z.boolean() }),
               ),
            },
         },
         description: "削除結果",
      },
      ...errorResponses(400, 401, 403, 404, 429, 500),
   },
})

app.openapi(createPinRoute, async (c) => {
   const service = new PinService(c)
   const data = c.req.valid("json") as CreatePinRequest

   const pin = await service.createPin(data)

   return c.json(
      {
         success: true as const,
         data: pin,
      },
      200,
   )
})

app.openapi(uploadPinRoute, async (c) => {
   const service = new PinService(c)
   const audioService = new AudioService(c)

   const {
      audio: audioFile,
      location: locationStr,
      metadata: metadataStr,
   } = c.req.valid("form")

   const location = parseJsonField(
      locationStr,
      LocationCoordinatesSchema,
      "location",
      ERROR_CODES.INVALID_LOCATION,
   )
   const metadata = parseJsonField(
      metadataStr,
      UploadPinMetadataSchema,
      "metadata",
      BACKEND_ERROR_CODES.INVALID_REQUEST,
   )

   logger.info("音声ファイルアップロード開始", {
      fileName: audioFile.name,
      fileSize: audioFile.size,
      fileType: audioFile.type,
   })

   const uploadResult = await audioService.uploadAudio(audioFile)

   logger.info("音声ファイルアップロード完了", {
      audioId: uploadResult.audioId,
      audioUrl: uploadResult.audioUrl,
   })

   let audioFormat: "webm" | "mp3" | "wav" = "webm"
   if (audioFile.type.includes("mp3")) {
      audioFormat = "mp3"
   } else if (audioFile.type.includes("wav")) {
      audioFormat = "wav"
   }

   const pinData = {
      location: {
         lat: location.lat,
         lng: location.lng,
         accuracy: location.accuracy,
      },
      audio: {
         url: uploadResult.audioUrl,
         duration: metadata.duration ?? 10,
         format: audioFormat,
      },
      audio_file_path: uploadResult.audioFilePath,
      // クライアントが metadata に載せてきた解析結果を保存する
      ...(metadata.aiAnalysis ? { aiAnalysis: metadata.aiAnalysis } : {}),
      weather: metadata.weather,
      timeTag: metadata.timeTag,
      title: metadata.title,
      deviceInfo: metadata.deviceInfo,
   }

   const pin = await service.createPin(pinData)

   return c.json(
      {
         success: true as const,
         data: pin,
      },
      200,
   )
})

app.openapi(nearbyPinsRoute, async (c) => {
   const service = new PinService(c)
   const validated = c.req.valid("query")

   const nearbyQuery: NearbyPinsQuery = {
      bounds: {
         north: validated.north,
         south: validated.south,
         east: validated.east,
         west: validated.west,
      },
      limit: validated.limit ?? 50,
      categories: validated.categories,
   }

   const pins = await service.getNearbyPins(nearbyQuery)

   // 認証済みレスポンスにはユーザー固有の isOwner が含まれるため共有キャッシュに載せない
   const isAuthenticated = c.get("userId") !== undefined
   c.header("Vary", "Cookie")
   c.header(
      "Cache-Control",
      isAuthenticated
         ? "private, no-store"
         : "public, s-maxage=120, stale-while-revalidate=300",
   )
   c.header("X-API-Version", "1.0")
   c.header("X-Response-Time", Date.now().toString())

   return c.json(
      {
         success: true as const,
         data: pins,
         meta: {
            count: pins.length,
            bounds: nearbyQuery.bounds,
            limit: nearbyQuery.limit,
         },
      },
      200,
   )
})

app.openapi(getAudioUrlRoute, async (c) => {
   const service = new PinService(c)
   const { id } = c.req.valid("param")

   const audio = await service.getAudioUrl(id)

   return c.json(
      {
         success: true as const,
         data: audio,
      },
      200,
   )
})

app.openapi(streamAudioRoute, async (c) => {
   const service = new PinService(c)
   const { id } = c.req.valid("param")
   const rangeHeader = c.req.header("range")

   const result = await service.getAudioObject(
      id,
      rangeHeader ? c.req.raw.headers : undefined,
   )

   if (result.unsatisfiable) {
      return buildRangeNotSatisfiableResponse(result.size)
   }

   return buildAudioStreamResponse(result.object, rangeHeader)
})

app.openapi(deletePinRoute, async (c) => {
   const service = new PinService(c)
   const { id } = c.req.valid("param")

   const deleted = await service.deletePin(id)

   if (!deleted) {
      throw new APIException(ERROR_CODES.DATABASE_ERROR, "Pin not found", 404)
   }

   return c.json(
      {
         success: true as const,
         data: { deleted: true },
      },
      200,
   )
})

export default app
