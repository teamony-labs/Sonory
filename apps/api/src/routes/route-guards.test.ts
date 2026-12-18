import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const sources = Object.fromEntries(
   readdirSync(import.meta.dirname)
      .filter((file) => file.endsWith(".ts"))
      .map((file) => [
         file,
         readFileSync(join(import.meta.dirname, file), "utf8"),
      ]),
)

/** 書き込み系とみなすメソッド */
const WRITE_METHODS = ["post", "put", "delete", "patch"]

/** 書き込み系に必要なガード */
const WRITE_GUARDS = ["requireAuth"]

interface RouteBlock {
   file: string
   name: string
   body: string
}

function collectRoutes(): RouteBlock[] {
   const routes: RouteBlock[] = []

   for (const [file, source] of Object.entries(sources)) {
      if (file.endsWith(".test.ts")) {
         continue
      }

      const pattern = /const (\w+) = createRoute\(\{([\s\S]*?)\n\}\)/g
      let match = pattern.exec(source)

      while (match !== null) {
         routes.push({
            file,
            name: match[1] as string,
            body: match[2] as string,
         })
         match = pattern.exec(source)
      }
   }

   return routes
}

const routes = collectRoutes()

describe("ルートのガード宣言", () => {
   it("ルートを1つ以上検出できている", () => {
      expect(routes.length).toBeGreaterThan(0)
   })

   it.each(routes.map((r) => [`${r.file} ${r.name}`, r] as const))(
      "%s に middleware が宣言されている",
      (_label, route) => {
         expect(route.body).toContain("middleware:")
      },
   )

   it.each(
      routes
         .filter((r) =>
            WRITE_METHODS.some((m) => r.body.includes(`method: "${m}"`)),
         )
         .map((r) => [`${r.file} ${r.name}`, r] as const),
   )("%s（書き込み系）に認証ガードがある", (_label, route) => {
      const hasGuard = WRITE_GUARDS.some((g) => route.body.includes(g))
      expect(hasGuard).toBe(true)
   })

   it.each(
      routes
         .filter((r) => /requireAuth|optionalAuth/.test(r.body))
         .map((r) => [`${r.file} ${r.name}`, r] as const),
   )("%s の認証が OpenAPI の security に出ている", (_label, route) => {
      expect(route.body).toContain(
         route.body.includes("requireAuth")
            ? "security: requiresSession"
            : "security: acceptsSession",
      )
   })
})
