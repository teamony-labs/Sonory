import {
   ERROR_CODES,
   type NearbyPinsQuery,
   type SearchPinsQuery,
   type SoundPinAPI,
} from "@sonory/shared-types"
import { and, desc, eq, gte, lte, ne } from "drizzle-orm"
import { type DrizzleD1Database, drizzle } from "drizzle-orm/d1"
import * as schema from "../db/schema"
import { pinReports, type SoundPinRow, soundPins } from "../db/schema"
import { APIException } from "../middleware/error"
import type {
   SoundPinAiAnalysisJson,
   SoundPinCreateInput,
   SoundPinUpdateInput,
} from "../types/database"
import { Logger } from "../utils/logger"

export interface PinAudioSource {
   userId: string | null
   status: "active" | "processing" | "deleted" | "reported"
   filePath: string | null
}

/**
 * Cloudflare D1 + Drizzle ORM による音声ピンリポジトリ
 */
export class PinRepository {
   private readonly db: DrizzleD1Database<typeof schema>
   private readonly logger: Logger

   constructor(
      d1: D1Database,
      private readonly requestId?: string,
   ) {
      this.db = drizzle(d1, { schema })
      this.logger = new Logger("INFO")
   }

   private parseAiAnalysis(raw: string | null): SoundPinAiAnalysisJson {
      if (!raw) {
         return {}
      }
      try {
         return JSON.parse(raw) as SoundPinAiAnalysisJson
      } catch {
         return {}
      }
   }

   private toDomainModel(
      row: SoundPinRow,
      currentUserId?: string,
   ): SoundPinAPI {
      const aiAnalysis = this.parseAiAnalysis(row.aiAnalysisResult)
      const isOwner =
         currentUserId !== undefined &&
         row.userId !== null &&
         row.userId === currentUserId

      return {
         id: row.id,
         isOwner,
         location: {
            lat: row.lat,
            lng: row.lng,
            ...(row.accuracy !== null ? { accuracy: row.accuracy } : {}),
         },
         audio: {
            duration: row.audioDuration,
            format: row.audioFormat,
         },
         ...(row.weatherTemperature !== null
            ? {
                 weather: {
                    temperature: row.weatherTemperature,
                    ...(row.weatherCondition !== null
                       ? { condition: row.weatherCondition }
                       : {}),
                    ...(row.weatherWindSpeed !== null
                       ? { windSpeed: row.weatherWindSpeed }
                       : {}),
                    ...(row.weatherHumidity !== null
                       ? { humidity: row.weatherHumidity }
                       : {}),
                 },
              }
            : {}),
         ...(row.timeTag !== null ? { timeTag: row.timeTag } : {}),
         aiAnalysis: {
            transcription: aiAnalysis.transcription || "",
            categories: {
               emotion: aiAnalysis.emotion || "neutral",
               topic: aiAnalysis.topic || "unknown",
               language: aiAnalysis.language || "ja",
               confidence: aiAnalysis.confidence || 0,
            },
            ...(aiAnalysis.summary ? { summary: aiAnalysis.summary } : {}),
         },
         status: row.status,
         ...(row.title !== null ? { title: row.title } : {}),
         ...(row.deviceInfo !== null
            ? { metadata: { deviceInfo: row.deviceInfo } }
            : {}),
         createdAt: row.createdAt,
         updatedAt: row.updatedAt,
      }
   }

   async create(input: SoundPinCreateInput): Promise<SoundPinAPI> {
      try {
         const now = new Date().toISOString()
         const id = crypto.randomUUID()

         const row: SoundPinRow = {
            id,
            userId: input.userId,
            lat: input.lat,
            lng: input.lng,
            accuracy: input.accuracy,
            audioKey: input.audioKey,
            audioDuration: input.audioDuration,
            audioFormat: input.audioFormat,
            weatherTemperature: input.weatherTemperature,
            weatherCondition: input.weatherCondition,
            weatherWindSpeed: input.weatherWindSpeed,
            weatherHumidity: input.weatherHumidity,
            timeTag: input.timeTag,
            aiAnalysisResult: input.aiAnalysisResult
               ? JSON.stringify(input.aiAnalysisResult)
               : null,
            status: input.status,
            title: input.title,
            deviceInfo: input.deviceInfo,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
         }

         await this.db.insert(soundPins).values(row)

         this.logger.info("Pin created", {
            pinId: id,
            requestId: this.requestId,
         })

         return this.toDomainModel(row, input.userId)
      } catch (error) {
         this.logger.error("Failed to create pin", {
            error: error instanceof Error ? error.message : String(error),
            requestId: this.requestId,
         })
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Failed to create pin",
            500,
            error instanceof Error ? { message: error.message } : undefined,
         )
      }
   }

   async findById(
      id: string,
      currentUserId?: string,
   ): Promise<SoundPinAPI | null> {
      try {
         const rows = await this.db
            .select()
            .from(soundPins)
            .where(and(eq(soundPins.id, id), ne(soundPins.status, "deleted")))
            .limit(1)

         const row = rows[0]
         if (!row) {
            return null
         }

         const isOwner =
            currentUserId !== undefined && row.userId === currentUserId
         if (row.status !== "active" && !isOwner) {
            return null
         }

         return this.toDomainModel(row, currentUserId)
      } catch (error) {
         this.logger.error("Failed to find pin by ID", {
            error: error instanceof Error ? error.message : String(error),
            pinId: id,
            requestId: this.requestId,
         })
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Failed to find pin",
            500,
            error instanceof Error ? { message: error.message } : undefined,
         )
      }
   }

   async findAudioSource(id: string): Promise<PinAudioSource | null> {
      try {
         const rows = await this.db
            .select({
               userId: soundPins.userId,
               status: soundPins.status,
               audioKey: soundPins.audioKey,
            })
            .from(soundPins)
            .where(eq(soundPins.id, id))
            .limit(1)

         const row = rows[0]
         if (!row) {
            return null
         }

         return {
            userId: row.userId,
            status: row.status,
            filePath: row.audioKey || null,
         }
      } catch (error) {
         this.logger.error("Failed to find audio source", {
            error: error instanceof Error ? error.message : String(error),
            pinId: id,
            requestId: this.requestId,
         })
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Failed to find audio source",
            500,
         )
      }
   }

   async update(
      id: string,
      ownerUserId: string,
      input: SoundPinUpdateInput,
   ): Promise<SoundPinAPI | null> {
      try {
         const now = new Date().toISOString()
         const updateValues: Partial<typeof soundPins.$inferInsert> = {
            updatedAt: now,
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.aiAnalysisResult !== undefined
               ? {
                    aiAnalysisResult: input.aiAnalysisResult
                       ? JSON.stringify(input.aiAnalysisResult)
                       : null,
                 }
               : {}),
         }

         const rows = await this.db
            .update(soundPins)
            .set(updateValues)
            .where(
               and(
                  eq(soundPins.id, id),
                  eq(soundPins.userId, ownerUserId),
                  ne(soundPins.status, "deleted"),
               ),
            )
            .returning()

         const updated = rows[0]
         if (!updated) {
            return null
         }

         return this.toDomainModel(updated, ownerUserId)
      } catch (error) {
         this.logger.error("Failed to update pin", {
            error: error instanceof Error ? error.message : String(error),
            pinId: id,
            requestId: this.requestId,
         })
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Failed to update pin",
            500,
            error instanceof Error ? { message: error.message } : undefined,
         )
      }
   }

   async delete(id: string, ownerUserId: string): Promise<boolean> {
      try {
         const now = new Date().toISOString()
         const rows = await this.db
            .update(soundPins)
            .set({
               status: "deleted",
               deletedAt: now,
               updatedAt: now,
            })
            .where(
               and(
                  eq(soundPins.id, id),
                  eq(soundPins.userId, ownerUserId),
                  ne(soundPins.status, "deleted"),
               ),
            )
            .returning({ id: soundPins.id })

         return rows.length > 0
      } catch (error) {
         this.logger.error("Failed to delete pin", {
            error: error instanceof Error ? error.message : String(error),
            pinId: id,
            requestId: this.requestId,
         })
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Failed to delete pin",
            500,
            error instanceof Error ? { message: error.message } : undefined,
         )
      }
   }

   async findWithinBounds(
      query: NearbyPinsQuery,
      currentUserId?: string,
   ): Promise<SoundPinAPI[]> {
      try {
         const limit = query.limit ?? 50
         const rows = await this.db
            .select()
            .from(soundPins)
            .where(
               and(
                  eq(soundPins.status, "active"),
                  gte(soundPins.lat, query.bounds.south),
                  lte(soundPins.lat, query.bounds.north),
                  gte(soundPins.lng, query.bounds.west),
                  lte(soundPins.lng, query.bounds.east),
               ),
            )
            .orderBy(desc(soundPins.createdAt))
            .limit(limit)

         let filtered = rows
         if (query.categories && query.categories.length > 0) {
            const categorySet = new Set(query.categories)
            filtered = rows.filter((row) => {
               const analysis = this.parseAiAnalysis(row.aiAnalysisResult)
               return (
                  (analysis.topic !== undefined &&
                     categorySet.has(analysis.topic)) ||
                  (row.title !== null && categorySet.has(row.title))
               )
            })
         }

         return filtered.map((row) => this.toDomainModel(row, currentUserId))
      } catch (error) {
         this.logger.error("Failed to find pins within bounds", {
            error: error instanceof Error ? error.message : String(error),
            bounds: query.bounds,
            requestId: this.requestId,
         })
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Failed to find pins",
            500,
            error instanceof Error ? { message: error.message } : undefined,
         )
      }
   }

   async search(
      query: SearchPinsQuery,
      currentUserId?: string,
   ): Promise<SoundPinAPI[]> {
      try {
         const conditions = [eq(soundPins.status, "active")]

         if (query.location) {
            const latDelta = query.location.radius / 111
            const lngDelta =
               query.location.radius /
               (111 *
                  Math.max(Math.cos((query.location.lat * Math.PI) / 180), 0.1))
            conditions.push(
               gte(soundPins.lat, query.location.lat - latDelta),
               lte(soundPins.lat, query.location.lat + latDelta),
               gte(soundPins.lng, query.location.lng - lngDelta),
               lte(soundPins.lng, query.location.lng + lngDelta),
            )
         }

         if (query.timeRange) {
            conditions.push(
               gte(soundPins.createdAt, query.timeRange.start),
               lte(soundPins.createdAt, query.timeRange.end),
            )
         }

         const rows = await this.db
            .select()
            .from(soundPins)
            .where(and(...conditions))
            .orderBy(desc(soundPins.createdAt))
            .limit(query.limit ?? 50)
            .offset(query.offset ?? 0)

         let filtered = rows
         if (query.categories && query.categories.length > 0) {
            const categorySet = new Set(query.categories)
            filtered = filtered.filter((row) => {
               const analysis = this.parseAiAnalysis(row.aiAnalysisResult)
               return (
                  analysis.topic !== undefined &&
                  categorySet.has(analysis.topic)
               )
            })
         }

         if (query.weather && query.weather.length > 0) {
            const weatherSet = new Set(query.weather)
            filtered = filtered.filter(
               (row) =>
                  row.weatherCondition !== null &&
                  weatherSet.has(row.weatherCondition),
            )
         }

         return filtered.map((row) => this.toDomainModel(row, currentUserId))
      } catch (error) {
         this.logger.error("Failed to search pins", {
            error: error instanceof Error ? error.message : String(error),
            requestId: this.requestId,
         })
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Failed to search pins",
            500,
            error instanceof Error ? { message: error.message } : undefined,
         )
      }
   }

   async findByUserId(userId: string): Promise<SoundPinAPI[]> {
      try {
         const rows = await this.db
            .select()
            .from(soundPins)
            .where(
               and(
                  eq(soundPins.userId, userId),
                  ne(soundPins.status, "deleted"),
               ),
            )
            .orderBy(desc(soundPins.createdAt))

         return rows.map((row) => this.toDomainModel(row, userId))
      } catch (error) {
         this.logger.error("Failed to find user pins", {
            error: error instanceof Error ? error.message : String(error),
            userId,
            requestId: this.requestId,
         })
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Failed to find user pins",
            500,
         )
      }
   }

   async report(
      pinId: string,
      reporterUserId: string | undefined,
      reason: string,
   ): Promise<boolean> {
      try {
         const existing = await this.db
            .select({ id: soundPins.id })
            .from(soundPins)
            .where(
               and(eq(soundPins.id, pinId), ne(soundPins.status, "deleted")),
            )
            .limit(1)

         if (!existing[0]) {
            return false
         }

         await this.db.insert(pinReports).values({
            id: crypto.randomUUID(),
            pinId,
            reporterUserId: reporterUserId ?? null,
            reason,
            createdAt: new Date().toISOString(),
         })

         return true
      } catch (error) {
         this.logger.error("Failed to report pin", {
            error: error instanceof Error ? error.message : String(error),
            pinId,
            requestId: this.requestId,
         })
         throw new APIException(
            ERROR_CODES.DATABASE_ERROR,
            "Failed to report pin",
            500,
         )
      }
   }
}
