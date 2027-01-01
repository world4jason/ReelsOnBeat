import type { Locale } from '../../i18n';
import type { TemplateId } from '../../templates/contract';
import { generatedTemplateStyles, generatedTemplateThemeTags } from '../../templates/local/generated/filters';
import css from './template-filters.module.css';

export type TemplateStyle = 'quick' | 'cinematic' | 'collage';
export type ThemeTag = 'travel' | 'month' | 'year' | 'recap' | 'today-vlog';

export type TemplateFiltersValue = {
  orientation: 'all' | 'portrait' | 'landscape';
  duration: 'all' | 'short' | 'medium' | 'long';
  style: 'all' | TemplateStyle;
  themeTags: readonly ThemeTag[];
  compatibleOnly: boolean;
};

export type TemplateFilterItem = { orientation: 'portrait' | 'landscape'; durationSeconds: number; style: TemplateStyle; themeTags: readonly ThemeTag[] };

export const DEFAULT_TEMPLATE_FILTERS: TemplateFiltersValue = { orientation: 'all', duration: 'all', style: 'all', themeTags: [], compatibleOnly: false };

const styleByTemplate: Record<TemplateId, TemplateStyle> = {
  'shibuya-night': 'cinematic',
  'travel-journal': 'cinematic',
  'vlog-three': 'collage',
  'little-moments': 'collage',
  'vlog-two': 'collage',
  'vlog-one': 'cinematic',
  'recap-moments': 'collage',
  'minute-vlog': 'cinematic',
  'recap-2025': 'quick',
  'party-recap': 'collage',
  'moments-cinema': 'cinematic',
  'keep-smiling': 'cinematic', cinema: 'cinematic', calling: 'quick', credits: 'cinematic', 'year-finale': 'cinematic',
  'wild-travel': 'cinematic', 'dtmf-grid': 'collage', 'camera-roll': 'cinematic',
  'year-dump': 'collage', 'end-roll': 'cinematic', 'travel-record': 'cinematic',
  'photo-dump': 'quick', 'love-film': 'cinematic', 'season-end': 'cinematic',
  'film-trip': 'cinematic', 'pop-grid': 'collage', 'here-with-me': 'cinematic',
  'travel-2025': 'cinematic', 'city-moments': 'quick', 'thank-year': 'cinematic',
  'plane-window': 'cinematic', 'month-book': 'collage', 'retro-play': 'cinematic',
  'city-recap': 'cinematic', nest: 'collage', pairs: 'collage', pile: 'collage',
  'cinema-memories': 'cinematic', 'cinema-2026': 'cinematic',
  'year-in-motion': 'quick', 'platform-diary': 'cinematic', 'year-laurels': 'cinematic',
  'osaka-neon': 'cinematic', 'flight-abc': 'cinematic', 'tokyo-flash': 'quick',
  rollover: 'collage', sticker: 'collage', portal: 'collage', mosaic: 'collage',
  flash: 'quick', polaroid: 'cinematic', film: 'cinematic', grid: 'collage',
  months: 'collage', timeline: 'quick',
  'alive-condensed-wide': 'quick', 'alive-ghost': 'quick',
  'alive-serif-wide': 'quick', 'alive-lyric': 'quick',
  ...generatedTemplateStyles,
};

export function templateStyle(id: TemplateId): TemplateStyle {
  return styleByTemplate[id];
}

const themeTagsByTemplate: Record<TemplateId, readonly ThemeTag[]> = {
  flash: [], polaroid: [], film: [], grid: [], months: ['month'],
  nest: ['today-vlog', 'recap'], pairs: ['today-vlog', 'recap'], pile: ['today-vlog', 'recap'], rollover: ['year', 'recap'], sticker: ['today-vlog', 'recap'], portal: ['today-vlog', 'recap'], mosaic: ['today-vlog', 'recap'], timeline: ['year', 'recap'],
  cinema: ['year', 'recap'], calling: ['year', 'recap'],
  credits: ['year', 'recap'],
  'year-finale': ['year', 'recap'],
  'wild-travel': ['travel'],
  'dtmf-grid': ['today-vlog', 'recap'],
  'camera-roll': ['today-vlog', 'recap'],
  'year-dump': ['year', 'recap'],
  'end-roll': ['year', 'recap'],
  'travel-record': ['travel'],
  'photo-dump': ['today-vlog', 'recap'],
  'love-film': ['today-vlog', 'recap'],
  'season-end': ['month', 'recap'],
  'film-trip': ['travel'],
  'pop-grid': ['today-vlog', 'recap'],
  'here-with-me': ['today-vlog'],
  'travel-2025': ['travel', 'year', 'recap'],
  'city-moments': ['travel', 'today-vlog'],
  'thank-year': ['year', 'recap'],
  'plane-window': ['travel'],
  'month-book': ['month', 'year'],
  'retro-play': ['recap'],
  'city-recap': ['travel', 'recap'],
  'keep-smiling': ['today-vlog'],
  'cinema-memories': ['year', 'recap'],
  'cinema-2026': ['year', 'recap'],
  'shibuya-night': ['travel', 'today-vlog'],
  'travel-journal': ['travel', 'recap'],
  'vlog-three': ['today-vlog'],
  'little-moments': ['today-vlog', 'recap'],
  'vlog-two': ['today-vlog'],
  'vlog-one': ['today-vlog'],
  'recap-moments': ['recap'],
  'minute-vlog': ['today-vlog'],
  'recap-2025': ['year', 'recap'],
  'party-recap': ['recap', 'today-vlog'],
  'moments-cinema': ['recap'],
  'osaka-neon': ['travel', 'today-vlog'],
  'flight-abc': ['travel', 'today-vlog'],
  'year-in-motion': ['year', 'recap'],
  'platform-diary': ['travel', 'today-vlog', 'recap'],
  'year-laurels': ['year', 'recap', 'travel'],
  'tokyo-flash': ['travel', 'today-vlog'],
  'alive-condensed-wide': ['travel', 'recap'], 'alive-ghost': ['travel', 'recap'],
  'alive-serif-wide': ['travel', 'recap'], 'alive-lyric': ['travel', 'recap'],
  ...generatedTemplateThemeTags,
};

export function templateThemeTags(id: TemplateId): readonly ThemeTag[] {
  return themeTagsByTemplate[id];
}

export function hasTemplateFilters(value: TemplateFiltersValue) {
  return value.orientation !== 'all' || value.duration !== 'all' || value.style !== 'all' || value.themeTags.length > 0 || value.compatibleOnly;
}

export function matchesTemplateFilters(value: TemplateFiltersValue, item: TemplateFilterItem) {
  if (value.orientation !== 'all' && value.orientation !== item.orientation) return false;
  if (value.style !== 'all' && value.style !== item.style) return false;
  if (value.themeTags.length && !value.themeTags.some(tag => item.themeTags.includes(tag))) return false;
  if (value.duration === 'short' && item.durationSeconds > 15) return false;
  if (value.duration === 'medium' && (item.durationSeconds <= 15 || item.durationSeconds > 30)) return false;
  if (value.duration === 'long' && item.durationSeconds <= 30) return false;
  return true;
}

const labels = {
  'zh-Hant': { orientation: '畫面', allOrientations: '全部', portrait: '直式', landscape: '橫式', duration: '片長', allDurations: '全部', short: '15 秒內', medium: '16–30 秒', long: '31 秒以上', style: '風格', allStyles: '全部', quick: '快剪', cinematic: '電影感', collage: '拼貼', themes: '主題（可複選，符合任一項就顯示）', travel: '旅行', month: '月份', year: '年度', recap: '回顧', todayVlog: '今日 Vlog', compatibleOnly: (count: number) => `只看相容（${count}）`, count: (shown: number, total: number) => `顯示 ${shown}／${total} 個模板`, reset: '清除篩選' },
  'zh-Hans': { orientation: '画面', allOrientations: '全部', portrait: '竖版', landscape: '横版', duration: '时长', allDurations: '全部', short: '15 秒内', medium: '16–30 秒', long: '31 秒以上', style: '风格', allStyles: '全部', quick: '快剪', cinematic: '电影感', collage: '拼贴', themes: '主题（可多选，符合任一项就显示）', travel: '旅行', month: '月份', year: '年度', recap: '回顾', todayVlog: '今日 Vlog', compatibleOnly: (count: number) => `只看兼容（${count}）`, count: (shown: number, total: number) => `显示 ${shown}／${total} 个模板`, reset: '清除筛选' },
  en: { orientation: 'Format', allOrientations: 'All', portrait: 'Portrait', landscape: 'Landscape', duration: 'Length', allDurations: 'All', short: 'Up to 15 sec', medium: '16–30 sec', long: '31+ sec', style: 'Style', allStyles: 'All', quick: 'Fast cuts', cinematic: 'Cinematic', collage: 'Collage', themes: 'Themes · Match any selected', travel: 'Travel', month: 'Month', year: 'Year', recap: 'Recap', todayVlog: 'Today Vlog', compatibleOnly: (count: number) => `Compatible only (${count})`, count: (shown: number, total: number) => `Showing ${shown} of ${total} templates`, reset: 'Clear filters' },
  ja: { orientation: '画面', allOrientations: 'すべて', portrait: '縦型', landscape: '横型', duration: '長さ', allDurations: 'すべて', short: '15秒以内', medium: '16–30秒', long: '31秒以上', style: 'スタイル', allStyles: 'すべて', quick: 'テンポよく', cinematic: '映画風', collage: 'コラージュ', themes: 'テーマ（複数選択可・いずれかに一致）', travel: '旅行', month: '月', year: '年間', recap: '振り返り', todayVlog: '今日のVlog', compatibleOnly: (count: number) => `対応のみ（${count}）`, count: (shown: number, total: number) => `${total}個中${shown}個を表示`, reset: 'クリア' },
} as const;

export function TemplateFilters({ value, onChange, locale, compact = false, resultCount, totalCount, compatibleCount }: {
  value: TemplateFiltersValue;
  onChange: (next: TemplateFiltersValue) => void;
  locale: Locale;
  compact?: boolean;
  resultCount?: number;
  totalCount?: number;
  compatibleCount?: number;
}) {
  const t = labels[locale];
  const active = hasTemplateFilters(value);
  const toggleTheme = (tag: ThemeTag) => onChange({
    ...value,
    themeTags: value.themeTags.includes(tag) ? value.themeTags.filter(item => item !== tag) : [...value.themeTags, tag],
  });
  return (
    <div className={compact ? `${css.filters} ${css.compact}` : css.filters}>
      {compatibleCount !== undefined && (
        <button
          type="button"
          className={css.compatibleToggle}
          data-testid="filter-compatible-only"
          aria-pressed={value.compatibleOnly}
          onClick={() => onChange({ ...value, compatibleOnly: !value.compatibleOnly })}
        >
          {t.compatibleOnly(compatibleCount)}
        </button>
      )}
      {compact && (
        <button type="button" className={css.compactReset} disabled={!active} onClick={() => onChange(DEFAULT_TEMPLATE_FILTERS)}>
          {t.reset}
        </button>
      )}
      <label>
        <span>{t.orientation}</span>
        <select aria-label={t.orientation} value={value.orientation}
          onChange={event => onChange({ ...value, orientation: event.currentTarget.value as TemplateFiltersValue['orientation'] })}>
          <option value="all">{t.allOrientations}</option>
          <option value="portrait">{t.portrait}</option>
          <option value="landscape">{t.landscape}</option>
        </select>
      </label>
      <label>
        <span>{t.duration}</span>
        <select aria-label={t.duration} value={value.duration}
          onChange={event => onChange({ ...value, duration: event.currentTarget.value as TemplateFiltersValue['duration'] })}>
          <option value="all">{t.allDurations}</option>
          <option value="short">{t.short}</option>
          <option value="medium">{t.medium}</option>
          <option value="long">{t.long}</option>
        </select>
      </label>
      <label>
        <span>{t.style}</span>
        <select aria-label={t.style} value={value.style}
          onChange={event => onChange({ ...value, style: event.currentTarget.value as TemplateFiltersValue['style'] })}>
          <option value="all">{t.allStyles}</option>
          <option value="quick">{t.quick}</option>
          <option value="cinematic">{t.cinematic}</option>
          <option value="collage">{t.collage}</option>
        </select>
      </label>
      <fieldset className={css.themeGroup}>
        <legend className={compact ? css.srOnly : css.themeLabel}>{t.themes}</legend>
        <div className={css.themes}>
          {(['travel', 'month', 'year', 'recap', 'today-vlog'] as const).map(tag => {
            const label = tag === 'today-vlog' ? t.todayVlog : t[tag];
            return <button key={tag} type="button" className={css.themeTag} aria-pressed={value.themeTags.includes(tag)} onClick={() => toggleTheme(tag)}>{label}</button>;
          })}
        </div>
      </fieldset>
      {resultCount !== undefined && totalCount !== undefined && <span className={css.count} aria-live="polite">{t.count(resultCount, totalCount)}</span>}
      {!compact && (
        <button type="button" disabled={!active} onClick={() => onChange(DEFAULT_TEMPLATE_FILTERS)}>
          {t.reset}
        </button>
      )}
    </div>
  );
}
