// 音の分類に使う MediaPipe の WASM を node_modules から public/mediapipe/<版>/ に写す（22MB あるので Git には入れない）
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { basename, dirname, join } from "node:path"

const require = createRequire(import.meta.url)
// nosimd は WASM SIMD が使えないブラウザ用。どちらを読むかは FilesetResolver が決める
const files = [
   "audio_wasm_internal.js",
   "audio_wasm_internal.wasm",
   "audio_wasm_nosimd_internal.js",
   "audio_wasm_nosimd_internal.wasm",
].map((file) => require.resolve(`@mediapipe/tasks-audio/${file}`))
const packageJson = join(dirname(files[0]), "..", "package.json")
const { version } = JSON.parse(await readFile(packageJson, "utf8"))
const outDir = join("public", "mediapipe", version)

// Emscripten は WASM の stderr を console.error に流すため、TFLite の INFO / 警告ログが
// Next.js の開発オーバーレイにエラーとして出る。INFO と W/I で始まる行だけ console.log に回す
const STDERR = "var err = console.error.bind(console);"
const ROUTED_STDERR =
   'var err = (...args) => { const line = String(args[0] ?? ""); (line.startsWith("INFO:") || /^[IW]\\d/.test(line) ? console.log : console.error)(...args); };'

await mkdir(outDir, { recursive: true })
for (const file of files) {
   const out = join(outDir, basename(file))
   if (!file.endsWith(".js")) {
      await copyFile(file, out)
      continue
   }
   const source = await readFile(file, "utf8")
   if (!source.includes(STDERR)) {
      throw new Error(`${basename(file)} に stderr の出力先が見つかりません`)
   }
   await writeFile(out, source.replace(STDERR, ROUTED_STDERR))
}
