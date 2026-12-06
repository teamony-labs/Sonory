import { createAuthClient } from "better-auth/client"
import { anonymousClient } from "better-auth/client/plugins"
import { type AuthSessionUser, useAuthStore } from "@/store/useAuthStore"

function getAuthBaseUrl(): string {
   if (typeof window !== "undefined") {
      return window.location.origin
   }
   return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
}

const authClient = createAuthClient({
   baseURL: getAuthBaseUrl(),
   basePath: "/api/auth",
   plugins: [anonymousClient()],
})

let inflightSession: Promise<AuthSessionUser | null> | null = null

function toSessionUser(rawUser: {
   id: string
   email?: string | null
   isAnonymous?: boolean | null
}): AuthSessionUser {
   const isAnonymous = rawUser.isAnonymous ?? false
   return {
      id: rawUser.id,
      isAnonymous,
      email: isAnonymous ? null : (rawUser.email ?? null),
   }
}

/**
 * 現在のサーバーセッションを取得してストアに反映する
 */
export async function fetchCurrentSession(): Promise<AuthSessionUser | null> {
   const result = await authClient.getSession()
   const rawUser = result.data?.user
   const sessionUser = rawUser ? toSessionUser(rawUser) : null
   useAuthStore.getState().setSession(sessionUser)
   return sessionUser
}

/**
 * 匿名セッションを保証する（同時呼び出しは1本にまとめる）
 */
export async function ensureAnonymousSession(): Promise<AuthSessionUser | null> {
   if (inflightSession) {
      return inflightSession
   }

   inflightSession = (async () => {
      try {
         const existing = await fetchCurrentSession()
         if (existing) {
            return existing
         }

         const signInResult = await authClient.signIn.anonymous()
         const rawUser = signInResult.data?.user
         if (!rawUser) {
            useAuthStore.getState().setSession(null)
            return null
         }

         const sessionUser = toSessionUser({
            ...rawUser,
            isAnonymous: true,
         })
         useAuthStore.getState().setSession(sessionUser)
         return sessionUser
      } catch {
         useAuthStore.getState().setSession(null)
         return null
      } finally {
         inflightSession = null
      }
   })()

   return inflightSession
}

/**
 * 401 レスポンス時に匿名セッションを再取得する
 */
export async function reauthenticate(): Promise<boolean> {
   const user = await ensureAnonymousSession()
   return user !== null
}

/**
 * Google アカウントでログイン / 現在の匿名セッションと連携する
 *
 * 匿名セッション中に実行すると、サーバー側の `onLinkAccount` で
 * 作成したピンがそのまま Google アカウントへ引き継がれる。
 */
export async function signInWithGoogle(): Promise<string | null> {
   try {
      const result = await authClient.signIn.social({
         provider: "google",
         callbackURL: "/",
      })

      if (result.error) {
         return result.error.message ?? "Google 認証の開始に失敗しました"
      }

      return null
   } catch (error) {
      return error instanceof Error
         ? error.message
         : "Google 認証の開始に失敗しました"
   }
}

/**
 * 匿名ユーザーを Google アカウントへ連携する（Better Auth では social signIn で自動連携）
 */
export const linkGoogleAccount = signInWithGoogle

/**
 * ログアウトして新しい匿名セッションへ切り替える
 */
export async function signOutToAnonymous(): Promise<void> {
   try {
      await authClient.signOut()
   } finally {
      await ensureAnonymousSession()
   }
}
