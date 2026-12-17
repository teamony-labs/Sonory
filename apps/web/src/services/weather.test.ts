import { describe, expect, it, vi } from "vitest"
import { fetchWeatherData, getWeatherCondition } from "./weather"

describe("getWeatherCondition", () => {
   it("天気コード0は「晴れ」", () => {
      expect(getWeatherCondition(0)).toBe("晴れ")
   })

   it("天気コード3は「曇り」", () => {
      expect(getWeatherCondition(3)).toBe("曇り")
   })

   it("天気コード55は「大雨」", () => {
      expect(getWeatherCondition(55)).toBe("大雨")
   })

   it("天気コード95は「雷雨」", () => {
      expect(getWeatherCondition(95)).toBe("雷雨")
   })

   it("未知のコードは「不明」", () => {
      expect(getWeatherCondition(999)).toBe("不明")
   })
})

describe("fetchWeatherData", () => {
   it("Cookie を付けずに取得し、日本語の天気に変換する", async () => {
      const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
         Response.json({
            current_weather: { temperature: 12, weathercode: 3, windspeed: 4 },
         }),
      )

      const result = await fetchWeatherData(35, 139, fetchFn)

      expect(result).toEqual({
         temperature: 12,
         condition: "曇り",
         windSpeed: 4,
         humidity: undefined,
      })
      expect(fetchFn.mock.calls[0]?.[1]).toMatchObject({ credentials: "omit" })
   })

   it("応答が返らないままタイムアウトすると undefined を返す", async () => {
      const fetchFn = vi.fn<typeof fetch>(
         (_url, init) =>
            new Promise((_resolve, reject) => {
               init?.signal?.addEventListener("abort", () =>
                  reject(init.signal?.reason),
               )
            }),
      )
      vi.spyOn(console, "warn").mockImplementation(() => {})

      await expect(fetchWeatherData(35, 139, fetchFn)).resolves.toBeUndefined()
   })

   it("エラー応答は undefined を返す", async () => {
      const fetchFn = vi
         .fn<typeof fetch>()
         .mockResolvedValue(new Response("", { status: 429 }))

      await expect(fetchWeatherData(35, 139, fetchFn)).resolves.toBeUndefined()
   })
})
