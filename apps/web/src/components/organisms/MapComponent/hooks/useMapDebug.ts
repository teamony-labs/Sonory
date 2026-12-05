/**
 * マップデバッグ機能管理フック
 */

import { useDebugStore } from "@/store/useDebugStore"

export interface UseMapDebugReturn {
   debugMode: boolean
   debugTimeOverride: number | null
   toggleDebugMode: () => void
   setDebugTimeOverride: (time: number | null) => void
   setDebugMode: (mode: boolean) => void
}

/**
 * マップのデバッグ機能を管理するフック
 * @returns デバッグ状態と制御関数
 */
export const useMapDebug = (): UseMapDebugReturn => {
   const {
      debugMode,
      toggleDebugMode,
      debugTimeOverride,
      setDebugTimeOverride,
      setDebugMode,
   } = useDebugStore()

   return {
      debugMode,
      toggleDebugMode,
      debugTimeOverride,
      setDebugTimeOverride,
      setDebugMode,
   }
}
