import { create } from "zustand"
import { callBackendAnalysis, uploadAudioToStorage } from "../services/analysis"
import type {
   AnalysisStatus,
   AudioData,
   InferenceResult,
   InferenceState,
   PythonAnalysisResult,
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
   backendAnalysisResult: null,
   analysisError: null,
   lastAnalyzedAudioId: null,

   startInference: async (audioData: AudioData): Promise<void> => {
      set({
         results: [],
         isInferring: true,
         error: null,
         analysisStatus: "analyzing",
         backendAnalysisResult: null,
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

         const pythonResult: PythonAnalysisResult = {
            classifications: results.map((r) => ({
               label: r.label,
               confidence: r.confidence,
            })),
         }

         set({
            results,
            isInferring: false,
            error: null,
            analysisStatus: "success",
            backendAnalysisResult: pythonResult,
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
            backendAnalysisResult: null,
            analysisError: errorMessage,
         })
      }
   },

   analyzeAudioWithBackend: async (
      audioId: string,
      audioUrl: string,
   ): Promise<InferenceResult[]> => {
      set({
         analysisStatus: "analyzing",
         analysisError: null,
         error: null,
         lastAnalyzedAudioId: audioId,
      })

      try {
         const inferenceResults = await callBackendAnalysis(audioId, audioUrl)
         const pythonResult: PythonAnalysisResult = {
            classifications: inferenceResults.map((result) => ({
               label: result.label,
               confidence: result.confidence,
            })),
         }

         set({
            results: inferenceResults,
            backendAnalysisResult: pythonResult,
            analysisStatus: "success",
            error: null,
            analysisError: null,
         })

         return inferenceResults
      } catch (err) {
         const errorMessage =
            err instanceof Error
               ? err.message
               : "バックエンド分析に失敗しました"
         const analysisError = new Error(errorMessage)

         set({
            results: [],
            analysisStatus: "error",
            analysisError: errorMessage,
            error: analysisError,
         })

         throw analysisError
      }
   },

   clearResults: (): void => {
      set({
         results: [],
         error: null,
         analysisStatus: "idle",
         backendAnalysisResult: null,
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

   setBackendAnalysisResult: (result: PythonAnalysisResult): void => {
      set({ backendAnalysisResult: result })
   },

   clearAnalysisState: (): void => {
      set({
         analysisStatus: "idle",
         backendAnalysisResult: null,
         analysisError: null,
         lastAnalyzedAudioId: null,
      })
   },
}))
