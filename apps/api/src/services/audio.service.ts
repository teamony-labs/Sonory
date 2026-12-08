import type {
   AudioMetadata,
   AudioUploadResult,
   PythonAnalysisResult,
} from "@sonory/shared-types"
import { ERROR_CODES } from "@sonory/shared-types"
import { and, eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/d1"
import * as schema from "../db/schema"
import { soundPins } from "../db/schema"
import { APIException } from "../middleware/error"
import { normalizeAudioContentType } from "../utils/audio-content-type"
import { BaseService } from "./base.service"

const AUDIO_CONTENT_TYPES = {
   webm: "audio/webm",
   mp3: "audio/mpeg",
   wav: "audio/wav",
} as const

/**
 * 音声ファイル処理サービス（Cloudflare R2 + Python YAMNet）
 *
 * @description
 * R2 バケットへの音声アップロードと、
 * R2 から直接読み出した音声バイトを Python YAMNet サービスへ送る同期分析を提供する。
 */
export class AudioService extends BaseService {
   private readonly bucketName = "sonory-audio"
   private readonly maxFileSize = 10 * 1024 * 1024 // 10MB
   private readonly allowedFormats = ["webm", "mp3", "wav"] as const

   protected getServiceName(): string {
      return "AudioService"
   }

   /**
    * 音声ファイルを Cloudflare R2 にアップロードする
    */
   async uploadAudio(file: File): Promise<AudioUploadResult> {
      try {
         this.validateAudioFile(file)

         if (!this.userId) {
            throw new APIException(
               ERROR_CODES.UNAUTHORIZED,
               "認証セッションが必要です",
               401,
            )
         }

         const fileName = this.generateFileName(file, this.userId)
         const filePath = this.generateFilePath(fileName, this.userId)

         this.log("info", "Starting R2 audio upload", {
            fileName,
            filePath,
            fileSize: file.size,
            fileType: file.type,
         })

         const arrayBuffer = await file.arrayBuffer()
         await this.env.AUDIO_BUCKET.put(filePath, arrayBuffer, {
            httpMetadata: {
               contentType:
                  normalizeAudioContentType(file.type) ??
                  AUDIO_CONTENT_TYPES[this.detectAudioFormat(file)],
            },
         })

         const audioId = crypto.randomUUID()
         const placeholderUrl = `storage://${this.bucketName}/${filePath}`

         const metadata: AudioMetadata = {
            id: audioId,
            filename: fileName,
            size: file.size,
            format: this.detectAudioFormat(file),
            duration: 0,
            url: placeholderUrl,
            uploadedAt: new Date().toISOString(),
         }

         const result: AudioUploadResult = {
            audioId,
            audioUrl: placeholderUrl,
            audioFilePath: filePath,
            metadata,
         }

         this.log("info", "R2 audio upload completed", {
            audioFilePath: result.audioFilePath,
         })

         return result
      } catch (error) {
         this.log("error", "R2 audio upload failed", {
            error: error instanceof Error ? error.message : String(error),
         })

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
   }

   /**
    * R2 上の音声ファイルを読み出し、Python YAMNet サービスへ直接送信して同期分析する
    */
   async analyzeAudio(
      audioUrl: string,
      audioFilePath?: string,
      topK = 5,
   ): Promise<PythonAnalysisResult> {
      const filePath =
         audioFilePath ?? this.extractFilePathFromAudioUrl(audioUrl)

      if (!filePath) {
         throw new APIException(
            ERROR_CODES.INVALID_AUDIO_FORMAT,
            "Audio file path could not be resolved",
            400,
         )
      }

      if (
         filePath.split("/").includes("..") ||
         (this.userId && !filePath.startsWith(`${this.userId}/`))
      ) {
         throw new APIException(
            ERROR_CODES.FORBIDDEN,
            "他のユーザーの音声ファイルは分析できません",
            403,
         )
      }

      const object = await this.env.AUDIO_BUCKET.get(filePath)
      if (!object) {
         throw new APIException(
            ERROR_CODES.STORAGE_ERROR,
            "Audio file not found in storage",
            404,
         )
      }

      const audioBuffer = await object.arrayBuffer()
      const contentType = object.httpMetadata?.contentType ?? "audio/webm"
      const fileName = filePath.split("/").pop() ?? "audio.webm"

      return this.analyzeAudioBytesWithPython(
         audioBuffer,
         fileName,
         contentType,
         topK,
      )
   }

   /**
    * 音声を分析し、一致する D1 の sound_pins レコードへ結果を書き戻す
    */
   async analyzeAndWriteBackToPin(
      audioUrl: string,
      audioFilePath?: string,
      topK = 5,
   ): Promise<PythonAnalysisResult> {
      const result = await this.analyzeAudio(audioUrl, audioFilePath, topK)
      const resolvedFilePath =
         audioFilePath ?? this.extractFilePathFromAudioUrl(audioUrl)
      await this.writeBackToPin(resolvedFilePath, result)
      return result
   }

   /**
    * Python YAMNet サービスのファイルアップロード解析エンドポイントを呼ぶ
    */
   async analyzeAudioBytesWithPython(
      audioBuffer: ArrayBuffer,
      fileName: string,
      contentType: string,
      topK = 5,
   ): Promise<PythonAnalysisResult> {
      const pythonServiceUrl = this.env.PYTHON_AUDIO_ANALYZER_URL
      const timeout =
         Number.parseInt(this.env.PYTHON_AUDIO_ANALYZER_TIMEOUT, 10) || 30000

      if (!pythonServiceUrl) {
         throw new APIException(
            ERROR_CODES.AI_SERVICE_UNAVAILABLE,
            "Python Audio Analyzer service URL not configured",
            503,
         )
      }

      try {
         this.log("info", "Starting Python YAMNet upload analysis", {
            pythonServiceUrl,
            fileName,
            topK,
         })

         const formData = new FormData()
         formData.append(
            "file",
            new Blob([audioBuffer], { type: contentType }),
            fileName,
         )
         formData.append("top_k", String(topK))

         const response = await fetch(
            `${pythonServiceUrl.replace(/\/+$/, "")}/api/v1/analyze/audio/upload`,
            {
               method: "POST",
               headers: {
                  "User-Agent": "Sonory-API-Gateway/1.0",
               },
               body: formData,
               signal: AbortSignal.timeout(timeout),
            },
         )

         if (!response.ok) {
            const errorText = await response.text().catch(() => "Unknown error")
            this.log("error", "Python analysis HTTP error", {
               status: response.status,
               statusText: response.statusText,
               errorText,
            })

            throw new APIException(
               ERROR_CODES.AI_ANALYSIS_FAILED,
               `Python analysis failed: ${response.status} ${response.statusText}`,
               response.status,
            )
         }

         const analysisResult: PythonAnalysisResult = await response.json()

         this.log("info", "Python YAMNet analysis completed", {
            classificationsCount: analysisResult.classifications?.length || 0,
            primaryType: analysisResult.environment?.primary_type,
            processingTime: analysisResult.performance_metrics?.total_time,
         })

         return analysisResult
      } catch (error) {
         this.log("error", "Python YAMNet analysis failed", {
            error: error instanceof Error ? error.message : String(error),
         })

         if (error instanceof APIException) {
            throw error
         }

         if (error instanceof Error && error.name === "TimeoutError") {
            throw new APIException(
               ERROR_CODES.AI_ANALYSIS_FAILED,
               "Python analysis timeout",
               504,
            )
         }

         if (error instanceof Error && error.message.includes("fetch")) {
            throw new APIException(
               ERROR_CODES.AI_SERVICE_UNAVAILABLE,
               "Python analysis service unavailable",
               503,
            )
         }

         throw new APIException(
            ERROR_CODES.AI_ANALYSIS_FAILED,
            `Python analysis failed: ${error instanceof Error ? error.message : String(error)}`,
            500,
         )
      }
   }

   private validateAudioFile(file: File): void {
      if (file.size > this.maxFileSize) {
         throw new APIException(
            ERROR_CODES.AUDIO_TOO_LARGE,
            `File size exceeds limit (${this.maxFileSize / 1024 / 1024}MB)`,
            400,
         )
      }

      const format = this.detectAudioFormat(file)
      if (!this.allowedFormats.includes(format)) {
         throw new APIException(
            ERROR_CODES.INVALID_AUDIO_FORMAT,
            `Invalid audio format: ${format}. Allowed: ${this.allowedFormats.join(", ")}`,
            400,
         )
      }

      if (!file.type.startsWith("audio/")) {
         throw new APIException(
            ERROR_CODES.INVALID_AUDIO_FORMAT,
            "File is not an audio format",
            400,
         )
      }
   }

   private detectAudioFormat(file: File): "webm" | "mp3" | "wav" {
      const type = file.type.toLowerCase()
      const name = file.name.toLowerCase()

      if (type.includes("webm") || name.endsWith(".webm")) return "webm"
      if (
         type.includes("mp3") ||
         type.includes("mpeg") ||
         name.endsWith(".mp3")
      ) {
         return "mp3"
      }
      if (type.includes("wav") || name.endsWith(".wav")) return "wav"

      return "webm"
   }

   private generateFilePath(fileName: string, userId?: string): string {
      const dateFolder = new Date().toISOString().split("T")[0]
      const userFolder = userId || "anonymous"
      return `${userFolder}/${dateFolder}/${fileName}`
   }

   private generateFileName(file: File, userId?: string): string {
      const timestamp = Date.now()
      const randomId = Math.random().toString(36).substring(2, 8)
      const extension = this.detectAudioFormat(file)
      const prefix = userId ? `user-${userId}` : "anonymous"
      return `${prefix}-${timestamp}-${randomId}.${extension}`
   }

   private async writeBackToPin(
      filePath: string | null,
      analysisResult: PythonAnalysisResult,
   ): Promise<void> {
      if (!filePath) {
         return
      }

      const topClassification = analysisResult.classifications[0]
      const db = drizzle(this.env.DB, { schema })

      const aiPayload = {
         classifications: analysisResult.classifications.map((c) => c.label),
         analyzed_at: new Date().toISOString(),
         ...(topClassification
            ? {
                 topic: topClassification.label,
                 confidence: topClassification.confidence,
              }
            : {}),
      }

      const whereCondition = this.userId
         ? and(
              eq(soundPins.audioKey, filePath),
              eq(soundPins.userId, this.userId),
           )
         : eq(soundPins.audioKey, filePath)

      await db
         .update(soundPins)
         .set({
            aiAnalysisResult: JSON.stringify(aiPayload),
            updatedAt: new Date().toISOString(),
            ...(topClassification ? { title: topClassification.label } : {}),
         })
         .where(whereCondition)
   }

   private extractFilePathFromAudioUrl(url: string): string | null {
      if (url.startsWith("storage://")) {
         const match = url.match(/^storage:\/\/[^/]+\/(.+)$/)
         return match?.[1] ?? null
      }

      return url.includes("/") ? url : null
   }
}
