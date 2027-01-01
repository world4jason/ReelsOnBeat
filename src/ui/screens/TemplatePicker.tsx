import { mediaRangeHint, referenceSeconds } from './media-hint';
import { TemplateFilters, DEFAULT_TEMPLATE_FILTERS, matchesTemplateFilters, templateStyle, templateThemeTags } from './TemplateFilters';
import { templateCopy } from '../template-copy';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { FEWEST_ITEMS } from '../../core/timeline';
import type { Dictionary, Locale } from '../../i18n';
import { representativeFrame } from '../../templates/adjustments';
import type { Adjustments } from '../../templates/adjustments';
import { type Scene, stageFor, type TemplateId } from '../../templates/contract';
import { offered } from '../../templates/registry';
import { getTemplateLimit } from '../template-limits';
import { loadCanvasFonts } from '../../templates/shared/draw';
import type { Photo } from '../editor-state';
import { templateName } from '../template-names';
import { useFavoriteTemplates } from '../../features/favorites/use-favorite-templates';
import Icon from '../Icon';
import css from './template-picker.module.css';

// Use the first montage beat for cuts whose default still is a dark title card.
const montageFrames: Partial<Record<TemplateId, number>> = {
  'season-end': 178, 'recap-2025': 15, 'moments-cinema': 25, 'retro-play': 246,
};

function rangeStatus(locale: Locale, count: number, minimum: number, maximum: number, compact = false) {
  if (count < minimum) {
    const missing = minimum - count;
    if (compact) return locale === 'en' ? `Need ${missing} items` : locale === 'ja' ? `あと${missing}点` : locale === 'zh-Hans' ? `还差 ${missing} 个` : `還差 ${missing} 個`;
    if (locale === 'en') return `${count} items selected, ${missing} more needed`;
    if (locale === 'ja') return `現在${count}個、あと${missing}個必要`;
    if (locale === 'zh-Hans') return `已选 ${count} 个素材，还差 ${missing} 个`;
    return `已選 ${count} 個素材，還差 ${missing} 個`;
  }
  if (count > maximum) {
    const excess = count - maximum;
    if (compact) return locale === 'en' ? `${excess} items over` : locale === 'ja' ? `${excess}点超過` : locale === 'zh-Hans' ? `超出 ${excess} 个` : `超出 ${excess} 個`;
    if (locale === 'en') return `${count} items selected, ${excess} over the limit`;
    if (locale === 'ja') return `現在${count}個、上限を${excess}個超過`;
    if (locale === 'zh-Hans') return `已选 ${count} 个素材，超出 ${excess} 个`;
    return `已選 ${count} 個素材，超出 ${excess} 個`;
  }
  return locale === 'en' ? 'Fits' : locale === 'ja' ? '使用可能' : locale === 'zh-Hans' ? '可直接用' : '可直接用';
}

function pickerCopy(locale: Locale) {
  if (locale === 'en') return { compatible: 'Fits my media', all: 'All', favorites: 'Favorites', search: 'Search templates', clearSearch: 'Clear search', closeSearch: 'Close template search', filters: 'Filters', noFavorites: 'No favorites yet' };
  if (locale === 'ja') return { compatible: '対応のみ', all: 'すべて', favorites: 'お気に入り', search: 'テンプレートを検索', clearSearch: '検索をクリア', closeSearch: '検索を閉じる', filters: '絞り込み', noFavorites: 'お気に入りはまだありません' };
  if (locale === 'zh-Hans') return { compatible: '只看适用模板', all: '全部', favorites: '收藏', search: '搜索模板', clearSearch: '清除搜索', closeSearch: '关闭模板搜索', filters: '筛选', noFavorites: '还没有收藏的模板' };
  return { compatible: '只看適用模板', all: '全部', favorites: '收藏', search: '搜尋模板', clearSearch: '清除搜尋', closeSearch: '關閉模板搜尋', filters: '篩選', noFavorites: '還沒有收藏的模板' };
}

// One still per template. Only the small local thumbnails needed for the
// chosen frames are decoded. Discard their references after painting.
function paintFallback(canvas: HTMLCanvasElement, name: string) {
  const context = canvas.getContext('2d');
  canvas.dataset.thumbnailFallback = 'true';
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, '#444b55');
  gradient.addColorStop(1, '#272c34');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#f4f5f7';
  context.font = '600 12px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(name, canvas.width / 2, canvas.height / 2, canvas.width - 12);
}

export default function TemplatePicker({ locale, t, scene, photos, disabled, onSelect, adjustments, children }: {
  locale: Locale; t: Dictionary; scene: Scene; photos: readonly Photo[]; disabled: boolean; onSelect: (id: TemplateId) => void;
  adjustments?: Adjustments; children?: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const selected = scene.templateId;
  const copy = pickerCopy(locale);
  const hasClips = photos.some(photo => photo.videoSeconds);
  const limits = useCallback((id: TemplateId) => {
    const adjustment = adjustments?.[id] ?? (id === selected ? scene.adjustment : undefined);
    const { min: minimum, max: maximum } = getTemplateLimit(id, adjustment);
    return { minimum, maximum };
  }, [adjustments, selected, scene.adjustment]);
  const isCompatible = useCallback((id: TemplateId) => {
    const { minimum, maximum } = limits(id);
    return hasClips ? photos.length >= minimum : photos.length >= minimum && photos.length <= maximum;
  }, [hasClips, photos.length, limits]);
  const [filters, setFilters] = useState(DEFAULT_TEMPLATE_FILTERS);
  const [mobile, setMobile] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const { favorites, isFavorite } = useFavoriteTemplates();
  useEffect(() => {
    const query = window.matchMedia('(max-width: 950px)');
    const resetMobileFilters = () => {
      setMobile(query.matches);
      if (!query.matches) return;
      setFilters(DEFAULT_TEMPLATE_FILTERS);
      setFiltersOpen(false);
    };
    resetMobileFilters();
    query.addEventListener('change', resetMobileFilters);
    return () => query.removeEventListener('change', resetMobileFilters);
  }, []);
  const compatibleCount = useMemo(() => offered.filter(tpl => isCompatible(tpl.id)).length, [isCompatible]);
  const choices = useMemo(() => {
    const source = favoritesOnly
      ? [...offered].sort((a, b) => favorites.indexOf(a.id) - favorites.indexOf(b.id))
      : offered;
    const query = search.trim().toLocaleLowerCase(locale);
    return source.filter(tpl => {
      if (favoritesOnly && !favorites.includes(tpl.id)) return false;
      if (query && !templateName(locale, t, tpl.id).toLocaleLowerCase(locale).includes(query) && !tpl.id.toLocaleLowerCase(locale).includes(query)) return false;
      if (filters.compatibleOnly && !isCompatible(tpl.id)) return false;
      const stage = stageFor(tpl);
      return matchesTemplateFilters(filters, {
        orientation: stage.width > stage.height ? 'landscape' : 'portrait',
        durationSeconds: Math.round(referenceSeconds(tpl)),
        style: templateStyle(tpl.id),
        themeTags: templateThemeTags(tpl.id),
      });
    });
  }, [favoritesOnly, favorites, search, locale, t, filters, isCompatible]);
  const [edges, setEdges] = useState({ left: false, right: false });

  const syncEdges = useCallback(() => {
    const element = row.current;
    if (!element) return;
    const next = {
      left: element.scrollLeft > 2,
      right: element.scrollLeft + element.clientWidth < element.scrollWidth - 2,
    };
    setEdges(current => current.left === next.left && current.right === next.right ? current : next);
  }, []);

  const scrollRow = useCallback((direction: number) => {
    const element = row.current;
    element?.scrollBy({ left: direction * Math.max(160, element.clientWidth * 0.72) });
  }, []);

  useEffect(() => {
    const element = row.current;
    if (!element) return;
    const revealSelection = () => {
      const button = element.querySelector<HTMLButtonElement>('[data-template-id][aria-pressed=true]');
      if (!element.clientWidth) return;
      if (!button) {
        element.scrollLeft = 0;
        syncEdges();
        return;
      }
      const viewport = element.getBoundingClientRect();
      const item = button.getBoundingClientRect();
      if (window.matchMedia('(min-width: 951px)').matches) {
        if (item.top < viewport.top || item.bottom > viewport.bottom) {
          const offset = item.top - viewport.top + (item.height - viewport.height) / 2;
          element.scrollTo({ top: element.scrollTop + offset, behavior: 'instant' });
        }
      } else if (item.left < viewport.left || item.right > viewport.right) {
        const offset = item.left - viewport.left + (item.width - viewport.width) / 2;
        element.scrollTo({ left: element.scrollLeft + offset, behavior: 'instant' });
      }
      syncEdges();
    };
    // The mobile settings tab initially has no layout. Reveal its active
    // template when the row becomes visible as well as on selection.
    const observer = new ResizeObserver(revealSelection);
    observer.observe(element);
    element.addEventListener('scroll', syncEdges, { passive: true });
    revealSelection();
    return () => {
      element.removeEventListener('scroll', syncEdges);
      observer.disconnect();
    };
  }, [selected, choices, syncEdges]);

  // Keep only nearby cards decoded. The horizontal margin gives a short
  // prefetch window so a quick swipe does not reveal blank thumbnails.
  const latestScene = useEffectEvent(() => scene);
  useEffect(() => {
    const element = row.current;
    if (!element) return;
    let cancelled = false;
    const cards = [...element.querySelectorAll<HTMLButtonElement>(':scope > button')]
      .map((button, index) => ({ button, canvas: button.querySelector('canvas'), tpl: choices[index] }))
      .filter((card): card is { button: HTMLButtonElement; canvas: HTMLCanvasElement; tpl: typeof choices[number] } => !!card.canvas && !!card.tpl);
    const nearby = new Set<HTMLCanvasElement>();
    const generations = new Map<HTMLCanvasElement, number>();
    const imagePromises = new Map<string, Promise<HTMLImageElement>>();
    const fontReady = document.fonts ? loadCanvasFonts() : Promise.resolve([]);

    const clear = (canvas: HTMLCanvasElement) => {
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    };

    const imageFor = (id: string) => {
      let pending = imagePromises.get(id);
      if (pending) return pending;
      const photo = photos.find(item => item.id === id);
      if (!photo) return Promise.reject(new Error(`Missing template thumbnail asset: ${id}`));
      const image = new Image();
      image.src = photo.thumb;
      pending = image.decode().then(() => image);
      imagePromises.set(id, pending);
      return pending;
    };

    const paint = (card: typeof cards[number]) => {
      const { canvas, tpl } = card;
      const generation = (generations.get(canvas) ?? 0) + 1;
      generations.set(canvas, generation);
      if (photos.length < FEWEST_ITEMS) {
        paintFallback(canvas, templateName(locale, t, tpl.id));
        return;
      }
      void (async () => {
        await fontReady;
        const current = latestScene();
        const frame = montageFrames[tpl.id] ?? representativeFrame(tpl.id);
        const stillScene = tpl.id === current.templateId ? current :
          { ...current, templateId: tpl.id, credits: undefined, ...templateCopy(tpl.id, locale) };
        const assetIds = [...new Set(tpl.assetsAt(frame, stillScene).map(asset => asset.id))];
        const images = new Map<string, HTMLImageElement>();
        try {
          for (const id of assetIds) images.set(id, await imageFor(id));
          if (cancelled || !nearby.has(canvas) || generations.get(canvas) !== generation) return;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          delete canvas.dataset.thumbnailFallback;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.save();
          try {
            const stage = stageFor(tpl);
            const scale = Math.max(canvas.width / stage.width, canvas.height / stage.height);
            ctx.translate((canvas.width - stage.width * scale) / 2, (canvas.height - stage.height * scale) / 2);
            ctx.scale(scale, scale);
            tpl.draw(ctx, frame, stillScene, id => images.get(id)!, scale);
          } finally {
            ctx.restore();
          }
        } finally {
          for (const id of assetIds) imagePromises.delete(id);
        }
      })().catch(() => {
        if (!cancelled && nearby.has(canvas) && generations.get(canvas) === generation) {
          paintFallback(canvas, templateName(locale, t, tpl.id));
        }
      });
    };

    const syncNearby = () => {
      const bounds = element.getBoundingClientRect();
      const margin = 192;
      for (const card of cards) {
        const rect = card.button.getBoundingClientRect();
        const isNear = bounds.width > 0 && bounds.height > 0 && rect.width > 0 &&
          rect.right >= bounds.left - margin && rect.left <= bounds.right + margin &&
          rect.bottom >= bounds.top && rect.top <= bounds.bottom;
        if (isNear && !nearby.has(card.canvas)) {
          nearby.add(card.canvas);
          paint(card);
        } else if (!isNear && nearby.delete(card.canvas)) {
          generations.set(card.canvas, (generations.get(card.canvas) ?? 0) + 1);
          clear(card.canvas);
        }
      }
    };

    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const card = cards.find(item => item.button === entry.target);
        if (!card) continue;
        if (entry.isIntersecting) {
          if (!nearby.has(card.canvas)) {
            nearby.add(card.canvas);
            paint(card);
          }
        } else if (nearby.delete(card.canvas)) {
          generations.set(card.canvas, (generations.get(card.canvas) ?? 0) + 1);
          clear(card.canvas);
        }
      }
    }, { root: element, rootMargin: '0px 192px', threshold: 0 });
    for (const card of cards) observer.observe(card.button);

    const resizeObserver = new ResizeObserver(syncNearby);
    resizeObserver.observe(element);
    syncNearby();
    return () => {
      cancelled = true;
      observer.disconnect();
      resizeObserver.disconnect();
      nearby.clear();
      imagePromises.clear();
    };
  }, [photos, choices, locale, t, scene.templateId, scene.title, scene.subtitle, scene.pairGroups, scene.credits]);
  const desktopInput = useRef<HTMLInputElement>(null);
  const mobileInput = useRef<HTMLInputElement>(null);
  function searchField(isMobile: boolean) {
    const input = isMobile ? mobileInput : desktopInput;
    return (
      <div className={isMobile ? css.searchMobile : css.searchField}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.6"/><path d="m16 16 4.6 4.6"/></svg>
        <input ref={input} autoFocus={isMobile} aria-label={copy.search} placeholder={copy.search} value={search} onChange={event => setSearch(event.currentTarget.value)} />
        {search && <button type="button" className={css.clearSearch} onClick={() => {
          setSearch('');
          input.current?.focus();
        }}>{copy.clearSearch}</button>}
      </div>
    );
  }
  return (
    <div className={css.pickerShell}>
    <div className={css.controls}>
      <div className={css.searchDesktop}>
        {searchField(false)}
      </div>
      <div className={css.quickFilters}>
        <button type="button" aria-label={copy.all} aria-pressed={!favoritesOnly && !(mobile && filters.compatibleOnly)} onClick={() => {
          setFavoritesOnly(false);
          if (mobile) setFilters(DEFAULT_TEMPLATE_FILTERS);
        }}>{copy.all}</button>
        <button type="button" aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly(current => !current)}>
          <Icon name="star" filled={favoritesOnly} className="size-3.5" />
          {copy.favorites}
          {favorites.length > 0 && <span>{favorites.length}</span>}
        </button>
        {mobile && <button type="button" data-testid="filter-compatible-only"
          aria-pressed={filters.compatibleOnly}
          onClick={() => setFilters(current => ({ ...current, compatibleOnly: !current.compatibleOnly }))}>
          {copy.compatible} <span>{compatibleCount}</span>
        </button>}
      </div>
      <button type="button" className={css.mobileSearchToggle} aria-label={mobileSearchOpen ? copy.closeSearch : copy.search} aria-expanded={mobileSearchOpen} onClick={() => {
        if (mobileSearchOpen) setSearch('');
        setMobileSearchOpen(!mobileSearchOpen);
      }}>
        {mobileSearchOpen ? <Icon name="cross" className="size-4" /> : <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.6"/><path d="m16 16 4.6 4.6"/></svg>}
      </button>
      <button type="button" className={css.filterToggle} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(open => !open)}>
        <Icon name="tune" className="size-4" />
        {copy.filters}
      </button>
      {mobileSearchOpen && searchField(true)}
    </div>
    {filtersOpen && <div className={css.filterDrawer}>
      <TemplateFilters value={filters} onChange={setFilters} locale={locale} compact resultCount={choices.length} totalCount={offered.length} compatibleCount={compatibleCount} />
    </div>}
    <div className={css.picker}>
      <button
        className={css.arrow}
        type="button"
        disabled={disabled || !edges.left}
        aria-label={t.previousTemplates}
        title={t.previousTemplates}
        onClick={() => scrollRow(-1)}
      >
        ‹
      </button>
      <div ref={row} role="group" aria-label={t.templatePicker} className={css.rail}>
        {!choices.length && <output>{favoritesOnly && !favorites.length ? copy.noFavorites : t.noTemplateResults}</output>}
        {choices.map(tpl => {
          const { id } = tpl;
          const stage = stageFor(tpl);
          const itemLimits = limits(id);
          const itemAdjustment = adjustments?.[id] ?? (id === selected ? scene.adjustment : undefined);
          const itemFits = hasClips ? photos.length >= itemLimits.minimum : photos.length >= itemLimits.minimum && photos.length <= itemLimits.maximum;
          const itemStatus = itemFits ? '' : rangeStatus(locale, photos.length, itemLimits.minimum, itemLimits.maximum);
          const itemName = templateName(locale, t, id);
          const description = [
            mediaRangeHint(id, t, itemAdjustment, hasClips),
            itemStatus,
          ].filter(Boolean).join(' · ');
          return (
            <button key={id} type="button" data-template-id={id} title={description} aria-label={itemName} aria-describedby={`template-range-${id}`} disabled={disabled} aria-pressed={id === selected} onKeyDown={event => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              const cards = [...(row.current?.querySelectorAll<HTMLButtonElement>(':scope > button[data-template-id]') ?? [])];
              const index = cards.indexOf(event.currentTarget);
              if (index < 0) return;
              event.preventDefault();
              event.stopPropagation();
              const next = cards[(index + (event.key === 'ArrowRight' ? 1 : cards.length - 1)) % cards.length];
              next?.focus({ preventScroll: true });
              next?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }} onClick={event => {
              // Mouse selection should leave Space available for preview playback.
              // Keyboard activation keeps focus on the template for navigation.
              if (event.detail > 0 && window.matchMedia('(min-width: 951px)').matches) event.currentTarget.blur();
              onSelect(id);
            }}>
              <canvas aria-hidden="true" width={Math.round(stage.width * 192 / stage.height)} height={192} />
              <span className={css.name}>{itemName}</span>
              {isFavorite(id) && <Icon name="star" filled className={css.favoriteMark} />}
              {itemStatus && <span className={css.cardStatus} data-fit={photos.length >= itemLimits.minimum && photos.length <= itemLimits.maximum} aria-hidden="true">{rangeStatus(locale, photos.length, itemLimits.minimum, itemLimits.maximum, true)}</span>}
              <span id={`template-range-${id}`} className={css.srOnly}>{description}</span>
            </button>
          );
        })}
      </div>
      <button
        className={css.arrow}
        type="button"
        disabled={disabled || !edges.right}
        aria-label={t.nextTemplates}
        title={t.nextTemplates}
        onClick={() => scrollRow(1)}
      >
        ›
      </button>
    </div>
    {children}
    </div>
  );
}
