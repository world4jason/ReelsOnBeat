// Any mention of the export button or of a download counts, so a doubtful file waits its turn as an export.
const exportsVideo = /waitForEvent\('download'|helpers\/export|製作影片/;

/**
 * What a Playwright run needs, from its arguments and the source of each test file. Playwright matches a filter against
 * the absolute path, so one that is also the name of the checkout selects the whole suite.
 */
export function classify(args, files) {
  const flags = args.filter(arg => arg.startsWith('-'));
  const filters = args.filter(arg => !arg.startsWith('-'));
  const known = flags.every(flag => /^--(project|workers|repeat-each|reporter|output|max-failures|timeout)=/.test(flag));
  if (!known) return { kind: 'export', background: false };
  if (!filters.length) return { kind: 'export', background: true };
  const patterns = filters.map(filter => new RegExp(filter.replace(/(:\d+)+$/, ''), 'i'));
  const chosen = Object.keys(files).filter(file => patterns.some(pattern => pattern.test(file)));
  const light = chosen.length > 0 && !chosen.some(file => exportsVideo.test(files[file]));
  return { kind: light ? 'light' : 'export', background: chosen.length === Object.keys(files).length };
}
