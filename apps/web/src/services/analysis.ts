/**
 * 録音した音声のアップロード。分類はブラウザ内で行う（audio-classifier.ts）
 */

import type { UploadAudioResponse } from "@sonory/shared-types"
import type { AudioData } from "../store/types"
import { type ApiClient, defaultApiClient } from "./api-client"

/**
 * 音声ファイルをSupabase Storageにアップロード
 *
 * @param audioData - 音声データ
 * @param client - APIクライアント（テスト時に差し替え可能）
 */
export interface UploadedAudioRef {
   audioUrl: string
   audioId: string
   audioFilePath?: string
}

export interface AudioUploadMetadata {
   duration: number
   location?: {
      lat: number
      lng: number
      accuracy?: number
   }
}

export async function uploadAudioBlob(
   blob: Blob,
   fileName: string,
   metadata?: AudioUploadMetadata,
   client: ApiClient = defaultApiClient,
): Promise<UploadedAudioRef> {
   const formData = new FormData()
   formData.append("audio", blob, fileName)

   if (metadata?.location) {
      formData.append(
         "metadata",
         JSON.stringify({
            location: metadata.location,
            duration: metadata.duration,
         }),
      )
   }

   const result = await client.postFormData<UploadAudioResponse>(
      "/api/audio/upload",
      formData,
   )

   if (!result.success || !result.data?.audioUrl || !result.data.audioId) {
      throw new Error("アップロード結果が不正です")
   }

   return {
      audioUrl: result.data.audioUrl,
      audioId: result.data.audioId,
      audioFilePath: result.data.audioFilePath,
   }
}

export async function uploadAudioToStorage(
   audioData: AudioData,
   client: ApiClient = defaultApiClient,
): Promise<UploadedAudioRef> {
   return uploadAudioBlob(
      audioData.blob,
      `audio-${audioData.id}.webm`,
      undefined,
      client,
   )
}
