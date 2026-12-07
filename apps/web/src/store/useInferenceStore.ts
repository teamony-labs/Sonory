import { create } from "zustand"
import { callBackendAnalysis, uploadAudioToStorage } from "../services/analysis"
import type {
   AnalysisStatus,
   AudioData,
   InferenceResult,
   InferenceState,
} from "./types"
import { useRecorderStore } from "./useRecorderStore"

/**
 * AI推論機能を管理するZustandストア
 *
 * @description
 * 音声データをバックエンドの Python YAMNet サービスへ送り、分析結果を管理する。
 * 失敗時はダミー結果を生成せず、エラー状態をそのまま画面へ伝える。
 */
export const useInferenceStore = create<InferenceState>((set, _get) => ({
   results: [],
   isInferring: false,
   error: null,
   analysisStatus: "idle",
   analysisError: null,
   lastAnalyzedAudioId: null,

   startInference: async (audioData: AudioData): Promise<void> => {
      set({
         results: [],
         isInferring: true,
         error: null,
         analysisStatus: "analyzing",
         analysisError: null,
         lastAnalyzedAudioId: audioData.id,
      })

      try {
         const recorderState = useRecorderStore.getState()
         let audioUrl = recorderState.uploadedAudioUrl
         let audioId = recorderState.uploadedAudioId

         if (!audioUrl || !audioId) {
            const uploaded = await uploadAudioToStorage(audioData)
            audioUrl = uploaded.audioUrl
            audioId = uploaded.audioId
         }

         const results = await callBackendAnalysis(audioId, audioUrl)

         set({
            results,
            isInferring: false,
            error: null,
            analysisStatus: "success",
            analysisError: null,
            lastAnalyzedAudioId: audioId,
         })
      } catch (err) {
         const errorMessage =
            err instanceof Error
               ? err.message
               : "AI分析に失敗しました。通信環境を確認してもう一度お試しください。"

         set({
            results: [],
            isInferring: false,
            error: new Error(errorMessage),
            analysisStatus: "error",
            analysisError: errorMessage,
         })
      }
   },

   clearResults: (): void => {
      set({
         results: [],
         error: null,
         analysisStatus: "idle",
         analysisError: null,
         lastAnalyzedAudioId: null,
      })
   },

   setResults: (results: InferenceResult[]): void => {
      set({ results })
   },

   setError: (error: Error | null): void => {
      set({ error })
   },

   setAnalysisStatus: (status: AnalysisStatus): void => {
      set({ analysisStatus: status })
   },

   clearAnalysisState: (): void => {
      set({
         analysisStatus: "idle",
         analysisError: null,
         lastAnalyzedAudioId: null,
      })
   },
}))
