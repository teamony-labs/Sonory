import type { MapBounds, WeatherData } from "@sonory/shared-types"
import { create } from "zustand"
import { generateTimeTag } from "../domain/geo"
import { convertApiResponseToPin } from "../domain/pin-converter"
import {
   createPinFromStorageUrl,
   uploadPinWithAudio,
} from "../services/pin-api"
import { fetchWeatherData } from "../services/weather"
import type { AudioData, InferenceResult } from "./types"

export type { MapBounds }

/**
 * 位置情報の型定義（フロントエンド固有：latitude/longitude形式）
 */
export interface LocationData {
   latitude: number
   longitude: number
   accuracy?: number
}

/**
 * ピン作成状態の型定義
 */
export type PinCreationStatus = "idle" | "creating" | "success" | "error"

/**
 * 音声ピンデータの型定義
 */
export type SoundPin = {
   id: string
   latitude: number
   longitude: number
   audioData: AudioData
   classificationResults: InferenceResult[]
   recordedAt: Date
   primaryLabel: string
   primaryConfidence: number
   isPersisted?: boolean
   isOwner?: boolean
   weather?: WeatherData
   timeTag?: "朝" | "昼" | "夕" | "夜"
   environment?: string
}

/**
 * 音声ピンストアの状態型定義
 */
export type SoundPinState = {
   persistedPins: SoundPin[]
   tempPins: SoundPin[]
   selectedPinId: string | null
   pinCreationStatus: PinCreationStatus
   pinCreationError: string | null
   lastCreatedPinId: string | null
   removePin: (pinId: string) => void
   selectPin: (pinId: string | null) => void
   createPersistentPin: (
      audioUrl: string,
      location: LocationData,
      analysisResult: InferenceResult[],
      duration?: number,
   ) => Promise<SoundPin>
   setPinCreationStatus: (status: PinCreationStatus) => void
   setPinCreationError: (error: string | null) => void
   clearPinCreationState: () => void
}

/**
 * 一時ピンを作成
 */
function createTempPin(
   audioUrl: string,
   location: LocationData,
   analysisResult: InferenceResult[],
   primaryResult: InferenceResult | undefined,
   timeTag: "朝" | "昼" | "夕" | "夜",
   weatherData: WeatherData | undefined,
   duration: number | undefined,
   now: Date,
): SoundPin {
   return {
      id: crypto.randomUUID(),
      latitude: location.latitude,
      longitude: location.longitude,
      audioData: {
         blob: new Blob(),
         url: audioUrl,
         recordedAt: now,
         id: crypto.randomUUID(),
         duration,
      },
      classificationResults: analysisResult,
      recordedAt: now,
      primaryLabel: primaryResult?.label ?? "不明",
      primaryConfidence: primaryResult?.confidence ?? 0,
      isPersisted: false,
      timeTag,
      environment: primaryResult?.label || "unknown",
      weather: weatherData,
   }
}

/**
 * 音声ピン管理用Zustandストア
 */
export const useSoundPinStore = create<SoundPinState>((set) => ({
   persistedPins: [],
   tempPins: [],
   selectedPinId: null,
   pinCreationStatus: "idle",
   pinCreationError: null,
   lastCreatedPinId: null,

   removePin: (pinId): void => {
      set((state) => ({
         persistedPins: state.persistedPins.filter((pin) => pin.id !== pinId),
         selectedPinId:
            state.selectedPinId === pinId ? null : state.selectedPinId,
      }))
   },

   selectPin: (pinId): void => {
      set({ selectedPinId: pinId })
   },

   createPersistentPin: async (
      audioUrl: string,
      location: LocationData,
      analysisResult: InferenceResult[],
      duration?: number,
   ): Promise<SoundPin> => {
      try {
         set({ pinCreationStatus: "creating", pinCreationError: null })

         const now = new Date()
         const timeTag = generateTimeTag(now)
         const primaryResult = analysisResult[0]
         const weatherPromise = fetchWeatherData(
            location.latitude,
            location.longitude,
         )

         const tempPin = createTempPin(
            audioUrl,
            location,
            analysisResult,
            primaryResult,
            timeTag,
            undefined,
            duration,
            now,
         )

         set((state) => ({
            tempPins: [...state.tempPins, tempPin],
            lastCreatedPinId: tempPin.id,
         }))

         const weatherData = await weatherPromise

         const apiParams = {
            location: {
               lat: location.latitude,
               lng: location.longitude,
               accuracy: location.accuracy,
            },
            duration: duration || 10,
            timeTag,
            // 解析結果が未確定の場合は暫定タイトル。実際のラベルはサーバー側の
            // 書き戻し処理（audio_file_path一致）とRealtime経由で後から反映される
            title: primaryResult?.label || "解析中",
            // 解析済みなら結果も送る。送らないと ai_analysis_result が null のままになり、
            // カテゴリ絞り込みが効かない
            ...(primaryResult
               ? {
                    aiAnalysis: {
                       transcription: "",
                       categories: {
                          emotion: "neutral",
                          topic: primaryResult.label,
                          language: "ja",
                          confidence: primaryResult.confidence,
                       },
                    },
                 }
               : {}),
            deviceInfo: navigator.userAgent,
            weather: weatherData,
         }

         let result
         if (audioUrl.startsWith("storage://")) {
            const match = audioUrl.match(/^storage:\/\/[^/]+\/(.+)$/)
            const filePath = match?.[1]
            if (!filePath) {
               throw new Error(
                  "storage:// URLからファイルパスを抽出できませんでした",
               )
            }
            result = await createPinFromStorageUrl({
               audioFilePath: filePath,
               ...apiParams,
            })
         } else {
            const audioBlob = await fetch(audioUrl).then((res) => res.blob())
            result = await uploadPinWithAudio({
               audioBlob,
               ...apiParams,
            })
         }

         const createdPin = convertApiResponseToPin(
            result,
            analysisResult,
            primaryResult,
            duration,
         )

         set((state) => ({
            tempPins: state.tempPins.filter((p) => p.id !== tempPin.id),
            persistedPins: [...state.persistedPins, createdPin],
            pinCreationStatus: "success",
            lastCreatedPinId: createdPin.id,
         }))

         return createdPin
      } catch (error) {
         const errorMessage =
            error instanceof Error ? error.message : "ピン作成に失敗しました"

         set({
            tempPins: [],
            pinCreationStatus: "error",
            pinCreationError: errorMessage,
         })

         throw error
      }
   },

   setPinCreationStatus: (status): void => {
      set({ pinCreationStatus: status })
   },

   setPinCreationError: (error): void => {
      set({ pinCreationError: error })
   },

   clearPinCreationState: (): void => {
      set({
         pinCreationStatus: "idle",
         pinCreationError: null,
         lastCreatedPinId: null,
      })
   },
}))
