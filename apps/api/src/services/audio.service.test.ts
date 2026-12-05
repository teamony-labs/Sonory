import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { APIException } from "../middleware/error"

const createSignedUrlMock = vi.fn<
   (
      path: string,
      expiresIn: number,
   ) => Promise<{
      data: { signedUrl: string } | null
      error: { message: string } | null
   }>
>()

const updateEqSelectMock = vi.fn<
   () => Promise<{
      data: Array<{ id: string }> | null
      error: { message: string } | null
   }>
>()

const eqMock = vi.fn<
   (
      column: string,
      value: string,
   ) => {
      select: typeof updateEqSelectMock
   }
>(() => ({
   select: updateEqSelectMock,
}))

const updateMock = vi.fn<
   (payload: Record<string, unknown>) => { eq: typeof eqMock }
>(() => ({
   eq: eqMock,
}))

vi.mock("./supabase", () => ({
   getSupabaseAdmin: () => ({
      storage: {
         from: () => ({
            createSignedUrl: createSignedUrlMock,
         }),
      },
      from: () => ({
         update: updateMock,
      }),
   }),
}))

const { AudioService } = await import("./audio.service")

type ServiceContext = ConstructorParameters<typeof AudioService>[0]

function createFakeContext(
   envOverrides: Record<string, string | undefined> = {},
): ServiceContext {
   return {
      env: {
         PYTHON_AUDIO_ANALYZER_URL: "http://localhost:8000",
         PYTHON_AUDIO_ANALYZER_TIMEOUT: "10000",
         ...envOverrides,
      },
      get: () => undefined,
      set: () => undefined,
      req: { header: () => undefined },
   } as unknown as ServiceContext
}

describe("AudioService.analyzeAudio", () => {
   const originalFetch = globalThis.fetch

   beforeEach(() => {
      createSignedUrlMock.mockReset()
      updateMock.mockClear()
      updateEqSelectMock.mockReset()
   })

   afterEach(() => {
      globalThis.fetch = originalFetch
   })

   it("storage:// URL を署名付きURLに解決して Python 解析を実行する", async () => {
      createSignedUrlMock.mockResolvedValue({
         data: { signedUrl: "https://storage.example.com/signed.webm" },
         error: null,
      })

      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
         new Response(
            JSON.stringify({
               classifications: [{ label: "鳥の鳴き声", confidence: 0.91 }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
         ),
      )
      globalThis.fetch = fetchMock

      const service = new AudioService(createFakeContext())
      const result = await service.analyzeAudio(
         "storage://sonory-audio/anonymous/2026-12-04/test.webm",
      )

      expect(createSignedUrlMock).toHaveBeenCalledWith(
         "anonymous/2026-12-04/test.webm",
         600,
      )
      expect(fetchMock).toHaveBeenCalledWith(
         "http://localhost:8000/api/v1/analyze/audio",
         expect.objectContaining({
            method: "POST",
            body: JSON.stringify({
               audio_url: "https://storage.example.com/signed.webm",
               top_k: 5,
               max_retries: 3,
            }),
         }),
      )
      expect(result.classifications[0]?.label).toBe("鳥の鳴き声")
   })

   it("storage:// URL の署名付きURL発行に失敗すると 500 を投げる", async () => {
      createSignedUrlMock.mockResolvedValue({
         data: null,
         error: { message: "object not found" },
      })

      const service = new AudioService(createFakeContext())

      await expect(
         service.analyzeAudio(
            "storage://sonory-audio/anonymous/2026-12-04/missing.webm",
         ),
      ).rejects.toMatchObject({
         statusCode: 500,
      })
   })

   it("PYTHON_AUDIO_ANALYZER_URL 未設定時は 503 を投げる", async () => {
      const service = new AudioService(
         createFakeContext({ PYTHON_AUDIO_ANALYZER_URL: "" }),
      )

      await expect(
         service.analyzeAudio("https://example.com/audio.webm"),
      ).rejects.toBeInstanceOf(APIException)
   })

   it("analyzeAndWriteBackToPin は解析結果を sound_pins に書き戻す", async () => {
      createSignedUrlMock.mockResolvedValue({
         data: { signedUrl: "https://storage.example.com/signed.webm" },
         error: null,
      })
      updateEqSelectMock.mockResolvedValue({
         data: [{ id: "pin-1" }],
         error: null,
      })
      globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
         new Response(
            JSON.stringify({
               classifications: [{ label: "雨音", confidence: 0.88 }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
         ),
      )

      const service = new AudioService(createFakeContext())
      await service.analyzeAndWriteBackToPin(
         "storage://sonory-audio/anonymous/2026-12-04/rain.webm",
         "anonymous/2026-12-04/rain.webm",
      )

      expect(updateMock).toHaveBeenCalledWith(
         expect.objectContaining({
            title: "雨音",
         }),
      )
   })
})
