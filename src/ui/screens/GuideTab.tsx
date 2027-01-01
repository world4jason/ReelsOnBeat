import Image from 'next/image';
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
    step1Mobile: '在畫面下方點「＋」，選取要用的照片和影片。',
    step1Desktop: '在右上方點「選照片或影片」，選取要用的素材。',
    step2: '選一個模板預覽效果，確認整體風格。',
    step3: '調整素材順序並細看預覽；剪輯、卡拍和配樂會自動處理，再選畫質匯出 MP4。',
    preparation: '要準備幾個素材？',
    minimum: '照片和影片都能混用，最少 7 個就能開始做。',
    twelve: '一般抓 12～30 個最剛好，大部分模板都能直接套用；每張模板卡片左上角都有標「至少幾個」，直接看最準。',
    video: '影片建議幾秒？',
    videoCopy: '每支建議 5–10 秒，把精華放開頭。預設原速播放，長於格位會裁切，短於格位以最後一幀定格補滿；超過 10 秒可在編輯器挑選片段。素材 20 個以上時，3–5 秒也夠。',
    quality: '畫質、保存與草稿',
    qualityCopy: '一般分享選 1080p；有 4K 素材想保留細節選 4K。傳 LINE 請用「傳送檔案」避免被壓成 720p。草稿與作品只保存在這台裝置的這個瀏覽器。',
    shortcutsCopy: '也可以把素材交給 AI 幫你討論剪法與排序，或遇到問題時直接填寫回報範本。',
    goMedia: '查看素材',
    goAI: '前往 AI 頁面',
    feedback: '回報問題',
    replay: '重新觀看新手教學',
  },
  'zh-Hans': {
    back: '返回模板库',
    eyebrow: '使用教学',
    title: '怎么玩 ReelsOnBeat',
    lead: '照片和视频只在你的设备处理、不会上传。免注册，三步就能做好一支卡点短片。',
    steps: '三步完成',
    step1Mobile: '点屏幕下方的「＋」，选择要用的照片和视频。',
    step1Desktop: '点右上方的「选照片或视频」，选择要用的素材。',
    step2: '选择一个模板并预览效果，确认整体风格。',
    step3: '调整素材顺序并查看预览；剪辑、卡点和配乐会自动处理，再选画质导出 MP4。',
    preparation: '要准备几个素材？',
    minimum: '照片和视频都能混用，最少 7 个就能开始做。',
    twelve: '一般准备 12～30 个最顺手，大多数模板都能直接套用；每张模板卡片左上角都标了「至少几个」，直接看最准。',
    video: '视频建议多长？',
    videoCopy: '每支建议 5–10 秒，精华放开头。默认原速播放，长于格位会裁切，短于格位用最后一帧定格补满；超过 10 秒可在编辑器挑选片段。素材 20 个以上时，3–5 秒也够。',
    quality: '画质、保存与草稿',
    qualityCopy: '一般分享选 1080p；有 4K 素材想保留细节选 4K。传 LINE 请用「传送文件」避免被压成 720p。草稿和作品只保存在这台设备的这个浏览器。',
    shortcutsCopy: '也可以请 AI 帮你讨论剪法与顺序，或遇到问题时直接复制反馈模板。',
    goMedia: '查看素材',
    goAI: '前往 AI 页面',
    feedback: '反馈问题',
    replay: '重新观看新手教学',
  },
  en: {
    back: 'Back to templates',
    eyebrow: 'How it works',
    title: 'Using ReelsOnBeat',
    lead: 'Everything runs on your device with no uploads and no signup. Cut a beat-synced recap in three steps.',
    steps: 'Three steps',
    step1Mobile: 'Tap the “+” at the bottom and choose your photos and clips.',
    step1Desktop: 'Click “Choose photos or clips” in the upper right, then select your media.',
    step2: 'Choose a template and preview its look.',
    step3: 'Arrange your media and review the preview. Cuts, beat sync, and music are automatic. Pick a quality and export your MP4.',
    preparation: 'How much media do I need?',
    minimum: 'Mix photos and clips freely—you can start with as few as 7 items.',
    twelve: 'Around 12–30 items works nicely with most templates. Each template card shows its minimum count right on its badge.',
    video: 'How long should clips be?',
    videoCopy: 'Aim for 5–10 seconds with the best moment first. Clips play at normal speed, trim when longer than a slot, and freeze the last frame when shorter. For clips over 10 seconds, pick a segment in the editor.',
    quality: 'Quality, saving & drafts',
    qualityCopy: 'Use 1080p for everyday sharing, or 4K to keep 4K detail. On LINE, use “Send as a file” to avoid compression. Drafts and saved projects stay only in this browser.',
    shortcutsCopy: 'Want help picking templates and order? Copy a prompt on the AI page, or report an issue anytime.',
    goMedia: 'View my media',
    goAI: 'Open AI page',
    feedback: 'Report a problem',
    replay: 'Replay the quick tutorial',
  },
  ja: {
    back: 'テンプレート一覧へ',
    eyebrow: '使い方ガイド',
    title: 'ReelsOnBeat の使い方',
    lead: '写真や動画はこの端末内だけで処理され、アップロードされません。登録不要、3 ステップで完成します。',
    steps: '3 ステップ',
    step1Mobile: '画面下の「＋」をタップして、写真や動画を選びます。',
    step1Desktop: '右上の「写真・動画を選ぶ」をクリックして、素材を選びます。',
    step2: 'テンプレートを選んでプレビューを確認します。',
    step3: '素材の順番を整えてプレビューを確認します。カット、ビート合わせ、音楽は自動です。画質を選び、MP4 に書き出します。',
    preparation: '素材はいくつ必要？',
    minimum: '写真と動画は混ぜて使えて、最少 7 件から作れます。',
    twelve: '12〜30 件ほどあるとほとんどのテンプレートにそのまま合います。各カード左上の「最低〇件」バッジを目安にしてください。',
    video: '動画の長さは？',
    videoCopy: '1 本 5〜10 秒を目安に見せ場を先頭に置いてください。通常速度で再生され、長い動画はカット、短い動画は最後のコマで止めて補います。10 秒超は編集画面で区間を選べます。',
    quality: '画質・保存・下書き',
    qualityCopy: '通常の共有は 1080p、4K 素材を活かすなら 4K がおすすめです。LINE は「ファイルとして送信」を使うと画質低下を防げます。下書きと履歴はこのブラウザーにのみ保存されます。',
    shortcutsCopy: 'AI アシスタントに構成を相談したり、不具合を報告することもできます。',
    goMedia: '素材を確認',
    goAI: 'AI ページへ',
    feedback: '問題を報告',
    replay: '初めてのガイドをもう一度見る',
  },
} as const;

export default function GuideTab({
  locale,
  onReplayTutorial,
  onBrowseTemplates,
  onOpenMedia,
  onOpenAI,
}: {
  locale: Locale;
  onReplayTutorial: () => void;
  onBrowseTemplates: () => void;
  onOpenMedia: () => void;
  onOpenAI: () => void;
}) {
  const c = copy[locale];
  return (
    <section className={css.section} aria-labelledby="guide-tab-heading" aria-label={c.eyebrow}>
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
            <li>
              <Image className={css.stepScreenshot} data-testid="guide-step-screenshot" data-step-screenshot="media" src="/guides/images/choose-media.png" width={104} height={78} unoptimized alt="" aria-hidden="true" />
              <span data-testid="guide-step-mobile" className={css.mobileStep}>{c.step1Mobile}</span>
              <span data-testid="guide-step-desktop" className={css.desktopStep}>{c.step1Desktop}</span>
            </li>
            <li>
              <Image className={css.stepScreenshot} data-testid="guide-step-screenshot" data-step-screenshot="template" src="/guides/images/choose-template.png" width={104} height={78} unoptimized alt="" aria-hidden="true" />
              <span>{c.step2}</span>
            </li>
            <li>
              <Image className={css.stepScreenshot} data-testid="guide-step-screenshot" data-step-screenshot="order" src="/guides/images/arrange-media.png" width={104} height={78} unoptimized alt="" aria-hidden="true" />
              <span>{c.step3}</span>
            </li>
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
          <button type="button" data-testid="onboarding-replay" onClick={onReplayTutorial} className="kit-button kit-secondary">
            {c.replay}
          </button>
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
