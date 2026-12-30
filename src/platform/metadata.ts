import type { Metadata } from 'next';
import { BRAND, DOMAIN } from '../config/brand';
import { dictionaries, LOCALE_PATH, type Locale } from '../i18n';

/** The language of a shared link's card, as Open Graph writes it. */
const OG_LOCALE: Record<Locale, string> = { 'zh-Hant': 'zh_TW', 'zh-Hans': 'zh_CN', en: 'en_US', ja: 'ja_JP' };

/** What every document shares. Each language has its own root layout, so `<html lang>` is right in the file. */
export const metadataFor = (locale: Locale): Metadata => ({
  metadataBase: new URL(`https://${DOMAIN}`),
  title: BRAND,
  description: dictionaries[locale].tagline,
  // What a link shows when it is shared on Threads, Instagram or LINE: the top of the home page.
  openGraph: {
    type: 'website',
    siteName: BRAND,
    title: BRAND,
    description: dictionaries[locale].tagline,
    url: LOCALE_PATH[locale],
    locale: OG_LOCALE[locale],
    images: [{ url: `/og/${locale.toLowerCase()}.jpg`, width: 1200, height: 630, alt: BRAND }],
  },
  twitter: { card: 'summary_large_image' },
});

export const homeLanguages = { ...LOCALE_PATH, 'x-default': '/' };

/** Tells a search engine which address is which language. For the home pages only: each names the others. */
export const homeMetadata = (locale: Locale): Metadata => ({
  title: `${dictionaries[locale].homeTitle} | ${BRAND}`,
  description: dictionaries[locale].homeDescription,
  alternates: {
    canonical: LOCALE_PATH[locale],
    languages: homeLanguages,
  },
});
