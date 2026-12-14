// 音の分類に使う MediaPipe の WASM を node_modules から public/mediapipe/<版>/ に写す（22MB あるので Git には入れない）
import { copyFile, mkdir, readFile } from "node:fs/promises"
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

await mkdir(outDir, { recursive: true })
for (const file of files) {
   await copyFile(file, join(outDir, basename(file)))
}
