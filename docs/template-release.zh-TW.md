# 控制模板上架

在 [release-status.ts](../src/templates/release-status.ts) 的 `hiddenTemplateIds` 加入要暫時下架的模板 ID。要重新上架，從清單移除該 ID。空陣列會顯示所有原本開放的模板。

每次調整後，在專案根目錄執行以下指令。

```sh
npm run sync:guides
bun scripts/template-release.test.mjs
npm run typecheck
npm run build
```

`sync:guides` 依實際開放清單重建 README 數量、使用說明與 AI 指南的素材表，並核對 ZIP 及 llms.txt。下架模板的影片長度說明暫存在 `docs/unreleased-notes.json`，重新上架時會帶回。請一併提交更新的文件，確認範例和建議沒有引用已下架模板。

首頁、模板庫、編輯器、新 ZIP 匯入與自動選擇只提供上架模板。舊草稿和作品仍可用原模板開啟。若要驗收隱藏模板，可在隔離工作區暫時從清單移除，使用本機站試剪。驗收用的編號片和母片對照頁不受清單影響。

這是建置時設定。已部署的網站需重新建置、部署才會套用。這項設定只控制選用入口，不能用來保密素材。
