import type { MetadataRoute } from 'next';
import { DOMAIN } from '../src/config/brand';
import { LOCALE_PATH } from '../src/i18n';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return Object.values(LOCALE_PATH).map((path) => ({ url: `https://${DOMAIN}${path}` }));
}
