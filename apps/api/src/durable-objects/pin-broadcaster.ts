import { DurableObject } from "cloudflare:workers"
import type { Env } from "../types/env"
import type { PinCreatedBroadcastPayload } from "./geo-cell"

export type { PinCreatedBroadcastPayload }
export { getGeoCellName } from "./geo-cell"

/**
 * 地理セル単位で WebSocket 接続を管理し、新ピン作成をブロードキャストする Durable Object。
 * WebSocket Hibernation API を使うため、アイドル待機中は課金されない。
 */
export class PinBroadcaster extends DurableObject<Env> {
   override async fetch(request: Request): Promise<Response> {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
         return new Response("Expected WebSocket upgrade", { status: 426 })
      }

      const pair = new WebSocketPair()
      const client = pair[0]
      const server = pair[1]

      this.ctx.acceptWebSocket(server)

      return new Response(null, {
         status: 101,
         webSocket: client,
      })
   }

   /**
    * 接続中の全クライアントへ新ピンイベントを配信する（RPC メソッド）
    */
   async broadcastPinCreated(
      payload: PinCreatedBroadcastPayload,
   ): Promise<number> {
      const serialized = JSON.stringify(payload)
      const sockets = this.ctx.getWebSockets()
      let delivered = 0

      for (const socket of sockets) {
         try {
            socket.send(serialized)
            delivered += 1
         } catch {
            // 切断済みソケットの送信失敗は無視する
         }
      }

      return delivered
   }

   override webSocketMessage(
      ws: WebSocket,
      message: string | ArrayBuffer,
   ): void {
      if (message === "ping") {
         ws.send("pong")
      }
   }

   override webSocketClose(
      ws: WebSocket,
      code: number,
      reason: string,
      _wasClean: boolean,
   ): void {
      ws.close(code, reason)
   }
}
