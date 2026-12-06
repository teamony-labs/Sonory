import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { anonymous } from "better-auth/plugins"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/d1"
import * as schema from "../db/schema"
import type { Env } from "../types/env"
import { logger } from "../utils/logger"

const DEV_FALLBACK_SECRET = "sonory-dev-secret-change-in-production-min-32chars"

/**
 * リクエストごとの Cloudflare Workers Env から Better Auth インスタンスを生成する。
 *
 * Workers 環境では D1 バインディングがリクエストスコープになるため、
 * モジュールスコープでキャッシュせず呼び出しごとに生成する。
 */
export function createAuth(env: Env) {
   const db = drizzle(env.DB, { schema })
   const isHosted = env.ENVIRONMENT !== "development"
   const secret =
      env.BETTER_AUTH_SECRET || (isHosted ? "" : DEV_FALLBACK_SECRET)

   if (isHosted && !secret) {
      throw new Error(
         `BETTER_AUTH_SECRET is required in ${env.ENVIRONMENT} environment`,
      )
   }

   const baseURL = env.BETTER_AUTH_URL || "http://localhost:3000"
   const trustedOrigins = (env.CORS_ORIGIN || "http://localhost:3000")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)

   const hasGoogleOAuth = Boolean(
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
   )

   return betterAuth({
      database: drizzleAdapter(db, {
         provider: "sqlite",
         schema,
      }),
      baseURL,
      basePath: "/api/auth",
      secret,
      trustedOrigins,
      ...(hasGoogleOAuth
         ? {
              socialProviders: {
                 google: {
                    clientId: env.GOOGLE_CLIENT_ID as string,
                    clientSecret: env.GOOGLE_CLIENT_SECRET as string,
                 },
              },
           }
         : {}),
      plugins: [
         anonymous({
            emailDomainName: "anon.sonory.app",
            onLinkAccount: async ({ anonymousUser, newUser }) => {
               await db
                  .update(schema.soundPins)
                  .set({ userId: newUser.user.id })
                  .where(eq(schema.soundPins.userId, anonymousUser.user.id))

               logger.info("Migrated anonymous user pins to linked account", {
                  fromUserId: anonymousUser.user.id,
                  toUserId: newUser.user.id,
               })
            },
         }),
      ],
      advanced: {
         useSecureCookies: baseURL.startsWith("https://"),
      },
   })
}
