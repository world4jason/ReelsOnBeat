# ReelsOnBeat

第一次使用請看[使用說明](docs/usage.zh-TW.md)，內含每款模板的最少素材數和建議影片長度。

多個 Codex 同時工作時，請參閱[獨立工作區、模板整合與影音驗收](docs/parallel.zh-TW.md)。

在瀏覽器裡選擇 46 款模板、替換照片或短片、調整順序與文字，再匯出 MP4。跟拍模式依素材數與模板節奏決定片長，多數模板最長 60 秒，年度拼貼可達 63.7 秒。草稿和作品紀錄只保存在目前的瀏覽器，請另存想保留的 MP4。

## 開啟

第一次使用請先依下方「若換電腦」安裝依賴。Mac 上雙擊 **啟動 ReelsOnBeat.command**。瀏覽器會開啟 [本機模板庫](http://127.0.0.1:3210/zh-tw)。保持終端機視窗開啟，結束時按 Control+C。也可以在此資料夾執行 `npm run dev`。如果原先的 3000 埠仍在執行，兩份專案各自運作。

選擇模板 → 預覽 → 從相簿依模板提示選照片或短片 → 選片長、調整順序或標題 → 製作影片 → 下載。年度電影的前四張會成為頭像，第二張做封面。來年呼喚的第一張做片頭。兩款均可選原版、30、45、60 秒。

手機點「製作影片」後可修改檔名、選擇解析度，再點「開始匯出」。新專案預設 4K，重開草稿時沿用已選的畫質。若裝置不支援 4K 或製作太久，可取消後重選 1080p 或 720p，素材和編輯會保留。匯出採可變位元率，720p、1080p、4K 的視訊目標分別為 6、12、35 Mbps，實際檔案大小依畫面與音訊而變。畫質選單提供預估值，匯出成品以檔案資訊為準。

選模板時可查看最低素材數和純照片上限。加入影片後，編輯器會分別列出已選和實際排入的項目。支援跟拍的模板會依影片長度和順序估算尾端可追加的照片數。

草稿自動存在目前瀏覽器的 IndexedDB。切換 App 或重新整理後，可回到同一瀏覽器和網址繼續編輯，也可從首頁點「繼續編輯」。中斷的匯出需重新編碼。若要離開一段時間，建議先按「回上一頁」並選「儲存草稿」，等儲存完成再關閉。清除網站資料會移除草稿。

## 下次新增模板

新增或修改模板前，先看[模板分鏡與驗收指南](docs/template-review.zh-TW.md)。內含四格進退場、影片混排、逐幀檢查與交接範本。

本機備有原片分析和編號素材時，在對應工作區啟動編輯器，執行 `node scripts/verification/reference-compare.mjs` 可產生 `work/reference-review/index.html`。用 `--resume --only=year-dump,calling` 保留其他模板的結果並重跑指定項目。短於六幀的照片和自動場景切點差異需對照片源確認，再依指南核對下載的 MP4。

用 Codex 開啟這個資料夾，在對話附上參考影片，例如：

> 加成一個新模板，叫「京都慢遊」。保留原片的片頭、字幕節奏和音樂，做完給我原版和 60 秒預覽。

未指定名稱也可以直接說「把這支加到模板庫」。Codex 會依 AGENTS.md 拆解影片、做出可替換素材的初稿，再對照原片調整和實測。這個步驟由 Codex 執行，網頁的選片按鈕用於替換作品素材。複雜特效需逐支處理。單支扁平 MP4 無法還原原始分層或隱藏內容。

## 資料位置

- `src/templates/local/` 存放後續模板的原始碼和目錄。原有兩款位在 `src/templates/cinema.ts`、`src/templates/calling.ts`。
- `studio/references/` 存放分鏡圖、時間點與音訊分析。原檔留在原位置。
- `studio/renders/` 存放 Codex 實際試剪的 MP4 和抽幀圖。以上 studio 資料不納入 Git。
- `public/audio/` 的模板音樂隨本機網站提供。分享或發布前請確認所用音樂與素材的權限。此版本沒有設定自動上傳或遠端部署。
- 需要在 Edits 繼續剪輯，可把下載的 MP4 匯入手機。可重複替換的模板留在 ReelsOnBeat，MP4 本身不包含 Edits 分層時間軸。

## 若換電腦

準備 Node.js 22.18 以上、Bun 1.5、FFmpeg 與 ffprobe。執行 `bun install --frozen-lockfile` 和 `npx playwright install chromium webkit`。Codex 的流程及命令見 [AGENTS.md](AGENTS.md)。

## 備份與配樂

這份公開備份不含私人參考影片、商業歌曲、草稿或輸出作品。缺少對應配樂時，仍可預覽與匯出靜音影片。要還原有聲版本，請另行備份有權使用的本機配樂，放回 `public/audio/` 並重新啟動開發伺服器或重建網站。例如「永遠微笑」使用 `keep-smiling.m4a` 和 `keep-smiling-30.m4a`、`keep-smiling-45.m4a`、`keep-smiling-60.m4a`。這些檔案須先剪好並對齊對應版本。

Git 忽略的音檔仍會進入本機網站的建置輸出。請參閱[預覽說明](docs/deploy.md)。

## 授權與來源

程式碼沿用 [PolyForm Noncommercial 1.0.0 與原作者指定聲明](LICENSE.md)。[範例照片及作者](src/config/samples.ts) 使用 [Unsplash 授權](https://unsplash.com/license)。字型及套件聲明見網站的授權頁。

Kevin MacLeod（incompetech.com）的 [Carefree](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400037)、[Inspired](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1600022) 和 [Dreams](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1500027) 採 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，已節錄、調整音量並加入淡出。

「時光門」與「拼格」沿用原專案隨附的原創器樂配樂及變速版本，保留原專案的授權與聲明。

[暫時下架或重新開放模板](docs/template-release.zh-TW.md)
