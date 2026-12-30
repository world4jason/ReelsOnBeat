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
