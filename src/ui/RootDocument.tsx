import '@fontsource/bebas-neue/latin-400.css';
import '@fontsource/bodoni-moda/latin-400.css';
import '@fontsource/bodoni-moda/latin-700.css';
import '@fontsource/caveat/latin-700.css';
import '@fontsource/cookie/latin-400.css';
import '@fontsource/dancing-script/latin-700.css';
import '@fontsource/kalam/latin-700.css';
import '@fontsource/pacifico/latin-400.css';
import '@fontsource/permanent-marker/latin-400.css';
import '@fontsource/sacramento/latin-400.css';
import '@fontsource/satisfy/latin-400.css';
import '@fontsource/shadows-into-light/latin-400.css';
import '@fontsource/unifrakturmaguntia/latin-400.css';
import '@fontsource/yellowtail/latin-400.css';
import '@fontsource/anton/latin-400.css';
import '@fontsource/eb-garamond/latin-400.css';
import '@fontsource/figtree/latin-300.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-900.css';
import '@fontsource/fira-sans-extra-condensed/latin-900.css';
import '@fontsource/kaushan-script/latin-400.css';
import '@fontsource/mr-dafoe/latin-400.css';
import '@fontsource/ms-madi/latin-400.css';
import '@fontsource/protest-revolution/latin-400.css';
import '@fontsource/racing-sans-one/latin-400.css';
import '@fontsource/rubik/latin-700.css';
import '@fontsource/rubik/latin-700-italic.css';
import '@fontsource/source-serif-4/latin-800.css';
import '@fontsource/square-peg/latin-400.css';
import '../../app/globals.css';
import type { Viewport } from 'next';
import type { ReactNode } from 'react';
import type { Locale } from '../core/locales';

export { homeMetadata, metadataFor } from '../platform/metadata';

// Public site identifier from Cloudflare Web Analytics. Without it no script is loaded.
const analyticsToken = process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN;

export const viewport: Viewport = { themeColor: '#000000', colorScheme: 'dark' };

export default function RootDocument({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="bg-black font-sans text-kit-text antialiased">
        {children}
        {analyticsToken && (
          <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon={JSON.stringify({ token: analyticsToken })} />
        )}
      </body>
    </html>
  );
}
