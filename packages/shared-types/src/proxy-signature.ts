import { PROXY_SIGNATURE_TTL_MS } from "./api.js"

const encoder = new TextEncoder()

function toBase64Url(bytes: ArrayBuffer): string {
   const view = new Uint8Array(bytes)
   let binary = ""
   for (const byte of view) binary += String.fromCharCode(byte)
   return btoa(binary)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "")
}

async function hmac(secret: string, message: string): Promise<string> {
   const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
   )
   const signature = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(message),
   )
   return toBase64Url(signature)
}

/**
 * 中継が伝える IP と時刻に HMAC を付ける。シークレットそのものは送らない。
 */
export async function signProxyIp(
   secret: string,
   ip: string,
   timestamp: number,
): Promise<string> {
   return hmac(secret, `${timestamp}.${ip}`)
}

/**
 * 署名が一致し、時刻が TTL 以内かを検証する。
 */
export async function verifyProxyIp(
   secret: string,
   ip: string,
   timestamp: number,
   signature: string,
   now: number = Date.now(),
): Promise<boolean> {
   if (!Number.isFinite(timestamp)) return false
   if (Math.abs(now - timestamp) > PROXY_SIGNATURE_TTL_MS) return false
   const expected = await signProxyIp(secret, ip, timestamp)
   if (expected.length !== signature.length) return false
   let diff = 0
   for (let i = 0; i < expected.length; i++) {
      diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i)
   }
   return diff === 0
}
