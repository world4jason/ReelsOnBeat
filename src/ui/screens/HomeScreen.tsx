import { type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BRAND, SOURCE_URL } from '../../config/brand';
import { SAMPLES } from '../../config/samples';
import { type Dictionary, fill, LOCALE_PATH, type Locale, videoStrings } from '../../i18n';
import type { Project } from '../../storage/history';
import { stageFor, type Template, type TemplateId } from '../../templates/contract';
import { offered } from '../../templates/registry';
import { sourceHint } from './media-hint';
import { minimumMedia, recommendedPhotos } from '../../templates/media-requirements';
import TemplateArt from '../TemplateArt';
import Icon from '../Icon';
import InAppBanner from '../InAppBanner';
import LanguageSwitch from '../LanguageSwitch';
import { templateName } from '../template-names';
import StoryViewer from './StoryViewer';
import TemplatePreview from './TemplatePreview';
import { DEFAULT_TEMPLATE_FILTERS, hasTemplateFilters, matchesTemplateFilters, templateStyle, TemplateFilters, type TemplateFiltersValue } from './TemplateFilters';
import css from './studio-home.module.css';

const FEATURED_IDS: readonly TemplateId[] = ['cinema', 'calling'];

const studioCopy = {
  'zh-Hant': {
    eyebrow: '你的私人剪輯工作台',
    title: '選一個模板，剪出你的回憶。',
    featured: '精選模板',
    collection: '模板庫',
    featuredNote: (minimum: number, recommended: number, follow = false) => `${follow ? '跟拍至少' : '最低'} ${minimum} 張 · 約 ${recommended} 張接近原版片長`,
    timingNote: '照卡片上的張數選照片或短片。沒標原片格數時，跟拍至少 15 秒，短片按長度算，節奏不變。',
    noResults: '沒有符合條件的模板，請調整或清除篩選。',
    minimum: (minimum: number, recommended: number, follow = false) => `${follow ? '跟拍至少' : '最低'} ${minimum} 張 · 建議約 ${recommended} 張`,
    filteredCount: (shown: number, total: number) => `顯示 ${shown}／${total} 個模板`,
    maxLength: '最長 60 秒',
    original: '原版',
    aspectFilm: '電影橫式 · 16:9',
    aspectPortrait: '直式短片 · 9:16',
    local: '照片只在這台裝置處理',
    start: '選照片開始',
    saved: '我的作品',
    draftHeading: '繼續編輯草稿',
    resumeDraft: '繼續編輯',
    draftSaved: '草稿只保存在這台裝置',
    draftError: '草稿儲存失敗，請確認裝置有足夠空間。',
    templateCount: (n: number) => `${n} 個模板`,
  },
  'zh-Hans': {
    eyebrow: '你的私人剪辑工作台',
    title: '选一个模板，剪出你的回忆。',
    featured: '精选模板', collection: '模板库',
    maxLength: '最长 60 秒', original: '原版', aspectFilm: '电影横版 · 16:9', aspectPortrait: '竖版短片 · 9:16',
    featuredNote: (minimum: number, recommended: number, _follow = false) => `最低 ${minimum} 张 · 约 ${recommended} 张接近原版时长`,
    timingNote: '卡片显示原版片长。能确认原片格数时，每张照片或短片各算一格。其余模板跟拍至少 15 秒，短片按时长计算，节奏不变。',
    noResults: '没有符合条件的模板，请调整或清除筛选。',
    minimum: (minimum: number, recommended: number, _follow = false) => `最低 ${minimum} 张 · 建议约 ${recommended} 张`, filteredCount: (shown: number, total: number) => `显示 ${shown}／${total} 个模板`,
    local: '照片只在这台设备处理', start: '选照片开始', saved: '我的作品', draftHeading: '继续编辑草稿', resumeDraft: '继续编辑', draftSaved: '草稿只保存在这台设备', draftError: '草稿保存失败，请确认设备有足够空间。', templateCount: (n: number) => `${n} 个模板`,
  },
  en: {
    eyebrow: 'Your personal video studio',
    title: 'Choose a template and cut your memories.',
    featured: 'Featured templates', collection: 'Template library', featuredNote: (minimum: number, recommended: number, _follow = false) => `Minimum ${minimum} items · About ${recommended} near the original length`,
    timingNote: 'Cards show original lengths. Each photo or clip fills one known slot. Other templates require 15 seconds in beat sync, counting clips by duration.',
    noResults: 'No templates match these filters. Adjust or clear your filters.',
    minimum: (minimum: number, recommended: number, _follow = false) => `Min ${minimum} · About ${recommended} recommended`, filteredCount: (shown: number, total: number) => `Showing ${shown} of ${total} templates`,
    maxLength: 'Up to 60 sec', original: 'Original', aspectFilm: 'Widescreen film · 16:9', aspectPortrait: 'Vertical short · 9:16',
    local: 'Your photos stay on this device', start: 'Choose photos to start', saved: 'Your projects', draftHeading: 'Continue your draft', resumeDraft: 'Resume editing', draftSaved: 'Saved on this device', draftError: 'Could not save the draft. Check available storage.', templateCount: (n: number) => `${n} templates`,
  },
  ja: {
    eyebrow: '自分だけの動画スタジオ',
    title: 'テンプレートを選んで、思い出を映像に。',
    featured: 'おすすめテンプレート', collection: 'テンプレート', featuredNote: (minimum: number, recommended: number, _follow = false) => `最低 ${minimum} 点 · 元の長さは約 ${recommended} 点`,
    timingNote: 'カードは元の長さです。元の枠数が分かる場合は写真・動画を各1点と数えます。それ以外のビート同期は15秒以上で、動画は長さで計算します。',
    noResults: '条件に合うテンプレートがありません。条件を変更するかクリアしてください。',
    minimum: (minimum: number, recommended: number, _follow = false) => `最低 ${minimum} 枚 · おすすめ約 ${recommended} 枚`, filteredCount: (shown: number, total: number) => `${total} 個中 ${shown} 個を表示`,
    maxLength: '最長 60 秒', original: 'オリジナル', aspectFilm: 'ワイド映画 · 16:9', aspectPortrait: '縦型ショート · 9:16',
    local: '写真はこの端末で処理されます', start: '写真を選んで開始', saved: '自分の作品', draftHeading: '下書きを続ける', resumeDraft: '編集を再開', draftSaved: 'この端末に保存', draftError: '下書きを保存できませんでした。空き容量を確認してください。', templateCount: (n: number) => `${n} 個のテンプレート`,
  },
} as const;

function clock(seconds: number) {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function durationLabel(tpl: Template) {
  return clock(tpl.durationFor(SAMPLES.length));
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
  const source = sourceHint(tpl.id, locale);
  const minimum = minimumMedia(tpl.id);
  const recommended = recommendedPhotos(tpl.id);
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
          <span className={css.featureText}>{source ?? copy.featuredNote(minimum, recommended, minimum > 6)}</span>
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
  const source = sourceHint(tpl.id, locale);
  const minimum = minimumMedia(tpl.id);
  const recommended = recommendedPhotos(tpl.id);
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
        <span className={css.libraryMeta} title={source ?? copy.minimum(minimum, recommended, minimum > 6)}>{source ?? copy.minimum(minimum, recommended, minimum > 6)}</span>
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
    const seconds = Math.max(0, Math.round(tpl.durationFor(SAMPLES.length)));
    return matchesTemplateFilters(filters, {
      orientation: stage.width > stage.height ? 'landscape' : 'portrait', durationSeconds: seconds,
      style: templateStyle(tpl.id),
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
  }, [filters.orientation, filters.duration, filters.style]);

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
            <span className={css.localBadge}><span />{copy.local}</span>
            <LanguageSwitch t={t} locale={locale} ready={ready} />
          </div>
        </header>

        <main>
          <section className={css.intro}>
            <div className={css.introCopy}>
              <p className={css.eyebrow}><span />{copy.eyebrow}</p>
              <h1>{copy.title}</h1>
              <p className={css.introMeta}>
                {t.noSignup}<i /><Icon name="lock" className="size-3.5" />{t.noUpload}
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
        </main>

        <footer className={css.footer}>
          <div><b>{BRAND}</b><span>Made on this device</span></div>
          <nav><a href={`${LOCALE_PATH[locale]}/licenses`} className={footerLink}>{t.licensesLink}</a><a href={SOURCE_URL} target="_blank" rel="noopener" className={footerLink}>{t.sourceLink}</a></nav>
        </footer>

        <div className={`pick-bar ${css.pickBar}`}>
          <span className={css.pickHint}>{copy.local}</span>
          <button type="button" aria-label={t.pickFromAlbum} data-return="pick" disabled={!ready} onClick={() => onPick()} className={`kit-button kit-primary ${css.pickButton}`}>
            <Icon name="plus" className="size-4.5" />{copy.start}
          </button>
        </div>
      </div>
      {story && <StoryViewer t={t} locale={locale} start={story.start} origin={story.origin} ready={ready} onPick={onPick} onSamples={onSamples}
        onClose={at => { restore.current = at; setStory(null); }} />}
    </div>
  );
}
