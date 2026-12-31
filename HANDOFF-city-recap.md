# Codex queue 交接 — city-recap 驗收（給 [main session]評估專案平行開發可行性）

city-recap（城市旅誌）已在 worktree `city-recap-fix` 修正，請驗收後整合。

## 改了什麼（5 個檔案）

- `src/templates/local/city-recap.ts`：從共用 `createTravelTemplate`（只有切點、無分鏡）改為專屬實作，還原母片開場：
  - 0–4 幀三聯橫條＋大標題閃現，5–20 黑，21 起中條、33 上條、45 下條組裝，60 大字黃色 TRAVEL、75 recap 加入，104 停留結束
  - 105–154 第二段拼貼：左直幅（照片4）、120 右上（照片5）、136 右下（照片6）、144 右下拆兩格（照片6、7），左下保持黑
  - 155 起主段從照片8接續、硬切、每格 Ken Burns 推近、TRAVEL RECAP 小字固定上方置中（不再拆左右角、不再結尾移位、不再交叉淡化）
- `src/templates/editor-template.ts`：`openingPhotos['city-recap']` 3 → 7（開場實際用 7 張；不改的話照片4–7 會在主段重播）。
- `src/templates/adjustments.ts`：`fixedOpening` 補 `'city-recap': 155`（原本漏了，30／45／auto 模式開場會被時間壓縮；補上後開場保持原速、主段壓縮，與其他模板一致）。
- `docs/usage.zh-TW.md`、`public/agent.md`：容量 12–66 → 12–70（openingPhotos 7 後 photoCapacity 實測 70）。

## 已驗證（Muse staging，拉 worktree 相依檔案在 VM 跑真實 editor 排程）

- TypeScript strict 全相依樹通過；oxlint 改動檔案 0 警告
- 真實 `editorTemplate` 排程：minute 70 張 = 1800 幀、used 70、零重播、主段 8→70；71 張 used 70 clipped 正常；original／30／45／auto 開場完整、主段皆從照片8接續；photoCapacity = 70
- 混合影片（照片1／4／8／20 放 3–5 秒影片）minute 模式 30 張全出現，開場格與主段 sample 正常推進
- 編號素材實際 draw 渲幀逐幀看過（original 與 minute 兩版）：拼貼組裝順序、格位、標題、主段編號連續
- e2e media-range／extension-patterns／adjustments／publish／effects 與 README 無 city-recap 容量寫死

## 請驗收（我無法在 Mac 跑 terminal，以下未測）

```sh
npm run typecheck
npm run lint
npm run build
npm run check:guides
node scripts/sample.mjs city-recap original --numbered 66
node scripts/sample.mjs city-recap 60 --numbered 70
```

對照母片 `studio/renders/max-numbered-eaea01f/sources/city-recap.mp4` 逐幀核對：開場組裝順序與幀號、大標題位置（Anton 載入後實際大小）、第二拼貼格位（尤其 136–154 右下拆格時機）、主段硬切無疊影、小字不移位、最後一張停留。預覽與 MP4 同幀比對。混合影片素材另測一支放在開場格與主段各一次。

驗收通過後依平行開發指南整合、交接 renders，並移除 worktree；未通過請把差異幀號丟回 queue。
