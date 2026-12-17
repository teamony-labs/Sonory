// upwind deploy（自前の Cloudflare Workers へのセルフホスト）の設定。
// SONORY_ENV で staging / production を切り替える。Taskfile の deploy:web:* が渡す
// workersDev: *.workers.dev は API の許可リストに無くログインできないので、独自ドメインを付けたら false にする。
// 最初のデプロイは workers.dev で確認してから公開され、独自ドメインは edge の Worker ができてからしか付けられない
const targets = {
   staging: {
      name: "sonory-web-stg",
      hostnames: ["stg.sonory.teamony.jp"],
      workersDev: false,
   },
   production: {
      name: "sonory-web",
      hostnames: ["sonory.teamony.jp"],
      workersDev: false,
   },
} as const

const environment =
   process.env.SONORY_ENV === "production" ? "production" : "staging"

export default {
   deploy: {
      ...targets[environment],
      // ロールバック用に残す過去のデプロイ数
      keep: 3,
      // 実行時に Functions へ渡す値。デプロイを実行する環境から読む
      secrets: ["API_PROXY_SECRET", "ACCESS_CLIENT_ID", "ACCESS_CLIENT_SECRET"],
   },
}
