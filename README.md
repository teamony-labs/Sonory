<div align=center>
   <img src="apps/web/public/Sonory-App-Icon-PNG.png" width="360" alt="Sonory Logo">
</div>
<div align=center>
   <a href="https://deepwiki.com/Ojoxux/Sonory"><img src="https://deepwiki.com/badge.svg" alt="Ask DeepWiki" />
</div>
<h1>Sonory</h1>

<p>
   Sonoryは、周囲の環境音を10秒間録音し、ブラウザ内の YAMNet がその音を分類して地図上に記録します。<br>
   日常の一瞬を音で残します。
</p>

## 構成

| ディレクトリ                 | 内容                                                                 |
| ---------------------------- | -------------------------------------------------------------------- |
| `apps/web`                   | Next.js（Upwind、Cloudflare Workers にセルフホスト）                 |
| `apps/api`                   | Hono（Cloudflare Workers / D1 / R2 / Durable Objects / Better Auth） |

## ローカル起動

Node.js 22、[Task](https://taskfile.dev)、Mapbox トークンが必要です。

```bash
cp apps/api/.dev.vars.example apps/api/.dev.vars
cp apps/web/.env.example apps/web/.env.local
# apps/web/.env.local に NEXT_PUBLIC_MAPBOX_TOKEN を設定する

task install      # 初回のみ
task db:migrate   # ローカル D1 にスキーマを適用
task dev          # API :8787 + Web :3000
```

- Web: http://localhost:3000
- API: http://localhost:8787

API と Web は Ctrl+C で止まります。

開発のルールと詳細は [AGENTS.md](./AGENTS.md) を参照してください。
