# 用 Codex 協作剪片

在 Codex 開啟 ReelsOnBeat 這個資料夾，附上參考影片，告訴 Codex「做成可換照片的模板，保留原版，若符合延長條件再輸出 60 秒版，然後拆成 Edits 素材」。母片達 60 秒時保留母片原長和原素材數。特殊轉場仍需要 Codex 對照原片調整。預設使用本機檔案，沒有上傳素材的步驟。

## 哪個工具負責哪一段

| 工具 | 實際用法 |
| --- | --- |
| ReelsOnBeat | 本機 MCP 負責影片分析、初稿、選片、瀏覽器匯出和分段。 |
| [Remotion](https://www.remotion.dev/docs/interpolate) | Cinema 用獨立的 Node 程式計算電視位置、角度與攝影機距離。網頁讀取產出的數值。調整時執行 `npm ci --prefix tools/motion` 和 `node tools/motion/bake.mjs`。需保留原片和分析資料。一般剪輯不需重算。[官方授權 MCP](https://www.remotion.dev/docs/license/mcp) 負責授權管理。 |
| [Remocn](https://github.com/Remocn/remocn) | 已測試遠端搜尋。專案設定只開放 search_components。只傳通用效果關鍵字。兩部片的特殊動效沿用可編輯的本機繪製。 |
| [Drift](https://github.com/rawveg/drift/blob/main/docs/MCP.md) | 以 rawveg/drift 為評估對象。適合日後要求直接改多軌時間軸時使用。這台 Mac 未偵測到安裝。要連接開啟的工程，可在 Drift 啟用 Agent access，讓另一個 MCP 以執行檔加上 `--mcp-stdio` 啟動。 |
| [HyperFrames](https://github.com/heygen-com/hyperframes/blob/main/docs/guides/mcp.mdx) | HTML 動畫適合複雜排版。託管 MCP 涉及登入與雲端生成，這次沒有接入或扣點。 |
| [Seedance 2.5 攝影機控制](https://github.com/sirioberati/ai-filmmaking-camera-control-seedance-2-5) | 適合預演運鏡和生成新鏡頭。這次只做參考片剪輯，未啟用生成服務。 |
| [Meta Edits for Mac](https://apps.apple.com/us/app/id6788813980) | 適合最後手調多軌時間軸。未找到公開的時間軸 MCP。先將同一份交接資料夾的編號 MP4 依序接好，單獨音軌從 0 秒開始。片段內字樣和特效已合成，換照片、改年份請回 Studio。 |

## 連線和檔案

[Codex 專案設定](https://developers.openai.com/codex/mcp/) 位在 `.codex/config.toml`。只有受信任專案才載入，搬動後需更新 cwd。未改任何全域設定。重新安裝時先依 README 安裝主專案，再執行 `npm ci --prefix scripts/mcp`。用 `codex mcp get reelsonbeat` 確認載入。若目前工作階段看不到工具，在專案目錄執行 `scripts/codex-studio.sh` 可為該次 Codex CLI 帶入兩個連線。亦可直接使用 README 的本機指令。其他 MCP 用戶端可用 node 執行本專案的 scripts/studio-mcp.mjs，傳輸方式為 stdio。

1. 呼叫 list_templates 查看代號。把提供的影片複製到 studio/inbox/，保留原檔。媒體參數只用檔名。
2. 要製作模板就用 add_template，傳入 file、全新的 slug、displayName。只想分析就用 analyze_reference 和獨立 slug。兩者都會建立分析資料，不能重用同一個 slug。
3. 依 AGENTS.md 檢查分鏡、手調動畫。render_template 需要 slug 和字串 length，可用 original、30、45、60、follow。follow 依照片數與模板節奏決定片長，一般最長 60 秒，母片本身超過 60 秒時保留原長。只有母片未滿 60 秒且具備完整配樂的模板才可在最低 N 個素材後增加素材。延長段對拍是「帶我去月球」的硬性要求，其他模板依各自指南，沒有特別要求時列為建議。media 可指定 6–187 個檔名（alive-ghost 最多 206 個），省略時使用專案範例照片。
4. 匯出成功後對 cinema 或 calling 呼叫 package_for_edits，傳入 slug。它讀取該模板最近的成片並另建 studio/handoffs/ 子資料夾。要拆 60 秒版就最後匯出 60 秒。也可直接執行 `node scripts/edits.mjs cinema`。
