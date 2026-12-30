import type { Locale } from '../../i18n';
import type { TemplateId } from '../../templates/contract';
import css from './template-filters.module.css';

export type TemplateStyle = 'quick' | 'cinematic' | 'collage';

export type TemplateFiltersValue = {
  orientation: 'all' | 'portrait' | 'landscape';
  duration: 'all' | 'short' | 'medium' | 'long';
  style: 'all' | TemplateStyle;
};

export type TemplateFilterItem = { orientation: 'portrait' | 'landscape'; durationSeconds: number; style: TemplateStyle };

export const DEFAULT_TEMPLATE_FILTERS: TemplateFiltersValue = { orientation: 'all', duration: 'all', style: 'all' };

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
  rollover: 'collage', sticker: 'collage', portal: 'collage', mosaic: 'collage',
  flash: 'quick', polaroid: 'cinematic', film: 'cinematic', grid: 'collage',
  months: 'collage', timeline: 'quick',
};

export function templateStyle(id: TemplateId): TemplateStyle {
  return styleByTemplate[id];
}

export function hasTemplateFilters(value: TemplateFiltersValue) {
  return value.orientation !== 'all' || value.duration !== 'all' || value.style !== 'all';
}

export function matchesTemplateFilters(value: TemplateFiltersValue, item: TemplateFilterItem) {
  if (value.orientation !== 'all' && value.orientation !== item.orientation) return false;
  if (value.style !== 'all' && value.style !== item.style) return false;
  if (value.duration === 'short' && item.durationSeconds > 15) return false;
  if (value.duration === 'medium' && (item.durationSeconds <= 15 || item.durationSeconds > 30)) return false;
  if (value.duration === 'long' && item.durationSeconds <= 30) return false;
  return true;
}

const labels = {
  'zh-Hant': { orientation: '畫面', allOrientations: '全部', portrait: '直式', landscape: '橫式', duration: '片長', allDurations: '全部', short: '15 秒內', medium: '16–30 秒', long: '31 秒以上', style: '風格', allStyles: '全部', quick: '快剪', cinematic: '電影感', collage: '拼貼', reset: '清除篩選' },
  'zh-Hans': { orientation: '画面', allOrientations: '全部', portrait: '竖版', landscape: '横版', duration: '时长', allDurations: '全部', short: '15 秒内', medium: '16–30 秒', long: '31 秒以上', style: '风格', allStyles: '全部', quick: '快剪', cinematic: '电影感', collage: '拼贴', reset: '清除筛选' },
  en: { orientation: 'Format', allOrientations: 'All', portrait: 'Portrait', landscape: 'Landscape', duration: 'Length', allDurations: 'All', short: 'Up to 15 sec', medium: '16–30 sec', long: '31+ sec', style: 'Style', allStyles: 'All', quick: 'Fast cuts', cinematic: 'Cinematic', collage: 'Collage', reset: 'Clear filters' },
  ja: { orientation: '画面', allOrientations: 'すべて', portrait: '縦型', landscape: '横型', duration: '長さ', allDurations: 'すべて', short: '15秒以内', medium: '16–30秒', long: '31秒以上', style: 'スタイル', allStyles: 'すべて', quick: 'テンポよく', cinematic: '映画風', collage: 'コラージュ', reset: 'クリア' },
} as const;

export function TemplateFilters({ value, onChange, locale, compact = false }: {
  value: TemplateFiltersValue;
  onChange: (next: TemplateFiltersValue) => void;
  locale: Locale;
  compact?: boolean;
}) {
  const t = labels[locale];
  const active = hasTemplateFilters(value);
  return (
    <div className={compact ? `${css.filters} ${css.compact}` : css.filters}>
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
      <button type="button" disabled={!active} onClick={() => onChange(DEFAULT_TEMPLATE_FILTERS)}>
        {t.reset}
      </button>
    </div>
  );
}
