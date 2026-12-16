import { afterEach, describe, expect, it, vi } from "vitest"
import { requestMicrophoneStream, stopStream } from "./microphone"

afterEach(() => {
   vi.unstubAllGlobals()
})

describe("requestMicrophoneStream", () => {
   it("録音の確認直後に何度撮り直しても、マイク取得前に再生専用モードを解除する", async () => {
      const audioSession = { type: "auto" }
      const modes: string[] = []
      const getUserMedia = vi.fn<
         () => Promise<{ getTracks: () => { stop: () => void }[] }>
      >(async () => {
         modes.push(audioSession.type)
         return { getTracks: () => [{ stop: vi.fn<() => void>() }] }
      })
      vi.stubGlobal("navigator", {
         audioSession,
         mediaDevices: { getUserMedia },
      })

      for (let i = 0; i < 3; i++) {
         const request = requestMicrophoneStream()
         expect(getUserMedia).toHaveBeenCalledTimes(i + 1)
         stopStream(await request)
         // 確認画面で WaveSurfer を開き、閉じてもこの設定は残る。
         audioSession.type = "playback"
      }

      expect(modes).toEqual(["auto", "auto", "auto"])
   })

   it("録音できるモードは変更しない", async () => {
      const audioSession = { type: "play-and-record" }
      const getUserMedia = vi.fn<() => Promise<object>>().mockResolvedValue({})
      vi.stubGlobal("navigator", {
         audioSession,
         mediaDevices: { getUserMedia },
      })

      await requestMicrophoneStream()

      expect(audioSession.type).toBe("play-and-record")
      expect(getUserMedia).toHaveBeenCalledWith({ audio: true })
   })

   it("Audio Session API がなくてもマイクを開く", async () => {
      const getUserMedia = vi.fn<() => Promise<object>>().mockResolvedValue({})
      vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } })

      await requestMicrophoneStream()

      expect(getUserMedia).toHaveBeenCalledWith({ audio: true })
   })

   it("モードが変更できなくてもマイクの拒否理由をそのまま返す", async () => {
      const audioSession = Object.freeze({ type: "playback" })
      const denied = new DOMException("denied", "NotAllowedError")
      const getUserMedia = vi
         .fn<() => Promise<never>>()
         .mockRejectedValue(denied)
      vi.stubGlobal("navigator", {
         audioSession,
         mediaDevices: { getUserMedia },
      })

      await expect(requestMicrophoneStream()).rejects.toBe(denied)
      expect(getUserMedia).toHaveBeenCalledOnce()
   })
})
