"use client"

/**
 * ピン操作のReact Queryミューテーションフック
 */

import type { UseMutationResult } from "@tanstack/react-query"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { deletePin } from "../services/pin-api"
import { useSoundPinStore } from "../store/useSoundPinStore"

/**
 * ピン削除ミューテーション
 */
export function useDeletePin(): UseMutationResult<void, Error, string> {
   const queryClient = useQueryClient()

   return useMutation({
      mutationFn: async (pinId: string) => {
         await deletePin(pinId)
         const store = useSoundPinStore.getState()
         store.removePin(pinId)
      },
      onSuccess: () => {
         queryClient.invalidateQueries({ queryKey: ["pins"] })
      },
   })
}
