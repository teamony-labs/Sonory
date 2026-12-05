import type {
   AudioMetadata,
   AudioUploadResult,
   PythonAnalysisResult,
} from "@sonory/shared-types"
import { ERROR_CODES } from "@sonory/shared-types"
import { joinUrl } from "@sonory/utils"
import { APIException } from "../middleware/error"
import { BaseService } from "./base.service"
import { getSupabaseAdmin } from "./supabase"

/**
 * 音声ファイル処理サービス
 *
 * @description
 * Supabase Storage への音声アップロードと、
 * Python YAMNet サービスによる同期分析を提供する。
 */
export class AudioService extends BaseService {
   private readonly bucketName = "sonory-audio"
   private readonly maxFileSize = 10 * 1024 * 1024 // 10MB
   private readonly allowedFormats = ["webm", "mp3", "wav"] as const

   protected getServiceName(): string {
      return "AudioService"
   }

   private get supabaseClient() {
      return getSupabaseAdmin(this.env)
   }

   /**
    * 音声ファイルを Supabase Storage にアップロードする
    */
   async uploadAudio(file: File, userId?: string): Promise<AudioUploadResult> {
      try {
         this.validateAudioFile(file)

         const fileName = this.generateFileName(file, userId)
         const filePath = this.generateFilePath(fileName, userId)

         this.log("info", "Starting audio upload", {
            fileName,
            filePath,
            fileSize: file.size,
            fileType: file.type,
         })

         const { data, error } = await this.supabaseClient.storage
            .from(this.bucketName)
            .upload(filePath, file, {
               contentType: file.type,
               upsert: false,
            })

         if (error) {
            this.log("error", "Supabase upload error", {
               error: error.message,
               filePath,
            })
            throw new APIException(
               ERROR_CODES.STORAGE_ERROR,
               `Upload failed: ${error.message}`,
               500,
            )
         }

         const placeholderUrl = `storage://${this.bucketName}/${filePath}`

         const metadata: AudioMetadata = {
            id: data.id || filePath,
            filename: fileName,
            size: file.size,
            format: this.extractFormat(file),
            duration: 0,
            url: placeholderUrl,
            uploadedAt: new Date().toISOString(),
         }

         const result: AudioUploadResult = {
            audioId: data.id || filePath,
            audioUrl: placeholderUrl,
            audioFilePath: filePath,
            metadata,
         }

         this.log("info", "Audio upload completed", {
            audioId: result.audioId,
            audioFilePath: result.audioFilePath,
         })

         return result
      } catch (error) {
         this.log("error", "Audio upload failed", {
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
    * 音声URL（またはストレージパス）を署名付きURLに解決し、Python YAMNet で同期分析する
    */
   async analyzeAudio(
      audioUrl: string,
      audioFilePath?: string,
      topK = 5,
   ): Promise<PythonAnalysisResult> {
      const playableUrl = await this.resolvePlayableAudioUrl(
         audioUrl,
         audioFilePath,
      )
      return this.analyzeAudioWithPython(playableUrl, topK)
   }

   /**
    * 音声を分析し、一致する sound_pins レコードへ結果を書き戻す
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
    * Python YAMNet サービスで音声分析を実行する
    */
   async analyzeAudioWithPython(
      audioUrl: string,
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
         this.log("info", "Starting Python YAMNet analysis", {
            pythonServiceUrl,
            topK,
         })

         const response = await fetch(
            joinUrl(pythonServiceUrl, "/api/v1/analyze/audio"),
            {
               method: "POST",
               headers: {
                  "Content-Type": "application/json",
                  "User-Agent": "Sonory-API-Gateway/1.0",
               },
               body: JSON.stringify({
                  audio_url: audioUrl,
                  top_k: topK,
                  max_retries: 3,
               }),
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

      const extension = name.split(".").pop()
      if (extension === "webm") return "webm"
      if (extension === "mp3") return "mp3"
      if (extension === "wav") return "wav"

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

   private extractFormat(
      file: File,
   ): "webm" | "mp3" | "wav" | "mp4" | "m4a" | "flac" | "ogg" {
      return this.detectAudioFormat(file)
   }

   private async resolvePlayableAudioUrl(
      audioUrl: string,
      audioFilePath?: string,
   ): Promise<string> {
      const filePath =
         audioFilePath ?? this.extractFilePathFromAudioUrl(audioUrl)

      if (!filePath) {
         return audioUrl
      }

      const { data, error } = await this.supabaseClient.storage
         .from(this.bucketName)
         .createSignedUrl(filePath, 600)

      if (error || !data) {
         if (audioUrl.startsWith("storage://")) {
            throw new APIException(
               ERROR_CODES.STORAGE_ERROR,
               `Failed to create signed URL: ${error?.message ?? "Unknown error"}`,
               500,
            )
         }

         this.log(
            "warn",
            "Failed to create signed URL, falling back to provided audioUrl",
            {
               filePath,
               error: error?.message,
            },
         )
         return audioUrl
      }

      return data.signedUrl
   }

   private async writeBackToPin(
      filePath: string | null,
      analysisResult: PythonAnalysisResult,
   ): Promise<void> {
      if (!filePath) {
         this.log(
            "warn",
            "Skipping pin write-back: could not resolve file path",
            {},
         )
         return
      }

      const topClassification = analysisResult.classifications[0]

      const { data, error } = await this.supabaseClient
         .from("sound_pins")
         .update({
            ai_analysis_result: {
               classifications: analysisResult.classifications.map(
                  (c) => c.label,
               ),
               analyzed_at: new Date().toISOString(),
               ...(topClassification
                  ? {
                       topic: topClassification.label,
                       confidence: topClassification.confidence,
                    }
                  : {}),
            },
            ...(topClassification ? { title: topClassification.label } : {}),
         })
         .eq("audio_file_path", filePath)
         .select("id")

      if (error) {
         this.log("error", "Failed to write back analysis result to pin", {
            filePath,
            error: error.message,
         })
         return
      }

      this.log("info", "Pin write-back completed", {
         filePath,
         matchedCount: data?.length ?? 0,
      })
   }

   private extractFilePathFromAudioUrl(url: string): string | null {
      if (url.startsWith("storage://")) {
         const match = url.match(/^storage:\/\/[^/]+\/(.+)$/)
         return match?.[1] ?? null
      }

      try {
         const urlObj = new URL(url)
         const pathMatch = urlObj.pathname.match(
            /\/object\/(?:sign|public)\/([^?]+)/,
         )
         return pathMatch?.[1]?.replace(`${this.bucketName}/`, "") ?? null
      } catch {
         return null
      }
   }
}
