"use client"

import type { MapBounds, NearbyPin } from "@sonory/shared-types"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useMemo } from "react"
import { fetchNearbyPins } from "@/services/pin-api"
import { useAuthStore } from "@/store/useAuthStore"

interface UseNearbyPinsOptions {
   bounds: MapBounds | null
   limit?: number
   categories?: string[]
}

interface UseNearbyPinsResult {
   pins: NearbyPin[]
   isLoading: boolean
   error: Error | null
   refetch: () => void
}

const roundBounds = (bounds: MapBounds): MapBounds => {
   const precision = 50000 // ~2m precision for cache hit rate
   return {
      north: Math.round(bounds.north * precision) / precision,
      south: Math.round(bounds.south * precision) / precision,
      east: Math.round(bounds.east * precision) / precision,
      west: Math.round(bounds.west * precision) / precision,
   }
}

/**
 * 周辺ピンを取得する React Query フック
 *
 * `defaultApiClient` 経由で認証ヘッダー付きリクエストを送り、
 * `isOwner` フラグを含めた最新ピン一覧を取得する。
 */
export const useNearbyPins = ({
   bounds,
   limit = 50,
   categories,
}: UseNearbyPinsOptions): UseNearbyPinsResult => {
   const userId = useAuthStore((state) => state.userId)

   const roundedBounds = useMemo(
      () => (bounds ? roundBounds(bounds) : null),
      [bounds],
   )

   const queryKey = useMemo(
      () => ["pins", "nearby", userId, roundedBounds, limit, categories],
      [userId, roundedBounds, limit, categories],
   )

   const query = useQuery({
      queryKey,
      queryFn: async () => {
         if (!roundedBounds) {
            return []
         }
         const response = await fetchNearbyPins(roundedBounds, {
            limit,
            ...(categories ? { categories } : {}),
         })
         if (!response.success || !response.data) {
            throw new Error("ピン取得結果が不正です")
         }
         return response.data
      },
      // 地図の範囲が決まる前に全部 0 の範囲で問い合わせない
      enabled: roundedBounds !== null,
      staleTime: 2 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
      retryDelay: 300,
      placeholderData: keepPreviousData,
      networkMode: "online",
   })

   return {
      pins: query.data ?? [],
      isLoading: query.isLoading,
      error: query.error,
      refetch: query.refetch,
   }
}
