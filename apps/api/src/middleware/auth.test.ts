import { Hono } from "hono"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Env, Variables } from "../types/env"
import { errorHandler } from "./error"

const getSessionMock = vi.fn<
   (args: { headers: Headers }) => Promise<{
      user: { id: string }
   } | null>
>()

vi.mock("../lib/auth", () => ({
   createAuth: () => ({
      api: {
         getSession: getSessionMock,
      },
   }),
}))

const { optionalAuth, requireAuth } = await import("./auth")

function buildTestApp() {
   const app = new Hono<{ Bindings: Env; Variables: Variables }>()
   app.onError(errorHandler)
   app.get("/protected", requireAuth, (c) =>
      c.json({ userId: c.get("userId") ?? null }),
   )
   app.get("/optional", optionalAuth, (c) =>
      c.json({ userId: c.get("userId") ?? null }),
   )
   return app
}

describe("auth middleware (Better Auth)", () => {
   beforeEach(() => {
      getSessionMock.mockReset()
   })

   it("requireAuth は有効なセッションの userId をコンテキストにセットする", async () => {
      getSessionMock.mockResolvedValue({ user: { id: "user-123" } })
      const app = buildTestApp()

      const res = await app.request("/protected", {}, {} as Env)

      expect(res.status).toBe(200)
      await expect(res.json()).resolves.toEqual({ userId: "user-123" })
   })

   it("requireAuth はセッションが無い場合 401 を返す", async () => {
      getSessionMock.mockResolvedValue(null)
      const app = buildTestApp()

      const res = await app.request("/protected", {}, {} as Env)

      expect(res.status).toBe(401)
   })

   it("optionalAuth はセッションが無い場合でも 200 で続行する", async () => {
      getSessionMock.mockResolvedValue(null)
      const app = buildTestApp()

      const res = await app.request("/optional", {}, {} as Env)

      expect(res.status).toBe(200)
      await expect(res.json()).resolves.toEqual({ userId: null })
   })

   it("optionalAuth はセッション取得が例外を投げても未認証で続行する", async () => {
      getSessionMock.mockRejectedValue(new Error("db error"))
      const app = buildTestApp()

      const res = await app.request("/optional", {}, {} as Env)

      expect(res.status).toBe(200)
      await expect(res.json()).resolves.toEqual({ userId: null })
   })
})
