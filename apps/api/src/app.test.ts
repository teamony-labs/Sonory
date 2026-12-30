import { describe, expect, it, vi } from "vitest"
import { createApp } from "./app"
import { APIException } from "./middleware/error"

const handler = vi.fn(
   (req: Request) => new Response(req.headers.get("cf-connecting-ip")),
)
vi.mock("./lib/auth", () => ({ createAuth: () => ({ handler }) }))

describe("API のリクエスト保護", () => {
   const app = createApp()
   it.each(["/api/pins", "/api/pins/upload", "/api/audio/upload"])(
      "%s は別オリジンと Origin のない Cookie 付き POST を拒否する",
      async (path) => {
         for (const origin of ["https://other.example", "null", ""]) {
            const res = await app.request(
               path,
               {
                  method: "POST",
                  headers: {
                     cookie: "session=test",
                     ...(origin ? { origin } : {}),
                  },
               },
               { CORS_ORIGIN: "https://web.example" },
            )
            expect(res.status).toBe(403)
         }
      },
   )

   it("許可した Origin の DELETE はレート制限へ進む", async () => {
      const res = await app.request(
         "/api/pins/test",
         {
            method: "DELETE",
            headers: { origin: "https://web.example", cookie: "session=test" },
         },
         {
            CORS_ORIGIN: "https://other.example, https://web.example",
            RL_DEFAULT: { limit: async () => ({ success: false }) },
         },
      )
      expect(res.status).toBe(429)
   })

   it("制限を超えた認証リクエストは Better Auth に渡さない", async () => {
      handler.mockClear()
      const res = await app.request(
         "/api/auth/sign-in/anonymous",
         { method: "POST" },
         { RL_DEFAULT: { limit: async () => ({ success: false }) } },
      )
      expect(res.status).toBe(429)
      expect(res.headers.get("Retry-After")).toBe("60")
      expect(handler).not.toHaveBeenCalled()
   })

   it("認証には Cloudflare の利用者 IP を渡す", async () => {
      const res = await app.request(
         "/api/auth/get-session",
         {
            headers: {
               "cf-connecting-ip": "192.0.2.1",
               "x-forwarded-for": "192.0.2.2",
            },
         },
         { RL_DEFAULT: { limit: async () => ({ success: true }) } },
      )
      expect(await res.text()).toBe("192.0.2.1")
   })

   it("クライアントが付けた X-Request-ID を反射せず、サーバーで採番する", async () => {
      const res = await app.request(
         "/",
         { headers: { "x-request-id": "injected-id-123" } },
         {},
      )
      const requestId = res.headers.get("x-request-id")
      expect(requestId).not.toBe("injected-id-123")
      expect(requestId).toMatch(/^[0-9a-f-]{36}$/)
   })

   it("5xx では内部のエラーメッセージと詳細を返さない", async () => {
      const testApp = createApp()
      testApp.get("/failure", () => {
         throw new APIException("STORAGE_ERROR", "internal message", 503, {
            reason: "internal detail",
         })
      })
      const res = await testApp.request("/failure", {}, {})
      expect(res.status).toBe(503)
      expect(await res.text()).not.toContain("internal")
   })

   it.each(["/api/openapi.json", "/api/docs"])(
      "%s はローカル開発以外では返さない",
      async (path) => {
         const production = await app.request(
            path,
            {},
            {
               ENVIRONMENT: "production",
            },
         )
         expect(production.status).toBe(404)

         const development = await app.request(
            path,
            {},
            {
               ENVIRONMENT: "development",
            },
         )
         expect(development.status).toBe(200)
      },
   )
})
