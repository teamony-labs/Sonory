import { describe, expect, it, vi } from "vitest"
import { AudioService } from "./audio.service"

type ServiceContext = ConstructorParameters<typeof AudioService>[0]

function createFakeContext(
   envOverrides: Record<string, unknown> = {},
   userId?: string,
): ServiceContext {
   return {
      env: {
         AUDIO_BUCKET: {
            put: vi.fn<() => Promise<void>>(),
         },
         ...envOverrides,
      },
      get: (key: string) => (key === "userId" ? userId : undefined),
      set: () => undefined,
      req: { header: () => undefined },
   } as unknown as ServiceContext
}

describe("AudioService.uploadAudio", () => {
   it("スラッシュを含まない UUID の audioId を返し、認証ユーザーのプレフィックスで保存する", async () => {
      const putMock = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
      const ctx = createFakeContext(
         {
            AUDIO_BUCKET: {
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
