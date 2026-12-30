import { LANGUAGE_NAMES, LOCALE_PATH, LOCALES } from '../../src/core/locales';

export default function Page() {
  return (
    <noscript>
      <nav aria-label="Language" style={{ maxWidth: 416, margin: '12vh auto', font: '600 16px system-ui' }}>
        {LOCALES.map((locale) => (
          <a
            key={locale}
            lang={locale}
            href={LOCALE_PATH[locale]}
            style={{ display: 'block', padding: 16, color: '#f5f5f5', borderBottom: '1px solid #363636', textDecoration: 'none' }}
          >
            {LANGUAGE_NAMES[locale]}
          </a>
        ))}
      </nav>
    </noscript>
  );
}
