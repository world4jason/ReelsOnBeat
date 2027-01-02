# ReelsOnBeat 本機預覽

在乾淨的 Git 副本安裝依賴並建立靜態網站。

```sh
bun install --frozen-lockfile
bun run build
bun run preview
```

開啟 http://127.0.0.1:4317/zh-tw 。也可以執行 `bun run cf:dry` 檢查 Worker 打包結果。這些指令不發布網站。

建置時可以設定 `NEXT_PUBLIC_SITE_HOST` 指定正式主機名稱，不含通訊協定。若變更網址，也請同步更新公開的 agent 指南及專案格式識別網址。

`public/` 會整份複製進 `out/`，包括 Git 忽略的本機音檔。對外發布前請使用乾淨的 Git 副本重新建置，逐項確認素材使用權。請勿直接發布有私人素材的本機建置目錄。

## 有密碼的完整站點

GitHub 備份不包含個人音樂庫。若另有可供線上使用的完整配樂，請在獨立的部署目錄加入對應模板的音檔，然後再建置。保留資料夾中的原始影片及私人檔案在站點外。

有密碼的 Cloudflare 站點使用 `worker/private.ts`，靜態資產必須設定 `run_worker_first: true`。登入密碼 `SITE_PASSWORD` 與獨立的隨機簽章金鑰 `SITE_SESSION_KEY` 使用 Cloudflare Secrets 管理。一般預覽設定 `wrangler.jsonc` 沒有登入保護，不可用來發布完整站點。更新後以未登入的瀏覽器確認首頁要求密碼，音檔網址也不能直接播放。

## 使用統計

兩種統計都只在有密碼的站點啟用。建置時沒有設定下列變數，就不會送出任何統計。

| 建置變數 | 作用 |
| --- | --- |
| `NEXT_PUBLIC_USAGE_STATS=1` | 記錄模板開啟與匯出成功的次數 |
| `NEXT_PUBLIC_CF_ANALYTICS_TOKEN` | 載入 Cloudflare 網站分析。值是後台 Web Analytics 程式碼片段中的 token，會公開在網頁中，不是密鑰 |

兩個變數存在主目錄的 `.env.private`（不進 Git）。部署有密碼的站點前，把它和 `wrangler.private.jsonc` 複製到部署目錄，一律用 `npm run build:private` 建置。用一般的 `build` 部署會讓線上統計停止。

`wrangler.private.jsonc` 需要加入資料集。首次寫入時 Cloudflare 會自動建立。

```jsonc
"analytics_engine_datasets": [{ "binding": "USAGE", "dataset": "reelsonbeat_usage" }]
```

開啟次數以每次載入頁面、每個模板計一次，匯出次數在每次製作成功時計一次。資料只有模板代號、動作和時間，Cloudflare 保留三個月。

查詢排行前，在 Cloudflare 建立只有 Account Analytics Read 權限的 API token，再設定 `CLOUDFLARE_ACCOUNT_ID` 與 `CLOUDFLARE_API_TOKEN`。token 不得寫進 Git。

```sh
bun run stats       # 最近 30 天
bun run stats 7     # 最近 7 天，最多 90 天
```
