import {
   ERROR_CODES,
   type NearbyPinsQuery,
   type SoundPinAPI,
} from "@sonory/shared-types"
import { and, desc, eq, gte, inArray, lte, ne, or, sql } from "drizzle-orm"
import { type DrizzleD1Database, drizzle } from "drizzle-orm/d1"
import * as schema from "../db/schema"
import { type SoundPinRow, soundPins } from "../db/schema"
import { APIException } from "../middleware/error"
import type {
   SoundPinAiAnalysisJson,
   SoundPinCreateInput,
} from "../types/database"
import { logger } from "../utils/logger"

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

   constructor(
      d1: D1Database,
      private readonly requestId?: string,
   ) {
      this.db = drizzle(d1, { schema })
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
         // deviceInfo は User-Agent など端末の指紋になりうるので所有者にだけ返す
         ...(isOwner && row.deviceInfo !== null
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

         logger.info("Pin created", {
            pinId: id,
            requestId: this.requestId,
         })

         return this.toDomainModel(row, input.userId)
      } catch (error) {
         logger.error("Failed to create pin", {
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
         logger.error("Failed to find audio source", {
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
         logger.error("Failed to delete pin", {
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
         const conditions = [
            eq(soundPins.status, "active"),
            gte(soundPins.lat, query.bounds.south),
            lte(soundPins.lat, query.bounds.north),
            gte(soundPins.lng, query.bounds.west),
            lte(soundPins.lng, query.bounds.east),
         ]

         if (query.categories && query.categories.length > 0) {
            const topicExpr = sql<
               string | null
            >`json_extract(${soundPins.aiAnalysisResult}, '$.topic')`
            const categoryCondition = or(
               inArray(topicExpr, query.categories),
               inArray(soundPins.title, query.categories),
            )
            if (categoryCondition) {
               conditions.push(categoryCondition)
            }
         }

         const rows = await this.db
            .select()
            .from(soundPins)
            .where(and(...conditions))
            .orderBy(desc(soundPins.createdAt))
            .limit(limit)

         return rows.map((row) => this.toDomainModel(row, currentUserId))
      } catch (error) {
         logger.error("Failed to find pins within bounds", {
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
}
