import { describe, expect, it } from "vitest"
import { PinRepository } from "./pin.repository"

const row = {
   id: "pin-1",
   userId: "owner-1",
   lat: 35.6,
   lng: 139.7,
   accuracy: 5,
   audioKey: "owner-1/2026-12-31/a.webm",
   audioDuration: 10,
   audioFormat: "webm",
   weatherTemperature: null,
   weatherCondition: null,
   weatherWindSpeed: null,
   weatherHumidity: null,
   timeTag: null,
   aiAnalysisResult: null,
   status: "active",
   title: "電車の音",
   deviceInfo: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
   createdAt: "2026-12-31T00:00:00.000Z",
   updatedAt: "2026-12-31T00:00:00.000Z",
   deletedAt: null,
}

// drizzle の D1 ドライバは raw() の結果を select の列順で位置的に読む
function toRawRow(r: typeof row): unknown[] {
   return [
      r.id,
      r.userId,
      r.lat,
      r.lng,
      r.accuracy,
      r.audioKey,
      r.audioDuration,
      r.audioFormat,
      r.weatherTemperature,
      r.weatherCondition,
      r.weatherWindSpeed,
      r.weatherHumidity,
      r.timeTag,
      r.aiAnalysisResult,
      r.status,
      r.title,
      r.deviceInfo,
      r.createdAt,
      r.updatedAt,
      r.deletedAt,
   ]
}

function fakeD1(rows: Array<typeof row>): D1Database {
   const statement = {
      bind: () => statement,
      raw: async () => rows.map(toRawRow),
   }
   return {
      prepare: () => statement,
   } as unknown as D1Database
}

describe("PinRepository.findWithinBounds の deviceInfo", () => {
   it("所有者には deviceInfo を返す", async () => {
      const repo = new PinRepository(fakeD1([row]))
      const pins = await repo.findWithinBounds(
         {
            bounds: { north: 36, south: 35, east: 140, west: 139 },
            limit: 1,
         },
         "owner-1",
      )

      expect(pins[0]?.metadata?.deviceInfo).toBe(row.deviceInfo)
   })

   it("未認証には deviceInfo を返さない", async () => {
      const repo = new PinRepository(fakeD1([row]))
      const pins = await repo.findWithinBounds({
         bounds: { north: 36, south: 35, east: 140, west: 139 },
         limit: 1,
      })

      expect(pins[0]?.metadata).toBeUndefined()
   })

   it("他ユーザーには deviceInfo を返さない", async () => {
      const repo = new PinRepository(fakeD1([row]))
      const pins = await repo.findWithinBounds(
         {
            bounds: { north: 36, south: 35, east: 140, west: 139 },
            limit: 1,
         },
         "someone-else",
      )

      expect(pins[0]?.metadata).toBeUndefined()
   })
})
