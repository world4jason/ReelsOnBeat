// Unknown helper calls and indirect button clicks must keep the export slot.
// Strip only read-only assertions and the editor's assertion-only locator.
const originalMarker = /waitForEvent\('download'|helpers\/export|製作影片/;
const exportMarker = /helpers\/export|製作影片|開始匯出|waitForEvent\s*\(\s*['"]download|\bstartExport\b|\bexportVideo\b/;

function needsExport(source, lines) {
  const code = source
    .replace(/expect\(page\.getByRole\('button', \{ name: '製作影片'(?:, exact: true)? \}\)\)\.to(?:BeEnabled|BeDisabled|BeVisible|HaveCount)\(/g, '')
    .replace(/expect\(make\(page\)\)\.to(?:BeEnabled|BeDisabled|BeVisible|HaveCount)\(/g, '');
  const clean = /\bmake\b/.test(code.replace(/^const make = .*$/m, '')) ? code :
    code.replace(/^const make = \(page: Page\) => page\.getByRole\('button', \{ name: '製作影片' \}\);$/m, '');
  if (!exportMarker.test(clean)) return false;
  if (lines.includes(undefined)) return true;
  // Ignore only complete, unselected top-level tests. Shared helpers,
  // hooks and ambiguous locations still count for every selection.
  const remaining = clean.split('\n');
  const found = new Set();
  for (let i = 0; i < remaining.length; i++) {
    if (!/^test\(.*async .*=> \{$/.test(remaining[i])) continue;
    const end = remaining.indexOf('});', i + 1);
    if (end < 0) return true;
    if (lines.includes(i + 1)) found.add(i + 1);
    else remaining.fill('', i, end + 1);
    i = end;
  }
  return lines.some(line => !found.has(line)) || exportMarker.test(remaining.join('\n'));
}

export function classify(args, files, original = false) {
  const flags = args.filter(arg => arg.startsWith('-'));
  const filters = args.filter(arg => !arg.startsWith('-'));
  const known = flags.every(flag => /^--(project|workers|repeat-each|reporter|output|max-failures|timeout)=/.test(flag));
  if (!known) return { kind: 'export', background: false };
  if (!filters.length) return { kind: 'export', background: true };
  const patterns = filters.map(filter => {
    const match = filter.match(/:(\d+)(?::\d+)?$/);
    return { pattern: new RegExp(filter.replace(/(:\d+)+$/, ''), 'i'), line: match ? Number(match[1]) : undefined };
  });
  const chosen = Object.keys(files).filter(file => patterns.some(({ pattern }) => pattern.test(file)));
  const light = chosen.length > 0 && !chosen.some(file => original ? originalMarker.test(files[file]) :
    needsExport(files[file], patterns.filter(({ pattern }) => pattern.test(file)).map(item => item.line)));
  return { kind: light ? 'light' : 'export', background: chosen.length === Object.keys(files).length };
}
