/**
 * openapi.json を取得する。
 * ローカルサーバーが起動していれば HTTP で取得し、
 * 未起動の場合はHono API の export スクリプトにフォールバックする。
 */

import { execSync } from "node:child_process"
import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const packageRoot = path.join(scriptDir, "..")
const repoRoot = path.resolve(packageRoot, "../..")
const openapiDir = path.join(packageRoot, "openapi")

const HONO_OPENAPI_URL = "http://localhost:8787/api/openapi.json"

async function fetchJson(url: string): Promise<unknown | null> {
   try {
      const response = await fetch(url, {
         signal: AbortSignal.timeout(3_000),
      })

      if (!response.ok) {
         return null
      }

      return (await response.json()) as unknown
   } catch {
      return null
   }
}

function writeJson(filePath: string, data: unknown): void {
   fs.mkdirSync(path.dirname(filePath), { recursive: true })
   fs.writeFileSync(filePath, `${JSON.stringify(data, null, 3)}\n`)
}

function exportHonoSpec(): void {
   execSync("pnpm --filter @sonory/api run export:openapi", {
      cwd: repoRoot,
      stdio: "inherit",
   })
}

const spec = await fetchJson(HONO_OPENAPI_URL)
if (spec === null) {
   exportHonoSpec()
} else {
   writeJson(path.join(openapiDir, "hono-api.json"), spec)
}
