import type { AudioMetadata, AudioUploadResult } from "@sonory/shared-types"
import { ERROR_CODES } from "@sonory/shared-types"
import { APIException } from "../middleware/error"
import { normalizeAudioContentType } from "../utils/audio-content-type"
import { BaseService } from "./base.service"

const AUDIO_CONTENT_TYPES = {
   webm: "audio/webm",
   mp3: "audio/mpeg",
   wav: "audio/wav",
} as const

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
}
