import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { describe, expect, it } from "vitest"
import { MEDIAPIPE_VERSION, summarizeScores } from "./audio-classifier"

describe("summarizeScores", () => {
   it("窓ごとのスコアを平均し、同じカテゴリは一番高いスコアで合計 1 にする", () => {
      const results = summarizeScores([
         [
            { categoryName: "Speech", score: 0.8 },
            { categoryName: "Conversation", score: 0.2 },
            { categoryName: "Dog", score: 0.2 },
         ],
         [
            { categoryName: "Speech", score: 0.6 },
            { categoryName: "Conversation", score: 0.4 },
            { categoryName: "Dog", score: 0.2 },
         ],
      ])

      // Speech 0.7 と Conversation 0.3 は「人の声」0.7、Dog は 0.2
      expect(results.map((r) => r.label)).toEqual(["人の声", "犬の鳴き声"])
      expect(results[0]?.confidence).toBeCloseTo(0.7 / 0.9)
      expect(results[1]?.confidence).toBeCloseTo(0.2 / 0.9)
   })

   it("上位 5 クラスだけを見て、対応表に無いクラスとごく小さいスコアは外す", () => {
      const results = summarizeScores([
         [
            { categoryName: "Inside, small room", score: 0.5 },
            { categoryName: "Bird", score: 0.3 },
            { categoryName: "Narration, monologue", score: 0.1 },
            { categoryName: "Echo", score: 0.05 },
            { categoryName: "Reverberation", score: 0.04 },
            { categoryName: "Rain", score: 0.03 },
         ],
      ])

      expect(results).toEqual([{ label: "鳥の鳴き声", confidence: 1 }])
   })

   it("音楽のジャンルと楽器は「音楽」にまとめる", () => {
      const results = summarizeScores([
         [
            { categoryName: "Carnatic music", score: 0.5 },
            { categoryName: "Guitar", score: 0.5 },
         ],
      ])

      expect(results).toEqual([{ label: "音楽", confidence: 1 }])
   })

   it("何も対応しなければ「不明な音」を返す", () => {
      expect(
         summarizeScores([
            [{ categoryName: "Inside, small room", score: 0.9 }],
         ]),
      ).toEqual([{ label: "不明な音", confidence: 1 }])
   })
})

describe("MEDIAPIPE_VERSION", () => {
   it("入っている @mediapipe/tasks-audio の版と一致する（WASM の置き場所に使う）", () => {
      const require = createRequire(import.meta.url)
      const wasm =
         require.resolve("@mediapipe/tasks-audio/audio_wasm_internal.js")
      const { version } = JSON.parse(
         readFileSync(join(dirname(wasm), "..", "package.json"), "utf8"),
      ) as { version: string }

      expect(version).toBe(MEDIAPIPE_VERSION)
   })
})
