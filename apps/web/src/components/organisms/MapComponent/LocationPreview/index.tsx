import {
   AudioLines,
   ChevronDown,
   LocateFixed,
   MapPinOff,
   Play,
   ShieldOff,
   Timer,
} from "lucide-react"
import type { ReactElement } from "react"
import { useState } from "react"
import { dismissLocationError, showLocationError } from "../hooks/locationToast"

const PREVIEWS = [
   { code: 1, label: "権限拒否", icon: ShieldOff },
   { code: 2, label: "取得失敗", icon: MapPinOff },
   { code: 3, label: "タイムアウト", icon: Timer },
] as const

export function LocationPreview(): ReactElement {
   const [status, setStatus] = useState("未取得")
   const pending = status === "測位中"

   function requestLocation(): void {
      if (!navigator.geolocation) {
         setStatus("非対応")
         return
      }
      setStatus("測位中")
      navigator.geolocation.getCurrentPosition(
         () => {
            dismissLocationError()
            setStatus("取得済み")
         },
         (error) => {
            setStatus("取得失敗")
            showLocationError(error.code, requestLocation)
         },
         { timeout: 10000, maximumAge: 0 },
      )
   }

   return (
      <details className="group glass fixed left-4 top-40 z-panel max-h-1/2 overflow-y-auto rounded-3xl border text-white shadow-xl open:w-64">
         <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium">
            <AudioLines aria-hidden className="size-5 text-accent-300" />
            位置情報テスト
            <ChevronDown
               aria-hidden
               className="ml-auto size-4 text-neutral-400 group-open:rotate-180 motion-safe:transition-transform"
            />
         </summary>
         <div className="px-2 pb-2">
            <button
               type="button"
               disabled={pending}
               onClick={requestLocation}
               className="flex min-h-12 w-full items-center gap-2 rounded-2xl bg-accent-500/15 px-3 text-sm text-accent-300 hover:bg-accent-500/25"
            >
               <LocateFixed
                  aria-hidden
                  className={
                     pending ? "size-5 motion-safe:animate-pulse" : "size-5"
                  }
               />
               現在地を取得
               <span role="status" className="ml-auto text-xs">
                  {status}
               </span>
            </button>
            <p className="px-3 pt-4 pb-1 text-xs font-medium tracking-wider text-neutral-400">
               通知プレビュー
            </p>
            {PREVIEWS.map(({ code, label, icon: Icon }) => (
               <button
                  key={code}
                  type="button"
                  onClick={() => showLocationError(code, requestLocation)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 text-sm hover:bg-white/10 focus-visible:bg-white/10 motion-safe:transition-colors"
               >
                  <Icon aria-hidden className="size-4 text-neutral-400" />
                  {label}
                  <Play
                     aria-hidden
                     className="ml-auto size-3 fill-current text-neutral-400"
                  />
               </button>
            ))}
         </div>
      </details>
   )
}
