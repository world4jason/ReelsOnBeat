import { type MouseEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFavoriteTemplates } from '../../features/favorites/use-favorite-templates';
import { type Dictionary, type Locale } from '../../i18n';
import { type Template, type TemplateId } from '../../templates/contract';
import { offered } from '../../templates/registry';
import type { Photo } from '../editor-state';
import { mediaRangeHint, referenceSeconds } from './media-hint';
import TemplateArt from '../TemplateArt';
import Icon from '../Icon';
import { templateName } from '../template-names';
import StoryViewer from './StoryViewer';
import TemplatePreview from './TemplatePreview';
import {
  activeAdvancedFilterCount,
  buildCuratedShelves,
  compactCardMediaRange,
  DEFAULT_DISCOVERY,
  discoveryCopy,
  filterAndSortTemplates,
  hasActiveDiscovery,
  type IndexedTemplate,
  indexTemplates,
  type MediaBudgetFilter,
  type MusicVibe,
  type QuickCategory,
  type ShelfId,
  type SortMode,
} from './template-discovery';
import css from './studio-home.module.css';

const studioCopy = {
  'zh-Hant': {
    eyebrow: '你的私人剪輯工作台',
    title: '選一個模板，剪出你的回憶。',
    timingNote: '可延長的模板最長 60 秒，原片更長時保留原片長度。固定格數的模板可逐格替換照片或短片。',
    manageMedia: '整理素材庫',
    poolTitle: (n: number) => `素材庫已備妥 ${n} 個素材`,
    poolSub: '點下方任一模板即可直接套用這批順序，或先依你的素材數篩選。',
    usePoolNow: (n: number) => `用這 ${n} 個素材開始`,
    editOrder: '調整順序',
    pickAnother: '從相簿另選',
  },
  'zh-Hans': {
    eyebrow: '你的私人剪辑工作台',
    title: '选一个模板，剪出你的回忆。',
    timingNote: '可延长的模板最长 60 秒，原片更长时保留原片长度。固定格数的模板可逐格替换照片或短片。',
    manageMedia: '整理素材库',
    poolTitle: (n: number) => `素材库已备妥 ${n} 个素材`,
    poolSub: '点下方任一模板即可直接套用这批顺序，或先按你的素材数筛选。',
    usePoolNow: (n: number) => `用这 ${n} 个素材开始`,
    editOrder: '调整顺序',
    pickAnother: '从相册另选',
  },
  en: {
    eyebrow: 'Your personal video studio',
    title: 'Choose a template and cut your memories.',
    timingNote: 'Extend up to 60 seconds or the original duration if longer. Fixed templates let you replace each photo or clip.',
    manageMedia: 'Organize Media',
    poolTitle: (n: number) => `${n} items ready in Media`,
    poolSub: 'Tap any template below to apply your order, or filter by what fits your media.',
    usePoolNow: (n: number) => `Start with ${n} items`,
    editOrder: 'Reorder',
    pickAnother: 'Pick other files',
  },
  ja: {
    eyebrow: '自分だけの動画スタジオ',
    title: 'テンプレートを選んで、思い出を映像に。',
    timingNote: '最長60秒、元の動画が長い場合はその長さまで延長できます。枚数固定のテンプレートは各素材を差し替えられます。',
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

function TemplateCard({
  item,
  t,
  locale,
  mode,
  poolCount,
  wide,
  listening,
  starred,
  onToggleStar,
  onHover,
  onAudioBlocked,
  onOpen,
}: {
  item: IndexedTemplate;
  t: Dictionary;
  locale: Locale;
  mode: 'off' | 'still' | 'play';
  poolCount: number;
  wide: boolean;
  listening: boolean;
  starred: boolean;
  onToggleStar: (id: TemplateId) => void;
  onHover: (id: TemplateId | null) => void;
  onAudioBlocked: () => void;
  onOpen: (event: MouseEvent<HTMLButtonElement>, index: number) => void;
}) {
  const { tpl, index, min, fixed, vibe, landscape } = item;
  const name = templateName(locale, t, tpl.id);
  const dCopy = discoveryCopy[locale];
  const poolReady = poolCount > 0 && poolCount >= min;
  const fullRange = mediaRangeHint(tpl.id, t);
  const compactRange = compactCardMediaRange(fullRange);

  return (
    <li className={wide ? `${css.cardItem} ${css.cardItemWide}` : css.cardItem}>
      <div
        className={css.cardMain}
        data-testid="template-card"
        data-id={tpl.id}
        data-vibe={vibe}
        data-starred={starred || undefined}
      >
        <button
          type="button"
          aria-label={`${name} ${durationLabel(tpl)}`}
          onClick={(event) => onOpen(event, index)}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') onHover(tpl.id);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') onHover(null);
          }}
          className={`focus-inset ${css.cardButton}`}
          data-preview-index={index}
          data-listening={listening || undefined}
        >
          <span className={wide ? `${css.cardVisual} ${css.cardVisualWide}` : css.cardVisual} data-landscape={landscape || undefined}>
            <TemplateArt index={index} lazy={index > 3} />
            <TemplatePreview
              tpl={tpl}
              locale={locale}
              size="card"
              mode={mode}
              allowCardAudio={listening}
              soundEnabled={listening}
              onAudioBlocked={onAudioBlocked}
              className={landscape && !wide ? css.cardCanvasContain : css.cardCanvas}
            />
            <span
              className={css.minBadge}
              data-testid="template-min-badge"
              data-min={min}
              data-ready={poolReady || undefined}
            >
              {poolReady && <i className={css.minDot} aria-hidden="true" />}
              {minBadgeLabel(locale, min, fixed)}
            </span>
            {listening && (
              <span className={css.listeningBadge} aria-hidden="true">
                <span className={css.eqBars}>
                  <i />
                  <i />
                  <i />
                </span>
                {dCopy.listeningNow}
              </span>
            )}
            <span className={css.vibeBadge} data-vibe={vibe}>
              <Icon name="music" className="size-3" />
              {dCopy.vibes[vibe]}
            </span>
            <span className={css.timeBadge}>
              <Icon name="play" filled className="size-2.5" />
              {durationLabel(tpl)}
            </span>
          </span>
          <span className={css.cardBody}>
            <span className={css.cardTitleRow}>
              <span className={css.cardName}>
                {tpl.id === 'timeline' && '✦ '}
                {name}
              </span>
              {landscape && !wide && <span className={css.ratioTag}>16:9</span>}
            </span>
            <span data-testid="template-media-range" className={css.cardMeta} title={fullRange}>
              {compactRange}
            </span>
          </span>
        </button>
      </div>
      <button
        type="button"
        aria-pressed={starred}
        aria-label={starred ? dCopy.starRemove(name) : dCopy.starAdd(name)}
        title={starred ? dCopy.starRemove(name) : dCopy.starAdd(name)}
        data-testid="template-star"
        data-star-id={tpl.id}
        onClick={() => onToggleStar(tpl.id)}
        className={`focus-inset ${css.starButton}`}
      >
        <Icon name="star" filled={starred} className="size-4" />
      </button>
    </li>
  );
}

function ShelfRow({
  shelfId,
  items,
  t,
  locale,
  poolCount,
  modeFor,
  hoveredId,
  hoverAudio,
  isFavorite,
  onToggleStar,
  onHover,
  onAudioBlocked,
  onOpen,
  onSeeAll,
}: {
  shelfId: ShelfId;
  items: readonly IndexedTemplate[];
  t: Dictionary;
  locale: Locale;
  poolCount: number;
  modeFor: (index: number, id: TemplateId) => 'off' | 'still' | 'play';
  hoveredId: TemplateId | null;
  hoverAudio: boolean;
  isFavorite: (id: TemplateId) => boolean;
  onToggleStar: (id: TemplateId) => void;
  onHover: (id: TemplateId | null) => void;
  onAudioBlocked: () => void;
  onOpen: (event: MouseEvent<HTMLButtonElement>, index: number) => void;
  onSeeAll: (shelfId: ShelfId) => void;
}) {
  const railRef = useRef<HTMLUListElement>(null);
  const dCopy = discoveryCopy[locale];
  const meta = dCopy.shelves[shelfId];
  const wide = shelfId === 'widescreen';

  function nudge(direction: -1 | 1) {
    const rail = railRef.current;
    if (!rail) return;
    rail.scrollBy({ left: direction * Math.max(280, rail.clientWidth * 0.78), behavior: 'smooth' });
  }

  return (
    <section className={css.shelf} aria-labelledby={`shelf-heading-${shelfId}`} data-testid="template-shelf" data-shelf={shelfId}>
      <div className={css.shelfHead}>
        <div className="min-w-0">
          <span className={css.sectionEyebrow}>{meta.eyebrow}</span>
          <h2 id={`shelf-heading-${shelfId}`} className={css.shelfTitle}>
            {meta.title}
          </h2>
          <p className={css.shelfDesc}>{meta.desc}</p>
        </div>
        <div className={css.shelfControls}>
          <div className={css.shelfArrows}>
            <button type="button" aria-label={`${meta.title} · ${dCopy.scrollLeft}`} onClick={() => nudge(-1)} className={`focus-inset ${css.shelfArrow}`}>
              <Icon name="chevronLeft" className="size-4" />
            </button>
            <button type="button" aria-label={`${meta.title} · ${dCopy.scrollRight}`} onClick={() => nudge(1)} className={`focus-inset ${css.shelfArrow}`}>
              <Icon name="chevronRight" className="size-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => onSeeAll(shelfId)}
            className={`focus-inset ${css.seeAllButton}`}
            data-testid={`shelf-see-all-${shelfId}`}
          >
            {dCopy.seeAll(items.length)}
            <Icon name="chevronRight" className="size-3.5" />
          </button>
        </div>
      </div>

      <ul ref={railRef} className={wide ? `${css.shelfRail} ${css.shelfRailWide}` : css.shelfRail}>
        {items.map((item) => (
          <TemplateCard
            key={item.tpl.id}
            item={item}
            t={t}
            locale={locale}
            mode={modeFor(item.index, item.tpl.id)}
            poolCount={poolCount}
            wide={wide}
            listening={hoverAudio && hoveredId === item.tpl.id}
            starred={isFavorite(item.tpl.id)}
            onToggleStar={onToggleStar}
            onHover={onHover}
            onAudioBlocked={onAudioBlocked}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </section>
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
  const [discovery, setDiscovery] = useState(DEFAULT_DISCOVERY);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [hoverAudio, setHoverAudio] = useState(false);
  const [hoverAudioHint, setHoverAudioHint] = useState(false);
  const [hoveredId, setHoveredId] = useState<TemplateId | null>(null);
  const { favorites, count: favoriteCount, isFavorite, toggleFavorite } = useFavoriteTemplates();
  const copy = studioCopy[locale];
  const dCopy = discoveryCopy[locale];
  const poolCount = libraryPhotos.length;

  useEffect(() => {
    onStoryOpenChange?.(Boolean(story));
    if (story) setHoveredId(null);
    return () => onStoryOpenChange?.(false);
  }, [story, onStoryOpenChange]);

  const indexed = useMemo(() => indexTemplates(offered), []);
  const shelves = useMemo(() => buildCuratedShelves(indexed), [indexed]);
  const filtering = hasActiveDiscovery(discovery);
  const advancedCount = activeAdvancedFilterCount(discovery);
  const filtered = useMemo(
    () => (filtering ? filterAndSortTemplates(indexed, discovery, poolCount, favorites) : indexed),
    [filtering, indexed, discovery, poolCount, favorites],
  );
  const fitsLibraryCount = useMemo(
    () => (poolCount > 0 ? indexed.filter((item) => item.min <= poolCount).length : 0),
    [indexed, poolCount],
  );

  // If the user empties their media library while on the library-fit filter, step back to Curated.
  useEffect(() => {
    if (poolCount === 0 && (discovery.category === 'fits-library' || discovery.budget === 'fit-library')) {
      setDiscovery((current) => ({
        ...current,
        category: current.category === 'fits-library' ? 'all' : current.category,
        budget: current.budget === 'fit-library' ? 'all' : current.budget,
      }));
    }
  }, [poolCount, discovery.category, discovery.budget]);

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
      { rootMargin: '180px 260px' },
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
  }, [filtering, discovery.category, discovery.onlyStarred, discovery.vibe, discovery.budget, discovery.orientation, discovery.duration, discovery.sort, favorites.length]);

  useLayoutEffect(() => {
    if (story || restore.current === null) return;
    root.current?.querySelector<HTMLElement>(`[data-preview-index="${restore.current}"]`)?.focus({ preventScroll: true });
    restore.current = null;
  }, [story]);

  function openStory(event: MouseEvent<HTMLButtonElement>, index: number) {
    const bounds = event.currentTarget.getBoundingClientRect();
    setHoveredId(null);
    setStory({ start: index, origin: `${bounds.left + bounds.width / 2}px ${bounds.top + bounds.height / 2}px` });
  }

  function openSwipeListen(event: MouseEvent<HTMLButtonElement>) {
    const startItem = filtering ? filtered[0] : shelves[0]?.items[0] ?? indexed[0];
    if (!startItem) return;
    openStory(event, startItem.index);
  }

  function selectCategory(category: QuickCategory) {
    setDiscovery((current) => ({ ...current, category }));
  }

  function openShelfGrid(shelfId: ShelfId) {
    setDiscovery((current) => ({ ...current, category: shelfId }));
  }

  const modeFor = (index: number, id: TemplateId): 'off' | 'still' | 'play' => {
    if (story) return near.has(index) ? 'still' : 'off';
    if (hoveredId === id) return 'play';
    if (!near.has(index)) return 'off';
    return !reduced && inView.has(index) ? 'play' : 'still';
  };

  const quickPills: { id: QuickCategory; label: string; count?: number; accent?: boolean; star?: boolean }[] = [
    { id: 'all', label: dCopy.categories.all },
    { id: 'starred', label: dCopy.categories.starred, count: favoriteCount > 0 ? favoriteCount : undefined, star: true },
    ...(poolCount > 0
      ? [{ id: 'fits-library' as const, label: dCopy.categories.fitsLibrary(poolCount), count: fitsLibraryCount, accent: true }]
      : []),
    { id: 'starter', label: dCopy.categories.starter },
    { id: 'travel', label: dCopy.categories.travel },
    { id: 'cinema', label: dCopy.categories.cinema },
    { id: 'fast-beat', label: dCopy.categories.fastBeat },
    { id: 'collage-vlog', label: dCopy.categories.collageVlog },
    { id: 'widescreen', label: dCopy.categories.widescreen },
  ];

  const isWideGrid = discovery.category === 'widescreen' || discovery.orientation === 'landscape';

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

          {poolCount === 0 && (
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
                <button
                  type="button"
                  onClick={openSwipeListen}
                  className={css.heroListen}
                  data-testid="swipe-listen-btn"
                >
                  <Icon name="music" className="size-4" />
                  {dCopy.swipeListen}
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

        {poolCount > 0 && (
          <section className={css.poolBanner} aria-label={copy.poolTitle(poolCount)} data-testid="home-library-banner">
            <div className={css.poolInfo}>
              <div className={css.thumbStack} aria-hidden="true">
                {libraryPhotos.slice(0, 4).map((photo) => (
                  // oxlint-disable-next-line nextjs/no-img-element -- local object URL thumbnail
                  <img key={photo.id} src={photo.thumb} alt="" />
                ))}
              </div>
              <div className="min-w-0">
                <p className={css.poolTitle}>{copy.poolTitle(poolCount)}</p>
                <p className={css.poolSub}>{copy.poolSub}</p>
              </div>
            </div>
            <div className={css.poolActions}>
              <button type="button" disabled={!ready} onClick={() => onUseLibrary()} className="kit-button kit-primary">
                <Icon name="play" filled className="size-3.5" />
                {copy.usePoolNow(poolCount)}
              </button>
              <button type="button" onClick={openSwipeListen} className={css.heroListen} data-testid="swipe-listen-btn">
                <Icon name="music" className="size-4" />
                {dCopy.swipeListen}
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

        <div className={css.discoveryBar} data-testid="discovery-bar">
          <div className={css.pillRail}>
            {quickPills.map((pill) => {
              const pressed = discovery.category === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={pressed}
                  data-accent={pill.accent || undefined}
                  data-star={pill.star ? (favoriteCount > 0 ? 'has' : 'empty') : undefined}
                  data-testid={`category-pill-${pill.id}`}
                  onClick={() => selectCategory(pill.id)}
                  className={`focus-inset ${css.categoryPill}`}
                >
                  {pill.star && <Icon name="star" filled={pressed || favoriteCount > 0} className="size-3.5" />}
                  <span>{pill.label}</span>
                  {pill.count !== undefined && <span className={css.pillCount}>{pill.count}</span>}
                </button>
              );
            })}
          </div>

          <div className={css.barTools}>
            <button
              type="button"
              aria-pressed={hoverAudio}
              data-testid="hover-audio-toggle"
              onClick={() => {
                setHoverAudioHint(false);
                setHoverAudio((value) => !value);
              }}
              className={`focus-inset ${css.toolButton} ${css.hoverAudioButton}`}
            >
              <Icon name={hoverAudio ? 'sound' : 'muted'} className="size-4" />
              <span>{hoverAudio ? dCopy.hoverAudioOn : dCopy.hoverAudioOff}</span>
            </button>

            <button
              type="button"
              aria-expanded={filtersOpen}
              data-active={advancedCount > 0 || undefined}
              data-testid="discovery-filter-toggle"
              onClick={() => setFiltersOpen((value) => !value)}
              className={`focus-inset ${css.toolButton}`}
            >
              <Icon name="tune" className="size-4" />
              <span>{dCopy.filterButton}</span>
              {advancedCount > 0 && <span className={css.filterBadge}>{advancedCount}</span>}
            </button>
          </div>
        </div>

        {hoverAudioHint && (
          <output className={css.audioNotice}>
            {dCopy.hoverAudioBlocked}
          </output>
        )}

        {filtersOpen && (
          <section className={css.filterDrawer} aria-label={dCopy.filterButton} data-testid="discovery-filter-panel">
            <div className={css.filterRow}>
              <span className={css.filterLabel}>{dCopy.filterLabels.starred}</span>
              <div className={css.chipGroup}>
                <button
                  type="button"
                  aria-pressed={discovery.onlyStarred}
                  data-testid="filter-starred-only"
                  onClick={() => setDiscovery((current) => ({ ...current, onlyStarred: !current.onlyStarred }))}
                  className={`focus-inset ${css.filterChip}`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="star" filled={discovery.onlyStarred} className="size-3.5" />
                    {dCopy.onlyStarred}
                    {favoriteCount > 0 && ` (${favoriteCount})`}
                  </span>
                </button>
              </div>
            </div>

            <div className={css.filterRow}>
              <span className={css.filterLabel}>{dCopy.filterLabels.vibe}</span>
              <div className={css.chipGroup}>
                {(['all', 'chill', 'upbeat', 'high-energy', 'cinematic'] as const).map((vibe) => (
                  <button
                    key={vibe}
                    type="button"
                    aria-pressed={discovery.vibe === vibe}
                    data-testid={`vibe-chip-${vibe}`}
                    onClick={() => setDiscovery((current) => ({ ...current, vibe: vibe as 'all' | MusicVibe }))}
                    className={`focus-inset ${css.filterChip}`}
                  >
                    {dCopy.vibes[vibe]}
                  </button>
                ))}
              </div>
            </div>

            <div className={css.filterRow}>
              <span className={css.filterLabel}>{dCopy.filterLabels.budget}</span>
              <div className={css.chipGroup}>
                {(
                  [
                    { id: 'all', label: dCopy.budgets.all },
                    ...(poolCount > 0 ? [{ id: 'fit-library', label: dCopy.budgets.fitLibrary(poolCount) }] : []),
                    { id: 'lte12', label: dCopy.budgets.lte12 },
                    { id: 'lte30', label: dCopy.budgets.lte30 },
                    { id: 'gt30', label: dCopy.budgets.gt30 },
                  ] as { id: MediaBudgetFilter; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={discovery.budget === item.id}
                    onClick={() => setDiscovery((current) => ({ ...current, budget: item.id }))}
                    className={`focus-inset ${css.filterChip}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={css.filterSelectGrid}>
              <label className={css.selectControl}>
                <span>{dCopy.filterLabels.orientation}</span>
                <select
                  aria-label={dCopy.filterLabels.orientation}
                  value={discovery.orientation}
                  onChange={(event) =>
                    setDiscovery((current) => ({
                      ...current,
                      orientation: event.currentTarget.value as 'all' | 'portrait' | 'landscape',
                    }))
                  }
                >
                  <option value="all">{dCopy.orientations.all}</option>
                  <option value="portrait">{dCopy.orientations.portrait}</option>
                  <option value="landscape">{dCopy.orientations.landscape}</option>
                </select>
              </label>

              <label className={css.selectControl}>
                <span>{dCopy.filterLabels.duration}</span>
                <select
                  aria-label={dCopy.filterLabels.duration}
                  value={discovery.duration}
                  onChange={(event) =>
                    setDiscovery((current) => ({
                      ...current,
                      duration: event.currentTarget.value as 'all' | 'short' | 'medium' | 'long',
                    }))
                  }
                >
                  <option value="all">{dCopy.durations.all}</option>
                  <option value="short">{dCopy.durations.short}</option>
                  <option value="medium">{dCopy.durations.medium}</option>
                  <option value="long">{dCopy.durations.long}</option>
                </select>
              </label>

              <label className={css.selectControl}>
                <span>{dCopy.filterLabels.sort}</span>
                <select
                  aria-label={dCopy.filterLabels.sort}
                  value={discovery.sort}
                  onChange={(event) =>
                    setDiscovery((current) => ({ ...current, sort: event.currentTarget.value as SortMode }))
                  }
                >
                  <option value="curated">{dCopy.sorts.curated}</option>
                  <option value="min-asc">{dCopy.sorts['min-asc']}</option>
                  <option value="duration-asc">{dCopy.sorts['duration-asc']}</option>
                </select>
              </label>

              <button
                type="button"
                disabled={!filtering}
                onClick={() => setDiscovery(DEFAULT_DISCOVERY)}
                className={`focus-inset ${css.resetButton}`}
              >
                {dCopy.clearFilters}
              </button>
            </div>
          </section>
        )}

        {!filtering ? (
          <div className={css.shelvesWrap}>
            {shelves.map((shelf) => (
              <ShelfRow
                key={shelf.id}
                shelfId={shelf.id}
                items={shelf.items}
                t={t}
                locale={locale}
                poolCount={poolCount}
                modeFor={modeFor}
                hoveredId={hoveredId}
                hoverAudio={hoverAudio}
                isFavorite={isFavorite}
                onToggleStar={toggleFavorite}
                onHover={setHoveredId}
                onAudioBlocked={() => setHoverAudioHint(true)}
                onOpen={openStory}
                onSeeAll={openShelfGrid}
              />
            ))}
            <p className={css.timingNote}>{copy.timingNote}</p>
          </div>
        ) : (
          <section className={css.filteredSection} aria-live="polite" data-testid="filtered-results">
            <div className={css.filteredHead}>
              <div className={css.filteredTitleGroup}>
                <strong>{dCopy.resultSummary(filtered.length, indexed.length)}</strong>
                <button
                  type="button"
                  onClick={() => setDiscovery(DEFAULT_DISCOVERY)}
                  className={`focus-inset ${css.backShelvesButton}`}
                >
                  <Icon name="chevronLeft" className="size-3.5" />
                  {dCopy.backToShelves}
                </button>
              </div>
              <p className={css.filteredNote}>{copy.timingNote}</p>
            </div>

            {filtered.length > 0 ? (
              <ul className={isWideGrid ? `${css.resultsGrid} ${css.resultsGridWide}` : css.resultsGrid}>
                {filtered.map((item) => (
                  <TemplateCard
                    key={item.tpl.id}
                    item={item}
                    t={t}
                    locale={locale}
                    mode={modeFor(item.index, item.tpl.id)}
                    poolCount={poolCount}
                    wide={isWideGrid}
                    listening={hoverAudio && hoveredId === item.tpl.id}
                    starred={isFavorite(item.tpl.id)}
                    onToggleStar={toggleFavorite}
                    onHover={setHoveredId}
                    onAudioBlocked={() => setHoverAudioHint(true)}
                    onOpen={openStory}
                  />
                ))}
              </ul>
            ) : (
              <div className={css.emptyState}>
                <strong>{discovery.category === 'starred' && favoriteCount === 0 ? dCopy.emptyStarredTitle : dCopy.noMatchTitle}</strong>
                <p>{discovery.category === 'starred' && favoriteCount === 0 ? dCopy.emptyStarredBody : dCopy.noMatchBody}</p>
                <button type="button" onClick={() => setDiscovery(DEFAULT_DISCOVERY)} className="kit-button kit-secondary">
                  {discovery.category === 'starred' && favoriteCount === 0 ? dCopy.backToShelves : dCopy.clearFilters}
                </button>
              </div>
            )}
          </section>
        )}
      </div>

      {story && (
        <StoryViewer
          t={t}
          locale={locale}
          start={story.start}
          origin={story.origin}
          ready={ready}
          libraryCount={poolCount}
          isFavorite={isFavorite}
          onToggleFavorite={toggleFavorite}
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
