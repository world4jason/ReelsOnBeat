import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND, INSTAGRAM_URL, ISSUES_URL, SOURCE_URL } from '../../config/brand';
import { PROMO_SAMPLES, SAMPLE_LICENCE, TRIAL_EXTRA_SAMPLES, UNSPLASH_SAMPLES } from '../../config/samples';
import { dictionaries, LOCALE_PATH, type Locale } from '../../i18n';
import Icon from '../Icon';

// Read while the static page is built, so the notices are the ones that ship with the installed versions.
const read = (...path: string[]) => readFileSync(join(process.cwd(), ...path), 'utf8').trim();
const notice = (file: string) => read('node_modules', file);
/** The web fonts that are cut from sources outside the packages; their licences ship beside them. */
const fontNotice = (file: string) => read('public', 'fonts', file);
const copyrightLine = (text: string) => text.split('\n').find((line) => line.startsWith('Copyright'))!;

/** The licence of the site's own code, see `LICENSE.md`. */
const SITE_LICENCE = 'https://polyformproject.org/licenses/noncommercial/1.0.0/';

const MEDIABUNNY_VERSION: string = JSON.parse(notice('mediabunny/package.json')).version;
const MEDIABUNNY_SOURCE = `https://github.com/Vanilagy/mediabunny/tree/v${MEDIABUNNY_VERSION}`;

/** Every holder and reserved name, which some of the notices spread over several lines. */
const ownerLines = (text: string) => text.slice(0, text.search(/\n\s*\n|\nThis Font Software/)).split('\n').map((line) => line.trim()).join(' ');

/** Drawn into videos only. */
const TITLE_FACES = [
  ['EB Garamond', 'eb-garamond'], ['Figtree', 'figtree'], ['Fira Sans Extra Condensed', 'fira-sans-extra-condensed'],
  ['Kaushan Script', 'kaushan-script'], ['Mr Dafoe', 'mr-dafoe'], ['Ms Madi', 'ms-madi'],
  ['Protest Revolution', 'protest-revolution'], ['Racing Sans One', 'racing-sans-one'], ['Rubik', 'rubik'],
  ['Source Serif 4', 'source-serif-4'], ['Square Peg', 'square-peg'],
  ['Bebas Neue', 'bebas-neue'], ['Bodoni Moda', 'bodoni-moda'], ['Caveat', 'caveat'],
  ['Cookie', 'cookie'], ['Dancing Script', 'dancing-script'], ['Kalam', 'kalam'],
  ['Pacifico', 'pacifico'], ['Permanent Marker', 'permanent-marker'], ['Sacramento', 'sacramento'],
  ['Satisfy', 'satisfy'], ['Shadows Into Light', 'shadows-into-light'],
  ['UnifrakturMaguntia', 'unifrakturmaguntia'], ['Yellowtail', 'yellowtail'],
] as const;

export default function LicensesScreen({ locale }: { locale: Locale }) {
  const t = dictionaries[locale];
  const mit = notice('react/LICENSE');
  const copyrights = [
    ['React', copyrightLine(mit)],
    ['Next.js', copyrightLine(notice('next/license.md'))],
    ['dnd kit', 'Copyright (c) 2021, Claudéric Demers'],
  ];
  const full = 'overflow-x-auto pt-3 text-xs leading-relaxed whitespace-pre-wrap text-kit-text-2 wrap-anywhere';
  const section = 'border-t border-kit-line py-5';
  const heading = 'text-lg font-semibold';
  // One licence text covers all the fonts; what differs is who holds each.
  const ofl = fontNotice('WenKai-OFL.txt');
  const fonts = [
    ['Anton', [copyrightLine(notice('@fontsource/anton/LICENSE'))]],
    ...TITLE_FACES.map(([name, id]) => [name, [ownerLines(notice(`@fontsource/${id}/LICENSE`))]] as const),
    [
      'LXGW WenKai, LXGW WenKai TC',
      [...ofl.split('\n').filter((line) => line.startsWith('Copyright')), copyrightLine(fontNotice('WenKaiTC-OFL.txt'))],
    ],
    ['Instrument Serif', [copyrightLine(fontNotice('InstrumentSerif-OFL.txt'))]],
    ['League Spartan', [copyrightLine(fontNotice('LeagueSpartan-OFL.txt'))]],
    ['Amatic SC', [copyrightLine(fontNotice('AmaticSC-OFL.txt'))]],
  ] as const;
  return (
    <main lang={locale} className="min-h-dvh text-[15px] leading-relaxed">
      <div className="mx-auto max-w-xl px-4 pt-1 pb-8">
        <a href={LOCALE_PATH[locale]} className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 font-semibold active:opacity-60">
          <Icon name="chevronLeft" className="size-5" />
          {t.backHome.replace('{brand}', BRAND)}
        </a>
        <h1 className="pt-3 pb-5 text-2xl leading-tight font-bold">{t.licensesTitle}</h1>

        <section className={section}>
          <h2 className={`${heading} pb-2`}>{t.privacyHeading}</h2>
          <p>{t.privacyBody}</p>
          <p className="pt-2">{t.privacyTrackingBody}</p>
        </section>

        <section className={section}>
          <h2 className={`${heading} pb-2`}>{t.privacyStorageHeading}</h2>
          <p>{t.privacyStorageBody}</p>
        </section>

        <section className={section}>
          <h2 className={`${heading} pb-2`}>{t.privacyAIHeading}</h2>
          <p>{t.privacyAI}</p>
        </section>

        <section className={section}>
          <h2 className={`${heading} pb-2`}>{t.privacyMusicHeading}</h2>
          <p>{t.privacyMusicBody}</p>
          <p className="pt-2">{t.privacyMusicDetails}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2 pt-2">
            <a className="text-kit-blue hover:underline" href="https://creativecommons.org/licenses/by/4.0/">{t.privacyMusicLicense}</a>
            <a className="text-kit-blue hover:underline" href="https://incompetech.com/music/royalty-free/index.html">{t.privacyMusicSource}</a>
          </div>
        </section>

        <section className={section}>
          <h2 className={`${heading} pb-2`}>{t.privacyContactHeading}</h2>
          <p>{t.privacyContactBody}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2 pt-2">
            <a className="text-kit-blue hover:underline" href={ISSUES_URL}>{t.privacyGitHub}</a>
            <a className="text-kit-blue hover:underline" href={INSTAGRAM_URL}>{t.privacyInstagram}</a>
          </div>
        </section>

        <section className={section}>
          <h2 className={`${heading} pb-2`}>{t.sourceLink}</h2>
          <p>{t.sourcePublic}</p>
          <a className="wrap-anywhere text-kit-blue hover:underline" href={SOURCE_URL}>
            {SOURCE_URL}
          </a>
          <p className="pt-2">
            {t.sourceTermsBefore}
            <a className="text-kit-blue hover:underline" href={SITE_LICENCE}>
              PolyForm Noncommercial License 1.0.0
            </a>
            {t.sourceTermsAfter}
          </p>
          <p className="pt-2 wrap-anywhere">{read('LICENSE.md').split('\n')[0]}</p>
          <p className="pt-2">{t.sourceOthers}</p>
        </section>

        <section className={section}>
          <h2 className={heading}>Mediabunny {MEDIABUNNY_VERSION}</h2>
          <p>
            <a className="text-kit-blue hover:underline" href="https://www.mozilla.org/MPL/2.0/">
              Mozilla Public License 2.0 (MPL-2.0)
            </a>
          </p>
          <p className="pt-2">{t.mediabunnySource}</p>
          <a className="wrap-anywhere text-kit-blue hover:underline" href={MEDIABUNNY_SOURCE}>
            {MEDIABUNNY_SOURCE}
          </a>
        </section>

        <section className={section}>
          <h2 className={heading}>Unsplash</h2>
          <p><a className="text-kit-blue hover:underline" href={SAMPLE_LICENCE}>Unsplash License</a></p>
          <ul className="pt-2 text-sm">
            {[...UNSPLASH_SAMPLES, ...TRIAL_EXTRA_SAMPLES].map(({ id, author, source }) => (
              <li key={id} className="pt-1 break-words">{author}: <a className="text-kit-blue hover:underline" href={source}>{source}</a></li>
            ))}
          </ul>
        </section>

        <section className={section}>
          <h2 className={heading}>Recap Studio · {locale === 'en' ? 'Promo photos' : locale === 'ja' ? 'プロモーション写真' : locale === 'zh-Hans' ? '宣传片照片' : '宣傳片照片'} v31</h2>
          <p className="pt-2 text-sm">{PROMO_SAMPLES.map(({ original }) => original).join(' · ')}</p>
        </section>

        <section className={section}>
          <h2 className={heading}>{fonts.map(([name]) => name).join(' · ')}</h2>
          <p>SIL Open Font License 1.1 (OFL-1.1)</p>
          <ul className="pt-2 text-sm">
            {fonts.map(([name, lines]) => (
              <li key={name} className="pt-1 break-words">
                {name}: {lines.join(' ')}
              </li>
            ))}
          </ul>
          <pre className={full}>{ofl.slice(ofl.indexOf('This Font Software is licensed'))}</pre>
        </section>

        <section className={section}>
          <h2 className={heading}>React · Next.js · dnd kit</h2>
          <p>MIT License</p>
          <ul className="pt-2 text-sm">
            {copyrights.map(([name, line]) => (
              <li key={name}>
                {name}: {line}
              </li>
            ))}
          </ul>
          <pre className={full}>{mit.slice(mit.indexOf('Permission'))}</pre>
        </section>
      </div>
    </main>
  );
}
