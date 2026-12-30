import '@fontsource/anton/latin-400.css';
import '../../app/globals.css';
import type { Viewport } from 'next';
import type { ReactNode } from 'react';
import type { Locale } from '../core/locales';

export { homeMetadata, metadataFor } from '../platform/metadata';

export const viewport: Viewport = { themeColor: '#000000', colorScheme: 'dark' };

export default function RootDocument({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale}>
      <body className="bg-black font-sans text-kit-text antialiased">
        {children}
      </body>
    </html>
  );
}
