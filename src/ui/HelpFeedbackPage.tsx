'use client';

import { useEffect, useRef, useState } from 'react';
import { BRAND, INSTAGRAM, INSTAGRAM_URL, ISSUES_URL } from '../config/brand';
import { LOCALE_PATH, type Locale } from '../i18n';
import css from './HelpFeedbackPage.module.css';

type Props = { locale: Locale; page: 'help' | 'feedback' };

const copy = {
  'zh-Hant': {
    help: '怎麼玩', feedback: '回報問題', back: '回到 ReelsOnBeat', steps: '三步驟', preparation: '準備多少？',
    minimum: () => '照片和影片都能混用，最少 7 個就能開始做。',
    twelve: () => '一般抓 12～30 個最剛好，大部分模板都能直接套用；每張模板卡片左上角都有標「至少幾個」，不夠時也會提醒還差幾個。',
    step1: '選照片和影片，素材只在你的裝置處理，不會上傳。',
    step2: '選模板、改標題和順序，配樂都配好了。',
    step3: '選畫質、匯出並下載。',
    video: '影片幾秒？', videoCopy: '每支建議 5–10 秒，把精華放開頭。預設原速播放，不加速、不減速，也不改後續素材進場時間。長於格位就裁切，短於格位會以片段最後一幀定格補滿。超過 10 秒可在編輯器挑選片段；只有你主動選擇延長時，格位才會延長。素材 20 個以上時，3–5 秒也夠。',
    quality: '畫質與保存', qualityCopy: '一般分享建議 1080p；有 4K 素材、想保留細節時選 4K。傳 LINE 請用「傳送檔案」，直接傳影片可能被壓成 720p。',
    private: '免費使用，不用註冊。草稿只存在這台裝置的這個瀏覽器。',
    agent: '也可以請 AI 幫你做。到「用 AI 做短片」複製提示詞。',
    send: '這裡不會自動送出回報。請先修改或刪除下方內容，檢查自動帶入的瀏覽器資訊，並移除密碼或私人資料，再複製貼到 GitHub（需要 GitHub 帳號）或 Instagram 私訊。',
    copy: '複製回報範本', copied: '已複製', copyFailed: '無法直接複製，請選取下方文字手動複製。',
    reportLead: "裝置型號（可略）：\n瀏覽器與作業系統（自動填入，可刪改）：{browser}\n發生的問題：\n預期結果：\n使用模板／照片與影片數量（可略）：\n卡住的步驟或重現方式：",
  },
  'zh-Hans': {
    help: '怎么玩', feedback: '反馈问题', back: '返回 ReelsOnBeat', steps: '三步完成', preparation: '准备多少素材？',
    minimum: () => '照片和视频都能混用，最少 7 个就能开始做。',
    twelve: () => '一般准备 12～30 个最顺手，大多数模板都能直接套用；每张模板卡片左上角都标了「至少几个」，不够时也会提醒还差几个。',
    step1: '选择照片和视频，素材只在你的设备处理，不会上传。',
    step2: '选模板、改标题和顺序，配乐都已配好。',
    step3: '选画质、导出并下载。',
    video: '视频多长？', videoCopy: '每支建议 5–10 秒，精华放开头。默认原速播放，不加速、不减速，也不改后续素材进场时间。长于格位就裁切，短于格位会用片段最后一帧定格补满。超过 10 秒可在编辑器选择片段；只有你主动选择延长时，格位才会延长。素材 20 个以上时，3–5 秒也够。',
    quality: '画质与保存', qualityCopy: '一般分享建议 1080p；有 4K 素材、想保留细节时选 4K。传 LINE 请用“传送文件”，直接发送视频会被压成 720p。',
    private: '免费使用，不用注册。草稿只保存在这台设备的这个浏览器。',
    agent: '也可以请 AI 帮你制作。到“用 AI 做短片”复制提示词。',
    send: '这里不会自动发送反馈。请先修改或删除下方内容，检查自动填入的浏览器信息，并删除密码或私人资料，再复制粘贴到 GitHub（需要 GitHub 账号）或 Instagram 私信。',
    copy: '复制反馈模板', copied: '已复制', copyFailed: '无法直接复制，请选中下方文字手动复制。',
    reportLead: "设备型号（可选）：\n浏览器和操作系统（自动填入，可修改）：{browser}\n发生的问题：\n预期结果：\n使用的模板／照片与视频数量（可选）：\n卡住的步骤或复现方法：",
  },
  en: {
    help: 'How it works', feedback: 'Report a problem', back: 'Back to ReelsOnBeat', steps: 'Three steps', preparation: 'How much media?',
    minimum: () => 'Mix photos and clips freely—you can start with as few as 7 items.',
    twelve: () => 'Around 12–30 items works nicely with most templates. Each template card shows its minimum count on the badge, and the editor tells you if you need a few more.',
    step1: 'Choose photos and clips. They stay on your device and are not uploaded.',
    step2: 'Choose a template, edit the title and order. The music is already set.',
    step3: 'Choose quality, export and download.',
    video: 'How long should clips be?', videoCopy: 'Aim for 5–10 seconds and put the best moment first. Clips play at normal speed by default; the editor does not speed them up or slow them down, and later items keep their entry times. Clips longer than a slot are trimmed; shorter clips freeze on the selected segment’s last frame. For clips over 10 seconds, choose a segment in the editor. A slot only gets longer when you choose to extend it. With 20 or more items, 3–5 seconds is enough.',
    quality: 'Quality and saving', qualityCopy: 'Use 1080p for everyday sharing. Choose 4K to retain detail from 4K media. On LINE, use “Send as a file” to avoid compression to 720p.',
    private: 'Free, no account needed. Drafts stay in this browser on this device.',
    agent: 'You can also ask an AI assistant to help. Copy a prompt from “Create with AI”.',
    send: 'This page does not send reports. Review the auto-filled browser info, remove passwords or private details, then copy and paste the edited report into GitHub (account required) or an Instagram message.',
    copy: 'Copy feedback template', copied: 'Copied', copyFailed: 'Copy is unavailable. Select the text below to copy it manually.',
    reportLead: "Device model (optional):\nBrowser and operating system (added automatically, editable): {browser}\nWhat happened:\nWhat I expected:\nTemplate and photo/clip count (optional):\nWhere you got stuck or steps to reproduce:",
  },
  ja: {
    help: '使い方', feedback: '問題を報告', back: 'ReelsOnBeat に戻る', steps: '3 ステップ', preparation: '素材はいくつ必要？',
    minimum: () => '写真と動画は混ぜて使えて、最少 7 件から作れます。',
    twelve: () => '12〜30 件ほどあるとほとんどのテンプレートにそのまま合います。各カード左上の「最低〇件」バッジを目安にしてください。不足数も画面に表示されます。',
    step1: '写真と動画を選択します。素材は端末内で処理され、アップロードされません。',
    step2: 'テンプレート、タイトル、順序を選びます。音楽は設定済みです。',
    step3: '画質を選び、書き出して保存します。',
    video: '動画の長さは？', videoCopy: '1 本 5～10 秒を目安に、見せたい場面を先頭に置いてください。通常速度で再生し、自動で速くしたり遅くしたりせず、後の素材の開始時刻も変えません。枠より長い動画は切り、短い動画は選択区間の最後のコマで止めて補います。10 秒を超える場合は編集画面で区間を選べます。枠は自分で延長を選んだときだけ長くなります。素材が 20 個以上なら 3～5 秒でも十分です。',
    quality: '画質と保存', qualityCopy: '通常の共有は 1080p がおすすめです。4K 素材の細部を残す場合は 4K を選びます。LINE では「ファイルとして送信」を使うと 720p への圧縮を避けられます。',
    private: '無料で登録不要です。下書きはこの端末のこのブラウザーに保存されます。',
    agent: 'AIアシスタントにも頼めます。「AIで作る」からプロンプトをコピーしてください。',
    send: 'このページから報告は送信されません。自動入力されたブラウザー情報を確認し、パスワードや個人情報を削除してからコピーし、GitHub（アカウントが必要）または Instagram の DM に貼り付けてください。',
    copy: 'フィードバック用テンプレートをコピー', copied: 'コピーしました', copyFailed: 'コピーできません。下の文章を選択して手動でコピーしてください。',
    reportLead: "端末モデル（任意）：\nブラウザーと OS（自動入力、編集可能）：{browser}\n起きたこと：\n期待した結果：\nテンプレート／写真と動画の数（任意）：\n困った手順または再現方法：",
  },
} as const;

export default function HelpFeedbackPage({ locale, page }: Props) {
  const t = copy[locale];
  const text = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState('');
  const [report, setReport] = useState<string>(t.reportLead);
  const reportEdited = useRef(false);

  useEffect(() => {
    if (!reportEdited.current) setReport(t.reportLead.replace('{browser}', navigator.userAgent));
  }, [t.reportLead]);

  async function copyTemplate() {
    const value = report;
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
          <section><h2>{t.preparation}</h2><p>{t.minimum()}</p><p>{t.twelve()}</p></section>
          <section><h2>{t.video}</h2><p>{t.videoCopy}</p></section>
          <section><h2>{t.quality}</h2><p>{t.qualityCopy}</p></section>
          <p className={css.note}>{t.private}</p>
          <p className={css.agent}><a href={`${LOCALE_PATH[locale]}#ai`}>{t.agent}</a></p>
        </article>
      ) : (
        <article className={css.article}>
          <h1>{t.feedback}</h1>
          <p className={css.note}>{t.send}</p>
          <button type="button" className={css.copy} onClick={() => void copyTemplate()}>{t.copy}</button>
          <output className={css.status} aria-live="polite">{status}</output>
          <textarea
            ref={text}
            className={css.template}
            rows={9}
            value={report}
            aria-label={t.feedback}
            onChange={event => {
              reportEdited.current = true;
              setReport(event.currentTarget.value);
            }}
          />
          <p className={css.agent}><a href={ISSUES_URL}>GitHub</a> · <a href={INSTAGRAM_URL}>Instagram @{INSTAGRAM}</a></p>
        </article>
      )}
    </main>
  );
}
