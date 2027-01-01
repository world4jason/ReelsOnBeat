# 多個 Codex 同時開發 ReelsOnBeat

每個對話開一個獨立工作區。讓 A 修改照片操作、B 做匯入效能、C 和 D 各做一個模板。共用型別、套件與資料格式由同一個整合者協調。合併前，各自從首頁選素材，確認預覽和下載結果。

## 建立工作區

依 [README](../README.md) 安裝 Node.js 22.18 以上和本機依賴。在包含這套工具的整合分支執行下列指令。

```sh
npm run workspace:create -- edit-photos
npm run workspace:create -- trip-video
npm run workspace:list
```

在 Codex 分別開啟印出的資料夾。在各自的終端機執行 `npm run dev`，使用該工作區的網址並附上 `/zh-tw`。主站預設使用 3210，測試站使用 4317。新工作區會選取另一對埠並寫進該目錄的 `work/workspace.json`。需要覆寫時，開發站、試剪及測試工具應共用相同環境設定。

```sh
export STUDIO_PORT=3280 E2E_PORT=4380
npm run dev
```

工作區預設從目前的 HEAD 建立。若需要尚未提交的修改，建立時明列相關檔案。下例將兩個檔案目前的磁碟內容納入新分支起點，不會變更原分支與暫存區。快照會成為新分支的 Git 歷史，合併時請一併檢視。

```sh
npm run workspace:create -- photo-test --snapshot src/ui/AppShell.tsx src/ui/editor-state.ts
```

各工作區的依賴、編譯快取、分析、成片和測試報告彼此獨立。瀏覽器依來源分開保存草稿，切換埠號看不到另一個工作區的草稿。保留原埠和瀏覽器資料即可回去。原片留在本機，按需要複製到該工作區的 `studio/inbox/`。使用 MCP 時在該工作區執行 `scripts/codex-studio.sh`，避免共用指向其他目錄的伺服器。

## 模板工作

每個模板選用不同代號。先用工作區的 MCP 或 `node scripts/add.mjs "/影片路徑.mp4" trip-video "旅行手記"`，依 [AGENTS.md](../AGENTS.md) 比對原片與修正分鏡。每個新模板只提交自己的 `src/templates/local/<slug>/`。原有單檔模板和歷史 ID 仍可讀取。模板的 `manifest.json` 可填 `style`（quick、cinematic、collage）與 `themeTags`（travel、month、year、recap、today-vlog）。初稿預設為 quick，不設主題。索引由 `node scripts/catalog.mjs` 重建，開發時會自動監看。不要手改 `generated/`。私有音訊不會跟著 Git 合併。音訊清單在 Next 啟動時讀取，新增音檔後若未顯示請重啟該工作區。

交接時在來源工作區執行 `npm run workspace:handoff -- trip-video main`。目標也可填另一個已登錄的工作區名稱。這個指令只複製對應的本機分析資料和配樂，拒絕覆寫既有檔案。程式碼仍用 Git 分支合併。

## 整合與驗收

先合併共用介面，再合併各功能和個別模板。遇到同一模板代號，先協調重新命名，勿用覆蓋方式處理。從整合工作區執行以下檢查。

```sh
npm run typecheck
npm run lint
npm run build
npm run e2e
```

對開發站使用下列指令實際匯出。成品在 `studio/renders/<slug>/<時間>/`，並附有編輯器截圖和抽格圖。實際比對方式見 [編輯器驗收](editor-acceptance.zh-TW.md)。

```sh
node scripts/sample.mjs trip-video original
node scripts/sample.mjs trip-video 60
```

同一 Git 儲存庫下的 `npm run e2e`、`npm run guide`、試剪、完整匯出驗收和效能量測共用一個佇列。在 macOS 記憶體壓力正常時，不同工作區的 1080p 試剪（`sample`）最多同時兩支。同一工作區仍依序試剪。記憶體壓力升高或無法讀取時，等現有試剪完成後再放行下一支。4K 及其他匯出一次一支，不與試剪並行。只操作編輯器的測試可與其他工作同時執行，合計最多三個。效能量測獨自執行。同一工作區的同類測試仍輪流執行。排隊時可繼續編輯和做輕量預覽。工作行程正常結束會釋放名額，若意外結束，等待者會檢查行程並跳過失效的工作。可從下列位置查看紀錄。

```sh
tail -20 "$(git rev-parse --git-common-dir)/reelsonbeat/verification.jsonl"
```

同優先級的匯出會在工作區之間輪替。指定測試時可用 `e2e/檔名.pw.ts:行號` 選取單一測項。Playwright、指南及試剪先取得一般瀏覽器名額。每次確認製作或重試時才申請匯出，製作完成、失敗、取消或關閉頁面時釋放，接下來的下載與檢查不占匯出名額。同一批次可以多次申請，紀錄中的 `export-wait`、`export-start` 和 `export-end` 標示各段。已啟動的舊版批次保留原有排程直到退出。

新增驗收時，優先沿用 `startExport`。若需直接點擊確認、重試或測試連點，Playwright 測試請用 `withExport(page, () => …)` 包住啟動製作的動作，獨立腳本則用 `runExport`。開啟設定、選擇解析度和下載不需要包住。等待名額的時間不扣除測項原本的執行時間。

取得名額後才開始計時。主執行緒失去回應或 Playwright 連續 10 分鐘沒有輸出時，監控程式會在上述紀錄留下 `watchdog` 及原因，並終止自己的驗證行程。試剪上限為 20 分鐘，其餘為 3 小時。使用靜默報表或長時間驗收時，可用環境變數 `ROB_VERIFICATION_STALL_MS` 和 `ROB_VERIFICATION_TIMEOUT_MS` 分別調整無回應及總時限（正整數毫秒）。逾時視為失敗，仍須重跑未完成的驗收。

開發中只跑相關的測試檔，例如 `npm run e2e -- love-film pages`。篩選字會比對完整路徑，若和工作區資料夾同名就會選中整套，此時請寫成 `e2e/檔名`。不加檔名會跑整套，排在其他工作之後，請留給整合時使用。本機累計五項失敗就會停止，需要完整清單時加上 `--max-failures=0`。

直接執行 `playwright test`、瀏覽器手動按下製作影片、其他獨立 clone 和沒有佇列工具的舊工作區都不會加入此佇列。請安排在沒有其他完整驗收時使用。

## 效能量測

先暖機，前後使用相同瀏覽器、素材、模板、解析度、片長和配樂。請將網址換成實際測試的工作區。每組重複量測，取中位數，並核對模板實際容納的素材數。成品仍須確認片長、音軌和構圖。

```sh
node scripts/benchmark/media.mjs --url http://127.0.0.1:3211/zh-tw --template camera-roll --count 50 --synthetic
node scripts/benchmark/media.mjs --url http://127.0.0.1:3211/zh-tw --template calling --count 61 --export --mute --quality 720 --length original
node scripts/preview-profile.mjs calling 10 public/samples/*.webp
```

預覽工具的 Bitmap 峰值僅計算工具觀察到的圖像記憶體。瀏覽器行程、GPU、編碼器及完整 MP4 緩衝區的總用量需要另外量測。

## 驗收後移除工作區

每次開發驗收完並整合後，都要清理該次工作區。先停止該工作區的服務，確認沒有其他 session 使用，再從主目錄核對提交和檔案。以下以 edit-photos 為例。

```sh
git -C ../ReelsOnBeat-worktrees/edit-photos status --short --ignored
git log HEAD..codex/edit-photos --oneline
```

確認修改已整合，並將 Git 忽略的原片、配樂、分析、成片及驗收資料交接到保留的位置。移除工作區也會刪除其中的忽略檔案。若仍有未保存工作，先完成交接。確認後執行以下指令，不使用強制刪除。

```sh
git worktree remove ../ReelsOnBeat-worktrees/edit-photos
git worktree list
```
