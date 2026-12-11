import { afterEach, describe, expect, it, vi } from "vitest"
import audioRoutes from "./audio"

vi.mock("../lib/auth", () => ({
   createAuth: () => ({
      api: {
         getSession: async () => ({
            user: { id: "user-route-test" },
         }),
      },
   }),
}))

// レート制限は Cloudflare のバインディングと Durable Object なので、テストでは常に通す
const allowAll = { limit: async () => ({ success: true }) }
const rateLimitBindings = {
   RL_GET_PINS: allowAll,
   RL_GET_AUDIO_URL: allowAll,
   RL_DEFAULT: allowAll,
   STRICT_RATE_LIMITER: {
      getByName: () => ({
         hit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
      }),
   },
}

describe("audio routes (upload -> analyze)", () => {
   const originalFetch = globalThis.fetch

   afterEach(() => {
      globalThis.fetch = originalFetch
   })

   it("upload で返した audioId で /{audioId}/analyze が 404 にならず 200 を返す", async () => {
      const storage = new Map<
         string,
         { data: ArrayBuffer; contentType: string }
      >()

      const env = {
         ...rateLimitBindings,
         AUDIO_BUCKET: {
            put: async (
               key: string,
               value: ArrayBuffer,
               options?: { httpMetadata?: { contentType?: string } },
            ) => {
               storage.set(key, {
                  data: value,
                  contentType:
                     options?.httpMetadata?.contentType ?? "audio/webm",
               })
            },
            get: async (key: string) => {
               const item = storage.get(key)
               if (!item) {
                  return null
               }
               return {
                  arrayBuffer: async () => item.data,
                  httpMetadata: { contentType: item.contentType },
               }
            },
         },
         PYTHON_AUDIO_ANALYZER_URL: "http://localhost:8000",
         PYTHON_AUDIO_ANALYZER_TIMEOUT: "10000",
      }

      const formData = new FormData()
      formData.append(
         "audio",
         new File([new Uint8Array([1, 2, 3, 4])], "sample.webm", {
            type: "audio/webm",
         }),
      )

      const uploadRes = await audioRoutes.request(
         "/upload",
         {
            method: "POST",
            body: formData,
         },
         env as never,
      )

      expect(uploadRes.status).toBe(200)
      const uploadBody = (await uploadRes.json()) as {
         success: boolean
         data: { audioId: string; audioUrl: string; audioFilePath: string }
      }
      expect(uploadBody.success).toBe(true)
      expect(uploadBody.data.audioId).not.toContain("/")
      expect(uploadBody.data.audioFilePath.startsWith("user-route-test/")).toBe(
         true,
      )

      globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
         new Response(
            JSON.stringify({
               classifications: [{ label: "鳥の鳴き声", confidence: 0.92 }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
         ),
      )

      const analyzeRes = await audioRoutes.request(
         `/${uploadBody.data.audioId}/analyze`,
         {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
               audioUrl: uploadBody.data.audioUrl,
               topK: 5,
            }),
         },
         env as never,
      )

      expect(analyzeRes.status).toBe(200)
      const analyzeBody = (await analyzeRes.json()) as {
         success: boolean
         data: { classifications: Array<{ label: string; confidence: number }> }
      }
      expect(analyzeBody.success).toBe(true)
      expect(analyzeBody.data.classifications[0]?.label).toBe("鳥の鳴き声")
   })

   it.each([
      ["audio/mp4", "audio/mp4"],
      ["audio/webm;codecs=opus", "audio/webm"],
      ["audio/webm,text/html", "audio/webm"],
   ])("upload は申告 MIME %s を %s として保存する", async (type, expected) => {
      const stored: string[] = []
      const env = {
         ...rateLimitBindings,
         AUDIO_BUCKET: {
            put: async (
               _key: string,
               _value: ArrayBuffer,
               options?: { httpMetadata?: { contentType?: string } },
            ) => {
               stored.push(options?.httpMetadata?.contentType ?? "")
            },
         },
      }
      const formData = new FormData()
      // Web の録音は MIME 型に関わらず audio.webm という名前で送る
      formData.append(
         "audio",
         new File([new Uint8Array([1, 2, 3, 4])], "audio.webm", { type }),
      )

      const res = await audioRoutes.request(
         "/upload",
         { method: "POST", body: formData },
         env as never,
      )

      expect(res.status).toBe(200)
      expect(stored).toEqual([expected])
   })
})
