/** Supported interface locales. */
export const LOCALES = ['zh-Hant', 'zh-Hans', 'en', 'ja'] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_PATH: Record<Locale, string> = {
  'zh-Hant': '/zh-tw',
  'zh-Hans': '/zh-cn',
  en: '/en',
  ja: '/ja',
};

export const LANGUAGE_NAMES: Record<Locale, string> = {
  'zh-Hant': '繁體中文',
  'zh-Hans': '简体中文',
  en: 'English',
  ja: '日本語',
};
