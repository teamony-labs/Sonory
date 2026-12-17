/**
 * 音声ピンマーカー管理コンポーネント
 *
 * @description 地図上の音声ピンマーカーの作成・更新・削除を管理
 * 広域クラスタリング・高ズーム時の重なり散らし配置・パフォーマンス最適化を含む
 * @example
 * ```tsx
 * <SoundPinMarkers
 *   map={mapInstance}
 *   pins={soundPins}
 *   selectedPinId={selectedId}
 *   onPinSelect={(id) => setSelectedId(id)}
 * />
 * ```
 */

"use client"

import mapboxgl from "mapbox-gl"
import { MotionConfig } from "motion/react"
import { useCallback, useEffect, useRef } from "react"
import { createRoot, type Root } from "react-dom/client"
import { ClusterBadge } from "@/components/atoms/ClusterBadge"
import { SoundPinIcon } from "@/components/atoms/SoundPinIcon"
import type { SoundPin } from "@/store/useSoundPinStore"
import {
   clusterPins,
   DEFAULT_CLUSTERING_CONFIG,
   type PinCluster,
} from "@/utils/clustering"

export type SoundPinMarkersProps = {
   /** Mapboxマップインスタンス */
   map: mapboxgl.Map | null
   /** マップスタイルの読み込み状態 */
   mapStyleLoaded: boolean
   /** 音声ピンの配列 */
   pins: SoundPin[]
   /** 選択中のピンID */
   selectedPinId: string | null
   /** ピン選択時のコールバック */
   onPinSelect: (
      pinId: string | null,
      triggerElement?: HTMLElement | null,
   ) => void
}

function pinVisualChanged(next: SoundPin, prev: SoundPin): boolean {
   return (
      next.id !== prev.id ||
      next.isPersisted !== prev.isPersisted ||
      next.isOwner !== prev.isOwner ||
      next.primaryLabel !== prev.primaryLabel ||
      next.primaryConfidence !== prev.primaryConfidence ||
      next.classificationResults.length !== prev.classificationResults.length ||
      next.audioData.duration !== prev.audioData.duration ||
      next.recordedAt.getTime() !== prev.recordedAt.getTime()
   )
}

function clusterChanged(next: PinCluster, prev: PinCluster): boolean {
   if (
      next.id !== prev.id ||
      next.count !== prev.count ||
      next.isSingle !== prev.isSingle ||
      next.canSeparateByZoom !== prev.canSeparateByZoom ||
      next.offset.x !== prev.offset.x ||
      next.offset.y !== prev.offset.y ||
      Math.abs(next.center.latitude - prev.center.latitude) > 0.000001 ||
      Math.abs(next.center.longitude - prev.center.longitude) > 0.000001 ||
      next.pins.length !== prev.pins.length
   ) {
      return true
   }

   for (let i = 0; i < next.pins.length; i++) {
      const nextPin = next.pins[i]
      const prevPin = prev.pins[i]
      if (!nextPin || !prevPin || pinVisualChanged(nextPin, prevPin)) {
         return true
      }
   }

   return false
}

export function SoundPinMarkers({
   map,
   mapStyleLoaded,
   pins,
   selectedPinId,
   onPinSelect,
}: SoundPinMarkersProps): null {
   const clusterMarkersRef = useRef<Map<string, mapboxgl.Marker>>(new Map())
   const rootMapRef = useRef<Map<string, Root>>(new Map())
   const currentClustersRef = useRef<PinCluster[]>([])
   const currentZoomRef = useRef<number>(0)
   const lastSelectedPinIdRef = useRef<string | null>(null)
   const updateTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

   const onPinSelectRef = useRef(onPinSelect)
   const selectedPinIdRef = useRef(selectedPinId)

   useEffect(() => {
      onPinSelectRef.current = onPinSelect
      selectedPinIdRef.current = selectedPinId
   })

   const renderMarkerContent = useCallback(
      (root: Root, markerElement: HTMLElement, cluster: PinCluster): void => {
         if (!map) return

         // Mapbox が付与する mapboxgl-marker / mapboxgl-marker-anchor-center を消さないよう classList を使う
         markerElement.classList.add("cluster-marker")
         markerElement.style.cursor = "pointer"
         markerElement.dataset.clusterId = cluster.id
         markerElement.dataset.pinIds = cluster.pins
            .map((pin) => pin.id)
            .join(",")

         if (cluster.isSingle) {
            const pin = cluster.pins[0]
            if (!pin) return

            const isSelected = selectedPinIdRef.current === pin.id
            markerElement.style.zIndex = isSelected ? "20" : "10"

            const isAnalyzing = !pin.isPersisted || !pin.classificationResults
            const iconVariant = isSelected
               ? "active"
               : isAnalyzing
                 ? "analyzing"
                 : "default"

            const handlePinClick = (
               triggerElement: HTMLButtonElement,
            ): void => {
               onPinSelectRef.current(
                  selectedPinIdRef.current === pin.id ? null : pin.id,
                  triggerElement,
               )
            }

            // マーカーは別の React ルートなので、Providers の MotionConfig が届かない
            root.render(
               <MotionConfig reducedMotion="user">
                  <SoundPinIcon
                     size="medium"
                     variant={iconVariant}
                     onClick={handlePinClick}
                     animated={true}
                     primaryLabel={pin.primaryLabel}
                     primaryConfidence={pin.primaryConfidence}
                  />
               </MotionConfig>,
            )
            return
         }

         markerElement.style.zIndex = "15"

         const handleClusterClick = (): void => {
            if (cluster.canSeparateByZoom) {
               const bounds = new mapboxgl.LngLatBounds()
               for (const pin of cluster.pins) {
                  bounds.extend([pin.longitude, pin.latitude])
               }
               map.fitBounds(bounds, {
                  padding: 50,
                  maxZoom: DEFAULT_CLUSTERING_CONFIG.expandMaxZoom,
               })
            } else {
               map.easeTo({
                  center: [cluster.center.longitude, cluster.center.latitude],
                  zoom: Math.max(
                     map.getZoom(),
                     DEFAULT_CLUSTERING_CONFIG.expandMaxZoom,
                  ),
                  duration: 500,
               })
            }
         }

         // ClusterBadge は CSS で入るので MotionConfig は不要
         root.render(
            <ClusterBadge count={cluster.count} onClick={handleClusterClick} />,
         )
      },
      [map],
   )

   const createClusterMarker = useCallback(
      (cluster: PinCluster): mapboxgl.Marker | null => {
         if (!map) return null

         try {
            const markerElement = document.createElement("div")
            const root = createRoot(markerElement)
            rootMapRef.current.set(cluster.id, root)
            renderMarkerContent(root, markerElement, cluster)

            const marker = new mapboxgl.Marker({
               element: markerElement,
               anchor: "center",
               offset: [cluster.offset.x, cluster.offset.y],
            })
               .setLngLat([cluster.center.longitude, cluster.center.latitude])
               .addTo(map)

            return marker
         } catch (error) {
            console.error("クラスタマーカーの作成に失敗:", error)
            return null
         }
      },
      [map, renderMarkerContent],
   )

   const clustersChanged = useCallback(
      (newClusters: PinCluster[], oldClusters: PinCluster[]): boolean => {
         if (selectedPinIdRef.current !== lastSelectedPinIdRef.current) {
            return true
         }

         if (newClusters.length !== oldClusters.length) {
            return true
         }

         for (let i = 0; i < newClusters.length; i++) {
            const nextCluster = newClusters[i]
            const prevCluster = oldClusters[i]
            if (
               !nextCluster ||
               !prevCluster ||
               clusterChanged(nextCluster, prevCluster)
            ) {
               return true
            }
         }

         return false
      },
      [],
   )

   const removeObsoleteMarkers = useCallback(
      (newClusterIds: Set<string>): void => {
         const existingClusterIds = new Set(clusterMarkersRef.current.keys())

         for (const clusterId of existingClusterIds) {
            if (!newClusterIds.has(clusterId)) {
               const marker = clusterMarkersRef.current.get(clusterId)
               if (marker) {
                  marker.remove()
                  clusterMarkersRef.current.delete(clusterId)
               }

               const root = rootMapRef.current.get(clusterId)
               if (root) {
                  setTimeout(() => {
                     root.unmount()
                  }, 0)
                  rootMapRef.current.delete(clusterId)
               }
            }
         }
      },
      [],
   )

   const updateMarkersIncremental = useCallback(
      (newClusters: PinCluster[]): void => {
         if (!map) return

         const previous = new Map(
            currentClustersRef.current.map((cluster) => [cluster.id, cluster]),
         )
         const newClusterIds = new Set(newClusters.map((c) => c.id))

         for (const cluster of newClusters) {
            const existingMarker = clusterMarkersRef.current.get(cluster.id)

            if (existingMarker) {
               const prev = previous.get(cluster.id)
               const pinId = cluster.isSingle ? cluster.pins[0]?.id : undefined
               const selectionChanged =
                  (pinId === selectedPinIdRef.current) !==
                  (pinId === lastSelectedPinIdRef.current)
               if (
                  prev &&
                  !selectionChanged &&
                  !clusterChanged(cluster, prev)
               ) {
                  continue
               }

               const currentLngLat = existingMarker.getLngLat()
               const newLng = cluster.center.longitude
               const newLat = cluster.center.latitude

               if (
                  Math.abs(currentLngLat.lng - newLng) > 0.000001 ||
                  Math.abs(currentLngLat.lat - newLat) > 0.000001
               ) {
                  existingMarker.setLngLat([newLng, newLat])
               }

               const currentOffset = existingMarker.getOffset?.()
               if (
                  !currentOffset ||
                  currentOffset.x !== cluster.offset.x ||
                  currentOffset.y !== cluster.offset.y
               ) {
                  existingMarker.setOffset([cluster.offset.x, cluster.offset.y])
               }

               const existingRoot = rootMapRef.current.get(cluster.id)
               if (existingRoot) {
                  renderMarkerContent(
                     existingRoot,
                     existingMarker.getElement(),
                     cluster,
                  )
               }
            } else {
               const marker = createClusterMarker(cluster)
               if (marker) {
                  clusterMarkersRef.current.set(cluster.id, marker)
               }
            }
         }

         // 展開・再集約でフォーカス中のマーカーが消える場合のみ移動する
         const focused = currentClustersRef.current.find(
            (cluster) =>
               !newClusterIds.has(cluster.id) &&
               clusterMarkersRef.current
                  .get(cluster.id)
                  ?.getElement()
                  .contains(document.activeElement),
         )
         removeObsoleteMarkers(newClusterIds)
         const pinId = focused?.pins[0]?.id
         if (pinId) {
            const target = newClusters.find((cluster) =>
               cluster.pins.some((pin) => pin.id === pinId),
            )
            if (target) {
               requestAnimationFrame(() => {
                  if (document.activeElement !== document.body) return
                  clusterMarkersRef.current
                     .get(target.id)
                     ?.getElement()
                     .querySelector("button")
                     ?.focus({ preventScroll: true })
               })
            }
         }

         currentClustersRef.current = newClusters
         lastSelectedPinIdRef.current = selectedPinIdRef.current
      },
      [map, createClusterMarker, renderMarkerContent, removeObsoleteMarkers],
   )

   const updateMarkersNow = useCallback(() => {
      if (!map || !mapStyleLoaded) return

      const currentZoom = map.getZoom()

      const newClusters = clusterPins(pins, map)
      const hasChanges = clustersChanged(
         newClusters,
         currentClustersRef.current,
      )
      const hasNoMarkers =
         clusterMarkersRef.current.size === 0 && newClusters.length > 0
      const shouldUpdate = hasChanges || hasNoMarkers

      if (shouldUpdate) {
         updateMarkersIncremental(newClusters)
      }

      currentZoomRef.current = currentZoom
   }, [map, mapStyleLoaded, pins, clustersChanged, updateMarkersIncremental])

   const debouncedUpdateMarkers = useCallback(() => {
      if (!map || !mapStyleLoaded) return

      if (updateTimeoutRef.current) {
         clearTimeout(updateTimeoutRef.current)
      }

      updateTimeoutRef.current = setTimeout(() => {
         updateTimeoutRef.current = null
         updateMarkersNow()
      }, 50)
   }, [map, mapStyleLoaded, updateMarkersNow])

   useEffect(() => {
      debouncedUpdateMarkers()
   }, [map, pins, mapStyleLoaded, selectedPinId, debouncedUpdateMarkers])

   useEffect(() => {
      if (!map || !mapStyleLoaded) return

      const handleZoom = (): void => {
         const z = map.getZoom()
         const prevZ = currentZoomRef.current
         const crossedExpandZoom =
            prevZ < DEFAULT_CLUSTERING_CONFIG.maxZoom !==
            z < DEFAULT_CLUSTERING_CONFIG.maxZoom
         if (crossedExpandZoom || Math.abs(z - prevZ) >= 0.5) {
            if (updateTimeoutRef.current) {
               clearTimeout(updateTimeoutRef.current)
               updateTimeoutRef.current = null
            }
            updateMarkersNow()
         }
      }

      const handleMoveEnd = (): void => {
         // 展開前のクラスタは画面位置に依存しない。ピン更新の予約は残す。
         const zoom = map.getZoom()
         if (
            zoom < DEFAULT_CLUSTERING_CONFIG.maxZoom &&
            zoom === currentZoomRef.current
         ) {
            return
         }
         if (updateTimeoutRef.current) {
            clearTimeout(updateTimeoutRef.current)
            updateTimeoutRef.current = null
         }
         updateMarkersNow()
      }

      map.on("zoom", handleZoom)
      map.on("moveend", handleMoveEnd)

      return () => {
         map.off("zoom", handleZoom)
         map.off("moveend", handleMoveEnd)
      }
   }, [map, mapStyleLoaded, updateMarkersNow])

   useEffect(() => {
      const markers = clusterMarkersRef.current
      const roots = rootMapRef.current

      return () => {
         if (updateTimeoutRef.current) {
            clearTimeout(updateTimeoutRef.current)
         }

         for (const marker of markers.values()) {
            marker.remove()
         }
         markers.clear()

         for (const root of roots.values()) {
            setTimeout(() => {
               root.unmount()
            }, 0)
         }
         roots.clear()

         currentClustersRef.current = []
      }
   }, [])

   return null
}
