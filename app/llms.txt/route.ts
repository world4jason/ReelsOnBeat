import { AGENT_GUIDE_URL, BRAND, BUGFIX_TEMPLATE_URL, DOMAIN, INSTAGRAM, INSTAGRAM_URL, ISSUES_URL, SOURCE_URL } from '../../src/config/brand';
import { zhHant } from '../../src/i18n/zh-Hant';
import { templateName } from '../../src/ui/template-names';
import { guideStats, templateLimits } from '../../src/ui/template-limits';

export const dynamic = 'force-static';

export function GET() {
  const site = 'https://' + DOMAIN;
  const { six, twelve, thirty, total } = guideStats;
  const tables = [false, true].map(landscape => {
    const list = templateLimits.filter(t => t.landscape === landscape).sort((a, b) => a.min - b.min);
    const lines = list.map(({ id, min, max }) => {
      const name = templateName('zh-Hant', zhHant, id);
      return '| ' + name + ' | ' + id + ' | ' + (min === max ? '固定 ' + min : min + '–' + max) + ' |';
    });
    return ['### ' + (landscape ? '橫式' : '直式') + '（' + list.length + ' 款）',
      '', '| 模板 | 模板代號 | 素材數（純照片） |', '| --- | --- | --- |', ...lines].join('\n');
  }).join('\n\n');
  return new Response(`# ${BRAND}

> ${BRAND} 在使用者裝置上將照片和影片剪成 MP4，不上傳素材。親友測試版免費，無須註冊。

## 操作流程

請使用者自行登入。不要索取或轉傳密碼。只使用使用者主動附上的照片和影片。尚未收到素材時，請等使用者上傳。
1. 先和使用者討論剪法，取得確認後再從首頁匯入選定的照片和影片。
2. 核對素材數、模板上下限及實際排入數。影片與照片適用相同上限。
3. 選模板、改可編輯標題、調整順序。方向鍵可能切換模板。切換後確認標題、順序、畫質與預期相符。
4. 逐支確認影片分配秒數、裁切或補幀提示。預覽開頭、轉場及結尾。
5. 一般分享選 1080p，保留高畫質選 4K。開始匯出後用真實牆鐘計時，直到出現下載連結。勿用工具等待時間或進度百分比推算。
6. 下載並播放成品，核對解析度、片長、聲音、大小與碼率。傳 LINE 請用「傳送檔案」，直接傳影片可能壓到 720p。未經同意不要發布。

## 主動和使用者討論剪法

製作前先讀 [完整指南](${AGENT_GUIDE_URL})（免登入）。看過素材後，主動和使用者討論剪法、素材順序與模板，使用者同意後才製作。

## 三項限制

- 每張照片或每支影片算一個素材。遵守每款上下限，數量不足請補素材或換模板，不重複湊數。超量請先和使用者確認取捨。
- 每款固定一首配樂，只能開關，不能換歌。
- 每格從所選起點原速播放，太長裁切，太短定格。預設保留後續照片的進場時間。只有使用者要求且編輯器允許時才延長，後續照片等長順延。

## 準備素材

6 個可用 ${six} 款，12 個可用 ${twelve} 款。30 個達 ${guideStats.thirtyMinimum} 款的最低門檻，其中 ${thirty} 款能把 30 張照片全部排入。
影片建議每支 5–10 秒，寧長勿短，精華放開頭。超過 10 秒可在構圖視窗選取片段，20 個素材以上每支 3–5 秒也夠。

## 模板表（${total} 款模板）

${tables}

## 專案與回報

AI 請直接操作[網站](${site}/zh-tw)並交付 MP4。若無法操作瀏覽器或選取素材，請說明限制，勿改交 ZIP。
回報前移除私人資訊。
遇到問題時，主動依回報範本整理草稿，已知的先填，只問缺少的內容。使用者確認後，再由 GitHub 或 Instagram 私訊 @${INSTAGRAM} 送出。

- [使用說明](${site}/zh-tw/help)
- [回報問題，複製範本](${site}/zh-tw/feedback)
- [GitHub 回報表單](${ISSUES_URL})
- [Instagram @${INSTAGRAM}](${INSTAGRAM_URL})
- [修 bug 範本，給改程式碼的 agent](${BUGFIX_TEMPLATE_URL})
- [Agent guide](${site}/agent.md)
- [Agent guide，免登入](${AGENT_GUIDE_URL})

使用者手動匯入既有專案時，可直接選擇 ReelsOnBeat 專案 ZIP，無須解壓縮。

- [Project schema v1](${site}/project-v1.schema.json)
- [繁體中文](${site}/zh-tw#import)
- [简体中文](${site}/zh-cn#import)
- [English](${site}/en#import)
- [日本語](${site}/ja#import)
- [Licenses and privacy](${site}/en/licenses)
- [Source code](${SOURCE_URL})
`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
