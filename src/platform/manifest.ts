import { BRAND } from '../config/brand';
import { dictionaries, LOCALE_PATH, type Locale } from '../i18n';

export const manifestResponse = (locale: Locale) =>
  new Response(
    JSON.stringify({
      name: BRAND,
      short_name: BRAND,
      description: dictionaries[locale].tagline,
      lang: locale,
      start_url: LOCALE_PATH[locale],
      scope: '/',
      display: 'standalone',
      background_color: '#000000',
      theme_color: '#000000',
      icons: [192, 512].map((size) => ({
        src: `/icons/icon-${size}.png`,
        sizes: `${size}x${size}`,
        type: 'image/png',
      })),
    }),
    { headers: { 'content-type': 'application/manifest+json' } },
  );
