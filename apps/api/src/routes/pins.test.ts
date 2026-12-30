import { beforeEach, describe, expect, it, vi } from "vitest"

const createPinMock = vi.fn()

vi.mock("../lib/auth", () => ({
   createAuth: () => ({
      api: {
         getSession: async () => ({
            user: { id: "user-route-test" },
         }),
      },
   }),
}))

vi.mock("../repositories/pin.repository", () => ({
   PinRepository: class {
      create = createPinMock
   },
}))

vi.mock("../services/audio.service", () => ({
   AudioService: class {
      uploadAudio = async () => ({
         audioId: "audio-1",
         audioUrl: "storage://sonory-audio/user-route-test/2026-12-31/a.wav",
         audioFilePath: "user-route-test/2026-12-31/a.wav",
         metadata: {
            id: "audio-1",
            filename: "a.wav",
            size: 4,
            format: "wav",
            duration: 0,
            url: "storage://sonory-audio/user-route-test/2026-12-31/a.wav",
            uploadedAt: "2026-12-31T00:00:00.000Z",
         },
      })
   },
}))

const { createApp } = await import("../app")

const app = createApp()

const allowAll = { limit: async () => ({ success: true }) }
const env = {
   RL_GET_PINS: allowAll,
   RL_GET_AUDIO_URL: allowAll,
   RL_DEFAULT: allowAll,
   STRICT_RATE_LIMITER: {
      getByName: () => ({
         hit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
      }),
   },
   PIN_BROADCASTER: undefined,
} as never

function uploadForm(location: string, metadata?: string): FormData {
   const formData = new FormData()
   formData.append(
      "audio",
      new File([new Uint8Array([1, 2, 3, 4])], "sample.wav", {
         type: "audio/wav",
      }),
   )
   formData.append("location", location)
   if (metadata !== undefined) {
      formData.append("metadata", metadata)
   }
   return formData
}

describe("POST /api/pins/upload の metadata 検証", () => {
   beforeEach(() => {
      createPinMock.mockReset()
      createPinMock.mockResolvedValue({
         id: "pin-1",
         isOwner: true,
         location: { lat: 35.6, lng: 139.7 },
         audio: { duration: 10, format: "wav" },
         status: "active",
         createdAt: "2026-12-31T00:00:00.000Z",
         updatedAt: "2026-12-31T00:00:00.000Z",
      })
   })

   it("正常な location と metadata でピンを作成する", async () => {
      const res = await app.request(
         "/api/pins/upload",
         {
            method: "POST",
            body: uploadForm(
               JSON.stringify({ lat: 35.6, lng: 139.7 }),
               JSON.stringify({ title: "電車の音", duration: 10 }),
            ),
         },
         env,
      )

      expect(res.status).toBe(200)
      expect(createPinMock).toHaveBeenCalledTimes(1)
   })

   it("location の lat が文字列なら 400 で拒否する", async () => {
      const res = await app.request(
         "/api/pins/upload",
         {
            method: "POST",
            body: uploadForm(JSON.stringify({ lat: "abc", lng: "xyz" })),
         },
         env,
      )

      expect(res.status).toBe(400)
      expect(createPinMock).not.toHaveBeenCalled()
   })

   it("location の lat が真偽値なら 400 で拒否する", async () => {
      const res = await app.request(
         "/api/pins/upload",
         {
            method: "POST",
            body: uploadForm(JSON.stringify({ lat: true, lng: true })),
         },
         env,
      )

      expect(res.status).toBe(400)
      expect(createPinMock).not.toHaveBeenCalled()
   })

   it("metadata が不正な JSON なら 400 で拒否し、入力値を返さない", async () => {
      const res = await app.request(
         "/api/pins/upload",
         {
            method: "POST",
            body: uploadForm(
               JSON.stringify({ lat: 35.6, lng: 139.7 }),
               "notjson",
            ),
         },
         env,
      )

      expect(res.status).toBe(400)
      const body = (await res.json()) as {
         error: { message: string }
      }
      expect(body.error.message).not.toContain("notjson")
      expect(createPinMock).not.toHaveBeenCalled()
   })

   it("title が 200 文字を超えるなら 400 で拒否する", async () => {
      const res = await app.request(
         "/api/pins/upload",
         {
            method: "POST",
            body: uploadForm(
               JSON.stringify({ lat: 35.6, lng: 139.7 }),
               JSON.stringify({ title: "A".repeat(201) }),
            ),
         },
         env,
      )

      expect(res.status).toBe(400)
      expect(createPinMock).not.toHaveBeenCalled()
   })

   it("deviceInfo が 500 文字を超えるなら 400 で拒否する", async () => {
      const res = await app.request(
         "/api/pins/upload",
         {
            method: "POST",
            body: uploadForm(
               JSON.stringify({ lat: 35.6, lng: 139.7 }),
               JSON.stringify({ deviceInfo: "D".repeat(501) }),
            ),
         },
         env,
      )

      expect(res.status).toBe(400)
      expect(createPinMock).not.toHaveBeenCalled()
   })

   it("aiAnalysis の confidence が 0..1 の範囲外なら 400 で拒否する", async () => {
      const res = await app.request(
         "/api/pins/upload",
         {
            method: "POST",
            body: uploadForm(
               JSON.stringify({ lat: 35.6, lng: 139.7 }),
               JSON.stringify({
                  aiAnalysis: {
                     transcription: "",
                     categories: {
                        emotion: "neutral",
                        topic: "x",
                        language: "ja",
                        confidence: 999,
                     },
                  },
               }),
            ),
         },
         env,
      )

      expect(res.status).toBe(400)
      expect(createPinMock).not.toHaveBeenCalled()
   })

   it("aiAnalysis に categories が無ければ 400 で拒否し、内部エラーを返さない", async () => {
      const res = await app.request(
         "/api/pins/upload",
         {
            method: "POST",
            body: uploadForm(
               JSON.stringify({ lat: 35.6, lng: 139.7 }),
               JSON.stringify({ aiAnalysis: { transcription: "x" } }),
            ),
         },
         env,
      )

      expect(res.status).toBe(400)
      const body = (await res.json()) as { error: { message: string } }
      expect(body.error.message).not.toContain("Cannot read properties")
      expect(createPinMock).not.toHaveBeenCalled()
   })
})
