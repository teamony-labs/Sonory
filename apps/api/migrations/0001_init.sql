-- Better Auth の認証テーブルと音声ピン・通報テーブルを作成する初期スキーマ。

CREATE TABLE IF NOT EXISTS user (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  is_anonymous INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS session (
  id TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS account (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at INTEGER,
  refresh_token_expires_at INTEGER,
  scope TEXT,
  password TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS verification (
  id TEXT PRIMARY KEY NOT NULL,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sound_pins (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  accuracy REAL,
  audio_key TEXT NOT NULL,
  audio_duration REAL NOT NULL,
  audio_format TEXT NOT NULL CHECK (audio_format IN ('webm', 'mp3', 'wav')),
  weather_temperature REAL,
  weather_condition TEXT,
  weather_wind_speed REAL,
  weather_humidity REAL,
  time_tag TEXT CHECK (time_tag IS NULL OR time_tag IN ('朝', '昼', '夕', '夜')),
  ai_analysis_result TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'processing', 'deleted', 'reported')),
  title TEXT,
  device_info TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS pin_reports (
  id TEXT PRIMARY KEY NOT NULL,
  pin_id TEXT NOT NULL REFERENCES sound_pins(id) ON DELETE CASCADE,
  reporter_user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(pin_id, reporter_user_id)
);

CREATE INDEX IF NOT EXISTS idx_session_user_id ON session(user_id);
CREATE INDEX IF NOT EXISTS idx_account_user_id ON account(user_id);
CREATE INDEX IF NOT EXISTS idx_sound_pins_status_coords ON sound_pins(status, lat, lng);
CREATE INDEX IF NOT EXISTS idx_sound_pins_user_id ON sound_pins(user_id);
CREATE INDEX IF NOT EXISTS idx_sound_pins_audio_key ON sound_pins(audio_key);
CREATE INDEX IF NOT EXISTS idx_pin_reports_pin_id ON pin_reports(pin_id);
