import matchedTracks from '../../media/matched.json';
import { stageFor, type Template, type TemplateId } from '../../templates/contract';
import { getTemplateLimit } from '../template-limits';
import { referenceSeconds } from './media-hint';
import { templateStyle, templateThemeTags, type ThemeTag } from './TemplateFilters';

export type MusicVibe = 'chill' | 'upbeat' | 'high-energy' | 'cinematic';

export type ShelfId = 'featured' | 'cinema' | 'travel' | 'fast-beat' | 'collage-vlog' | 'widescreen';

export type QuickCategory =
  | 'all'
  | 'starred'
  | 'fits-library'
  | 'featured'
  | 'starter'
  | 'travel'
  | 'cinema'
  | 'fast-beat'
  | 'collage-vlog'
  | 'widescreen';

export type MediaBudgetFilter = 'all' | 'fit-library' | 'lte12' | 'lte30' | 'gt30';
export type SortMode = 'curated' | 'min-asc' | 'duration-asc';

export type DiscoveryState = {
  category: QuickCategory;
  onlyStarred: boolean;
  vibe: 'all' | MusicVibe;
  budget: MediaBudgetFilter;
  orientation: 'all' | 'portrait' | 'landscape';
  duration: 'all' | 'short' | 'medium' | 'long';
  sort: SortMode;
};

export const DEFAULT_DISCOVERY: DiscoveryState = {
  category: 'all',
  onlyStarred: false,
  vibe: 'all',
  budget: 'all',
  orientation: 'all',
  duration: 'all',
  sort: 'curated',
};

type MatchedTrackEntry = { artist: string; name: string };
const matchedMap = matchedTracks as Partial<Record<string, MatchedTrackEntry>>;

/** Confirmed original song credit when available (candidate identifications are omitted). */
export function templateSongLabel(id: TemplateId): string | null {
  const entry = matchedMap[id];
  if (!entry || entry.name.includes('候選')) return null;
  return `${entry.artist} — ${entry.name}`;
}

const VIBE_BY_TEMPLATE: Partial<Record<TemplateId, MusicVibe>> = {
  // Tender / chill / lyrical pacing
  'love-film': 'chill',
  'here-with-me': 'chill',
  'retro-play': 'chill',
  'camera-roll': 'chill',
  'keep-smiling': 'chill',
  'vlog-one': 'chill',
  'vlog-two': 'chill',
  'vlog-three': 'chill',
  'little-moments': 'chill',
  'minute-vlog': 'chill',
  'travel-journal': 'chill',
  'thank-year': 'chill',
  polaroid: 'chill',
  film: 'chill',

  // Upbeat / rhythmic groove / collage
  'city-recap': 'upbeat',
  'month-book': 'upbeat',
  'travel-2025': 'upbeat',
  'travel-record': 'upbeat',
  'pop-grid': 'upbeat',
  'dtmf-grid': 'upbeat',
  'recap-moments': 'upbeat',
  'flight-abc': 'upbeat',
  'platform-diary': 'upbeat',
  nest: 'upbeat',
  rollover: 'upbeat',
  portal: 'upbeat',
  mosaic: 'upbeat',
  pairs: 'upbeat',
  pile: 'upbeat',
  sticker: 'upbeat',
  grid: 'upbeat',
  months: 'upbeat',

  // High-energy fast cuts / drop-driven photo dumps
  calling: 'high-energy',
  'photo-dump': 'high-energy',
  'year-dump': 'high-energy',
  'recap-2025': 'high-energy',
  'party-recap': 'high-energy',
  'season-end': 'high-energy',
  'tokyo-flash': 'high-energy',
  'city-moments': 'high-energy',
  'year-in-motion': 'high-energy',
  'to-the-moon': 'high-energy',
  'shibuya-night': 'high-energy',
  'osaka-neon': 'high-energy',
  flash: 'high-energy',
  timeline: 'high-energy',

  // Cinematic / sweeping / dramatic intro & credits
  cinema: 'cinematic',
  'cinema-memories': 'cinematic',
  'cinema-2026': 'cinematic',
  credits: 'cinematic',
  'end-roll': 'cinematic',
  'moments-cinema': 'cinematic',
  'year-laurels': 'cinematic',
  'film-trip': 'cinematic',
  'plane-window': 'cinematic',
  'year-finale': 'cinematic',
  'wild-travel': 'cinematic',
};

export function templateMusicVibe(id: TemplateId): MusicVibe {
  const explicit = VIBE_BY_TEMPLATE[id];
  if (explicit) return explicit;
  const style = templateStyle(id);
  if (style === 'quick') return 'high-energy';
  if (style === 'collage') return 'upbeat';
  return getTemplateLimit(id).min >= 20 ? 'cinematic' : 'chill';
}

/** Explicit family assignment for portrait templates so curated shelves feel intentional and cohesive. */
const PORTRAIT_SHELF_BY_TEMPLATE: Partial<Record<TemplateId, Exclude<ShelfId, 'widescreen'>>> = {
  // Featured picks (flagship portraits across moods & counts)
  'cinema-memories': 'featured',
  calling: 'featured',
  'love-film': 'featured',
  'photo-dump': 'featured',
  'plane-window': 'featured',
  'here-with-me': 'featured',
  'film-trip': 'featured',
  'keep-smiling': 'featured',
  'travel-2025': 'featured',
  'vlog-one': 'featured',

  // Cinema, series intro & credits
  'cinema-2026': 'cinema',
  'end-roll': 'cinema',
  'moments-cinema': 'cinema',
  'thank-year': 'cinema',
  'camera-roll': 'cinema',

  // Travel & city diaries
  'travel-record': 'travel',
  'city-recap': 'travel',
  'city-moments': 'travel',
  'flight-abc': 'travel',
  'travel-journal': 'travel',
  'to-the-moon': 'travel',
  'platform-diary': 'travel',

  // High-energy fast cuts & year dumps
  'recap-2025': 'fast-beat',
  'year-dump': 'fast-beat',
  'season-end': 'fast-beat',
  'party-recap': 'fast-beat',
  'recap-moments': 'fast-beat',
  'pop-grid': 'fast-beat',

  // Collage, grids & daily vlogs
  'month-book': 'collage-vlog',
  'dtmf-grid': 'collage-vlog',
  nest: 'collage-vlog',
  rollover: 'collage-vlog',
  portal: 'collage-vlog',
  mosaic: 'collage-vlog',
  'vlog-two': 'collage-vlog',
  'vlog-three': 'collage-vlog',
  'little-moments': 'collage-vlog',
  'minute-vlog': 'collage-vlog',
};

/** Preferred lead ordering inside each shelf so iconic templates open every row. */
const SHELF_PRIORITY: Record<ShelfId, readonly TemplateId[]> = {
  featured: ['cinema-memories', 'calling', 'love-film', 'photo-dump', 'plane-window', 'here-with-me', 'film-trip', 'keep-smiling', 'travel-2025', 'vlog-one'],
  cinema: ['cinema-2026', 'end-roll', 'moments-cinema', 'camera-roll', 'thank-year'],
  travel: ['travel-record', 'city-recap', 'flight-abc', 'to-the-moon', 'travel-journal', 'platform-diary', 'city-moments'],
  'fast-beat': ['recap-2025', 'year-dump', 'season-end', 'party-recap', 'pop-grid', 'recap-moments'],
  'collage-vlog': ['month-book', 'dtmf-grid', 'nest', 'vlog-three', 'vlog-two', 'portal', 'rollover', 'little-moments', 'minute-vlog', 'mosaic'],
  widescreen: ['cinema', 'shibuya-night', 'credits', 'retro-play', 'osaka-neon', 'tokyo-flash', 'year-in-motion', 'year-laurels'],
};

export const SHELF_ORDER: readonly ShelfId[] = [
  'featured',
  'cinema',
  'travel',
  'fast-beat',
  'collage-vlog',
  'widescreen',
];

/** Assigns every offered template to exactly ONE primary shelf (mutually exclusive & exhaustive). */
export function primaryShelfFor(tpl: Template): ShelfId {
  const stage = stageFor(tpl);
  if (stage.width > stage.height) return 'widescreen';
  const explicit = PORTRAIT_SHELF_BY_TEMPLATE[tpl.id];
  if (explicit) return explicit;
  const tags = templateThemeTags(tpl.id);
  const style = templateStyle(tpl.id);
  if (tags.includes('travel')) return 'travel';
  if (style === 'quick') return 'fast-beat';
  if (style === 'collage') return 'collage-vlog';
  return 'cinema';
}

export type IndexedTemplate = {
  tpl: Template;
  index: number;
  landscape: boolean;
  min: number;
  max: number;
  fixed: boolean;
  seconds: number;
  vibe: MusicVibe;
  shelf: ShelfId;
  tags: readonly ThemeTag[];
};

export function indexTemplates(list: readonly Template[]): IndexedTemplate[] {
  return list.map((tpl, index) => {
    const stage = stageFor(tpl);
    const { min, max } = getTemplateLimit(tpl.id);
    return {
      tpl,
      index,
      landscape: stage.width > stage.height,
      min,
      max,
      fixed: min === max,
      seconds: Math.max(0, Math.round(referenceSeconds(tpl))),
      vibe: templateMusicVibe(tpl.id),
      shelf: primaryShelfFor(tpl),
      tags: templateThemeTags(tpl.id),
    };
  });
}

export function buildCuratedShelves(items: readonly IndexedTemplate[]): { id: ShelfId; items: IndexedTemplate[] }[] {
  const grouped = new Map<ShelfId, IndexedTemplate[]>();
  for (const id of SHELF_ORDER) grouped.set(id, []);
  for (const item of items) grouped.get(item.shelf)!.push(item);

  return SHELF_ORDER.map((id) => {
    const priority = SHELF_PRIORITY[id];
    const shelfItems = [...grouped.get(id)!].sort((a, b) => {
      const ia = priority.indexOf(a.tpl.id);
      const ib = priority.indexOf(b.tpl.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.min - b.min || a.index - b.index;
    });
    return { id, items: shelfItems };
  }).filter((shelf) => shelf.items.length > 0);
}

/** Category pills are cross-cutting (e.g., Travel includes both portrait & 16:9 travel templates). */
export function matchesQuickCategory(
  item: IndexedTemplate,
  category: QuickCategory,
  poolCount: number,
  favorites: ReadonlySet<TemplateId>,
): boolean {
  switch (category) {
    case 'all':
      return true;
    case 'starred':
      return favorites.has(item.tpl.id);
    case 'featured':
      return item.shelf === 'featured';
    case 'fits-library':
      return poolCount > 0 ? item.min <= poolCount : item.min <= 12;
    case 'starter':
      return item.min <= 12;
    case 'travel':
      return item.shelf === 'travel' || item.tags.includes('travel');
    case 'cinema':
      return item.shelf === 'cinema' || item.vibe === 'cinematic' || item.tpl.id === 'cinema' || item.tpl.id === 'credits' || item.tpl.id === 'year-laurels';
    case 'fast-beat':
      return item.shelf === 'fast-beat' || item.vibe === 'high-energy';
    case 'collage-vlog':
      return item.shelf === 'collage-vlog' || templateStyle(item.tpl.id) === 'collage' || item.tags.includes('today-vlog');
    case 'widescreen':
      return item.landscape;
  }
}

export function hasActiveDiscovery(state: DiscoveryState): boolean {
  return (
    state.category !== 'all' ||
    state.onlyStarred ||
    state.vibe !== 'all' ||
    state.budget !== 'all' ||
    state.orientation !== 'all' ||
    state.duration !== 'all' ||
    state.sort !== 'curated'
  );
}

export function activeAdvancedFilterCount(state: DiscoveryState): number {
  let count = 0;
  if (state.onlyStarred) count++;
  if (state.vibe !== 'all') count++;
  if (state.budget !== 'all') count++;
  if (state.orientation !== 'all') count++;
  if (state.duration !== 'all') count++;
  if (state.sort !== 'curated') count++;
  return count;
}

export function filterAndSortTemplates(
  items: readonly IndexedTemplate[],
  state: DiscoveryState,
  poolCount: number,
  favoriteOrder: readonly TemplateId[],
): IndexedTemplate[] {
  const favoriteSet = new Set<TemplateId>(favoriteOrder);
  const filtered = items.filter((item) => {
    if (!matchesQuickCategory(item, state.category, poolCount, favoriteSet)) return false;
    if (state.onlyStarred && !favoriteSet.has(item.tpl.id)) return false;
    if (state.vibe !== 'all' && item.vibe !== state.vibe) return false;
    if (state.orientation === 'portrait' && item.landscape) return false;
    if (state.orientation === 'landscape' && !item.landscape) return false;
    if (state.duration === 'short' && item.seconds > 15) return false;
    if (state.duration === 'medium' && (item.seconds <= 15 || item.seconds > 30)) return false;
    if (state.duration === 'long' && item.seconds <= 30) return false;
    if (state.budget === 'fit-library' && poolCount > 0 && item.min > poolCount) return false;
    if (state.budget === 'lte12' && item.min > 12) return false;
    if (state.budget === 'lte30' && item.min > 30) return false;
    if (state.budget === 'gt30' && item.min <= 30) return false;
    return true;
  });

  if (state.sort === 'min-asc') {
    return [...filtered].sort((a, b) => a.min - b.min || a.seconds - b.seconds || a.index - b.index);
  }
  if (state.sort === 'duration-asc') {
    return [...filtered].sort((a, b) => a.seconds - b.seconds || a.min - b.min || a.index - b.index);
  }
  // Curated order: keep user's most-recently-starred order when browsing Starred
  return [...filtered].sort((a, b) => {
    if (state.category === 'starred') {
      return favoriteOrder.indexOf(a.tpl.id) - favoriteOrder.indexOf(b.tpl.id);
    }
    if (poolCount > 0 && state.category === 'fits-library') {
      const aDiff = Math.abs(poolCount - a.min);
      const bDiff = Math.abs(poolCount - b.min);
      if (aDiff !== bDiff) return aDiff - bDiff;
    }
    const aShelf = SHELF_ORDER.indexOf(a.shelf);
    const bShelf = SHELF_ORDER.indexOf(b.shelf);
    const pa = SHELF_PRIORITY[a.shelf].indexOf(a.tpl.id);
    const pb = SHELF_PRIORITY[b.shelf].indexOf(b.tpl.id);
    if (aShelf !== bShelf) return aShelf - bShelf;
    if (pa !== -1 && pb !== -1) return pa - pb;
    if (pa !== -1) return -1;
    if (pb !== -1) return 1;
    return a.index - b.index;
  });
}

/** Finds closest sibling templates for quick switching inside StoryViewer. */
export function similarTemplates(
  targetId: TemplateId,
  all: readonly Template[],
  limit = 4,
): { tpl: Template; index: number; min: number; vibe: MusicVibe }[] {
  const indexed = indexTemplates(all);
  const current = indexed.find((item) => item.tpl.id === targetId);
  if (!current) return [];

  return indexed
    .filter((item) => item.tpl.id !== targetId)
    .map((item) => {
      let score = 0;
      if (item.shelf === current.shelf) score += 5;
      if (item.landscape === current.landscape) score += 3;
      if (item.vibe === current.vibe) score += 3;
      if (templateStyle(item.tpl.id) === templateStyle(current.tpl.id)) score += 2;
      for (const tag of item.tags) {
        if (current.tags.includes(tag)) score += 1.5;
      }
      if (Math.abs(item.min - current.min) <= 10) score += 1;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score || Math.abs(a.item.min - current.min) - Math.abs(b.item.min - current.min))
    .slice(0, limit)
    .map(({ item }) => ({ tpl: item.tpl, index: item.index, min: item.min, vibe: item.vibe }));
}

/** Compact card media range copy: removes the verbose second sentence while preserving every limit cue. */
export function compactCardMediaRange(fullHint: string): string {
  const sentenceEnd = fullHint.search(/[。.]\s*/);
  if (sentenceEnd > 0 && fullHint.length > 36) {
    return fullHint.slice(0, sentenceEnd);
  }
  return fullHint;
}

export const discoveryCopy = {
  'zh-Hant': {
    swipeListen: '滑著聽挑模板',
    swipeListenShort: '滑著聽',
    hoverAudioOn: '滑過試聽：開',
    hoverAudioOff: '滑過試聽節奏',
    hoverAudioBlocked: '請再點一次頁面以啟用音效試聽',
    listeningNow: '試聽中',
    filterButton: '篩選',
    clearFilters: '重設',
    seeAll: (n: number) => `看全部 (${n})`,
    backToShelves: '回到策展瀏覽',
    scrollLeft: '向左捲動',
    scrollRight: '向右捲動',
    similarLabel: '相似風格',
    starAdd: (name: string) => `收藏「${name}」`,
    starRemove: (name: string) => `取消收藏「${name}」`,
    onlyStarred: '只看已收藏',
    resultSummary: (shown: number, total: number) => `找到 ${shown}／${total} 款模板`,
    noMatchTitle: '沒有符合條件的模板',
    noMatchBody: '放寬素材數量、方向或音樂氛圍條件試試看。',
    emptyStarredTitle: '還沒有收藏任何模板',
    emptyStarredBody: '點任一張模板右上角或預覽畫面的星號，就能把常用款式集中收藏在這裡。',
    categories: {
      all: '精選策展',
      starred: '我的收藏',
      fitsLibrary: (n: number) => `適合你的 ${n} 個素材`,
      starter: '少素材就能剪',
      travel: '旅行與城市',
      cinema: '電影與片尾',
      fastBeat: '高能踩點快剪',
      collageVlog: '多格與日常',
      widescreen: '橫式 16:9',
    },
    vibes: {
      all: '全部節奏',
      chill: '慢板抒情',
      upbeat: '輕快節奏',
      'high-energy': '重拍快剪',
      cinematic: '電影配樂',
    },
    filterLabels: {
      starred: '收藏',
      vibe: '音樂節奏與氛圍',
      budget: '手上素材數',
      orientation: '畫面比例',
      duration: '參考片長',
      sort: '排列順序',
    },
    budgets: {
      all: '不限數量',
      fitLibrary: (n: number) => `符合目前 ${n} 個素材`,
      lte12: '12 個以內就能剪',
      lte30: '30 個以內',
      gt30: '31 個以上大製作',
    },
    orientations: {
      all: '全部',
      portrait: '直式 9:16',
      landscape: '橫式 16:9',
    },
    durations: {
      all: '全部',
      short: '15 秒內',
      medium: '16–30 秒',
      long: '31 秒以上',
    },
    sorts: {
      curated: '策展推薦',
      'min-asc': '門檻少 → 多',
      'duration-asc': '片長短 → 長',
    },
    shelves: {
      featured: {
        eyebrow: 'FEATURED',
        title: '精選',
        desc: '最受歡迎的代表作，從這裡挑準沒錯。',
      },
      cinema: {
        eyebrow: 'CINEMA & CREDITS',
        title: '電影感與影集片頭',
        desc: '串流海報、電影字幕與濃郁敘事氛圍。',
      },
      travel: {
        eyebrow: 'TRAVEL & CITY',
        title: '旅途手記與城市漫遊',
        desc: '登機窗、街景與旅程章節，為每一趟出發留底。',
      },
      'fast-beat': {
        eyebrow: 'HIGH ENERGY · BEAT SYNC',
        title: '高能踩點 · 一秒多張快剪',
        desc: '重拍切換與年度回顧傾倒，素材越多越過癮。',
      },
      'collage-vlog': {
        eyebrow: 'COLLAGE & DAILY VLOG',
        title: '多格拼貼與日常 Vlog',
        desc: '月曆、九宮格、畫中畫與溫柔日常紀錄。',
      },
      widescreen: {
        eyebrow: 'WIDESCREEN · 16:9',
        title: '橫式 16:9 寬銀幕',
        desc: '橫向構圖專屬系列，適合電腦大螢幕、YouTube 與電影感剪輯。',
      },
    },
  },
  'zh-Hans': {
    swipeListen: '滑着听挑模板',
    swipeListenShort: '滑着听',
    hoverAudioOn: '悬停试听：开',
    hoverAudioOff: '悬停试听节奏',
    hoverAudioBlocked: '请再点击一次页面以启用音效试听',
    listeningNow: '试听中',
    filterButton: '筛选',
    clearFilters: '重置',
    seeAll: (n: number) => `看全部 (${n})`,
    backToShelves: '返回策展浏览',
    scrollLeft: '向左滚动',
    scrollRight: '向右滚动',
    similarLabel: '相似风格',
    starAdd: (name: string) => `收藏「${name}」`,
    starRemove: (name: string) => `取消收藏「${name}」`,
    onlyStarred: '只看已收藏',
    resultSummary: (shown: number, total: number) => `找到 ${shown}／${total} 款模板`,
    noMatchTitle: '没有符合条件的模板',
    noMatchBody: '放宽素材数量、方向或音乐氛围条件试试看。',
    emptyStarredTitle: '还没有收藏任何模板',
    emptyStarredBody: '点击任一张模板右上角或预览画面的星号，就能把常用款式集中收藏在这里。',
    categories: {
      all: '精选策展',
      starred: '我的收藏',
      fitsLibrary: (n: number) => `适合你的 ${n} 个素材`,
      starter: '少素材就能剪',
      travel: '旅行与城市',
      cinema: '电影与片尾',
      fastBeat: '高能踩点快剪',
      collageVlog: '多格与日常',
      widescreen: '横版 16:9',
    },
    vibes: {
      all: '全部节奏',
      chill: '慢板抒情',
      upbeat: '轻快节奏',
      'high-energy': '重拍快剪',
      cinematic: '电影配乐',
    },
    filterLabels: {
      starred: '收藏',
      vibe: '音乐节奏与氛围',
      budget: '手上素材数',
      orientation: '画面比例',
      duration: '参考片长',
      sort: '排列顺序',
    },
    budgets: {
      all: '不限数量',
      fitLibrary: (n: number) => `符合当前 ${n} 个素材`,
      lte12: '12 个以内就能剪',
      lte30: '30 个以内',
      gt30: '31 个以上大制作',
    },
    orientations: {
      all: '全部',
      portrait: '竖版 9:16',
      landscape: '横版 16:9',
    },
    durations: {
      all: '全部',
      short: '15 秒内',
      medium: '16–30 秒',
      long: '31 秒以上',
    },
    sorts: {
      curated: '策展推荐',
      'min-asc': '门槛少 → 多',
      'duration-asc': '片长短 → 长',
    },
    shelves: {
      featured: {
        eyebrow: 'FEATURED',
        title: '精选',
        desc: '最受欢迎的代表作，从这里挑准没错。',
      },
      cinema: {
        eyebrow: 'CINEMA & CREDITS',
        title: '电影感与剧集片头',
        desc: '流媒体海报、电影字幕与浓郁叙事氛围。',
      },
      travel: {
        eyebrow: 'TRAVEL & CITY',
        title: '旅途手记与城市漫游',
        desc: '登机窗、街景与旅程章节，为每一趟出发留底。',
      },
      'fast-beat': {
        eyebrow: 'HIGH ENERGY · BEAT SYNC',
        title: '高能踩点 · 一秒多张快剪',
        desc: '重拍切换与年度回顾倾倒，素材越多越过瘾。',
      },
      'collage-vlog': {
        eyebrow: 'COLLAGE & DAILY VLOG',
        title: '多格拼贴与日常 Vlog',
        desc: '月历、九宫格、画中画与温柔日常记录。',
      },
      widescreen: {
        eyebrow: 'WIDESCREEN · 16:9',
        title: '横版 16:9 宽银幕',
        desc: '横向构图专属系列，适合大屏幕与电影感剪辑。',
      },
    },
  },
  en: {
    swipeListen: 'Swipe & listen',
    swipeListenShort: 'Listen',
    hoverAudioOn: 'Hover audio: On',
    hoverAudioOff: 'Hover to listen',
    hoverAudioBlocked: 'Click anywhere once to unlock audio previews',
    listeningNow: 'Listening',
    filterButton: 'Filter',
    clearFilters: 'Reset',
    seeAll: (n: number) => `See all (${n})`,
    backToShelves: 'Back to curated rows',
    scrollLeft: 'Scroll left',
    scrollRight: 'Scroll right',
    similarLabel: 'Similar vibes',
    starAdd: (name: string) => `Star ${name}`,
    starRemove: (name: string) => `Remove star from ${name}`,
    onlyStarred: 'Starred only',
    resultSummary: (shown: number, total: number) => `${shown} of ${total} templates`,
    noMatchTitle: 'No matching templates',
    noMatchBody: 'Try widening your item count, format, or music vibe filters.',
    emptyStarredTitle: 'No starred templates yet',
    emptyStarredBody: 'Tap the star on any template card or preview to bookmark your favorites here.',
    categories: {
      all: 'Curated',
      starred: 'Starred',
      fitsLibrary: (n: number) => `Fits your ${n} items`,
      starter: 'Quick start (≤12)',
      travel: 'Travel & city',
      cinema: 'Cinema & credits',
      fastBeat: 'Fast beat cuts',
      collageVlog: 'Collage & vlog',
      widescreen: 'Widescreen 16:9',
    },
    vibes: {
      all: 'All vibes',
      chill: 'Chill & slow',
      upbeat: 'Upbeat pop',
      'high-energy': 'Fast drop',
      cinematic: 'Cinematic',
    },
    filterLabels: {
      starred: 'Bookmarks',
      vibe: 'Music vibe & pace',
      budget: 'Items you have',
      orientation: 'Aspect ratio',
      duration: 'Reference length',
      sort: 'Sort by',
    },
    budgets: {
      all: 'Any count',
      fitLibrary: (n: number) => `Fits your ${n} items`,
      lte12: 'Up to 12 items',
      lte30: 'Up to 30 items',
      gt30: '31+ epic recaps',
    },
    orientations: {
      all: 'All',
      portrait: 'Vertical 9:16',
      landscape: 'Widescreen 16:9',
    },
    durations: {
      all: 'All',
      short: 'Up to 15s',
      medium: '16–30s',
      long: '31s+',
    },
    sorts: {
      curated: 'Curated',
      'min-asc': 'Fewest items first',
      'duration-asc': 'Shortest first',
    },
    shelves: {
      featured: {
        eyebrow: 'FEATURED',
        title: 'Featured',
        desc: 'Standout signature styles to start with right away.',
      },
      cinema: {
        eyebrow: 'CINEMA & CREDITS',
        title: 'Cinema intros & credits',
        desc: 'Streaming posters, movie titles, and rich storytelling.',
      },
      travel: {
        eyebrow: 'TRAVEL & CITY',
        title: 'Travel diaries & city walks',
        desc: 'Plane windows, transit beats, and trip chapters.',
      },
      'fast-beat': {
        eyebrow: 'HIGH ENERGY · BEAT SYNC',
        title: 'High-energy beat dumps',
        desc: 'Rapid beat cuts built for big photo dumps and recaps.',
      },
      'collage-vlog': {
        eyebrow: 'COLLAGE & DAILY VLOG',
        title: 'Collages, calendars & daily vlogs',
        desc: 'Split grids, picture-in-picture, and tender everyday reels.',
      },
      widescreen: {
        eyebrow: 'WIDESCREEN · 16:9',
        title: 'Widescreen 16:9 cinema',
        desc: 'Horizontal frames made for big screens and cinematic recaps.',
      },
    },
  },
  ja: {
    swipeListen: '聴きながら探す',
    swipeListenShort: '試聴',
    hoverAudioOn: 'ホバー試聴：オン',
    hoverAudioOff: 'ホバーで試聴',
    hoverAudioBlocked: '音声再生を有効にするにはもう一度タップしてください',
    listeningNow: '試聴中',
    filterButton: '絞り込み',
    clearFilters: 'リセット',
    seeAll: (n: number) => `すべて見る (${n})`,
    backToShelves: 'おすすめ一覧へ戻る',
    scrollLeft: '左へスクロール',
    scrollRight: '右へスクロール',
    similarLabel: '似た雰囲気',
    starAdd: (name: string) => `「${name}」をお気に入りに追加`,
    starRemove: (name: string) => `「${name}」をお気に入りから外す`,
    onlyStarred: 'お気に入りのみ',
    resultSummary: (shown: number, total: number) => `${total} 件中 ${shown} 件を表示`,
    noMatchTitle: '条件に合うテンプレートがありません',
    noMatchBody: '素材数・比率・音楽の雰囲気の条件を緩めてお試しください。',
    emptyStarredTitle: 'お気に入りのテンプレートはまだありません',
    emptyStarredBody: 'カード右上やプレビュー画面の星マークを押すと、よく使うテンプレートをここにまとめられます。',
    categories: {
      all: 'おすすめ',
      starred: 'お気に入り',
      fitsLibrary: (n: number) => `素材 ${n} 件に合う`,
      starter: '少なめで開始',
      travel: '旅行・街歩き',
      cinema: '映画・エンドロール',
      fastBeat: '高速ビート',
      collageVlog: 'コラージュ・日常',
      widescreen: '横型 16:9',
    },
    vibes: {
      all: 'すべて',
      chill: 'ゆったり',
      upbeat: '軽快ポップ',
      'high-energy': '高速ビート',
      cinematic: 'シネマ',
    },
    filterLabels: {
      starred: 'お気に入り',
      vibe: '音楽の雰囲気・テンポ',
      budget: '手元の素材数',
      orientation: '画面比率',
      duration: '参考尺',
      sort: '並び順',
    },
    budgets: {
      all: '指定なし',
      fitLibrary: (n: number) => `現在の ${n} 件で作れる`,
      lte12: '12 件以内で作れる',
      lte30: '30 件以内',
      gt30: '31 件以上の大作',
    },
    orientations: {
      all: 'すべて',
      portrait: '縦型 9:16',
      landscape: '横型 16:9',
    },
    durations: {
      all: 'すべて',
      short: '15秒以内',
      medium: '16〜30秒',
      long: '31秒以上',
    },
    sorts: {
      curated: 'おすすめ順',
      'min-asc': '必要素材が少ない順',
      'duration-asc': '尺が短い順',
    },
    shelves: {
      featured: {
        eyebrow: 'FEATURED',
        title: 'おすすめ',
        desc: 'まず試してほしい人気の代表テンプレート。',
      },
      cinema: {
        eyebrow: 'CINEMA & CREDITS',
        title: '映画風・エンドロール',
        desc: 'タイトル演出や余韻のあるストーリー表現に。',
      },
      travel: {
        eyebrow: 'TRAVEL & CITY',
        title: '旅の記録・街歩き',
        desc: '飛行機の窓や街の景色をリズムよくまとめるシリーズ。',
      },
      'fast-beat': {
        eyebrow: 'HIGH ENERGY · BEAT SYNC',
        title: '高速ビート・フォトダンプ',
        desc: '大量の写真や思い出をテンポよく一気に見せる快感。',
      },
      'collage-vlog': {
        eyebrow: 'COLLAGE & DAILY VLOG',
        title: 'コラージュ・日常 Vlog',
        desc: 'カレンダーやグリッド、穏やかな日常カットに。',
      },
      widescreen: {
        eyebrow: 'WIDESCREEN · 16:9',
        title: '横型 16:9 ワイドスクリーン',
        desc: '大画面や映画風の仕上がりに合う横長テンプレート。',
      },
    },
  },
} as const;
