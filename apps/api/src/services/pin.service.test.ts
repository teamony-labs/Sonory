import { beforeEach, describe, expect, it, vi } from "vitest"
import { APIException } from "../middleware/error"

interface FakeAudioSource {
   userId: string | null
   status: "active" | "processing" | "deleted" | "reported"
   filePath: string | null
}

const findAudioSourceMock = vi.fn<() => Promise<FakeAudioSource | null>>()
const findWithinBoundsMock = vi.fn<
   (
      query: unknown,
      currentUserId?: string,
   ) => Promise<
      Array<{
         id: string
         isOwner: boolean
         location: { lat: number; lng: number }
      }>
   >
>()

const createPinMock = vi.fn<
   (input: unknown) => Promise<{
      id: string
      location: { lat: number; lng: number }
      createdAt: string
   }>
>()

vi.mock("../repositories/pin.repository", () => ({
   PinRepository: class {
      findAudioSource = findAudioSourceMock
      findWithinBounds = findWithinBoundsMock
      create = createPinMock
   },
}))

const { PinService } = await import("./pin.service")

type ServiceContext = ConstructorParameters<typeof PinService>[0]

function createFakeContext(userId?: string): ServiceContext {
   const vars = new Map<string, unknown>()
   if (userId !== undefined) {
      vars.set("userId", userId)
   }

   return {
      env: {},
      get: (key: string) => vars.get(key),
      set: (key: string, value: unknown) => vars.set(key, value),
      req: { header: () => undefined },
   } as unknown as ServiceContext
}

describe("PinService.getAudioUrl", () => {
   beforeEach(() => {
      findAudioSourceMock.mockReset()
   })

   it("公開中のピンは配信URLを返す", async () => {
      findAudioSourceMock.mockResolvedValue({
         userId: null,
         status: "active",
         filePath: "pins/pin-1/audio.webm",
      })

      const service = new PinService(createFakeContext())
      const result = await service.getAudioUrl("pin-1")

      expect(result.url).toBe("/api/pins/pin-1/audio")
      expect(findAudioSourceMock).toHaveBeenCalledWith("pin-1")
   })

   it("所有者が非公開ピンにアクセスすると配信URLを返す", async () => {
      findAudioSourceMock.mockResolvedValue({
         userId: "owner-1",
         status: "processing",
         filePath: "pins/pin-2/audio.webm",
      })

      const service = new PinService(createFakeContext("owner-1"))
      const result = await service.getAudioUrl("pin-2")

      expect(result.url).toBe("/api/pins/pin-2/audio")
   })

   it("他人の非公開ピンは404を投げる", async () => {
      findAudioSourceMock.mockResolvedValue({
         userId: "owner-1",
         status: "processing",
         filePath: "pins/pin-2/audio.webm",
      })

      const service = new PinService(createFakeContext("someone-else"))

      await expect(service.getAudioUrl("pin-2")).rejects.toMatchObject({
         statusCode: 404,
      })
   })

   it("存在しないピンは404を投げる", async () => {
      findAudioSourceMock.mockResolvedValue(null)

      const service = new PinService(createFakeContext())

      await expect(service.getAudioUrl("missing")).rejects.toBeInstanceOf(
         APIException,
      )
      await expect(service.getAudioUrl("missing")).rejects.toMatchObject({
         statusCode: 404,
      })
   })

   it("削除済みピンは所有者でも404を投げる", async () => {
      findAudioSourceMock.mockResolvedValue({
         userId: "owner-1",
         status: "deleted",
         filePath: "pins/pin-4/audio.webm",
      })

      const service = new PinService(createFakeContext("owner-1"))

      await expect(service.getAudioUrl("pin-4")).rejects.toMatchObject({
         statusCode: 404,
      })
   })

   it("ファイルパスが求まらない場合は500を投げる", async () => {
      findAudioSourceMock.mockResolvedValue({
         userId: null,
         status: "active",
         filePath: null,
      })

      const service = new PinService(createFakeContext())

      await expect(service.getAudioUrl("pin-3")).rejects.toMatchObject({
         statusCode: 500,
      })
   })
})

describe("PinService.getNearbyPins", () => {
   const sampleBounds = {
      bounds: { north: 35.7, south: 35.6, east: 139.8, west: 139.6 },
      limit: 50,
   }

   beforeEach(() => {
      findWithinBoundsMock.mockReset()
   })

   it("ログインユーザーの userId をリポジトリに渡して周辺ピンを取得する", async () => {
      findWithinBoundsMock.mockResolvedValue([
         { id: "pin-own", isOwner: true, location: { lat: 35.65, lng: 139.7 } },
         {
            id: "pin-other",
            isOwner: false,
            location: { lat: 35.66, lng: 139.71 },
         },
      ])

      const service = new PinService(createFakeContext("user-1"))
      const pins = await service.getNearbyPins(sampleBounds)

      expect(findWithinBoundsMock).toHaveBeenCalledWith(sampleBounds, "user-1")
      expect(pins.map((p) => ({ id: p.id, isOwner: p.isOwner }))).toEqual([
         { id: "pin-own", isOwner: true },
         { id: "pin-other", isOwner: false },
      ])
   })

   it("未ログイン時は undefined で周辺ピンを取得する", async () => {
      findWithinBoundsMock.mockResolvedValue([
         { id: "pin-1", isOwner: false, location: { lat: 35.65, lng: 139.7 } },
      ])

      const service = new PinService(createFakeContext())
      const pins = await service.getNearbyPins(sampleBounds)

      expect(findWithinBoundsMock).toHaveBeenCalledWith(sampleBounds, undefined)
      expect(pins[0]?.isOwner).toBe(false)
   })
})

describe("PinService.createPin R2 キー所有チェック", () => {
   beforeEach(() => {
      createPinMock.mockReset()
   })

   it("自分の R2 キーを指定したピン作成を許可する", async () => {
      createPinMock.mockResolvedValue({
         id: "pin-own",
         location: { lat: 35.68, lng: 139.76 },
         createdAt: "2026-12-06T00:00:00Z",
      })
      const service = new PinService(createFakeContext("user-a"))

      const created = await service.createPin({
         location: { lat: 35.68, lng: 139.76 },
         audio: {
            url: "storage://sonory-audio/user-a/2026-12-06/mine.webm",
            duration: 10,
            format: "webm",
         },
         audio_file_path: "user-a/2026-12-06/mine.webm",
      })

      expect(created.id).toBe("pin-own")
      expect(createPinMock).toHaveBeenCalledTimes(1)
   })

   it("他人の R2 キーを指定したピン作成を 403 で拒否する", async () => {
      const service = new PinService(createFakeContext("user-a"))

      await expect(
         service.createPin({
            location: { lat: 35.68, lng: 139.76 },
            audio: {
               url: "storage://sonory-audio/user-b/2026-12-06/secret.webm",
               duration: 10,
               format: "webm",
            },
            audio_file_path: "user-b/2026-12-06/secret.webm",
         }),
      ).rejects.toMatchObject({
         statusCode: 403,
      })
      expect(createPinMock).not.toHaveBeenCalled()
   })

   it("パストラバーサルを含む R2 キーを 403 で拒否する", async () => {
      const service = new PinService(createFakeContext("user-a"))

      await expect(
         service.createPin({
            location: { lat: 35.68, lng: 139.76 },
            audio_file_path: "user-a/../user-b/2026-12-06/secret.webm",
         }),
      ).rejects.toMatchObject({
         statusCode: 403,
      })
      expect(createPinMock).not.toHaveBeenCalled()
   })
})
