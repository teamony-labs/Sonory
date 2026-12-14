import { create } from "zustand"
import { classifyAudio } from "../services/audio-classifier"
import type {
   AnalysisStatus,
   AudioData,
   InferenceResult,
   InferenceState,
} from "./types"

/**
 * AI推論機能を管理するZustandストア
 *
 * @description
 * 録音した音声をブラウザ内の YAMNet で分類し、分析結果を管理する。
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
         const results = await classifyAudio(audioData.blob)

         set({
            results,
            isInferring: false,
            error: null,
            analysisStatus: "success",
            analysisError: null,
         })
      } catch (err) {
         const errorMessage =
            err instanceof Error
               ? err.message
               : "AI分析に失敗しました。もう一度お試しください。"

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
