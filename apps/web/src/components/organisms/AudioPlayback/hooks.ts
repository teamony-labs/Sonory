import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import type { AudioData } from "@/store/types"
import { useInferenceStore } from "@/store/useInferenceStore"
import { useRecorderStore } from "@/store/useRecorderStore"
import { useSoundPinStore } from "@/store/useSoundPinStore"
import type { LocationData } from "./types"

/**
 * 音声処理（アップロード + AI分析）のカスタムフック
 *
 * @description
 * 音声のアップロードとAI分析を管理する
 * 段階的なメッセージ更新とエラーハンドリングを含む
 *
 * @returns 音声処理の状態と実行関数
 */
export const useAudioProcessing = () => {
   const {
      startInference,
      results,
      error,
      clearResults,
      backendAnalysisResult,
   } = useInferenceStore()
   const {
      uploadAudioToStorage,
      uploadError,
      uploadedAudioUrl,
      clearUploadState,
   } = useRecorderStore()

   const [analysisMessage, setAnalysisMessage] = useState("音声を分析中...")

   /**
    * 音声処理を実行
    *
    * @param audioData 音声データ
    * @param currentPosition 現在位置
    * @returns 処理結果（成功/失敗）
    */
   const processAudio = useCallback(
      async (
         audioData: AudioData,
         currentPosition?: LocationData | null,
      ): Promise<{ success: boolean; error?: string }> => {
         let slowTimerId: ReturnType<typeof setTimeout> | null = null

         try {
            setAnalysisMessage("音声をアップロード中...")

            const duration = await new Promise<number>((resolve) => {
               const blobUrl = URL.createObjectURL(audioData.blob)
               const audio = new Audio(blobUrl)
               audio.onloadedmetadata = () => {
                  const actualDuration = audio.duration
                  URL.revokeObjectURL(blobUrl)
                  resolve(Number.isFinite(actualDuration) ? actualDuration : 10)
               }
               audio.onerror = () => {
                  URL.revokeObjectURL(blobUrl)
                  resolve(10)
               }
            })

            if (duration < 9.9) {
               setAnalysisMessage(
                  `録音時間が${duration.toFixed(1)}秒のため、マップピンを作成できません。10秒の録音が必要です。`,
               )
               return {
                  success: false,
                  error: `録音時間が不足しています（${duration.toFixed(1)}秒）`,
               }
            }

            const metadata = {
               duration,
               location: currentPosition
                  ? {
                       lat: currentPosition.latitude,
                       lng: currentPosition.longitude,
                    }
                  : undefined,
            }

            // すでにアップロード済み（再試行時など）なら再アップロードを省く
            const {
               uploadedAudioUrl: existingUrl,
               uploadedAudioId: existingId,
            } = useRecorderStore.getState()

            if (!existingUrl || !existingId) {
               try {
                  const uploadPromise = uploadAudioToStorage(
                     audioData.blob,
                     metadata,
                  )
                  const timeoutPromise = new Promise<never>((_, reject) =>
                     setTimeout(
                        () =>
                           reject(
                              new Error("アップロードがタイムアウトしました"),
                           ),
                        15000,
                     ),
                  )

                  await Promise.race([uploadPromise, timeoutPromise])
               } catch (uploadErr) {
                  const message =
                     uploadErr instanceof Error
                        ? uploadErr.message
                        : "音声のアップロードに失敗しました"
                  toast.error(`音声のアップロードに失敗しました: ${message}`)
                  return { success: false, error: message }
               }
            }

            setAnalysisMessage("AIで音を分析しています...")
            slowTimerId = setTimeout(() => {
               setAnalysisMessage("もうすぐ完了します...")
            }, 3000)

            await startInference(audioData)

            return { success: true }
         } catch (err) {
            const message =
               err instanceof Error ? err.message : "分析処理に失敗しました"
            return {
               success: false,
               error: message,
            }
         } finally {
            if (slowTimerId !== null) {
               clearTimeout(slowTimerId)
            }
         }
      },
      [startInference, uploadAudioToStorage],
   )

   return {
      processAudio,
      analysisMessage,
      setAnalysisMessage,
      results,
      error,
      clearResults,
      backendAnalysisResult,
      uploadError,
      uploadedAudioUrl,
      clearUploadState,
   }
}

/**
 * ピン配置のカスタムフック
 *
 * @description
 * マップへのピン配置処理を管理する
 * アップロード済みURLの優先使用とエラーハンドリングを含む
 *
 * @returns ピン配置の状態と実行関数
 */
export const usePinPlacement = () => {
   const {
      createPersistentPin,
      pinCreationStatus,
      pinCreationError,
      clearPinCreationState,
   } = useSoundPinStore()

   /**
    * ピンを配置
    *
    * @param audioData 音声データ
    * @param uploadedAudioUrl アップロード済みURL（オプション）
    * @param currentPosition 現在位置
    * @param results AI分析結果
    * @param fallbackUsed 分析結果がダミーのフォールバック値かどうか（trueの場合は保存に使わない）
    * @returns 処理結果（成功/失敗）
    */
   const placePin = useCallback(
      async (
         audioData: AudioData,
         uploadedAudioUrl: string | null,
         currentPosition: LocationData,
         results: Array<{ label: string; confidence: number }>,
      ): Promise<{ success: boolean; error?: string }> => {
         try {
            // アップロード済みURLを優先的に使用
            let audioUrl = uploadedAudioUrl

            // アップロード済みURLがない場合は、BlobからURLを生成（createPersistentPin内でアップロードされる）
            if (!audioUrl) {
               audioUrl = URL.createObjectURL(audioData.blob)
            }

            // 永続化ピンを作成
            await createPersistentPin(
               audioUrl,
               {
                  latitude: currentPosition.latitude,
                  longitude: currentPosition.longitude,
               },
               results,
               audioData.duration,
            )

            return { success: true }
         } catch (error) {
            console.error("ピン配置エラー:", error)
            return {
               success: false,
               error: error instanceof Error ? error.message : "不明なエラー",
            }
         }
      },
      [createPersistentPin],
   )

   return {
      placePin,
      pinCreationStatus,
      pinCreationError,
      clearPinCreationState,
   }
}

/**
 * 要素の高さを追いかけるフック
 *
 * @description
 * シートの中身を差し替えたときに高さを数値で補間するために使う。
 * 中身はポータル越しに遅れてマウントされるので、ref ではなくコールバック ref で要素を受け取る
 *
 * @returns 対象に渡すコールバック ref と、測れるまでは "auto" の高さ
 */
export const useElementHeight = (): {
   ref: (element: HTMLDivElement | null) => void
   height: number | "auto"
} => {
   const [element, setElement] = useState<HTMLDivElement | null>(null)
   const [height, setHeight] = useState<number | "auto">("auto")

   useEffect(() => {
      if (!element) return
      const observer = new ResizeObserver(([entry]) => {
         if (entry) setHeight(entry.contentRect.height)
      })
      observer.observe(element)
      return () => observer.disconnect()
   }, [element])

   return { ref: setElement, height }
}
