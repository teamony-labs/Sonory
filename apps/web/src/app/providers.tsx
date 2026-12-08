"use client"

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MotionConfig } from "motion/react"
import type { PropsWithChildren } from "react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { ensureAnonymousSession } from "@/services/auth"
import { initializeNotifications } from "@/utils/notifications"
import {
   getOAuthRedirectErrorMessage,
   stripOAuthRedirectError,
} from "@/utils/oauthRedirect"
import { registerServiceWorker } from "@/utils/serviceWorker"

/**
 * アプリケーション全体のプロバイダー
 */
export function Providers({ children }: PropsWithChildren) {
   const [queryClient] = useState(
      () =>
         new QueryClient({
            defaultOptions: {
               queries: {
                  staleTime: 5 * 60 * 1000,
                  refetchOnWindowFocus: false,
                  retry: 1,
               },
            },
         }),
   )

   // 起動時に透過的に匿名セッションを確立する（ログイン壁を作らない）
   useEffect(() => {
      const redirectError = getOAuthRedirectErrorMessage(window.location.href)
      if (redirectError) {
         toast.error(redirectError)
         window.history.replaceState(
            window.history.state,
            "",
            stripOAuthRedirectError(window.location.href),
         )
      }

      ensureAnonymousSession().catch((error) => {
         console.error("匿名サインイン初期化エラー:", error)
      })
   }, [])

   useEffect(() => {
      registerServiceWorker()
      initializeNotifications()
   }, [])

   return (
      <QueryClientProvider client={queryClient}>
         {/* OS のモーション軽減が有効なら位置と拡大の動きを止め、不透明度だけ残す */}
         <MotionConfig reducedMotion="user">{children}</MotionConfig>
      </QueryClientProvider>
   )
}
