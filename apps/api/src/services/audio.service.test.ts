import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { APIException } from "../middleware/error"
import { AudioService } from "./audio.service"

type ServiceContext = ConstructorParameters<typeof AudioService>[0]

const getBucketObjectMock = vi.fn<
   (key: string) => Promise<{
      arrayBuffer: () => Promise<ArrayBuffer>
      httpMetadata?: { contentType?: string }
   } | null>
>()

function createFakeContext(
   envOverrides: Record<string, unknown> = {},
   userId?: string,
): ServiceContext {
   return {
      env: {
         AUDIO_BUCKET: {
            get: getBucketObjectMock,
            put: vi.fn<() => Promise<void>>(),
         },
         PYTHON_AUDIO_ANALYZER_URL: "http://localhost:8000",
         PYTHON_AUDIO_ANALYZER_TIMEOUT: "10000",
         ...envOverrides,
      },
      get: (key: string) => (key === "userId" ? userId : undefined),
      set: () => undefined,
      req: { header: () => undefined },
   } as unknown as ServiceContext
}

describe("AudioService.analyzeAudio (R2 + Python upload)", () => {
   const originalFetch = globalThis.fetch

   beforeEach(() => {
      getBucketObjectMock.mockReset()
   })

   afterEach(() => {
      globalThis.fetch = originalFetch
   })

   it("R2 から音声を取得し Python の /api/v1/analyze/audio/upload へ送信する", async () => {
      getBucketObjectMock.mockResolvedValue({
         arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
         httpMetadata: { contentType: "audio/webm" },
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
         "storage://sonory-audio/anonymous/2026-12-06/test.webm",
      )

      expect(getBucketObjectMock).toHaveBeenCalledWith(
         "anonymous/2026-12-06/test.webm",
      )
      expect(fetchMock).toHaveBeenCalledWith(
         "http://localhost:8000/api/v1/analyze/audio/upload",
         expect.objectContaining({
            method: "POST",
            body: expect.any(FormData),
         }),
      )
      expect(result.classifications[0]?.label).toBe("鳥の鳴き声")
   })

   it("R2 にファイルが存在しない場合は 404 を投げる", async () => {
      getBucketObjectMock.mockResolvedValue(null)

      const service = new AudioService(createFakeContext())

      await expect(
         service.analyzeAudio(
            "storage://sonory-audio/anonymous/2026-12-06/missing.webm",
         ),
      ).rejects.toMatchObject({
         statusCode: 404,
      })
   })

   it("PYTHON_AUDIO_ANALYZER_URL 未設定時は 503 を投げる", async () => {
      getBucketObjectMock.mockResolvedValue({
         arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
         httpMetadata: { contentType: "audio/webm" },
      })

      const service = new AudioService(
         createFakeContext({ PYTHON_AUDIO_ANALYZER_URL: "" }),
      )

      await expect(
         service.analyzeAudio(
            "storage://sonory-audio/anonymous/2026-12-06/test.webm",
         ),
      ).rejects.toBeInstanceOf(APIException)
   })

   it("他人の音声ファイルパスを指定すると 403 を投げる", async () => {
      const service = new AudioService(createFakeContext({}, "user-a"))

      await expect(
         service.analyzeAudio(
            "storage://sonory-audio/user-b/2026-12-06/secret.webm",
         ),
      ).rejects.toMatchObject({
         statusCode: 403,
      })
      expect(getBucketObjectMock).not.toHaveBeenCalled()
   })

   it("パストラバーサルを含む音声ファイルパスを 403 で拒否する", async () => {
      const service = new AudioService(createFakeContext({}, "user-a"))

      await expect(
         service.analyzeAudio(
            "storage://sonory-audio/user-a/../user-b/secret.webm",
         ),
      ).rejects.toMatchObject({
         statusCode: 403,
      })
      expect(getBucketObjectMock).not.toHaveBeenCalled()
   })
})

describe("AudioService.uploadAudio", () => {
   it("スラッシュを含まない UUID の audioId を返し、認証ユーザーのプレフィックスで保存する", async () => {
      const putMock = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
      const ctx = createFakeContext(
         {
            AUDIO_BUCKET: {
               get: getBucketObjectMock,
               put: putMock,
            },
         },
         "user-123",
      )
      const service = new AudioService(ctx)
      const file = new File([new Uint8Array([1, 2, 3])], "rec.webm", {
         type: "audio/webm",
      })

      const result = await service.uploadAudio(file)

      expect(result.audioId).not.toContain("/")
      expect(result.audioId).toMatch(
         /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      )
      expect(result.metadata.id).toBe(result.audioId)
      expect(result.audioFilePath.startsWith("user-123/")).toBe(true)
      expect(putMock).toHaveBeenCalledWith(
         result.audioFilePath,
         expect.any(ArrayBuffer),
         expect.objectContaining({
            httpMetadata: { contentType: "audio/webm" },
         }),
      )
   })

   it("未認証の場合は 401 を投げる", async () => {
      const service = new AudioService(createFakeContext())
      const file = new File([new Uint8Array([1, 2, 3])], "rec.webm", {
         type: "audio/webm",
      })

      await expect(service.uploadAudio(file)).rejects.toMatchObject({
         statusCode: 401,
      })
   })
})
