/**
 * Cuts the two web fonts down to the characters the site prints, into `public/fonts/`. A development step: the
 * source files are not in the repository. Download them (URLs below) into a folder of their own and run
 *
 *   bun run fonts <folder> [<folder>...]
 *
 * Run it again after changing a dictionary; `e2e/pages.pw.ts` fails until the new characters are in.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import subsetFont from 'subset-font';

const root = join(import.meta.dirname, '..');

const WENKAI = 'https://github.com/lxgw';
const SERIF = 'https://raw.githubusercontent.com/google/fonts/main/ofl/instrumentserif';

/** All under the SIL Open Font License 1.1; the licence texts are beside the output. */
const SOURCES = [
  {
    out: 'wenkai-tc',
    file: 'LXGWWenKaiTC-Medium.ttf',
    url: `${WENKAI}/LxgwWenKaiTC/releases/download/v1.530/LXGWWenKaiTC-Medium.ttf`,
    sha256: '649efd8516f42d36eacc05480d5dbd2713fb28fbd2bbee8ea76fc40875045c49',
    // English headings are set in this face too.
    dictionaries: ['zh-Hant', 'en'],
  },
  {
    // Its reserved names may stay on a subset made for web delivery only; see `WenKai-OFL.txt`.
    out: 'wenkai-sc',
    file: 'LXGWWenKai-Medium.ttf',
    url: `${WENKAI}/LxgwWenKai/releases/download/v1.530/LXGWWenKai-Medium.ttf`,
    sha256: 'f4b8a34d1f838fe411540cb7c97b1c384ac9738a876c4104500bc42508b2312a',
    dictionaries: ['zh-Hans'],
  },
  {
    out: 'instrument-serif',
    file: 'InstrumentSerif-Regular.ttf',
    url: `${SERIF}/InstrumentSerif-Regular.ttf`,
    sha256: '498efd461f6ddfcb7a111bf9a565709d2085d48201d501ead960d93e84ffbb88',
  },
  {
    out: 'instrument-serif-italic',
    file: 'InstrumentSerif-Italic.ttf',
    url: `${SERIF}/InstrumentSerif-Italic.ttf`,
    sha256: '08939b8bdf534afec24ae0ef5e03f948940cd9a8fe08e7fecbad040e62327385',
  },
];

// Digits, Latin letters, the brand, the domain and the year are all inside printable ASCII.
const ASCII = String.fromCharCode(...Array.from({ length: 95 }, (_, i) => 32 + i));
const LATIN_MARKS = '·–—‘’“”…';
// Punctuation a dictionary may gain, and the names of the two scripts on the language switch.
const CJK_MARKS = `${LATIN_MARKS}⋯→←，。、！？：；（）「」『』《》／～繁简簡`;

/** Every character of the dictionary's source, which holds every string it can produce. */
const charactersOf = (locale: string) => readFileSync(join(root, 'src', 'i18n', `${locale}.ts`), 'utf8');

const folders = process.argv.slice(2);
if (folders.length === 0) {
  console.error('usage: bun run fonts <folder with the source TTFs> [<folder>...]');
  for (const { file, url } of SOURCES) console.error(`  ${file}  ${url}`);
  process.exit(1);
}

const out = join(root, 'public', 'fonts');
mkdirSync(out, { recursive: true });
for (const source of SOURCES) {
  const path = folders.map((folder) => join(folder, source.file)).find((candidate) => existsSync(candidate));
  if (!path) throw new Error(`${source.file} is not in ${folders.join(', ')}; download it from ${source.url}`);
  const font = readFileSync(path);
  const sha256 = createHash('sha256').update(font).digest('hex');
  if (sha256 !== source.sha256) throw new Error(`${path} has SHA-256 ${sha256}, expected ${source.sha256}`);

  const wanted = source.dictionaries
    ? ASCII + CJK_MARKS + source.dictionaries.map(charactersOf).join('')
    : ASCII + LATIN_MARKS;
  const text = [...new Set(wanted)].filter((character) => character >= ' ').join('');
  const target = join(out, `${source.out}.woff2`);
  writeFileSync(target, await subsetFont(font, text, { targetFormat: 'woff2', preserveNameIds: [13, 14] }));
  console.log(`${source.out.padEnd(24)} ${[...text].length} characters asked, ${(statSync(target).size / 1024).toFixed(1)} KB`);
}
