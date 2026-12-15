import { describe, expect, it, vi } from "vitest"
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

describe("audio routes (upload)", () => {
   it("認証ユーザーのパスに音声を保存する", async () => {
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
         },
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
      expect(storage.get(uploadBody.data.audioFilePath)).toEqual({
         data: new Uint8Array([1, 2, 3, 4]).buffer,
         contentType: "audio/webm",
      })
   })
})
