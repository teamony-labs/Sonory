import {
   integer,
   real,
   sqliteTable,
   text,
   uniqueIndex,
} from "drizzle-orm/sqlite-core"

export const user = sqliteTable("user", {
   id: text("id").primaryKey(),
   name: text("name").notNull(),
   email: text("email").notNull().unique(),
   emailVerified: integer("email_verified", { mode: "boolean" })
      .notNull()
      .default(false),
   image: text("image"),
   isAnonymous: integer("is_anonymous", { mode: "boolean" })
      .notNull()
      .default(false),
   createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
   updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
})

export const session = sqliteTable("session", {
   id: text("id").primaryKey(),
   expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
   token: text("token").notNull().unique(),
   createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
   updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
   ipAddress: text("ip_address"),
   userAgent: text("user_agent"),
   userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
})

export const account = sqliteTable("account", {
   id: text("id").primaryKey(),
   accountId: text("account_id").notNull(),
   providerId: text("provider_id").notNull(),
   userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
   accessToken: text("access_token"),
   refreshToken: text("refresh_token"),
   idToken: text("id_token"),
   accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp_ms",
   }),
   refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp_ms",
   }),
   scope: text("scope"),
   password: text("password"),
   createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
   updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
})

export const verification = sqliteTable("verification", {
   id: text("id").primaryKey(),
   identifier: text("identifier").notNull(),
   value: text("value").notNull(),
   expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
   createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
   updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
})

export const soundPins = sqliteTable("sound_pins", {
   id: text("id").primaryKey(),
   userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
   lat: real("lat").notNull(),
   lng: real("lng").notNull(),
   accuracy: real("accuracy"),
   audioKey: text("audio_key").notNull(),
   audioDuration: real("audio_duration").notNull(),
   audioFormat: text("audio_format").$type<"webm" | "mp3" | "wav">().notNull(),
   weatherTemperature: real("weather_temperature"),
   weatherCondition: text("weather_condition"),
   weatherWindSpeed: real("weather_wind_speed"),
   weatherHumidity: real("weather_humidity"),
   timeTag: text("time_tag").$type<"朝" | "昼" | "夕" | "夜">(),
   aiAnalysisResult: text("ai_analysis_result"),
   status: text("status")
      .$type<"active" | "processing" | "deleted" | "reported">()
      .notNull()
      .default("active"),
   title: text("title"),
   deviceInfo: text("device_info"),
   createdAt: text("created_at").notNull(),
   updatedAt: text("updated_at").notNull(),
   deletedAt: text("deleted_at"),
})

export const pinReports = sqliteTable(
   "pin_reports",
   {
      id: text("id").primaryKey(),
      pinId: text("pin_id")
         .notNull()
         .references(() => soundPins.id, { onDelete: "cascade" }),
      reporterUserId: text("reporter_user_id").references(() => user.id, {
         onDelete: "set null",
      }),
      reason: text("reason").notNull(),
      createdAt: text("created_at").notNull(),
   },
   (table) => [
      uniqueIndex("idx_pin_reports_pin_reporter").on(
         table.pinId,
         table.reporterUserId,
      ),
   ],
)

export type SoundPinRow = typeof soundPins.$inferSelect
export type SoundPinInsertRow = typeof soundPins.$inferInsert
