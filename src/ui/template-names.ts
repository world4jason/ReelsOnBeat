import { localNames, type LocalId } from '../core/local-names';
import type { Dictionary, Locale } from '../i18n';
import type { TemplateId } from '../templates/contract';

const KEYS = {
  cinema: 'templateCinema',
  calling: 'templateCalling',
  flash: 'templateFlash',
  polaroid: 'templatePolaroid',
  film: 'templateFilm',
  grid: 'templateGrid',
  months: 'templateMonths',
  timeline: 'templateTimeline',
  nest: 'templateNest',
  pairs: 'templatePairs',
  pile: 'templatePile',
  rollover: 'templateRollover',
  mosaic: 'templateMosaic',
  portal: 'templatePortal',
  sticker: 'templateSticker',
} as const satisfies Record<Exclude<TemplateId, LocalId>, keyof Dictionary>;

const LOCALIZED_NAMES: Record<Exclude<Locale, 'zh-Hant'>, Partial<Record<LocalId, string>>> = {
  'zh-Hans': {
    credits: '年度片尾字幕',
    'year-finale': '跨年双影',
    'wild-travel': '山野旅影',
    'dtmf-grid': '九宫回忆',
    'camera-roll': '打开相机胶卷',
    'year-dump': '年度拼贴',
    'end-roll': '片尾名单',
    'travel-record': '旅途记录',
    'photo-dump': '照片快剪',
    'love-film': '爱情胶片',
    'season-end': '这一季的结尾',
    'film-trip': '电影旅途',
    'pop-grid': '跳格相册',
    'here-with-me': '在我身边',
    'travel-2025': '旅行年鉴',
    'city-moments': '城市片刻',
    'thank-year': '谢谢这一年',
    'plane-window': '飞向远方',
    'month-book': '十二月历',
    'retro-play': '复古放映室',
    'city-recap': '城市旅志',
    'keep-smiling': '永远微笑',
  },
  en: {
    credits: 'Year-End Credits',
    'year-finale': 'Year Finale',
    'wild-travel': 'Wilderness Travel',
    'dtmf-grid': 'Memory Grid',
    'camera-roll': 'Camera Roll',
    'year-dump': 'Year in Photos',
    'end-roll': 'End Roll',
    'travel-record': 'Travel Diary',
    'photo-dump': 'Photo Dump',
    'love-film': 'Love Story Film',
    'season-end': 'Season Finale',
    'film-trip': 'Cinematic Journey',
    'pop-grid': 'Pop Grid',
    'here-with-me': 'Here With Me',
    'travel-2025': 'Travel Yearbook',
    'city-moments': 'City Moments',
    'thank-year': 'Thank You, Year',
    'plane-window': 'Window Seat',
    'month-book': 'Month by Month',
    'retro-play': 'Retro Screening',
    'city-recap': 'City Recap',
    'keep-smiling': 'Keep Smiling',
  },
  ja: {
    credits: '年間エンドクレジット',
    'year-finale': '年越しの記録',
    'wild-travel': '山と旅の記録',
    'dtmf-grid': '思い出グリッド',
    'camera-roll': 'カメラロール',
    'year-dump': '1年のコラージュ',
    'end-roll': 'エンドロール',
    'travel-record': '旅の記録',
    'photo-dump': 'フォトダンプ',
    'love-film': '恋のフィルム',
    'season-end': '季節の終わり',
    'film-trip': '映画のような旅',
    'pop-grid': 'ポップグリッド',
    'here-with-me': 'そばにいて',
    'travel-2025': '旅のイヤーブック',
    'city-moments': '街のひととき',
    'thank-year': 'ありがとう、今年',
    'plane-window': '窓の外へ',
    'month-book': '12か月の記録',
    'retro-play': 'レトロ上映室',
    'city-recap': '街の旅日記',
    'keep-smiling': '笑顔のままで',
  },
};

export const templateName = (locale: Locale, t: Dictionary, id: TemplateId) => {
  if (Object.hasOwn(localNames, id)) {
    const localId = id as LocalId;
    return locale === 'zh-Hant' ? localNames[localId] : LOCALIZED_NAMES[locale][localId] ?? localNames[localId];
  }
  return t[KEYS[id as keyof typeof KEYS]];
};
