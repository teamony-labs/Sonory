# Sonory 開発ガイド

周囲の環境音を10秒録音し、AIが分類して地図上に記録するアプリ。
Turborepo モノレポ。Web は Next.js (Upwind、Cloudflare Workers にセルフホスト)、API は Hono (Cloudflare Workers)、
解析は Python (YAMNet)、DB / Storage / Realtime / 認証は Cloudflare D1 (Drizzle) / R2 / Durable Objects / Better Auth。

このファイルが実体。`CLAUDE.md` はここを参照するだけ。

---

# 第1部: 実装時ルール

**各項目には実際に起きた事故が紐づいている。** 守らないと同じ失敗を繰り返す。

## API ルートには認証とレート制限を必ず宣言する

`middleware` の省略は「未設定」であって「デフォルト」ではない。

```ts
const createPinRoute = createRoute({
   method: "post",
   middleware: [rateLimits.createPin, requireAuth],
   path: "/",
})
```

- 読み取り系は `optionalAuth`（未ログインでも地図を見られる必要がある）
- 書き込み系は `requireAuth`
- レート制限は認証より **前**。安いチェックを先に通し、認証処理自体も保護する

> **事故:** `pins.ts` 10ルートと `audio.ts` 7ルートが認証もレート制限も未適用のまま5ヶ月放置。
> `DELETE /api/audio/{filePath}` は誰でも任意の音声ファイルを削除できた。
> 旧規約にはレート制限の表が書かれていたが、誰も実装しなかった。

## エラーハンドラは `app.onError` で登録する

```ts
app.onError(errorHandler) // ✅
app.use("*", errorHandler) // ❌ 例外が届かず平文の "Internal Server Error" になる
```

Hono の `compose` は例外をアプリの `onError` に回すため、外側ミドルウェアの `try/catch` には届かない。

> **事故:** 2026-05 から約4ヶ月、すべての `APIException` が 500 で返っていた。
> 401 も 400 も 500。`api-client` の 401 リトライも永久に発火しない状態だった。

## 検証は `task check` で4つすべて実行する

`task check` は type-check / lint / format / test をまとめて走らせる。個別に叩かないこと。

`oxlint` はフォーマットを見ない。`lint` が通っても `format` が落ちることがある。

> **事故:** Biome（lint + format 一体）から oxlint + oxfmt へ移行した際、CI が `lint` のままだった。
> 未整形のコードが CI を通過していた。現在は CI に `format` を追加済み。

## Tailwind のトークンは `globals.css` の `@theme` に書く

Tailwind v4 は `@config` の宣言が無い限り `tailwind.config.ts` を読まない。
設定ファイルを置いても無視される。

> **事故:** v3 から v4 へ移した際に `tailwind.config.ts` を残したまま `@config` を書かなかった。
> `animate-fade-in-down` / `animate-float` / `animate-wave-*` / `shadow-3xl` / `bg-primary-*` は
> どれも生成されておらず、`AppHeader` の入りのアニメーションは存在しないまま動いていた。
> 設定ファイルは `apps/web/` と `packages/config/` の2箇所にあり、どちらも死んでいた。

## DB・ストレージアクセスと所有者チェック

- **ユーザーID (`sound_pins.user_id`) は API レスポンスに絶対に含めない**
   - 代わりに、リクエストの検証済みセッション（Better Auth）と照合した `isOwner: boolean` のみを返す
   - `GET /api/pins/nearby` は認証済みレスポンスに `Cache-Control: private, no-store` と `Vary: Cookie` を付け、共有キャッシュでの混線を防ぐ
- **更新・削除は SQL の WHERE 句で `user_id = ownerUserId` を必ず強制する**（[pin.repository.ts](apps/api/src/repositories/pin.repository.ts)）
- **音声解析（`POST /api/audio/{audioId}/analyze`）は自分の R2 パス（`${userId}/...`）以外は 403 で拒否する**
- Workers 環境では **D1 バインディングとリクエストヘッダーがリクエストスコープ** のため、`createAuth(env)` やリポジトリをモジュールスコープでキャッシュしない

> **事故:** 旧構成で `user_id` が公開読み取りで返っており、位置と時刻からピンを束ねて
> 個人の行動範囲を推測できる状態だった。

## D1 スキーマの正は `apps/api/migrations/` と `apps/api/src/db/schema.ts`

- スキーマ変更は必ず `apps/api/migrations/` に連番 SQL（`0002_*.sql` 等）として残し、`apps/api/src/db/schema.ts` と同期させる
- ローカル適用は `task db:migrate`（`wrangler d1 migrations apply DB --local`）
- ステージングと本番にはデプロイ時に適用する。手動実行は `task db:migrate:staging` / `task db:migrate:production`
- CI（`.github/workflows/ci.yml`）は PR ごとにローカル D1 へのマイグレーション適用を検証する
- 破壊的変更（列の削除、リネーム、制約追加）は、新旧両対応コードが本番で稼働してから別 PR でマージする

## コメントは既存コードの密度に合わせる

既存コードのコメント率は **5〜25%**。

- TSDoc はエクスポートする関数・型にのみ。内部ヘルパーには不要
- **SQL ファイルは先頭に「何をするものか」を一文だけ**
- **同じ説明を複数ファイルに書かない**
- **README はルートの概要と起動手順だけ。** 開発上の知識はこのファイルに集約する
- そのファイルを読まないと分からないことだけ書く

> **事故:** 実質33行の SQL に62行のコメントを書き、同じ経緯を3箇所に重複させた。

## 環境変数の置き場所を間違えない

| ファイル              | 読むもの                                            |
| --------------------- | --------------------------------------------------- |
| `apps/web/.env.local` | Next.js / Upwind（`NEXT_PUBLIC_*`）                 |
| `apps/api/.dev.vars`  | wrangler（`BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_*`） |
| ルート `.env`         | docker compose（`audio-analyzer` 用）               |

いずれも隣の `.example` をコピーして作る。

`upwind dev` / `next dev` は `apps/web` を cwd に起動するため、**ルートの `.env` は Next.js に届かない。**

---

# 第2部: コーディング規約

## TypeScript

- `strict`, `noImplicitAny`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`,
  `noPropertyAccessFromIndexSignature` は常に有効
- **`any` 禁止**。不明な型は `unknown` → ナローイング
- すべての公開関数・メソッドは戻り型を宣言する
- 型アサーション（`as`）は最後の手段
- 既存型の拡張・宣言マージは `interface`、その他は `type`
- `const`, `readonly`, `as const` を優先し、副作用は専用モジュールに隔離
- 関数は単一責務に絞る

## ファイル構成

各コンポーネントは `PascalCase/` ディレクトリ。

- UI: `index.tsx` / 型: `types.ts` / ローカルフック: `hooks.ts`
- 純粋関数: `utils.ts` / 定数: `constants.ts`
- ルート階層のバレルファイルは作らない

**命名**: コンポーネント `PascalCase` / 関数・変数 `camelCase` / 定数 `UPPER_SNAKE_CASE`

## Atomic Design

`atoms → molecules → organisms → templates`。**下位レイヤは上位レイヤを参照しない。**

## Next.js (App Router)

**⚠️ Next.js 16 は破壊的変更が多い。** API・規約・ファイル構成が学習データと異なる。
**コードを書く前に `node_modules/next/dist/docs/` を読むこと。**
（モノレポではリポジトリルートから `next` パッケージが見えないことがあるため、
`apps/web/` を起点に解決する。deprecation notice に従うこと）

`next dev` による `AGENTS.md` / `CLAUDE.md` の自動生成は `agentRules: false` で無効化している
（未追跡ファイルが毎回生えるのを避けるため）。上記の警告はその代替。

- デフォルトは Server Components。インタラクション必須時のみ `"use client"`
- 各ページは `metadata` をエクスポート
- 画像は `next/image`
- リスト描画にはユニークで安定した `key`

## エラー処理と UX

- エラーバウンダリで重大な UI 崩壊を防ぐ
- ローディングは `Suspense` とスケルトン UI
- 非同期処理は必ず `try / catch`
- 成功・失敗はトーストやアラートで即時通知

## セキュリティ

- 機密情報は環境変数で管理し、クライアントに露出しない
- **`BETTER_AUTH_SECRET` / `GOOGLE_CLIENT_SECRET` などのシークレットは API 側のみで管理し、web 側に持ち込まない**
   - 例外は `API_PROXY_SECRET`（web と API に同じ値を置く。`NEXT_PUBLIC_` を付けない）
- ユーザー入力は `zod` でスキーマバリデーション
- `dangerouslySetInnerHTML` を避ける
- `.env.*` は Git 管理外。サンプルは `.env.example`

## アクセシビリティ

- セマンティック HTML を優先し、必要に応じて ARIA
- インタラクティブ要素はキーボード操作を保証
- WCAG 準拠のコントラスト比
- 画像には意味のある `alt`

## スタイリング

- Tailwind のユーティリティを使用。任意値（`[w-100px]` 等）は禁止
- トークンは `apps/web/src/app/globals.css` の `@theme` が単一の情報源
- 状態色は色相ではなく役割で書く（`accent` / `record` / `danger` / `analyze` / `done` / `warn`）。例: `bg-danger-500/10`
- 画面全体の重なりは `z-map` / `z-overlay` / `z-chrome` / `z-panel` / `z-prompt` / `z-sheet` を使い、数値を直書きしない
- シートとパネルの地は `glass` ユーティリティを使う
- motion に渡すイージングと時間は `apps/web/src/utils/motion.ts` から取る。CSS で書けるものは CSS で書く
- `prefers-reduced-motion` を尊重
- モバイルファースト

---

# 第3部: ツールチェーン

**コマンドは Taskfile に集約している。** `task` で一覧が出る。
ルートの package.json の scripts は `prepare` と `postinstall` だけ。新しく足さないこと。

**パッケージマネージャは pnpm 12。** npm は `devEngines` で、pnpm 11 以前は `engines.pnpm` で install が止まる（古い pnpm は `devEngines` を読まない）。

- ワークスペース内の依存は `workspace:*` で書く
- pnpm は宣言していない依存を解決しない。npm の巻き上げで見えていた依存は、使う側の package.json に足す
- インストール時のスクリプトは `pnpm-workspace.yaml` の `allowBuilds` に載せたものだけが走る。足りなければ install が止まるので `pnpm approve-builds <pkg>` で足す

| 用途     | コマンド     | 実体                                                   |
| -------- | ------------ | ------------------------------------------------------ |
| 検証     | `task check` | `tsrs --noEmit --fast` / `oxlint` / `oxfmt --check` / `vitest` |
| 自動修正 | `task fix`   | `oxlint --fix` + `oxfmt`                               |

**Git フック（[hk](https://hk.jdx.dev/)、設定は `hk.pkl`）**: pre-commit でステージしたファイルに `oxlint --fix` / `oxfmt` をかけて再ステージする。自動修正専用で、型チェックやテストは CI に任せる

- hk は npm に無いので各自で入れる（`nix profile add nixpkgs#hk` / `mise use hk` など）。入っていれば `pnpm install` の `prepare` が `hk install` する
- Git 2.54+ では `hook.*` 設定として登録されるため、グローバルな `core.hooksPath` と共存する
- 手動実行は `hk check` / `hk fix`（`--all` で全ファイル）

**CI (`.github/workflows/ci.yml`)**: 変更領域を検知し、`task check`・Web ビルド（Upwind）・API バンドル検証（Wrangler dry-run）・OpenAPI/D1 マイグレーション・Python（Ruff/MyPy/pytest/Docker）を並列実行し、`CI Pass` ジョブに集約する

## ローカル起動

```bash
task db:migrate # 初回・マイグレーション追加時（ローカル D1 へ適用）
task dev        # 解析コンテナ + API :8787 + Web :3000 (Upwind)
task down       # コンテナを停止（API と Web は Ctrl+C で止まる）
```

音の分類はブラウザ内で行う（`apps/web/src/services/audio-classifier.ts`、MediaPipe の YAMNet）。Web は解析コンテナと API の `/analyze` を使わない。

## デプロイ

| 対象 | コマンド                                                 | 先                                          |
| ---- | -------------------------------------------------------- | ------------------------------------------- |
| API  | `task deploy:staging` / `task deploy:production`         | `s-api-stg.ojoxux.com` / `s-api.ojoxux.com` |
| Web  | `task deploy:web:staging` / `task deploy:web:production` | `s-stg.ojoxux.com` / `s.ojoxux.com`         |

- Web は `upwind deploy` で Cloudflare Workers に置く。`task deploy:web:*` の前に `apps/web/.env.deploy.<env>` を `.env.deploy.example` から作る
- 独自ドメインは Cloudflare で `<name>-edge` の Worker に Custom Domain として手で付け、`apps/web/upwind.config.ts` の `hostnames` にも書く

### GitHub Actions からのデプロイ

- PR の必須ステータスチェックには `CI Pass` を指定する。`main` にアプリの変更が入ると、CI 通過後に API と Web をステージングにデプロイする。
- ステージングへのデプロイに成功すると、`release/production` から `main` への Release PR を作成または更新する。PR には `release` ラベルを付け、対象コミット、変更一覧、D1 マイグレーションを記載する。D1 の変更がある場合は `migration` ラベルも付ける。対象コミットの更新時に承認を取り消すよう `main` の保護ルールを設定する。
- Release PR のチェックリストに沿って、マージ前にステージングの動作を手動で確認する。マージ後は `.github/release-candidate` に記録したコミットを本番にデプロイし、成功したら、本番に出した日本時間で GitHub Release を公開する（タグ `2026-12-14-120342`、名前 `Release 2026-12-14 12:03:42 +09:00`）。
- GitHub Environments に `staging` と `production` を作成し、デプロイ可能なブランチを `main` に制限する。Release PR は GitHub App `sonory-release` の名前で作る。App には Contents、Pull requests、Issues（ラベルの作成）、Workflows（ワークフローを変えたコミットの push）の書き込み権限を付けて Sonory にだけ入れ、Client ID をリポジトリの変数 `RELEASE_APP_CLIENT_ID` に、秘密鍵をリポジトリの Secret `RELEASE_APP_PRIVATE_KEY` に登録する。
- 各 Environment の変数に `CLOUDFLARE_ACCOUNT_ID` と `NEXT_PUBLIC_MAPBOX_TOKEN`、Secrets に `CLOUDFLARE_API_TOKEN` と `API_PROXY_SECRET` を登録する。Cloudflare トークンは対象アカウントとゾーンに限定し、Workers・D1・KV・R2 の編集権限と Worker のカスタムドメインを操作できる権限を付ける。プロキシのシークレットは対象 API Worker に登録した値に合わせる。
- ステージングと本番では対象コミットの未適用の D1 マイグレーションを適用してから、API、Web の順にデプロイする。本番に適用する SQL は Release PR のマージ前にレビューする。マイグレーションが失敗した場合、API と Web のデプロイは停止する。適用済みの SQL は後続の処理が失敗しても残る。
- 初回実行前に Web のカスタムドメインと API Worker の実行時シークレットを設定する。
- API が Cloudflare Access で保護されている環境では、Web の API 中継用に `ACCESS_CLIENT_ID` と `ACCESS_CLIENT_SECRET` を Environment Secrets に登録する。
- Python 解析サービスは CI でテストと Docker ビルドを検証する。自動配置には解析サービスのホスティング先と API の `PYTHON_AUDIO_ANALYZER_URL` の設定が必要。
