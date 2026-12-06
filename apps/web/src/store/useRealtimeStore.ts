import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { LocationData } from "./useSoundPinStore"

export interface RealtimeNotification {
   id: string
   type: "new_pin" | "pin_analysis_complete"
   pinId: string
   location: { lat: number; lng: number }
   distance: number
   timestamp: Date
   isRead: boolean
   data?: {
      title?: string
      primaryLabel?: string
      confidence?: number
   }
}

export interface NotificationSettings {
   enabled: boolean
   soundEnabled: boolean
   vibrationEnabled: boolean
   maxDistance: number
}

export type ConnectionStatus =
   | "connecting"
   | "connected"
   | "disconnected"
   | "error"

interface BroadcastMessage {
   type: "new_pin"
   pin: {
      id: string
      location: { lat: number; lng: number }
      title?: string
      primaryLabel?: string
      confidence?: number
      createdAt: string
   }
}

export interface RealtimeState {
   isConnected: boolean
   connectionStatus: ConnectionStatus
   subscribedChannels: string[]
   recentNotifications: RealtimeNotification[]
   notificationSettings: NotificationSettings
   connectionError: string | null
   userLocation: LocationData | null
}

export interface RealtimeActions {
   connectRealtime: () => Promise<void>
   disconnectRealtime: () => void
   subscribeToNearbyPins: (userLocation: LocationData, radius: number) => void
   unsubscribeFromChannel: (channelId: string) => void
   handleNewPinNotification: (payload: Record<string, unknown>) => void
   markNotificationAsRead: (notificationId: string) => void
   updateNotificationSettings: (settings: Partial<NotificationSettings>) => void
   updateUserLocation: (location: LocationData) => void
   clearNotifications: () => void
   setConnectionStatus: (status: ConnectionStatus) => void
   setConnectionError: (error: string | null) => void
}

const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
   enabled: false,
   soundEnabled: true,
   vibrationEnabled: true,
   maxDistance: 1000,
}

let activeSocket: WebSocket | null = null
let activeCellKey: string | null = null
let pingTimer: ReturnType<typeof setInterval> | null = null

function resolveWebSocketUrl(lat: number, lng: number): string | null {
   if (typeof window === "undefined") {
      return null
   }

   const apiBase =
      process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ??
      "http://localhost:8787"
   const wsBase = apiBase.replace(/^http/, "ws")
   return `${wsBase}/api/realtime/ws?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
}

function closeActiveSocket(): void {
   if (pingTimer !== null) {
      clearInterval(pingTimer)
      pingTimer = null
   }
   if (activeSocket) {
      activeSocket.close()
      activeSocket = null
   }
   activeCellKey = null
}

function calculateDistance(
   lat1: number,
   lon1: number,
   lat2: number,
   lon2: number,
): number {
   const R = 6371000
   const dLat = ((lat2 - lat1) * Math.PI) / 180
   const dLon = ((lon2 - lon1) * Math.PI) / 180
   const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
         Math.cos((lat2 * Math.PI) / 180) *
         Math.sin(dLon / 2) *
         Math.sin(dLon / 2)
   const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
   return R * c
}

function generateNotificationId(): string {
   return `notification_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
}

function isBroadcastMessage(data: unknown): data is BroadcastMessage {
   if (typeof data !== "object" || data === null) return false
   const msg = data as Record<string, unknown>
   if (msg.type !== "new_pin") return false
   if (typeof msg.pin !== "object" || msg.pin === null) return false
   const pin = msg.pin as Record<string, unknown>
   if (typeof pin.id !== "string") return false
   if (typeof pin.location !== "object" || pin.location === null) return false
   const loc = pin.location as Record<string, unknown>
   return typeof loc.lat === "number" && typeof loc.lng === "number"
}

function playSoundAlert(): void {
   if (typeof window === "undefined" || !("Audio" in window)) {
      return
   }
   try {
      const audio = new Audio("/sounds/notification.mp3")
      audio.volume = 0.3
      audio.play().catch(() => {})
   } catch {
      // 再生失敗は無視
   }
}

function triggerVibrationAlert(): void {
   if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate([200, 100, 200])
   }
}

/**
 * リアルタイム通知管理用 Zustand ストア（Cloudflare Durable Objects WebSocket）
 */
export const useRealtimeStore = create<RealtimeState & RealtimeActions>()(
   persist(
      (set, get) => ({
         isConnected: false,
         connectionStatus: "disconnected",
         subscribedChannels: [],
         recentNotifications: [],
         notificationSettings: DEFAULT_NOTIFICATION_SETTINGS,
         connectionError: null,
         userLocation: null,

         connectRealtime: async (): Promise<void> => {
            set({
               isConnected: true,
               connectionStatus: "connected",
               connectionError: null,
            })
         },

         disconnectRealtime: (): void => {
            closeActiveSocket()
            set({
               isConnected: false,
               connectionStatus: "disconnected",
               subscribedChannels: [],
               connectionError: null,
            })
         },

         subscribeToNearbyPins: (
            userLocation: LocationData,
            _radius: number,
         ): void => {
            const { notificationSettings } = get()
            if (!notificationSettings.enabled) {
               closeActiveSocket()
               return
            }

            const cellKey = `cell:${Math.floor(userLocation.latitude)}:${Math.floor(userLocation.longitude)}`
            set({ userLocation })

            if (
               activeCellKey === cellKey &&
               activeSocket &&
               (activeSocket.readyState === WebSocket.OPEN ||
                  activeSocket.readyState === WebSocket.CONNECTING)
            ) {
               return
            }

            closeActiveSocket()

            const wsUrl = resolveWebSocketUrl(
               userLocation.latitude,
               userLocation.longitude,
            )
            if (!wsUrl) {
               return
            }

            try {
               const socket = new WebSocket(wsUrl)
               activeSocket = socket
               activeCellKey = cellKey

               set({
                  connectionStatus: "connecting",
                  subscribedChannels: [cellKey],
               })

               socket.onopen = () => {
                  set({
                     isConnected: true,
                     connectionStatus: "connected",
                     connectionError: null,
                  })
                  pingTimer = setInterval(() => {
                     if (socket.readyState === WebSocket.OPEN) {
                        socket.send("ping")
                     }
                  }, 30000)
               }

               socket.onmessage = (event) => {
                  if (typeof event.data !== "string" || event.data === "pong") {
                     return
                  }
                  try {
                     const parsed = JSON.parse(event.data) as Record<
                        string,
                        unknown
                     >
                     get().handleNewPinNotification(parsed)
                  } catch {
                     // 不正なペイロードは無視
                  }
               }

               socket.onerror = () => {
                  set({
                     connectionStatus: "error",
                     connectionError: "リアルタイム通知の接続に失敗しました",
                  })
               }

               socket.onclose = () => {
                  if (activeSocket === socket) {
                     closeActiveSocket()
                     set({
                        isConnected: false,
                        connectionStatus: "disconnected",
                        subscribedChannels: [],
                     })
                  }
               }
            } catch (error) {
               set({
                  connectionStatus: "error",
                  connectionError:
                     error instanceof Error
                        ? error.message
                        : "WebSocket 接続に失敗しました",
               })
            }
         },

         unsubscribeFromChannel: (_channelId: string): void => {
            closeActiveSocket()
            set({ subscribedChannels: [] })
         },

         handleNewPinNotification: (payload: Record<string, unknown>): void => {
            const { userLocation, notificationSettings } = get()
            if (!userLocation || !notificationSettings.enabled) {
               return
            }

            if (!isBroadcastMessage(payload)) {
               return
            }

            const { pin } = payload
            const distance = calculateDistance(
               userLocation.latitude,
               userLocation.longitude,
               pin.location.lat,
               pin.location.lng,
            )

            if (distance > notificationSettings.maxDistance) {
               return
            }

            const notification: RealtimeNotification = {
               id: generateNotificationId(),
               type: "new_pin",
               pinId: pin.id,
               location: pin.location,
               distance: Math.round(distance),
               timestamp: new Date(),
               isRead: false,
               data: {
                  title: pin.title || "音声ピン",
                  primaryLabel: pin.primaryLabel,
                  confidence: pin.confidence,
               },
            }

            set((state) => ({
               recentNotifications: [
                  notification,
                  ...state.recentNotifications,
               ].slice(0, 50),
            }))

            if (notificationSettings.soundEnabled) {
               playSoundAlert()
            }
            if (notificationSettings.vibrationEnabled) {
               triggerVibrationAlert()
            }
         },

         markNotificationAsRead: (notificationId: string): void => {
            set((state) => ({
               recentNotifications: state.recentNotifications.map((n) =>
                  n.id === notificationId ? { ...n, isRead: true } : n,
               ),
            }))
         },

         updateNotificationSettings: (
            settings: Partial<NotificationSettings>,
         ): void => {
            const next = {
               ...get().notificationSettings,
               ...settings,
            }
            if (!next.enabled) {
               closeActiveSocket()
            }
            set({ notificationSettings: next })
         },

         updateUserLocation: (location: LocationData): void => {
            set({ userLocation: location })
         },

         clearNotifications: (): void => {
            set({ recentNotifications: [] })
         },

         setConnectionStatus: (status: ConnectionStatus): void => {
            set({
               connectionStatus: status,
               isConnected: status === "connected",
            })
         },

         setConnectionError: (error: string | null): void => {
            set({ connectionError: error })
         },
      }),
      {
         name: "sonory-notification-settings",
         partialize: (state) => ({
            notificationSettings: state.notificationSettings,
         }),
      },
   ),
)
