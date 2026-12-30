import type { Metadata } from 'next';
import { BRAND } from '../src/config/brand';
import { LOCALES, LOCALE_PATH } from '../src/core/locales';
import { dictionaries } from '../src/i18n';
import Icon from '../src/ui/Icon';
import RootDocument, { metadataFor } from '../src/ui/RootDocument';

export const metadata: Metadata = metadataFor('zh-Hant');
export { viewport } from '../src/ui/RootDocument';

/** One static page answers every unknown address, so it speaks all supported languages. */
export default function NotFound() {
  return (
    <RootDocument locale="zh-Hant">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
        <h1 className="pb-6 text-center text-5xl font-bold tracking-tight">404</h1>
        <div className="divide-y divide-kit-line overflow-hidden rounded-xl bg-kit-surface-2">
          {LOCALES.map((locale) => (
            <section key={locale} lang={locale} className="px-4 pt-4 pb-1">
              <h2 className="text-base font-semibold">{dictionaries[locale].notFound}</h2>
              <a href={LOCALE_PATH[locale]} className="flex min-h-11 items-center justify-between text-sm font-semibold text-kit-blue active:opacity-60">
                {dictionaries[locale].backHome.replace('{brand}', BRAND)}
                <Icon name="chevronRight" className="size-4" />
              </a>
            </section>
          ))}
        </div>
      </main>
    </RootDocument>
  );
}
