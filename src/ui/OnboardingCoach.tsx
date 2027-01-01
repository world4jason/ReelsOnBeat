'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Locale } from '../i18n';
import type { StudioTab } from '../features/navigation/use-project-navigation';
import { preferTrial, resetTrialChoice } from './trial-preference';
import css from './onboarding-coach.module.css';

type TipId = 'home' | 'media' | 'editor' | 'export';
type TipCopy = { title: string; body: string; know: string; skip: string };

const storageKey = (id: TipId) => 'reelsonbeat.onboarding.' + id + '.v1';
const tipCopy: Record<Locale, Record<TipId, TipCopy> & Record<'trial' | 'switchMedia', Pick<TipCopy, 'title' | 'body'>>> = {
  'zh-Hant': {
    home: { title: '開始製作', body: '先挑一個模板，用內建照片試玩。換自己的素材時，建議用照片或 3–5 秒短影片。', know: '知道了', skip: '略過教學' },
    trial: { title: '用範例照片試玩', body: '點「用範例照片試玩」，就能直接進入編輯器。' },
    switchMedia: { title: '試玩中', body: '試試調整順序、構圖或標題。點「換成我的素材」可保留模板和標題。建議用照片或 3–5 秒短影片，精華放開頭。' },
    media: { title: '選擇素材', body: '照片和短片可以混搭。選取時依照你想要的播放順序排列就好。', know: '知道了', skip: '略過教學' },
    editor: { title: '調整播放順序', body: '拖曳下方素材即可調整順序，也可以點素材替換或裁切。', know: '知道了', skip: '略過教學' },
    export: { title: '準備匯出', body: '影片製作期間請保持這個畫面開啟，完成後再下載 MP4。', know: '知道了', skip: '略過教學' },
  },
  'zh-Hans': {
    home: { title: '开始制作', body: '先挑一个模板，用内置照片试玩。换自己的素材时，建议用照片或 3–5 秒短视频。', know: '知道了', skip: '跳过教学' },
    trial: { title: '用示例照片试玩', body: '点「用示例照片试玩」，就能直接进入编辑器。' },
    switchMedia: { title: '试玩中', body: '试试调整顺序、构图或标题。点「换成我的素材」可保留模板和标题。建议用照片或 3–5 秒短视频，精华放开头。' },
    media: { title: '选择素材', body: '照片和短片可以混搭。选择时按你想要的播放顺序排列就好。', know: '知道了', skip: '跳过教学' },
    editor: { title: '调整播放顺序', body: '拖动下方素材即可调整顺序，也可以点素材替换或裁切。', know: '知道了', skip: '跳过教学' },
    export: { title: '准备导出', body: '视频制作期间请保持这个页面打开，完成后再下载 MP4。', know: '知道了', skip: '跳过教学' },
  },
  en: {
    home: { title: 'Get started', body: 'Pick a template and try its built-in photos. For your own media, try photos or 3–5 second clips.', know: 'Got it', skip: 'Skip tutorial' },
    trial: { title: 'Try sample photos', body: 'Choose “Try sample photos” to open the editor.' },
    switchMedia: { title: 'Trying samples', body: 'Try reordering, framing or editing a title. Switch to your media to keep the template and title. Use photos or 3–5 second clips with the highlight first.' },
    media: { title: 'Choose your media', body: 'Mix photos and clips, and select them in the order you want them to play.', know: 'Got it', skip: 'Skip tutorial' },
    editor: { title: 'Arrange the order', body: 'Drag the items below to reorder them. Tap an item to replace or trim it.', know: 'Got it', skip: 'Skip tutorial' },
    export: { title: 'Ready to export', body: 'Keep this screen open while your video is being made, then download the MP4.', know: 'Got it', skip: 'Skip tutorial' },
  },
  ja: {
    home: { title: '動画を作る', body: 'まずはテンプレートを選び、サンプル写真で試しましょう。自分の素材には写真か3〜5秒の動画がおすすめです。', know: 'わかりました', skip: 'ガイドをスキップ' },
    trial: { title: 'サンプル写真で試す', body: '「サンプル写真で試す」を押すと編集画面が開きます。' },
    switchMedia: { title: 'お試し中', body: '順序や構図、タイトルを調整しましょう。自分の素材に変えてもテンプレートとタイトルは残ります。写真か、見せ場を先頭にした3〜5秒の動画がおすすめです。' },
    media: { title: '素材を選ぶ', body: '写真と動画を混ぜて使えます。再生したい順番で選んでください。', know: 'わかりました', skip: 'ガイドをスキップ' },
    editor: { title: '順番を調整する', body: '下の素材をドラッグして順番を変えられます。素材をタップすると差し替えやトリミングができます。', know: 'わかりました', skip: 'ガイドをスキップ' },
    export: { title: '書き出しの準備', body: '動画の作成中はこの画面を開いたままにしてください。完了後に MP4 を保存できます。', know: 'わかりました', skip: 'ガイドをスキップ' },
  },
};

type Seen = Record<TipId, boolean>;
const emptySeen = (): Seen => ({ home: false, media: false, editor: false, export: false });
function readSeen(): Seen {
  const seen = emptySeen();
  try {
    for (const id of Object.keys(seen) as TipId[]) seen[id] = localStorage.getItem(storageKey(id)) === '1';
  } catch {}
  return seen;
}

export function resetOnboardingProgress() {
  resetTrialChoice();
  try {
    for (const id of Object.keys(emptySeen()) as TipId[]) localStorage.removeItem(storageKey(id));
  } catch {}
}

export default function OnboardingCoach({ locale, phase, importing, tab, storyOpen, samplePreview, exportSettingsOpen, resetVersion }: {
  locale: Locale;
  phase: string;
  /** The editor has no item grid to point at until every item is read. */
  importing: boolean;
  tab: StudioTab;
  storyOpen: boolean;
  samplePreview: boolean;
  exportSettingsOpen: boolean;
  resetVersion: number;
}) {
  const [seen, setSeen] = useState<Seen | null>(null);
  const [spotlight, setSpotlight] = useState<{ x: number; y: number; rx: number; ry: number } | null>(null);
  /** The export tip sits inside the export settings, so that it cannot cover their buttons. */
  const [exportPanel, setExportPanel] = useState<HTMLElement | null>(null);
  /** The editor tip lies over the preview, which leaves the items it is about free. Null while they are hidden. */
  const [overPreview, setOverPreview] = useState<{ left: number; bottom: number; width: number } | null>(null);
  const library = phase === 'home' && tab === 'media';
  const stage = phase === 'edit' ? (exportSettingsOpen ? 'export' : importing ? null : 'editor')
    : phase !== 'home' ? null
    : storyOpen || library ? 'media' : tab === 'home' ? 'home' : null;

  useEffect(() => setSeen(readSeen()), [stage, resetVersion]);
  const id = stage && seen && !seen[stage] ? stage : null;

  const trial = id === 'media' && storyOpen && !library && preferTrial();

  // Keep the current tip visible until the user moves on.
  useEffect(() => {
    if (!id) return;
    try { localStorage.setItem(storageKey(id), '1'); } catch {}
  }, [id]);

  useEffect(() => {
    if (!id) {
      setSpotlight(null);
      return;
    }
    const selector = id === 'home' ? '[data-testid="template-card"]'
      : id === 'media' ? (library ? '[data-testid="library-add-empty"], [data-testid="library-add-tile"]' : trial ? '[data-testid="story-sample-btn"]' : '[data-testid="story-pick-btn"]')
        : id === 'editor' ? '[data-testid="editor-media-dock"]'
          : '[data-testid="editor-export-panel"]';
    const target = document.querySelector<HTMLElement>(selector);
    setExportPanel(id === 'export' ? target : null);
    setOverPreview(null);
    // The export settings already dim the page behind them, and a spotlight would dim the tip as well.
    if (!target || id === 'export') {
      setSpotlight(null);
      return;
    }
    const previous = { outline: target.style.outline, outlineOffset: target.style.outlineOffset };
    target.style.outline = '3px solid #a7f3d0';
    target.style.outlineOffset = '4px';
    const updatePosition = () => {
      const rect = target.getBoundingClientRect();
      if (id === 'editor') {
        const stage = document.querySelector('[data-testid="editor-stage"]')?.getBoundingClientRect();
        if (!stage || !rect.width) {
          setOverPreview(null);
          setSpotlight(null);
          return;
        }
        const width = Math.min(360, stage.width - 24);
        setOverPreview({ left: stage.left + (stage.width - width) / 2, bottom: window.innerHeight - stage.bottom + 6, width });
      }
      setSpotlight({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, rx: rect.width / 2 + 30, ry: rect.height / 2 + 30 });
    };
    updatePosition();
    const observer = new ResizeObserver(updatePosition);
    observer.observe(target);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    const restore = () => {
      target.style.outline = previous.outline;
      target.style.outlineOffset = previous.outlineOffset;
      observer.disconnect();
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
    return restore;
  }, [id, library, storyOpen, exportSettingsOpen, trial]);

  if (!id || !seen || (id === 'export' && !exportPanel) || (id === 'editor' && !overPreview)) return null;
  const tips = tipCopy[locale];
  const copy = { ...tips[id], ...(trial ? tips.trial : id === 'editor' && samplePreview ? tips.switchMedia : {}) };
  const acknowledge = () => {
    try { localStorage.setItem(storageKey(id), '1'); } catch {}
    setSeen(current => current ? { ...current, [id]: true } : current);
  };
  const skip = () => {
    const next: Seen = { home: true, media: true, editor: true, export: true };
    try { for (const key of Object.keys(next) as TipId[]) localStorage.setItem(storageKey(key), '1'); } catch {}
    setSeen(next);
  };

  const tip = (
    <aside className={css.coach} data-testid="onboarding-tip" data-tip={id} aria-label={copy.title}
      style={id === 'editor' && overPreview ? { ...overPreview, right: 'auto' } : undefined}>
      <div className={css.coachTop}>
        <span className={css.spark} aria-hidden="true">✦</span>
        <div>
          <p className={css.eyebrow}>{id === 'home' ? '1 / 4' : id === 'media' ? '2 / 4' : id === 'editor' ? '3 / 4' : '4 / 4'}</p>
          <h2>{copy.title}</h2>
        </div>
      </div>
      <p className={css.body}>{copy.body}</p>
      <div className={css.actions}>
        <button type="button" className={css.skip} onClick={skip}>{copy.skip}</button>
        <button type="button" className={css.next} onClick={acknowledge}>{copy.know}</button>
      </div>
    </aside>
  );
  return (
    <>
    {spotlight && <div className={css.spotlight} data-testid="onboarding-spotlight" aria-hidden="true"
      style={{ background: `radial-gradient(ellipse ${spotlight.rx}px ${spotlight.ry}px at ${spotlight.x}px ${spotlight.y}px, transparent 0, transparent 82%, rgb(0 0 0 / 52%) 100%)` }} />}
    {id === 'export' && exportPanel ? createPortal(tip, exportPanel) : tip}
    </>
  );
}
