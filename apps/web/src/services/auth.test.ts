import { beforeEach, describe, expect, it, vi } from "vitest"

const getSessionMock = vi.fn<() => Promise<{ data: unknown }>>()
const signInAnonymousMock = vi.fn<() => Promise<{ data: unknown }>>()
const signInSocialMock = vi.fn<
   (args: { provider: string; callbackURL: string }) => Promise<{
      error: { message?: string } | null
   }>
>()
const signOutMock = vi.fn<() => Promise<void>>()

vi.mock("better-auth/client", () => ({
   createAuthClient: () => ({
      getSession: getSessionMock,
      signIn: {
         anonymous: signInAnonymousMock,
         social: signInSocialMock,
      },
      signOut: signOutMock,
   }),
}))

vi.mock("better-auth/client/plugins", () => ({
   anonymousClient: () => ({}),
}))

const { ensureAnonymousSession, signInWithGoogle, signOutToAnonymous } =
   await import("./auth")
const { useAuthStore } = await import("@/store/useAuthStore")

describe("auth service (Better Auth client)", () => {
   beforeEach(() => {
      getSessionMock.mockReset()
      signInAnonymousMock.mockReset()
      signInSocialMock.mockReset()
      signOutMock.mockReset()
      useAuthStore.getState().setSession(null)
   })

   it("既存セッションがあれば signIn.anonymous を呼ばずに返す", async () => {
      getSessionMock.mockResolvedValue({
         data: {
            user: {
               id: "user-1",
               email: "test@example.com",
               isAnonymous: false,
            },
         },
      })

      const user = await ensureAnonymousSession()

      expect(user).toEqual({
         id: "user-1",
         isAnonymous: false,
         email: "test@example.com",
      })
      expect(signInAnonymousMock).not.toHaveBeenCalled()
      expect(useAuthStore.getState().userId).toBe("user-1")
   })

   it("セッションが無ければ匿名サインインを作成する", async () => {
      getSessionMock.mockResolvedValue({ data: null })
      signInAnonymousMock.mockResolvedValue({
         data: {
            user: {
               id: "anon-1",
               email: "temp@anon.sonory.app",
               isAnonymous: true,
            },
         },
      })

      const user = await ensureAnonymousSession()

      expect(signInAnonymousMock).toHaveBeenCalledTimes(1)
      expect(user).toEqual({
         id: "anon-1",
         isAnonymous: true,
         email: null,
      })
   })

   it("signInWithGoogle は provider: google でソーシャルログインを開始する", async () => {
      signInSocialMock.mockResolvedValue({ error: null })

      const err = await signInWithGoogle()

      expect(err).toBeNull()
      expect(signInSocialMock).toHaveBeenCalledWith({
         provider: "google",
         callbackURL: "/",
      })
   })

   it("signOutToAnonymous はログアウト後に匿名セッションを再作成する", async () => {
      signOutMock.mockResolvedValue()
      getSessionMock.mockResolvedValue({ data: null })
      signInAnonymousMock.mockResolvedValue({
         data: { user: { id: "anon-2", isAnonymous: true } },
      })

      await signOutToAnonymous()

      expect(signOutMock).toHaveBeenCalledTimes(1)
      expect(signInAnonymousMock).toHaveBeenCalledTimes(1)
      expect(useAuthStore.getState().userId).toBe("anon-2")
   })
})
