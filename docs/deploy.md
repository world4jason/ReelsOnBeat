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
