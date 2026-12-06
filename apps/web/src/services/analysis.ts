/**
 * 音声分析サービス
 *
 * バックエンドの Python YAMNet API との通信を集約
 */

import type {
   AnalyzeAudioResponse,
   InferenceResult,
   PythonAnalysisResult,
   UploadAudioResponse,
} from "@sonory/shared-types"
import type { AudioData } from "../store/types"
import { type ApiClient, defaultApiClient } from "./api-client"

interface APIClassification {
   label: string
   confidence: number
   category?: string
}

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

/**
 * 分析結果をInferenceResult形式に変換
 */
export function convertAnalysisResult(
   result: PythonAnalysisResult,
): InferenceResult[] {
   const classifications: InferenceResult[] = (result.classifications || [])
      .slice(0, 5)
      .map((classification: APIClassification) => ({
         label: classification.label || "不明",
         confidence: classification.confidence || 0,
      }))

   if (classifications.length === 0) {
      throw new Error("分析結果が空でした")
   }

   return classifications
}

/**
 * バックエンド API で音声を同期分析する
 *
 * @param audioId - 音声ID
 * @param audioUrl - 音声URL
 * @param client - APIクライアント（テスト時に差し替え可能）
 */
export async function callBackendAnalysis(
   audioId: string,
   audioUrl: string,
   client: ApiClient = defaultApiClient,
): Promise<InferenceResult[]> {
   const result = await client.post<AnalyzeAudioResponse>(
      `/api/audio/${encodeURIComponent(audioId)}/analyze`,
      { audioUrl, topK: 5 },
   )

   if (!result.success || !result.data) {
      throw new Error("分析結果が不正です")
   }

   return convertAnalysisResult(result.data)
}
