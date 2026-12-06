"use client"

import { Button } from "@/components/atoms/Button"
import type { AccountSectionProps } from "./types"

/**
 * 設定シートのアカウント欄
 *
 * @description
 * 匿名ユーザーには Google 連携/ログインの導線を、連携済みユーザーにはメールアドレスとログアウトを出す。
 * Better Auth の `onLinkAccount` により、連携時にこの端末で作ったピンも引き継がれる。
 */
export function AccountSection({
   isAnonymous,
   email,
   isBusy,
   onLink,
   onSignOut,
}: AccountSectionProps) {
   return (
      <section className="space-y-3">
         <h3 className="font-semibold text-lg text-white">アカウント</h3>

         {isAnonymous ? (
            <div className="space-y-3 rounded-xl border border-white/15 bg-white/5 px-4 py-3">
               <p className="text-neutral-300 text-sm leading-relaxed">
                  Google
                  アカウントでログインすると、この端末で作ったピンを別の端末でも引き継げます
               </p>
               <Button intent="accent" block onClick={onLink} disabled={isBusy}>
                  Google アカウントで連携・ログイン
               </Button>
            </div>
         ) : (
            <div className="space-y-3 rounded-xl border border-white/15 bg-white/5 px-4 py-3">
               <p className="text-sm text-white">
                  {email ?? "Google アカウント"} で連携中
               </p>
               <Button block onClick={onSignOut} disabled={isBusy}>
                  ログアウト
               </Button>
            </div>
         )}
      </section>
   )
}
