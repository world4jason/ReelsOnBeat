import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LANGUAGE_KEY } from '../../src/config/storage';
import { LOCALE_PATH } from '../../src/core/locales';
import { homeLanguages, metadataFor } from '../../src/platform/metadata';

const fallback = metadataFor('en');
export const metadata: Metadata = {
  ...fallback,
  alternates: { languages: homeLanguages },
  openGraph: { ...fallback.openGraph, url: '/' },
};

// Run before the first paint, even on a static host. Only the destination loads the editor.
const redirect = `(() => {
  const paths = ${JSON.stringify(LOCALE_PATH)};
  function preferred() {
    try {
      const saved = localStorage.getItem(${JSON.stringify(LANGUAGE_KEY)});
      if (Object.hasOwn(paths, saved)) return saved;
    } catch {}
    return 'zh-Hant';
  }
  location.replace(paths[preferred()] + location.search + location.hash);
})();`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" style={{ background: 'black', colorScheme: 'dark' }}>
      {/* oxlint-disable-next-line nextjs/no-head-element -- run the redirect before displaying the fallback */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: redirect }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
