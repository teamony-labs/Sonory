import { MapPinOff, ShieldOff, Timer } from "lucide-react"
import { createElement } from "react"
import { toast } from "sonner"

const LOCATION_TOAST_ID = "map-geolocation"

export function dismissLocationError(): void {
   toast.dismiss(LOCATION_TOAST_ID)
}

export function showLocationError(code: number, retry: () => void): void {
   const icon = code === 1 ? ShieldOff : code === 3 ? Timer : MapPinOff
   const options = {
      id: LOCATION_TOAST_ID,
      icon: createElement(icon, { size: 18, "aria-hidden": true }),
      classNames: {
         error: "border-white/10!",
         icon: "flex! h-5 shrink-0 items-center text-warn-300",
         title: "font-medium text-white",
         description: "text-xs leading-5 text-neutral-300",
      },
   }
   if (code === 3) {
      toast.error("測位がタイムアウト", {
         ...options,
         description: null,
         action: { label: "再試行", onClick: retry },
      })
      return
   }
   toast.error(
      code === 1 ? "位置情報の許可が必要です" : "現在地を取得できませんでした",
      {
         ...options,
         classNames: {
            ...options.classNames,
            icon: options.classNames.icon + " self-start",
            closeButton: "self-start",
         },
         action: null,
         description:
            code === 1
               ? "サイト設定で位置情報を許可してください"
               : "端末の位置情報設定を確認してください",
      },
   )
}
