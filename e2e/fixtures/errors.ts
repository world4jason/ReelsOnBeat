/**
 * WebKit reports a load that a navigation cut short as an error. The home page is still fetching and decoding its
 * sample photos when a test leaves it at once, so these two messages say nothing about the page.
 * Playwright splits WebKit's text at its first colon into the error's name and message.
 */
const CUT_SHORT = /^(?:Fetch API cannot load \S+\/samples\/\d+\.webp|Cannot load blob:\S+) due to access control checks\.$/;

export const cutShort = (error: Error | string) =>
  CUT_SHORT.test(typeof error === 'string' ? error : `${error.name}:${error.message}`);
