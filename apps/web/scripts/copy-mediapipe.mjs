// 音の分類に使う MediaPipe の WASM を node_modules から public/mediapipe/<版>/ に写す（22MB あるので Git には入れない）
import { copyFile, mkdir, readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { basename, dirname, join } from "node:path"

const require = createRequire(import.meta.url)
const files = [
   require.resolve("@mediapipe/tasks-audio/audio_wasm_internal.js"),
   require.resolve("@mediapipe/tasks-audio/audio_wasm_internal.wasm"),
]
const packageJson = join(dirname(files[0]), "..", "package.json")
const { version } = JSON.parse(await readFile(packageJson, "utf8"))
const outDir = join("public", "mediapipe", version)

await mkdir(outDir, { recursive: true })
for (const file of files) {
   await copyFile(file, join(outDir, basename(file)))
}
