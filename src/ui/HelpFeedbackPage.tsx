'use client';

import { useRef, useState } from 'react';
import { BRAND, INSTAGRAM, INSTAGRAM_URL, ISSUES_URL } from '../config/brand';
import { LOCALE_PATH, type Locale } from '../i18n';
import { guideStats } from './template-limits';
import css from './HelpFeedbackPage.module.css';

type Props = { locale: Locale; page: 'help' | 'feedback' };

const copy = {
  'zh-Hant': {
    help: '怎麼玩', feedback: '回報問題', back: '回到 ReelsOnBeat', steps: '三步驟', preparation: '準備多少？',
    minimum: () => `一張照片或一支影片算一個素材。最少 6 個就能做，有 ${guideStats.six} 款可選。`,
    twelve: (n: number) => `12 個可選 ${n} 款。30 個可達 ${guideStats.thirtyMinimum} 款的最低門檻，其中 ${guideStats.thirty} 款能放入全部 30 張照片。素材不夠時會顯示還差幾個。`,
    step1: '選照片和影片，素材只在你的裝置處理，不會上傳。',
    step2: '選模板、改標題和順序，配樂都配好了。',
    step3: '選畫質、匯出並下載。',
    video: '影片幾秒？', videoCopy: '每支建議 5–10 秒，把精華放開頭。預設原速播放，不加速、不減速，也不改後續素材進場時間。長於格位就裁切，短於格位會以片段最後一幀定格補滿。超過 10 秒可在編輯器挑選片段；只有你主動選擇延長時，格位才會延長。素材 20 個以上時，3–5 秒也夠。',
    quality: '畫質與保存', qualityCopy: '一般分享建議 1080p；有 4K 素材、想保留細節時選 4K。傳 LINE 請用「傳送檔案」，直接傳影片可能被壓成 720p。',
    private: '免費使用，不用註冊。草稿只存在這台裝置的這個瀏覽器。',
    agent: '也可以請 AI 幫你做。到「用 AI 做短片」複製提示詞。',
    send: '填好後傳到', or: '或',
    copy: '複製回報範本', copied: '已複製', copyFailed: '無法直接複製，請選取下方文字手動複製。',
    reportLead: '裝置型號：\n瀏覽器：\n操作者（本人／agent）：\n想做什麼：\n照片幾張、影片幾支、最長影片幾秒：\n使用模板：\n卡在哪一步：\n畫面訊息或截圖：\n預期結果：\n匯出畫質與實際等待秒數（用碼表計時）：\n成品檔案大小與片長：\n重現步驟：\n重新整理後草稿還在嗎：',
  },
  'zh-Hans': {
    help: '怎么玩', feedback: '反馈问题', back: '返回 ReelsOnBeat', steps: '三步完成', preparation: '准备多少素材？',
    minimum: () => `全站共 ${guideStats.total} 款模板。素材就是照片或视频，视频算一个。最少 6 个素材可以开始，但只有 ${guideStats.six} 款模板可选。`,
    twelve: (n: number) => `准备 12 个可选 ${n} 款模板；准备约 30 个可达到 ${guideStats.thirtyMinimum} 款模板的最低数，其中 ${guideStats.thirty} 款能放入全部 30 张照片。素材不足时，页面会显示还差几个。`,
    step1: '选择照片和视频，素材只在你的设备处理，不会上传。',
    step2: '选模板、改标题和顺序，配乐都已配好。',
    step3: '选画质、导出并下载。',
    video: '视频多长？', videoCopy: '每支建议 5–10 秒，精华放开头。默认原速播放，不加速、不减速，也不改后续素材进场时间。长于格位就裁切，短于格位会用片段最后一帧定格补满。超过 10 秒可在编辑器选择片段；只有你主动选择延长时，格位才会延长。素材 20 个以上时，3–5 秒也够。',
    quality: '画质与保存', qualityCopy: '一般分享建议 1080p；有 4K 素材、想保留细节时选 4K。传 LINE 请用“传送文件”，直接发送视频会被压成 720p。',
    private: '免费使用，不用注册。草稿只保存在这台设备的这个浏览器。',
    agent: '也可以请 AI 帮你制作。到“用 AI 做短片”复制提示词。',
    send: '填好后发到', or: '或',
    copy: '复制反馈模板', copied: '已复制', copyFailed: '无法直接复制，请选中下方文字手动复制。',
    reportLead: '设备型号：\n浏览器：\n操作者（本人／agent）：\n想做什么：\n照片几张、视频几支、最长视频几秒：\n使用模板：\n卡在哪一步：\n画面提示或截图：\n预期结果：\n导出画质与实际等待秒数（用计时器）：\n成品大小与时长：\n重现步骤：\n刷新后草稿还在吗：',
  },
  en: {
    help: 'How it works', feedback: 'Report a problem', back: 'Back to ReelsOnBeat', steps: 'Three steps', preparation: 'How much media?',
    minimum: () => `There are ${guideStats.total} templates. A photo or video is one item. You can start with 6 items, but only ${guideStats.six} templates accept that few.`,
    twelve: (n: number) => `With 12 items, ${n} templates meet their minimum. Around 30 items meets the minimum for ${guideStats.thirtyMinimum} templates, and ${guideStats.thirty} can use all 30 photos. The editor says how many more you need.`,
    step1: 'Choose photos and clips. They stay on your device and are not uploaded.',
    step2: 'Choose a template, edit the title and order. The music is already set.',
    step3: 'Choose quality, export and download.',
    video: 'How long should clips be?', videoCopy: 'Aim for 5–10 seconds and put the best moment first. Clips play at normal speed by default; the editor does not speed them up or slow them down, and later items keep their entry times. Clips longer than a slot are trimmed; shorter clips freeze on the selected segment’s last frame. For clips over 10 seconds, choose a segment in the editor. A slot only gets longer when you choose to extend it. With 20 or more items, 3–5 seconds is enough.',
    quality: 'Quality and saving', qualityCopy: 'Use 1080p for everyday sharing. Choose 4K to retain detail from 4K media. On LINE, use “Send as a file” to avoid compression to 720p.',
    private: 'Free, no account needed. Drafts stay in this browser on this device.',
    agent: 'You can also ask an AI assistant to help. Copy a prompt from “Create with AI”.',
    send: 'Send it through', or: 'or',
    copy: 'Copy feedback template', copied: 'Copied', copyFailed: 'Copy is unavailable. Select the text below to copy it manually.',
    reportLead: 'Device model:\nBrowser:\nOperator (me / agent):\nWhat I wanted to make:\nPhoto count, clip count, longest clip in seconds:\nTemplate:\nWhere I got stuck:\nOn-screen message or screenshot:\nExpected result:\nExport quality and actual wait in seconds (wall-clock):\nOutput file size and duration:\nSteps to reproduce:\nDid the draft remain after refresh?:',
  },
  ja: {
    help: '使い方', feedback: '問題を報告', back: 'ReelsOnBeat に戻る', steps: '3 ステップ', preparation: '素材はいくつ必要？',
    minimum: () => `全 ${guideStats.total} 種類です。写真または動画が 1 素材です。最少 6 個から作れますが、その数に対応するテンプレートは ${guideStats.six} 種類です。`,
    twelve: (n: number) => `12 個なら ${n} 種類、約 30 個なら ${guideStats.thirtyMinimum} 種類の最低数を満たし、そのうち ${guideStats.thirty} 種類は 写真 30 枚すべてを配置できます。不足数は画面に表示されます。`,
    step1: '写真と動画を選択します。素材は端末内で処理され、アップロードされません。',
    step2: 'テンプレート、タイトル、順序を選びます。音楽は設定済みです。',
    step3: '画質を選び、書き出して保存します。',
    video: '動画の長さは？', videoCopy: '1 本 5～10 秒を目安に、見せたい場面を先頭に置いてください。通常速度で再生し、自動で速くしたり遅くしたりせず、後の素材の開始時刻も変えません。枠より長い動画は切り、短い動画は選択区間の最後のコマで止めて補います。10 秒を超える場合は編集画面で区間を選べます。枠は自分で延長を選んだときだけ長くなります。素材が 20 個以上なら 3～5 秒でも十分です。',
    quality: '画質と保存', qualityCopy: '通常の共有は 1080p がおすすめです。4K 素材の細部を残す場合は 4K を選びます。LINE では「ファイルとして送信」を使うと 720p への圧縮を避けられます。',
    private: '無料で登録不要です。下書きはこの端末のこのブラウザーに保存されます。',
    agent: 'AIアシスタントにも頼めます。「AIで作る」からプロンプトをコピーしてください。',
    send: '記入後の送信先：', or: 'または',
    copy: 'フィードバック用テンプレートをコピー', copied: 'コピーしました', copyFailed: 'コピーできません。下の文章を選択して手動でコピーしてください。',
    reportLead: '端末モデル：\nブラウザー：\n操作した人（本人／agent）：\n作りたかったもの：\n写真の枚数、動画の本数、最長動画の秒数：\nテンプレート：\n問題が起きた手順：\n画面のメッセージまたはスクリーンショット：\n期待した結果：\n書き出し画質と実際の待ち時間（秒）：\n完成ファイルのサイズと長さ：\n再現手順：\n再読み込み後も下書きは残っていますか：',
  },
} as const;

export default function HelpFeedbackPage({ locale, page }: Props) {
  const t = copy[locale];
  const text = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState('');

  async function copyTemplate() {
    const value = text.current?.value ?? '';
    try {
      await navigator.clipboard.writeText(value);
      setStatus(t.copied);
    } catch {
      text.current?.focus();
      text.current?.select();
      setStatus(t.copyFailed);
    }
  }

  return (
    <main lang={locale} className={css.page}>
      <header className={css.header}>
        <a className={css.brand} href={LOCALE_PATH[locale]} aria-label={t.back}><span className={css.glyph}>R</span><strong>{BRAND}</strong></a>
        <a className={css.back} href={LOCALE_PATH[locale]}>{t.back}</a>
      </header>
      {page === 'help' ? (
        <article className={css.article}>
          <h1>{t.help}</h1>
          <section><h2>{t.steps}</h2><ol className={css.steps}><li>{t.step1}</li><li>{t.step2}</li><li>{t.step3}</li></ol></section>
          <section><h2>{t.preparation}</h2><p>{t.minimum()}</p><p>{t.twelve(guideStats.twelve)}</p></section>
          <section><h2>{t.video}</h2><p>{t.videoCopy}</p></section>
          <section><h2>{t.quality}</h2><p>{t.qualityCopy}</p></section>
          <p className={css.note}>{t.private}</p>
          <p className={css.agent}><a href={`${LOCALE_PATH[locale]}#ai`}>{t.agent}</a></p>
        </article>
      ) : (
        <article className={css.article}>
          <h1>{t.feedback}</h1>
          <p className={css.note}>{locale === 'zh-Hant' ? '請複製範本填寫。提交前請刪除私人照片、影片、帳號和密碼。' : locale === 'zh-Hans' ? '请复制模板填写。提交前请删除私人照片、视频、账号和密码。' : locale === 'ja' ? 'テンプレートをコピーしてください。送信前に個人の写真、動画、アカウントやパスワードを削除してください。' : 'Copy and fill this in. Remove private photos, account details and passwords before sharing.'}</p>
          <button type="button" className={css.copy} onClick={() => void copyTemplate()}>{t.copy}</button>
          <output className={css.status} aria-live="polite">{status}</output>
          <textarea ref={text} className={css.template} rows={14} readOnly value={t.reportLead} aria-label={t.feedback} onFocus={event => event.currentTarget.select()} />
          <p className={css.agent}>{t.send} <a href={ISSUES_URL}>GitHub</a> {t.or} <a href={INSTAGRAM_URL}>Instagram @{INSTAGRAM}</a></p>
        </article>
      )}
    </main>
  );
}
