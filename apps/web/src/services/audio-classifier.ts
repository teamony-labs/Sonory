// 録音した音をブラウザ内の YAMNet（MediaPipe Audio Classifier）で分類する。
// WASM とモデルは自分のオリジンから配る（scripts/copy-mediapipe.mjs と public/models/yamnet-float32-1.tflite）
import type { InferenceResult } from "@sonory/shared-types"
import type { AudioClassifier } from "@mediapipe/tasks-audio"
import { japaneseLabelOf } from "./audio-labels"

// 1.2 以降は relaxed SIMD を使い、Safari で WASM を読めない。上げる前に Safari で確かめる
export const MEDIAPIPE_VERSION = "1.1.1"

const WASM_BASE = `/mediapipe/${MEDIAPIPE_VERSION}`
// 中身を変えるときは名前も変える（Service Worker が名前でキャッシュする）
const MODEL_PATH = "/models/yamnet-float32-1.tflite"
const SAMPLE_RATE = 16000
const TOP_K = 5
const MIN_SCORE = 0.001

export interface ClassScore {
   readonly categoryName: string
   readonly score: number
}

/**
 * 窓ごとのスコアを平均して上位を日本語のカテゴリにまとめ、合計が 1 になるようにする
 */
export function summarizeScores(
   windows: readonly (readonly ClassScore[])[],
): InferenceResult[] {
   const sums = new Map<string, number>()
   for (const categories of windows) {
      for (const { categoryName, score } of categories) {
         sums.set(categoryName, (sums.get(categoryName) ?? 0) + score)
      }
   }

   const top = [...sums]
      .map(([name, sum]) => ({ name, score: sum / windows.length }))
      .sort((a, b) => b.score - a.score)
      .slice(0, TOP_K)

   // 同じカテゴリに入るクラスは一番高いスコアを採る
   const byLabel = new Map<string, number>()
   for (const { name, score } of top) {
      const label = japaneseLabelOf(name)
      if (label === undefined || score < MIN_SCORE) continue
      byLabel.set(label, Math.max(byLabel.get(label) ?? 0, score))
   }
   if (byLabel.size === 0) return [{ label: "不明な音", confidence: 1 }]

   const total = [...byLabel.values()].reduce((a, b) => a + b, 0)
   return [...byLabel]
      .map(([label, score]) => ({ label, confidence: score / total }))
      .sort((a, b) => b.confidence - a.confidence)
}

async function decodeToMono16k(blob: Blob): Promise<Float32Array> {
   const context = new AudioContext()
   try {
      const decoded = await context.decodeAudioData(await blob.arrayBuffer())
      const offline = new OfflineAudioContext(
         1,
         Math.ceil(decoded.duration * SAMPLE_RATE),
         SAMPLE_RATE,
      )
      const source = offline.createBufferSource()
      source.buffer = decoded
      source.connect(offline.destination)
      source.start()
      return (await offline.startRendering()).getChannelData(0)
   } finally {
      void context.close()
   }
}

let classifierPromise: Promise<AudioClassifier> | null = null

/**
 * 分類器を読み込む。録音を始めたときに呼んでおくと、解析までに読み込みが終わる
 */
export function loadAudioClassifier(): Promise<AudioClassifier> {
   classifierPromise ??= import("@mediapipe/tasks-audio")
      .then(({ AudioClassifier }) =>
         AudioClassifier.createFromOptions(
            {
               wasmLoaderPath: `${WASM_BASE}/audio_wasm_internal.js`,
               wasmBinaryPath: `${WASM_BASE}/audio_wasm_internal.wasm`,
            },
            { baseOptions: { modelAssetPath: MODEL_PATH }, maxResults: -1 },
         ),
      )
      .catch((error: unknown) => {
         // 失敗を覚えておくと二度と読み込めないので、次の呼び出しでやり直す
         classifierPromise = null
         throw error
      })
   return classifierPromise
}

/**
 * 録音した音声を分類し、日本語のカテゴリと確信度（合計 1）を返す
 */
export async function classifyAudio(blob: Blob): Promise<InferenceResult[]> {
   const [classifier, samples] = await Promise.all([
      loadAudioClassifier(),
      decodeToMono16k(blob),
   ])
   const windows = classifier
      .classify(samples, SAMPLE_RATE)
      .map((result) => result.classifications[0]?.categories ?? [])
   if (windows.length === 0)
      throw new Error("音声が短すぎて分析できませんでした")
   return summarizeScores(windows)
}
