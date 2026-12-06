import { create } from "zustand"

export interface AuthSessionUser {
   id: string
   isAnonymous: boolean
   email: string | null
}

interface AuthState {
   isReady: boolean
   userId: string | null
   isAnonymous: boolean
   email: string | null
   setSession: (user: AuthSessionUser | null) => void
}

/**
 * 認証状態のストア
 *
 * 正は Better Auth のサーバーセッション。起動時と認証操作後に更新するだけで永続化しない。
 */
export const useAuthStore = create<AuthState>()((set) => ({
   isReady: false,
   userId: null,
   isAnonymous: true,
   email: null,
   setSession: (user) =>
      set({
         isReady: true,
         userId: user?.id ?? null,
         isAnonymous: user?.isAnonymous ?? true,
         email: user?.email ?? null,
      }),
}))
