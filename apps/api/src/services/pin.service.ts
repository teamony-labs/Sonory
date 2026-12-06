import {
   type CreatePinRequest,
   ERROR_CODES,
   type LocationCoordinates,
   type NearbyPinsQuery,
   type SearchPinsQuery,
   type SoundPinAPI,
   type UpdatePinRequest,
} from "@sonory/shared-types"
import type { Context } from "hono"
import { getBroadcastGeoCellNames } from "../durable-objects/geo-cell"
import { APIException } from "../middleware/error"
import { PinRepository } from "../repositories/pin.repository"
import type {
   SoundPinAiAnalysisJson,
   SoundPinCreateInput,
   SoundPinUpdateInput,
} from "../types/database"
import type { Env, Variables } from "../types/env"
import { BaseService } from "./base.service"

/**
 * 音声ピンのビジネスロジックを管理するサービス（D1 + R2 + Durable Objects）
 */
export class PinService extends BaseService {
   private readonly repository: PinRepository

   constructor(ctx: Context<{ Bindings: Env; Variables: Variables }>) {
      super(ctx)
      this.repository = new PinRepository(this.env.DB, this.requestId)
   }

   protected getServiceName(): string {
      return "PinService"
   }

   async createPin(request: CreatePinRequest): Promise<SoundPinAPI> {
      this.validateLocation(request.location)

      if (request.audio) {
         this.validateAudioMetadata(request.audio)
      } else if (!request.audio_file_path) {
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Either audio or audio_file_path must be provided",
            400,
         )
      }

      if (!this.userId) {
         throw new APIException(
            ERROR_CODES.UNAUTHORIZED,
            "認証セッションが必要です",
            401,
         )
      }

      const pinInput = this.toCreateInput(request, this.userId)
      this.assertOwnedAudioKey(pinInput.audioKey, this.userId)
      const createdPin = await this.repository.create(pinInput)

      this.broadcastPinCreated(createdPin)
      return createdPin
   }

   async getPinById(id: string): Promise<SoundPinAPI | null> {
      return this.repository.findById(id, this.userId)
   }

   async updatePin(
      id: string,
      request: UpdatePinRequest,
   ): Promise<SoundPinAPI | null> {
      if (!this.userId) {
         throw new APIException(
            ERROR_CODES.UNAUTHORIZED,
            "認証セッションが必要です",
            401,
         )
      }

      const updateInput: SoundPinUpdateInput = {
         ...(request.title !== undefined ? { title: request.title } : {}),
         ...(request.status !== undefined ? { status: request.status } : {}),
         ...(request.aiAnalysis !== undefined
            ? { aiAnalysisResult: this.toAnalysisResult(request.aiAnalysis) }
            : {}),
      }

      return this.repository.update(id, this.userId, updateInput)
   }

   async deletePin(id: string): Promise<boolean> {
      if (!this.userId) {
         throw new APIException(
            ERROR_CODES.UNAUTHORIZED,
            "認証セッションが必要です",
            401,
         )
      }

      return this.repository.delete(id, this.userId)
   }

   async getNearbyPins(query: NearbyPinsQuery): Promise<SoundPinAPI[]> {
      this.validateBounds(query.bounds)
      return this.repository.findWithinBounds(query, this.userId)
   }

   async searchPins(query: SearchPinsQuery): Promise<SoundPinAPI[]> {
      return this.repository.search(query, this.userId)
   }

   async getUserPins(userId: string): Promise<SoundPinAPI[]> {
      if (this.userId !== userId) {
         throw new APIException(
            ERROR_CODES.FORBIDDEN,
            "Cannot access another user's pins",
            403,
         )
      }

      return this.repository.findByUserId(userId)
   }

   /**
    * ピンの音声配信用 URL を返す（可視性チェック済み）
    */
   async getAudioUrl(id: string): Promise<{ url: string; expiresAt: string }> {
      await this.resolveVisibleAudioKey(id)

      return {
         url: `/api/pins/${id}/audio`,
         expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      }
   }

   /**
    * ピンの音声を R2 から直接取得する（可視性チェック・Range 対応済み）
    */
   async getAudioObject(
      id: string,
      rangeHeaders?: Headers,
   ): Promise<
      | { object: R2ObjectBody; unsatisfiable?: false }
      | { unsatisfiable: true; size: number }
   > {
      const filePath = await this.resolveVisibleAudioKey(id)
      const hasRangeHeader = Boolean(rangeHeaders?.get("range"))

      let object: R2ObjectBody | null
      try {
         object = await this.env.AUDIO_BUCKET.get(
            filePath,
            hasRangeHeader && rangeHeaders
               ? { range: rangeHeaders }
               : undefined,
         )
      } catch (error) {
         if (hasRangeHeader) {
            const head = await this.env.AUDIO_BUCKET.head(filePath)
            if (!head) {
               throw new APIException(
                  ERROR_CODES.STORAGE_ERROR,
                  "Audio file not found in storage",
                  404,
               )
            }
            return { unsatisfiable: true, size: head.size }
         }
         throw error
      }

      if (!object) {
         throw new APIException(
            ERROR_CODES.STORAGE_ERROR,
            "Audio file not found in storage",
            404,
         )
      }

      return { object }
   }

   async reportPin(id: string, reason: string): Promise<boolean> {
      return this.repository.report(id, this.userId, reason)
   }

   private async resolveVisibleAudioKey(id: string): Promise<string> {
      const source = await this.repository.findAudioSource(id)
      const isOwner =
         source !== null &&
         this.userId !== undefined &&
         source.userId === this.userId
      const isVisible =
         source !== null && (source.status === "active" || isOwner)

      if (!source || !isVisible) {
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Pin not found",
            404,
         )
      }

      if (!source.filePath) {
         throw new APIException(
            ERROR_CODES.STORAGE_ERROR,
            "Audio file path could not be determined",
            500,
         )
      }

      return source.filePath
   }

   private broadcastPinCreated(pin: SoundPinAPI): void {
      if (!this.env.PIN_BROADCASTER) {
         return
      }

      const cellNames = getBroadcastGeoCellNames(
         pin.location.lat,
         pin.location.lng,
      )
      const payload = {
         type: "new_pin" as const,
         pin: {
            id: pin.id,
            location: {
               lat: pin.location.lat,
               lng: pin.location.lng,
            },
            ...(pin.title ? { title: pin.title } : {}),
            ...(pin.aiAnalysis?.categories.topic
               ? { primaryLabel: pin.aiAnalysis.categories.topic }
               : {}),
            ...(pin.aiAnalysis?.categories.confidence !== undefined
               ? { confidence: pin.aiAnalysis.categories.confidence }
               : {}),
            createdAt: pin.createdAt,
         },
      }

      const broadcastPromise = Promise.allSettled(
         cellNames.map((cellName) => {
            const stub = this.env.PIN_BROADCASTER.getByName(cellName)
            return stub.broadcastPinCreated(payload).catch((error) => {
               this.log("warn", "Failed to broadcast pin creation", {
                  pinId: pin.id,
                  cellName,
                  error: error instanceof Error ? error.message : String(error),
               })
            })
         }),
      )

      try {
         this.ctx.executionCtx.waitUntil(broadcastPromise)
      } catch {
         // テスト環境等で executionCtx が存在しない場合はそのまま非同期実行
      }
   }

   private validateBounds(bounds: NearbyPinsQuery["bounds"]): void {
      if (bounds.north <= bounds.south) {
         throw new APIException(
            ERROR_CODES.INVALID_LOCATION,
            "Invalid bounds: north must be greater than south",
            400,
         )
      }

      if (
         bounds.east <= bounds.west &&
         bounds.east >= -180 &&
         bounds.west <= 180
      ) {
         throw new APIException(
            ERROR_CODES.INVALID_LOCATION,
            "Invalid bounds: east must be greater than west (except when crossing the dateline)",
            400,
         )
      }

      if (
         bounds.north > 90 ||
         bounds.south < -90 ||
         bounds.east > 180 ||
         bounds.west < -180
      ) {
         throw new APIException(
            ERROR_CODES.LOCATION_OUT_OF_BOUNDS,
            "Bounds exceed valid geographic coordinates",
            400,
         )
      }
   }

   private validateLocation(location: LocationCoordinates): void {
      if (location.lat < -90 || location.lat > 90) {
         throw new APIException(
            ERROR_CODES.INVALID_LOCATION,
            "Invalid latitude: must be between -90 and 90",
            400,
         )
      }

      if (location.lng < -180 || location.lng > 180) {
         throw new APIException(
            ERROR_CODES.INVALID_LOCATION,
            "Invalid longitude: must be between -180 and 180",
            400,
         )
      }

      if (location.accuracy !== undefined && location.accuracy <= 0) {
         throw new APIException(
            ERROR_CODES.INVALID_LOCATION,
            "Invalid accuracy: must be positive",
            400,
         )
      }
   }

   private validateAudioMetadata(audio: {
      url: string
      duration: number
      format: "webm" | "mp3" | "wav"
   }): void {
      if (!audio.url || audio.url.trim() === "") {
         throw new APIException(
            ERROR_CODES.INVALID_AUDIO_FORMAT,
            "Audio URL is required",
            400,
         )
      }

      if (audio.duration < 9.9 || audio.duration > 600) {
         throw new APIException(
            ERROR_CODES.AUDIO_DURATION_INVALID,
            "Audio duration must be between 9.9 and 600 seconds",
            400,
         )
      }

      const validFormats = ["webm", "mp3", "wav"] as const
      if (!validFormats.includes(audio.format)) {
         throw new APIException(
            ERROR_CODES.INVALID_AUDIO_FORMAT,
            `Invalid audio format: must be one of ${validFormats.join(", ")}`,
            400,
         )
      }
   }

   private assertOwnedAudioKey(audioKey: string, userId: string): void {
      if (!audioKey) {
         throw new APIException(
            ERROR_CODES.INVALID_AUDIO_FORMAT,
            "Audio file path is required",
            400,
         )
      }

      if (
         audioKey.split("/").includes("..") ||
         !audioKey.startsWith(`${userId}/`)
      ) {
         throw new APIException(
            ERROR_CODES.FORBIDDEN,
            "他のユーザーの音声ファイルは使用できません",
            403,
         )
      }
   }

   private extractAudioKey(request: CreatePinRequest): string {
      if (request.audio_file_path) {
         return request.audio_file_path
      }
      if (request.audio?.filePath) {
         return request.audio.filePath
      }
      const url = request.audio?.url ?? ""
      if (url.startsWith("storage://")) {
         const match = url.match(/^storage:\/\/[^/]+\/(.+)$/)
         if (match?.[1]) {
            return match[1]
         }
      }
      return url
   }

   private toAnalysisResult(
      analysis: CreatePinRequest["aiAnalysis"],
   ): SoundPinAiAnalysisJson | null {
      if (!analysis) {
         return null
      }

      return {
         transcription: analysis.transcription,
         topic: analysis.categories.topic,
         emotion: analysis.categories.emotion,
         language: analysis.categories.language,
         confidence: analysis.categories.confidence,
         ...(analysis.summary ? { summary: analysis.summary } : {}),
         analyzed_at: new Date().toISOString(),
      }
   }

   private toCreateInput(
      request: CreatePinRequest,
      userId: string,
   ): SoundPinCreateInput {
      const weather = request.weather ?? request.metadata?.weather
      const timeTag = request.timeTag ?? request.metadata?.timeTag ?? null
      const title =
         request.title ??
         request.metadata?.title ??
         request.aiAnalysis?.categories.topic ??
         null
      const deviceInfo =
         request.deviceInfo ?? request.metadata?.deviceInfo ?? null

      return {
         userId,
         lat: request.location.lat,
         lng: request.location.lng,
         accuracy: request.location.accuracy ?? null,
         audioKey: this.extractAudioKey(request),
         audioDuration:
            request.audio?.duration ?? request.metadata?.duration ?? 10,
         audioFormat: request.audio?.format ?? "webm",
         weatherTemperature: weather?.temperature ?? null,
         weatherCondition: weather?.condition ?? null,
         weatherWindSpeed: weather?.windSpeed ?? null,
         weatherHumidity: weather?.humidity ?? null,
         timeTag,
         aiAnalysisResult: this.toAnalysisResult(request.aiAnalysis),
         status: "active",
         title,
         deviceInfo,
      }
   }
}
