import { LOCALE_PATH, type Locale } from '../../i18n';
import Icon from '../Icon';
import css from './studio-tabs.module.css';

const copy = {
  'zh-Hant': {
    back: '回到模板庫',
    eyebrow: '使用教學',
    title: '怎麼玩 ReelsOnBeat',
    lead: '照片和影片只在你的裝置處理、不會上傳。免註冊、免安裝，三步驟就能做好一支跟拍短片。',
    steps: '三步驟開始',
    step1: '點底部「＋」（桌機右上角）直接選照片和影片開剪，或在「我的 → 素材庫」先排好順序再套模板。',
    step2: '預覽效果、微調標題、構圖與片段起點，配樂都已自動對拍。',
    step3: '選擇畫質（1080p 或 4K），等待匯出並下載 MP4。',
    preparation: '要準備幾個素材？',
    minimum: '照片和影片都能混用，最少 6 個就能開始做。',
    twelve: '一般抓 12～30 個最剛好，大部分模板都能直接套用；每張模板卡片左上角都有標「至少幾個」，直接看最準。',
    video: '影片建議幾秒？',
    videoCopy: '每支建議 5–10 秒，把精華放開頭。預設原速播放，長於格位會裁切，短於格位以最後一幀定格補滿；超過 10 秒可在編輯器挑選片段。素材 20 個以上時，3–5 秒也夠。',
    quality: '畫質、保存與草稿',
    qualityCopy: '一般分享選 1080p；有 4K 素材想保留細節選 4K。傳 LINE 請用「傳送檔案」避免被壓成 720p。草稿與作品只保存在這台裝置的這個瀏覽器。',
    shortcutsCopy: '也可以把素材交給 AI 幫你討論剪法與排序，或遇到問題時直接填寫回報範本。',
    goMedia: '整理素材庫',
    goAI: '前往 AI 頁面',
    feedback: '回報問題',
  },
  'zh-Hans': {
    back: '返回模板库',
    eyebrow: '使用教学',
    title: '怎么玩 ReelsOnBeat',
    lead: '照片和视频只在你的设备处理、不会上传。免注册，三步就能做好一支卡点短片。',
    steps: '三步完成',
    step1: '点底部「＋」（桌面右上角）直接选照片和视频开剪，或在「我的 → 素材库」先排好顺序再套模板。',
    step2: '预览效果、微调标题、构图与片段起点，配乐都已自动卡点。',
    step3: '选择画质（1080p 或 4K），导出并下载 MP4。',
    preparation: '要准备几个素材？',
    minimum: '照片和视频都能混用，最少 6 个就能开始做。',
    twelve: '一般准备 12～30 个最顺手，大多数模板都能直接套用；每张模板卡片左上角都标了「至少几个」，直接看最准。',
    video: '视频建议多长？',
    videoCopy: '每支建议 5–10 秒，精华放开头。默认原速播放，长于格位会裁切，短于格位用最后一帧定格补满；超过 10 秒可在编辑器挑选片段。素材 20 个以上时，3–5 秒也够。',
    quality: '画质、保存与草稿',
    qualityCopy: '一般分享选 1080p；有 4K 素材想保留细节选 4K。传 LINE 请用「传送文件」避免被压成 720p。草稿和作品只保存在这台设备的这个浏览器。',
    shortcutsCopy: '也可以请 AI 帮你讨论剪法与顺序，或遇到问题时直接复制反馈模板。',
    goMedia: '整理素材库',
    goAI: '前往 AI 页面',
    feedback: '反馈问题',
  },
  en: {
    back: 'Back to templates',
    eyebrow: 'How it works',
    title: 'Using ReelsOnBeat',
    lead: 'Everything runs on your device with no uploads and no signup. Cut a beat-synced recap in three steps.',
    steps: 'Three steps',
    step1: 'Tap “+” in the navigation bar to pick photos and clips right away, or arrange your pool in Library → Media first.',
    step2: 'Preview the cut, adjust titles, framing, and clip start points. Music is already timed to the beat.',
    step3: 'Pick 1080p or 4K, export, and download your MP4.',
    preparation: 'How much media do I need?',
    minimum: 'Mix photos and clips freely—you can start with as few as 6 items.',
    twelve: 'Around 12–30 items works nicely with most templates. Each template card shows its minimum count right on its badge.',
    video: 'How long should clips be?',
    videoCopy: 'Aim for 5–10 seconds with the best moment first. Clips play at normal speed, trim when longer than a slot, and freeze the last frame when shorter. For clips over 10 seconds, pick a segment in the editor.',
    quality: 'Quality, saving & drafts',
    qualityCopy: 'Use 1080p for everyday sharing, or 4K to keep 4K detail. On LINE, use “Send as a file” to avoid compression. Drafts and saved projects stay only in this browser.',
    shortcutsCopy: 'Want help picking templates and order? Copy a prompt on the AI page, or report an issue anytime.',
    goMedia: 'Open Media',
    goAI: 'Open AI page',
    feedback: 'Report a problem',
  },
  ja: {
    back: 'テンプレート一覧へ',
    eyebrow: '使い方ガイド',
    title: 'ReelsOnBeat の使い方',
    lead: '写真や動画はこの端末内だけで処理され、アップロードされません。登録不要、3 ステップで完成します。',
    steps: '3 ステップ',
    step1: 'ナビゲーションバーの「＋」から直接写真や動画を選ぶか、「マイ → 素材」で先に並べ替えてテンプレートに当てはめます。',
    step2: 'プレビューを見ながらタイトルや構図、動画の開始位置を調整します。音楽は自動で合います。',
    step3: '画質（1080p または 4K）を選んで書き出し、MP4 を保存します。',
    preparation: '素材はいくつ必要？',
    minimum: '写真と動画は混ぜて使えて、最少 6 件から作れます。',
    twelve: '12〜30 件ほどあるとほとんどのテンプレートにそのまま合います。各カード左上の「最低〇件」バッジを目安にしてください。',
    video: '動画の長さは？',
    videoCopy: '1 本 5〜10 秒を目安に見せ場を先頭に置いてください。通常速度で再生され、長い動画はカット、短い動画は最後のコマで止めて補います。10 秒超は編集画面で区間を選べます。',
    quality: '画質・保存・下書き',
    qualityCopy: '通常の共有は 1080p、4K 素材を活かすなら 4K がおすすめです。LINE は「ファイルとして送信」を使うと画質低下を防げます。下書きと履歴はこのブラウザーにのみ保存されます。',
    shortcutsCopy: 'AI アシスタントに構成を相談したり、不具合を報告することもできます。',
    goMedia: '素材を整理する',
    goAI: 'AI ページへ',
    feedback: '問題を報告',
  },
} as const;

export default function GuideTab({
  locale,
  onBrowseTemplates,
  onOpenMedia,
  onOpenAI,
}: {
  locale: Locale;
  onBrowseTemplates: () => void;
  onOpenMedia: () => void;
  onOpenAI: () => void;
}) {
  const c = copy[locale];
  return (
    <section className={css.section} aria-labelledby="guide-tab-heading">
      <button type="button" className={`focus-inset ${css.backLink}`} onClick={onBrowseTemplates}>
        <Icon name="chevronLeft" className="size-4" />
        {c.back}
      </button>

      <div className={css.head}>
        <div>
          <p className={css.eyebrow}>
            <span />
            {c.eyebrow}
          </p>
          <h1 id="guide-tab-heading" className={css.title}>
            {c.title}
          </h1>
          <p className={css.lead}>{c.lead}</p>
        </div>
      </div>

      <article className={css.guideGrid}>
        <section className={css.guideCard}>
          <h2>{c.steps}</h2>
          <ol className={css.stepsList}>
            <li>{c.step1}</li>
            <li>{c.step2}</li>
            <li>{c.step3}</li>
          </ol>
        </section>

        <section className={css.guideCard}>
          <h2>{c.preparation}</h2>
          <p>{c.minimum}</p>
          <p>{c.twelve}</p>
        </section>

        <section className={css.guideCard}>
          <h2>{c.video}</h2>
          <p>{c.videoCopy}</p>
        </section>

        <section className={css.guideCard}>
          <h2>{c.quality}</h2>
          <p>{c.qualityCopy}</p>
        </section>
      </article>

      <div className={css.guideActions}>
        <p className={css.guideActionsCopy}>{c.shortcutsCopy}</p>
        <div className={css.actions}>
          <button type="button" onClick={onOpenMedia} className="kit-button kit-primary">
            <Icon name="squares" className="size-4" />
            {c.goMedia}
          </button>
          <button type="button" onClick={onOpenAI} className={css.ghostButton}>
            <Icon name="sparkle" className="size-4" />
            {c.goAI}
          </button>
          <a href={`${LOCALE_PATH[locale]}/feedback`} className={css.ghostButton}>
            {c.feedback}
          </a>
        </div>
      </div>
    </section>
  );
}
