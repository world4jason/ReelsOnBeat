import { type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Dictionary, type Locale } from '../../i18n';
import { stageFor, type Template, type TemplateId } from '../../templates/contract';
import { offered } from '../../templates/registry';
import type { Photo } from '../editor-state';
import { mediaRangeHint, referenceSeconds } from './media-hint';
import TemplateArt from '../TemplateArt';
import Icon from '../Icon';
import { getTemplateLimit } from '../template-limits';
import { templateName } from '../template-names';
import StoryViewer from './StoryViewer';
import TemplatePreview from './TemplatePreview';
import {
  DEFAULT_TEMPLATE_FILTERS,
  hasTemplateFilters,
  matchesTemplateFilters,
  templateStyle,
  templateThemeTags,
  TemplateFilters,
  type TemplateFiltersValue,
} from './TemplateFilters';
import css from './studio-home.module.css';

const FEATURED_IDS: readonly TemplateId[] = ['cinema-memories', 'cinema', 'calling'];

const studioCopy = {
  'zh-Hant': {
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
    templateCount: (n: number) => `${n} 個模板`,
    manageMedia: '整理素材庫',
    poolTitle: (n: number) => `素材庫已備妥 ${n} 個素材`,
    poolSub: '點下方任一模板即可直接套用這批順序，或一鍵開始剪輯。',
    usePoolNow: (n: number) => `用這 ${n} 個素材開始`,
    editOrder: '調整順序',
    pickAnother: '從相簿另選',
  },
  'zh-Hans': {
    eyebrow: '你的私人剪辑工作台',
    title: '选一个模板，剪出你的回忆。',
    featured: '精选模板',
    collection: '模板库',
    timingNote: '可延长的模板最长 60 秒，原片更长时保留原片长度。固定格数的模板可逐格替换照片或短片。',
    noResults: '没有符合条件的模板，请调整或清除筛选。',
    filteredCount: (shown: number, total: number) => `显示 ${shown}／${total} 个模板`,
    maxLength: '加入素材可延长 · 最长 60 秒',
    original: '参考片长',
    aspectFilm: '电影横式 · 16:9',
    aspectPortrait: '竖式短片 · 9:16',
    templateCount: (n: number) => `${n} 个模板`,
    manageMedia: '整理素材库',
    poolTitle: (n: number) => `素材库已备妥 ${n} 个素材`,
    poolSub: '点下方任一模板即可直接套用这批顺序，或一键开始剪辑。',
    usePoolNow: (n: number) => `用这 ${n} 个素材开始`,
    editOrder: '调整顺序',
    pickAnother: '从相册另选',
  },
  en: {
    eyebrow: 'Your personal video studio',
    title: 'Choose a template and cut your memories.',
    featured: 'Featured templates',
    collection: 'Template library',
    timingNote: 'Extend up to 60 seconds or the original duration if longer. Fixed templates let you replace each photo or clip.',
    noResults: 'No templates match these filters. Adjust or clear your filters.',
    filteredCount: (shown: number, total: number) => `Showing ${shown} of ${total} templates`,
    maxLength: 'Add media to extend · Up to 60 sec',
    original: 'Reference',
    aspectFilm: 'Widescreen film · 16:9',
    aspectPortrait: 'Vertical short · 9:16',
    templateCount: (n: number) => `${n} templates`,
    manageMedia: 'Organize Media',
    poolTitle: (n: number) => `${n} items ready in Media`,
    poolSub: 'Tap any template below to apply your order, or jump right into the editor.',
    usePoolNow: (n: number) => `Start with ${n} items`,
    editOrder: 'Reorder',
    pickAnother: 'Pick other files',
  },
  ja: {
    eyebrow: '自分だけの動画スタジオ',
    title: 'テンプレートを選んで、思い出を映像に。',
    featured: 'おすすめテンプレート',
    collection: 'テンプレート',
    timingNote: '最長60秒、元の動画が長い場合はその長さまで延長できます。枚数固定のテンプレートは各素材を差し替えられます。',
    noResults: '条件に合うテンプレートがありません。条件を変更するかクリアしてください。',
    filteredCount: (shown: number, total: number) => `${total} 個中 ${shown} 個を表示`,
    maxLength: '素材を追加して延長 · 最長60秒',
    original: '参考尺',
    aspectFilm: 'ワイド映画 · 16:9',
    aspectPortrait: '縦型ショート · 9:16',
    templateCount: (n: number) => `${n} 個のテンプレート`,
    manageMedia: '素材を整理',
    poolTitle: (n: number) => `素材ライブラリに ${n} 件準備済み`,
    poolSub: '下のテンプレートを選ぶとこの順番でそのまま編集できます。',
    usePoolNow: (n: number) => `${n} 件の素材で開始`,
    editOrder: '順番を調整',
    pickAnother: '別のファイルを選ぶ',
  },
} as const;

function clock(seconds: number) {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function durationLabel(tpl: Template) {
  return clock(referenceSeconds(tpl));
}

function minBadgeLabel(locale: Locale, min: number, fixed: boolean) {
  if (fixed) {
    if (locale === 'en') return `Fixed ${min}`;
    if (locale === 'ja') return `固定 ${min} 件`;
    if (locale === 'zh-Hans') return `固定 ${min} 个`;
    return `固定 ${min} 個`;
  }
  if (locale === 'en') return `Min ${min}`;
  if (locale === 'ja') return `最低 ${min} 件`;
  if (locale === 'zh-Hans') return `至少 ${min} 个`;
  return `至少 ${min} 個`;
}

function FeatureCard({
  tpl, index, t, locale, mode, poolCount, onOpen,
}: {
  tpl: Template;
  index: number;
  t: Dictionary;
  locale: Locale;
  mode: 'off' | 'still' | 'play';
  poolCount: number;
  onOpen: (event: MouseEvent<HTMLButtonElement>, index: number) => void;
}) {
  const copy = studioCopy[locale];
  const name = templateName(locale, t, tpl.id);
  const aspect = tpl.id === 'cinema' ? copy.aspectFilm : copy.aspectPortrait;
  const { min, max } = getTemplateLimit(tpl.id);
  const fixed = min === max;
  const poolReady = poolCount > 0 && poolCount >= min;
  return (
    <li className={css.feature} data-testid="template-card" data-id={tpl.id}>
      <button
        type="button"
        aria-label={`${name} ${durationLabel(tpl)}`}
        onClick={(event) => onOpen(event, index)}
        className={`focus-inset ${css.featureButton}`}
        data-preview-index={index}
      >
        <span className={css.preview}>
          <TemplateArt index={index} lazy={index > 1} />
          <TemplatePreview tpl={tpl} locale={locale} size="card" mode={mode} className={css.previewCanvas} />
          <span className={css.previewTop}>
            <span
              className={css.minBadge}
              data-testid="template-min-badge"
              data-min={min}
              data-ready={poolReady || undefined}
            >
              {poolReady && <i className={css.minDot} aria-hidden="true" />}
              {minBadgeLabel(locale, min, fixed)}
            </span>
            <span className={css.duration}>
              {copy.original} · {durationLabel(tpl)}
            </span>
          </span>
          <span className={css.playMark} aria-hidden="true">
            <Icon name="play" filled className="size-5" />
          </span>
        </span>
        <span className={css.featureInfo}>
          <span className={css.featureName}>
            {name}
            <span className={css.format}>{aspect}</span>
          </span>
          <span data-testid="template-media-range" className={css.featureText} title={mediaRangeHint(tpl.id, t)}>
            {mediaRangeHint(tpl.id, t)}
          </span>
          <span className={css.featureAction}>
            {copy.maxLength}
            <Icon name="chevronRight" className="size-4" />
          </span>
        </span>
      </button>
    </li>
  );
}

function TemplateCard({
  tpl, index, t, locale, mode, poolCount, onOpen,
}: {
  tpl: Template;
  index: number;
  t: Dictionary;
  locale: Locale;
  mode: 'off' | 'still' | 'play';
  poolCount: number;
  onOpen: (event: MouseEvent<HTMLButtonElement>, index: number) => void;
}) {
  const name = templateName(locale, t, tpl.id);
  const copy = studioCopy[locale];
  const { min, max } = getTemplateLimit(tpl.id);
  const fixed = min === max;
  const poolReady = poolCount > 0 && poolCount >= min;
  return (
    <li className={css.libraryCard} data-testid="template-card" data-id={tpl.id}>
      <button
        type="button"
        aria-label={`${name} ${durationLabel(tpl)}`}
        onClick={(event) => onOpen(event, index)}
        className={`focus-inset ${css.libraryButton}`}
        data-preview-index={index}
      >
        <span className={css.libraryVisual}>
          <TemplateArt index={index} lazy />
          <TemplatePreview tpl={tpl} locale={locale} size="card" mode={mode} className={css.libraryCanvas} />
          <span
            className={css.libraryMinBadge}
            data-testid="template-min-badge"
            data-min={min}
            data-ready={poolReady || undefined}
          >
            {poolReady && <i className={css.minDot} aria-hidden="true" />}
            {minBadgeLabel(locale, min, fixed)}
          </span>
          <span className={css.libraryTime}>
            <Icon name="play" className="size-3.5" />
            {copy.original} · {durationLabel(tpl)}
          </span>
        </span>
        <span className={css.libraryName}>
          {tpl.id === 'timeline' && '✦ '}
          {name}
        </span>
        <span data-testid="template-media-range" className={css.libraryMeta} title={mediaRangeHint(tpl.id, t)}>
          {mediaRangeHint(tpl.id, t)}
        </span>
      </button>
    </li>
  );
}

export default function HomeScreen({
  t,
  locale,
  ready,
  libraryPhotos,
  onPick,
  onUseLibrary,
  onOpenMedia,
  onSamples,
  onStoryOpenChange,
  notice,
}: {
  t: Dictionary;
  locale: Locale;
  ready: boolean;
  libraryPhotos: readonly Photo[];
  onPick: (templateId?: TemplateId) => void;
  onUseLibrary: (templateId?: TemplateId) => void;
  onOpenMedia: () => void;
  onSamples: (id: TemplateId) => void;
  onStoryOpenChange?: (open: boolean) => void;
  notice: string | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const restore = useRef<number | null>(null);
  const [near, setNear] = useState<ReadonlySet<number>>(() => new Set());
  const [inView, setInView] = useState<ReadonlySet<number>>(() => new Set());
  const [reduced, setReduced] = useState(true);
  const [story, setStory] = useState<{ start: number; origin: string } | null>(null);
  const [filters, setFilters] = useState<TemplateFiltersValue>(DEFAULT_TEMPLATE_FILTERS);
  const copy = studioCopy[locale];

  useEffect(() => {
    onStoryOpenChange?.(Boolean(story));
    return () => onStoryOpenChange?.(false);
  }, [story, onStoryOpenChange]);

  const featured = FEATURED_IDS.flatMap((id) => {
    const index = offered.findIndex((tpl) => tpl.id === id);
    return index < 0 ? [] : [{ tpl: offered[index]!, index }];
  });
  const featuredIndices = new Set(featured.map((item) => item.index));
  const library = offered.flatMap((tpl, index) => (featuredIndices.has(index) ? [] : [{ tpl, index }]));
  const filtering = hasTemplateFilters(filters);
  const all = offered.map((tpl, index) => ({ tpl, index }));
  const filtered = all.filter(({ tpl }) => {
    const stage = stageFor(tpl);
    const seconds = Math.max(0, Math.round(referenceSeconds(tpl)));
    return matchesTemplateFilters(filters, {
      orientation: stage.width > stage.height ? 'landscape' : 'portrait',
      durationSeconds: seconds,
      style: templateStyle(tpl.id),
      themeTags: templateThemeTags(tpl.id),
    });
  });

  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const cards = Array.from(host.querySelectorAll<HTMLElement>('[data-preview-index]'));
    const indexOf = (entry: Element) => Number((entry as HTMLElement).dataset.previewIndex);
    const observer = new IntersectionObserver(
      (entries) => {
        setNear((previous) => {
          const next = new Set(previous);
          for (const entry of entries) if (entry.isIntersecting) next.add(indexOf(entry.target));
          return next.size === previous.size ? previous : next;
        });
      },
      { rootMargin: '180px 0px' },
    );
    const viewport = new IntersectionObserver(
      (entries) => {
        setInView((previous) => {
          const next = new Set(previous);
          for (const entry of entries) {
            const index = indexOf(entry.target);
            if (entry.isIntersecting && entry.intersectionRatio >= 0.25) next.add(index);
            else next.delete(index);
          }
          return [...next].every((index) => previous.has(index)) && [...previous].every((index) => next.has(index))
            ? previous
            : next;
        });
      },
      { threshold: 0.25 },
    );
    cards.forEach((card) => {
      observer.observe(card);
      viewport.observe(card);
    });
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

  const modeFor = (index: number) => (!near.has(index) ? 'off' : !reduced && !story && inView.has(index) ? 'play' : 'still');

  return (
    <div ref={root}>
      <div inert={!!story}>
      <section className={css.intro}>
        <div className={css.introCopy}>
          <p className={css.eyebrow}>
            <span />
            {copy.eyebrow}
          </p>
          <h1>{copy.title}</h1>
          <p className={css.introMeta}>
            {t.noSignup}
            <i />
            <Icon name="lock" className="size-3.5" />
            {t.noUpload}
          </p>
        </div>

        {libraryPhotos.length === 0 && (
          <div className={css.heroActions}>
            <div className={css.heroButtons}>
              <button
                type="button"
                aria-label={t.pickFromAlbum}
                data-return="pick"
                disabled={!ready}
                onClick={() => onPick()}
                className={`kit-button kit-primary ${css.heroPrimary}`}
              >
                <Icon name="plus" className="size-4.5" />
                {t.startWithMedia}
              </button>
              <button type="button" onClick={onOpenMedia} className={css.heroSecondary}>
                <Icon name="squares" className="size-4" />
                {copy.manageMedia}
              </button>
            </div>
            <p className={css.heroHint}>{t.videoPickHint}</p>
          </div>
        )}
      </section>

      {libraryPhotos.length > 0 && (
        <section className={css.poolBanner} aria-label={copy.poolTitle(libraryPhotos.length)} data-testid="home-library-banner">
          <div className={css.poolInfo}>
            <div className={css.thumbStack} aria-hidden="true">
              {libraryPhotos.slice(0, 4).map((photo) => (
                // oxlint-disable-next-line nextjs/no-img-element -- local object URL thumbnail
                <img key={photo.id} src={photo.thumb} alt="" />
              ))}
            </div>
            <div className="min-w-0">
              <p className={css.poolTitle}>{copy.poolTitle(libraryPhotos.length)}</p>
              <p className={css.poolSub}>{copy.poolSub}</p>
            </div>
          </div>
          <div className={css.poolActions}>
            <button type="button" disabled={!ready} onClick={() => onUseLibrary()} className="kit-button kit-primary">
              <Icon name="play" filled className="size-3.5" />
              {copy.usePoolNow(libraryPhotos.length)}
            </button>
            <button type="button" onClick={onOpenMedia} className={css.heroSecondary}>
              {copy.editOrder}
            </button>
            <button
              type="button"
              aria-label={t.pickFromAlbum}
              data-return="pick"
              disabled={!ready}
              onClick={() => onPick()}
              className={css.heroSecondary}
            >
              {copy.pickAnother}
            </button>
          </div>
        </section>
      )}

      {notice && (
        <p role="alert" data-testid="history-notice" className={css.notice}>
          {notice}
        </p>
      )}

      {!filtering && (
        <section className={css.featuredSection} aria-labelledby="featured-heading">
          <div className={css.sectionHead}>
            <div>
              <span className={css.sectionEyebrow}>START WITH A STYLE</span>
              <h2 id="featured-heading">{copy.featured}</h2>
            </div>
            <span>{copy.maxLength}</span>
          </div>
          <ul className={css.featuredGrid}>
            {featured.map(({ tpl, index }) => (
              <FeatureCard
                key={tpl.id}
                tpl={tpl}
                index={index}
                t={t}
                locale={locale}
                mode={modeFor(index)}
                poolCount={libraryPhotos.length}
                onOpen={openStory}
              />
            ))}
          </ul>
        </section>
      )}

      <section className={css.librarySection} aria-labelledby="library-heading">
        <div className={css.sectionHead}>
          <div>
            <span className={css.sectionEyebrow}>READY TO REMIX</span>
            <h2 id="library-heading">{copy.collection}</h2>
          </div>
          <span aria-live={filtering ? 'polite' : undefined}>
            {filtering ? copy.filteredCount(filtered.length, offered.length) : copy.templateCount(offered.length)}
          </span>
        </div>
        <p className={css.timingNote}>{copy.timingNote}</p>
        <TemplateFilters value={filters} onChange={setFilters} locale={locale} />
        <ul className={css.libraryGrid}>
          {(filtering ? filtered : library).map(({ tpl, index }) => (
            <TemplateCard
              key={tpl.id}
              tpl={tpl}
              index={index}
              t={t}
              locale={locale}
              mode={modeFor(index)}
              poolCount={libraryPhotos.length}
              onOpen={openStory}
            />
          ))}
        </ul>
        {filtering && filtered.length === 0 && <p className={css.noResults}>{copy.noResults}</p>}
      </section>
      </div>

      {story && (
        <StoryViewer
          t={t}
          locale={locale}
          start={story.start}
          origin={story.origin}
          ready={ready}
          libraryCount={libraryPhotos.length}
          onUseLibrary={onUseLibrary}
          onPick={onPick}
          onSamples={onSamples}
          onClose={(at) => {
            restore.current = at;
            setStory(null);
          }}
        />
      )}
    </div>
  );
}
