// upwind deploy（自前の Cloudflare Workers へのセルフホスト）の設定。
// SONORY_ENV で staging / production を切り替える。Taskfile の deploy:web:* が渡す
const targets = {
   staging: { name: "sonory-web-stg", hostnames: ["s-stg.ojoxux.com"] },
   production: { name: "sonory-web", hostnames: ["s.ojoxux.com"] },
} as const

const environment =
   process.env.SONORY_ENV === "production" ? "production" : "staging"

export default {
   deploy: {
      ...targets[environment],
      // ロールバック用に残す過去のデプロイ数
      keep: 3,
      // 実行時に Functions へ渡す値。デプロイを実行する環境から読む
      secrets: ["API_PROXY_SECRET"],
   },
}
