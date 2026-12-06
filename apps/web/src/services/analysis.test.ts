import { describe, expect, it, vi } from "vitest"
import { callBackendAnalysis, convertAnalysisResult } from "./analysis"
import type { ApiClient } from "./api-client"

describe("convertAnalysisResult", () => {
   it("classificationsをInferenceResult形式に変換", () => {
      const results = convertAnalysisResult({
         classifications: [
            { label: "鳥の声", confidence: 0.9 },
            { label: "風の音", confidence: 0.5 },
         ],
      })
      expect(results).toHaveLength(2)
      expect(results[0]?.label).toBe("鳥の声")
      expect(results[0]?.confidence).toBe(0.9)
   })

   it("空のclassificationsはエラー", () => {
      expect(() => convertAnalysisResult({ classifications: [] })).toThrow(
         "分析結果が空でした",
      )
   })

   it("最大5件に制限", () => {
      const results = convertAnalysisResult({
         classifications: Array.from({ length: 10 }, (_, i) => ({
            label: `label${i}`,
            confidence: 1 - i * 0.1,
         })),
      })
      expect(results).toHaveLength(5)
   })
})

describe("callBackendAnalysis", () => {
   it("同期エンドポイントを1回呼んで分類結果を返す", async () => {
      const post = vi.fn<ApiClient["post"]>().mockResolvedValue({
         success: true,
         data: {
            classifications: [
               { label: "風の音", confidence: 0.82 },
               { label: "鳥の鳴き声", confidence: 0.45 },
            ],
         },
      })

      const client = { post } as unknown as ApiClient
      const results = await callBackendAnalysis(
         "audio-1",
         "storage://sonory-audio/test.webm",
         client,
      )

      expect(post).toHaveBeenCalledTimes(1)
      expect(post).toHaveBeenCalledWith("/api/audio/audio-1/analyze", {
         audioUrl: "storage://sonory-audio/test.webm",
         topK: 5,
      })
      expect(results).toEqual([
         { label: "風の音", confidence: 0.82 },
         { label: "鳥の鳴き声", confidence: 0.45 },
      ])
   })

   it("audioId に特殊文字やスラッシュが含まれても URL エンコードする", async () => {
      const post = vi.fn<ApiClient["post"]>().mockResolvedValue({
         success: true,
         data: {
            classifications: [{ label: "雨の音", confidence: 0.9 }],
         },
      })

      const client = { post } as unknown as ApiClient
      await callBackendAnalysis(
         "user-1/2026-12-06/rec.webm",
         "storage://sonory-audio/user-1/2026-12-06/rec.webm",
         client,
      )

      expect(post).toHaveBeenCalledWith(
         "/api/audio/user-1%2F2026-12-06%2Frec.webm/analyze",
         {
            audioUrl: "storage://sonory-audio/user-1/2026-12-06/rec.webm",
            topK: 5,
         },
      )
   })
})
