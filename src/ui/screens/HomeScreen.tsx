import { type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AGENT_GUIDE_PATH, BRAND, SOURCE_URL } from '../../config/brand';
import { type Dictionary, fill, LOCALE_PATH, type Locale, videoStrings } from '../../i18n';
import type { Project } from '../../storage/history';
import { stageFor, type Template, type TemplateId } from '../../templates/contract';
import { offered } from '../../templates/registry';
import { mediaRangeHint, referenceSeconds } from './media-hint';
import TemplateArt from '../TemplateArt';
import Icon from '../Icon';
import InAppBanner from '../InAppBanner';
import LanguageSwitch from '../LanguageSwitch';
import { templateName } from '../template-names';
import StoryViewer from './StoryViewer';
import TemplatePreview from './TemplatePreview';
import { DEFAULT_TEMPLATE_FILTERS, hasTemplateFilters, matchesTemplateFilters, templateStyle, templateThemeTags, TemplateFilters, type TemplateFiltersValue } from './TemplateFilters';
import css from './studio-home.module.css';

const FEATURED_IDS: readonly TemplateId[] = ['cinema-memories', 'cinema', 'calling'];

const studioCopy = {
  'zh-Hant': {
    projectActions: '專案入口', importZip: '匯入 ZIP', howTo: '怎麼玩',
    helpLink: '使用說明', feedbackLink: '回報問題', agentLink: '給 AI agent 的操作指南',
    eyebrow: '你的私人剪輯工作台',
    title: '選一個模板，剪出你的回憶。',
    featured: '精選模板',
    collection: '模板庫',
    timingNote: '可延長的模板最長 60 秒，原片更長時保留原片長度。固定格數的模板可逐格替換照片或短片。',
    noResults: '沒有符合條件的模板，請調整或清除篩選。',
    filteredCount: (shown: number, total: number) => `顯示 ${shown}／${total} 個模板`,
    maxLength: '加入素材可延長 · 最長 60 秒',
    original: '參考片長',
    aspectFilm: '電影橫式 · 16:9',
    aspectPortrait: '直式短片 · 9:16',
    local: '照片和影片只在這台裝置處理',
    start: '選照片或影片開始',
    saved: '我的作品', draftHeading: '繼續編輯草稿', resumeDraft: '繼續編輯', draftSaved: '草稿只保存在這台裝置', draftError: '草稿儲存失敗，請確認裝置有足夠空間。', templateCount: (n: number) => `${n} 個模板`,
  },
  'zh-Hans': {
    projectActions: '项目入口', importZip: '导入 ZIP', howTo: '怎么玩',
    helpLink: '使用说明', feedbackLink: '反馈问题', agentLink: '给 AI agent 的操作指南',
    eyebrow: '你的私人剪辑工作台',
    title: '选一个模板，剪出你的回忆。',
    featured: '精选模板', collection: '模板库',
    timingNote: '可延长的模板最长 60 秒，原片更长时保留原片长度。固定格数的模板可逐格替换照片或短片。',
    noResults: '没有符合条件的模板，请调整或清除筛选。',
    filteredCount: (shown: number, total: number) => `显示 ${shown}／${total} 个模板`,
    maxLength: '加入素材可延长 · 最长 60 秒', original: '参考片长', aspectFilm: '电影横式 · 16:9', aspectPortrait: '竖式短片 · 9:16',
    local: '照片和视频只在这台设备处理', start: '选照片或视频开始', saved: '我的作品', draftHeading: '继续编辑草稿', resumeDraft: '继续编辑', draftSaved: '草稿只保存在这台设备', draftError: '草稿保存失败，请确认设备有足够空间。', templateCount: (n: number) => `${n} 个模板`,
  },
  en: {
    projectActions: 'Project actions', importZip: 'Import ZIP', howTo: 'How it works',
    helpLink: 'User guide', feedbackLink: 'Report a problem', agentLink: 'Guide for AI agents',
    eyebrow: 'Your personal video studio',
    title: 'Choose a template and cut your memories.',
    featured: 'Featured templates', collection: 'Template library',
    timingNote: 'Extend up to 60 seconds or the original duration if longer. Fixed templates let you replace each photo or clip.',
    noResults: 'No templates match these filters. Adjust or clear your filters.',
    filteredCount: (shown: number, total: number) => `Showing ${shown} of ${total} templates`,
    maxLength: 'Add media to extend · Up to 60 sec', original: 'Reference', aspectFilm: 'Widescreen film · 16:9', aspectPortrait: 'Vertical short · 9:16',
    local: 'Your photos and clips stay on this device', start: 'Choose photos or clips to start', saved: 'Your projects', draftHeading: 'Continue your draft', resumeDraft: 'Resume editing', draftSaved: 'Saved on this device', draftError: 'Could not save the draft. Check available storage.', templateCount: (n: number) => `${n} templates`,
  },
  ja: {
    projectActions: 'プロジェクト操作', importZip: 'ZIP を読み込む', howTo: '使い方',
    helpLink: '使い方ガイド', feedbackLink: '問題を報告', agentLink: 'AI agent 向けガイド',
    eyebrow: '自分だけの動画スタジオ',
    title: 'テンプレートを選んで、思い出を映像に。',
    featured: 'おすすめテンプレート', collection: 'テンプレート',
    timingNote: '最長60秒、元の動画が長い場合はその長さまで延長できます。枚数固定のテンプレートは各素材を差し替えられます。',
    noResults: '条件に合うテンプレートがありません。条件を変更するかクリアしてください。',
    filteredCount: (shown: number, total: number) => `${total} 個中 ${shown} 個を表示`,
    maxLength: '素材を追加して延長 · 最長60秒', original: '参考尺', aspectFilm: 'ワイド映画 · 16:9', aspectPortrait: '縦型ショート · 9:16',
    local: '写真と動画はこの端末で処理されます', start: '写真や動画を選んで開始', saved: '自分の作品', draftHeading: '下書きを続ける', resumeDraft: '編集を再開', draftSaved: 'この端末に保存', draftError: '下書きを保存できませんでした。空き容量を確認してください。', templateCount: (n: number) => `${n} 個のテンプレート`,
  },
} as const;

function clock(seconds: number) {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function durationLabel(tpl: Template) {
  return clock(referenceSeconds(tpl));
}

function FeatureCard({
  tpl, index, t, locale, mode, onOpen,
}: {
  tpl: Template;
  index: number;
  t: Dictionary;
  locale: Locale;
  mode: 'off' | 'still' | 'play';
  onOpen: (event: MouseEvent<HTMLButtonElement>, index: number) => void;
}) {
  const copy = studioCopy[locale];
  const name = templateName(locale, t, tpl.id);
  const aspect = tpl.id === 'cinema' ? copy.aspectFilm : copy.aspectPortrait;
  return (
    <li className={css.feature} data-testid="template-card" data-id={tpl.id}>
      <button
        type="button"
        aria-label={`${name} ${durationLabel(tpl)}`}
        onClick={event => onOpen(event, index)}
        className={`focus-inset ${css.featureButton}`}
        data-preview-index={index}
      >
        <span className={css.preview}>
          <TemplateArt index={index} lazy={index > 1} />
          <TemplatePreview tpl={tpl} locale={locale} size="card" mode={mode}
            className={css.previewCanvas} />
          <span className={css.previewTop}>
            <span className={css.duration}>{copy.original} · {durationLabel(tpl)}</span>
          </span>
          <span className={css.playMark} aria-hidden="true"><Icon name="play" filled className="size-5" /></span>
        </span>
        <span className={css.featureInfo}>
          <span className={css.featureName}>{name}<span className={css.format}>{aspect}</span></span>
          <span data-testid="template-media-range" className={css.featureText} title={mediaRangeHint(tpl.id, t)}>{mediaRangeHint(tpl.id, t)}</span>
          <span className={css.featureAction}>{copy.maxLength}<Icon name="chevronRight" className="size-4" /></span>
        </span>
      </button>
    </li>
  );
}

function TemplateCard({
  tpl, index, t, locale, mode, onOpen,
}: {
  tpl: Template;
  index: number;
  t: Dictionary;
  locale: Locale;
  mode: 'off' | 'still' | 'play';
  onOpen: (event: MouseEvent<HTMLButtonElement>, index: number) => void;
}) {
  const name = templateName(locale, t, tpl.id);
  const copy = studioCopy[locale];
  return (
    <li className={css.libraryCard} data-testid="template-card" data-id={tpl.id}>
      <button type="button" aria-label={`${name} ${durationLabel(tpl)}`}
        onClick={event => onOpen(event, index)} className={`focus-inset ${css.libraryButton}`}
        data-preview-index={index}>
        <span className={css.libraryVisual}>
          <TemplateArt index={index} lazy />
          <TemplatePreview tpl={tpl} locale={locale} size="card" mode={mode} className={css.libraryCanvas} />
          <span className={css.libraryTime}><Icon name="play" className="size-3.5" />{copy.original} · {durationLabel(tpl)}</span>
        </span>
        <span className={css.libraryName}>{tpl.id === 'timeline' && '✦ '}{name}</span>
        <span data-testid="template-media-range" className={css.libraryMeta} title={mediaRangeHint(tpl.id, t)}>{mediaRangeHint(tpl.id, t)}</span>
      </button>
    </li>
  );
}

export default function HomeScreen({
  t, locale, ready, onPick, onSamples, history, notice, draft = null, onResumeDraft, draftSaving = false, draftFailed = false,
}: {
  t: Dictionary;
  locale: Locale;
  ready: boolean;
  onPick: (templateId?: TemplateId) => void;
  onSamples: (id: TemplateId) => void;
  history: ReactNode;
  notice: string | null;
  draft?: Project | null;
  onResumeDraft?: () => void;
  draftSaving?: boolean;
  draftFailed?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const restore = useRef<number | null>(null);
  const [near, setNear] = useState<ReadonlySet<number>>(() => new Set());
  const [inView, setInView] = useState<ReadonlySet<number>>(() => new Set());
  const [reduced, setReduced] = useState(true);
  const [story, setStory] = useState<{ start: number; origin: string } | null>(null);
  const [filters, setFilters] = useState<TemplateFiltersValue>(DEFAULT_TEMPLATE_FILTERS);
  const copy = studioCopy[locale];
  const featured = FEATURED_IDS.flatMap(id => {
    const index = offered.findIndex(tpl => tpl.id === id);
    return index < 0 ? [] : [{ tpl: offered[index]!, index }];
  });
  const featuredIndices = new Set(featured.map(item => item.index));
  const library = offered.flatMap((tpl, index) => featuredIndices.has(index) ? [] : [{ tpl, index }]);
  const filtering = hasTemplateFilters(filters);
  const all = offered.map((tpl, index) => ({ tpl, index }));
  const filtered = all.filter(({ tpl }) => {
    const stage = stageFor(tpl);
    const seconds = Math.max(0, Math.round(referenceSeconds(tpl)));
    return matchesTemplateFilters(filters, {
      orientation: stage.width > stage.height ? 'landscape' : 'portrait', durationSeconds: seconds,
      style: templateStyle(tpl.id),
      themeTags: templateThemeTags(tpl.id),
    });
  });

  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const cards = Array.from(host.querySelectorAll<HTMLElement>('[data-preview-index]'));
    const indexOf = (entry: Element) => Number((entry as HTMLElement).dataset.previewIndex);
    const observer = new IntersectionObserver(entries => {
      setNear(previous => {
        const next = new Set(previous);
        for (const entry of entries) if (entry.isIntersecting) next.add(indexOf(entry.target));
        return next.size === previous.size ? previous : next;
      });
    }, { rootMargin: '180px 0px' });
    const viewport = new IntersectionObserver(entries => {
      setInView(previous => {
        const next = new Set(previous);
        for (const entry of entries) {
          const index = indexOf(entry.target);
          if (entry.isIntersecting && entry.intersectionRatio >= 0.25) next.add(index);
          else next.delete(index);
        }
        return [...next].every(index => previous.has(index)) && [...previous].every(index => next.has(index)) ? previous : next;
      });
    }, { threshold: 0.25 });
    cards.forEach(card => { observer.observe(card); viewport.observe(card); });
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReduced(motion.matches);
    updateMotion();
    motion.addEventListener('change', updateMotion);
    return () => {
      observer.disconnect();
      viewport.disconnect();
      motion.removeEventListener('change', updateMotion);
    };
  }, [filters.orientation, filters.duration, filters.style, filters.themeTags]);

  useLayoutEffect(() => {
    if (story || restore.current === null) return;
    root.current?.querySelector<HTMLElement>(`[data-preview-index="${restore.current}"]`)?.focus({ preventScroll: true });
    restore.current = null;
  }, [story]);

  function openStory(event: MouseEvent<HTMLButtonElement>, index: number) {
    const bounds = event.currentTarget.getBoundingClientRect();
    setStory({ start: index, origin: `${bounds.left + bounds.width / 2}px ${bounds.top + bounds.height / 2}px` });
  }

  const modeFor = (index: number) => !near.has(index) ? 'off' : !reduced && !story && inView.has(index) ? 'play' : 'still';
  const footerLink = 'focus-inset rounded px-1 py-1 hover:text-kit-text';

  return (
    <div ref={root} className={`enter-screen ${css.page}`}>
      <div inert={!!story} className={css.shell}>
        <InAppBanner t={t} />

        <header className={css.header}>
          <a href={LOCALE_PATH[locale]} className={css.brand} aria-label={`${BRAND} home`}>
            <span className={css.brandGlyph}>R</span>
            <span><b>{BRAND}</b></span>
          </a>
          <div className={css.headerEnd}>
            <span className={css.localBadge}><span />{t.localMedia}</span>
            <LanguageSwitch t={t} locale={locale} ready={ready} />
          </div>
        </header>

        <div>
          <section className={css.intro}>
            <div className={css.introCopy}>
              <p className={css.eyebrow}><span />{copy.eyebrow}</p>
              <h1>{copy.title}</h1>
              <p className={css.introMeta}>
                {t.noSignup}<i /><Icon name="lock" className="size-3.5" />{t.noUpload}
              </p>
              <nav aria-label={copy.projectActions} className="mt-5 grid gap-2 sm:grid-cols-2">
                <a href="#import" className="kit-button kit-primary flex min-h-11 items-center justify-center gap-2 px-4">
                  <Icon name="folder" className="size-4" />{copy.importZip}
                </a>
                <a href="#ai" className="kit-button flex min-h-11 items-center justify-center gap-2 border border-kit-line bg-kit-surface px-4 font-semibold text-kit-text hover:bg-kit-surface-2">
                  <Icon name="sparkle" className="size-4" />{t.createAI}
                </a>
              </nav>
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-kit-text-2">
                <a href={`${LOCALE_PATH[locale]}/help`} className="inline-flex min-h-10 items-center font-semibold text-white underline underline-offset-4">{copy.howTo}</a>
                <span aria-hidden="true">·</span>
                <a href={AGENT_GUIDE_PATH} className="underline underline-offset-4">{copy.agentLink}</a>
              </p>
            </div>
          </section>

          {notice && <p role="alert" data-testid="history-notice" className={css.notice}>{notice}</p>}
          {draftFailed && <p role="alert" className={css.notice}>{copy.draftError}</p>}

          {draft && onResumeDraft && <section aria-label={copy.draftHeading} className="mb-6 rounded-2xl border border-emerald-200/20 bg-kit-surface p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold text-kit-text">{copy.draftHeading}: {draft.title || videoStrings(draft.locale).title}</h2>
                <p className="mt-1 text-sm text-kit-text-2">{templateName(locale, t, draft.templateId)} · {fill(t.photosCount, draft.photos.length)} · {copy.draftSaved}{draftSaving ? ' · …' : ''}</p>
              </div>
              <button type="button" disabled={!ready || draftSaving} onClick={onResumeDraft} className="kit-button kit-primary min-h-11 shrink-0 px-4">{copy.resumeDraft}</button>
            </div>
          </section>}

          {!filtering && <section className={css.featuredSection} aria-labelledby="featured-heading">
            <div className={css.sectionHead}>
              <div><span className={css.sectionEyebrow}>START WITH A STYLE</span><h2 id="featured-heading">{copy.featured}</h2></div>
              <span>{copy.maxLength}</span>
            </div>
            <ul className={css.featuredGrid}>
              {featured.map(({ tpl, index }) => <FeatureCard key={tpl.id} tpl={tpl} index={index} t={t} locale={locale} mode={modeFor(index)} onOpen={openStory} />)}
            </ul>
          </section>}

          <section className={css.librarySection} aria-labelledby="library-heading">
            <div className={css.sectionHead}>
              <div><span className={css.sectionEyebrow}>READY TO REMIX</span><h2 id="library-heading">{copy.collection}</h2></div>
              <span aria-live={filtering ? 'polite' : undefined}>{filtering ? copy.filteredCount(filtered.length, offered.length) : copy.templateCount(offered.length)}</span>
            </div>
            <p className={css.timingNote}>{copy.timingNote}</p>
            <TemplateFilters value={filters} onChange={setFilters} locale={locale} />
            <ul className={css.libraryGrid}>
              {(filtering ? filtered : library).map(({ tpl, index }) => <TemplateCard key={tpl.id} tpl={tpl} index={index} t={t} locale={locale} mode={modeFor(index)} onOpen={openStory} />)}
            </ul>
            {filtering && filtered.length === 0 && <p className={css.noResults}>{copy.noResults}</p>}
          </section>

          {history && <section className={css.savedSection} aria-label={copy.saved}>{history}</section>}
        </div>

        <footer className={css.footer}>
          <div><b>{BRAND}</b><span>Made on this device</span></div>
          <nav className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
            <a href={`${LOCALE_PATH[locale]}/help`} className={footerLink}>{copy.helpLink}</a>
            <a href={`${LOCALE_PATH[locale]}/feedback`} className={footerLink}>{copy.feedbackLink}</a>
            <a href={`${LOCALE_PATH[locale]}/licenses`} className={footerLink}>{t.licensesLink}</a>
            <a href={SOURCE_URL} target="_blank" rel="noopener" className={footerLink}>{t.sourceLink}</a>
          </nav>
        </footer>

        <div className={`pick-bar ${css.pickBar}`}>
          <span className={css.pickHint}>{t.localMedia}</span>
          <span className={css.clipHint}>{t.videoPickHint}</span>
          <button type="button" aria-label={t.pickFromAlbum} data-return="pick" disabled={!ready} onClick={() => onPick()} className={`kit-button kit-primary ${css.pickButton}`}>
            <Icon name="plus" className="size-4.5" />{t.startWithMedia}
          </button>
        </div>
      </div>
      {story && <StoryViewer t={t} locale={locale} start={story.start} origin={story.origin} ready={ready} onPick={onPick} onSamples={onSamples}
        onClose={at => { restore.current = at; setStory(null); }} />}
    </div>
  );
}
