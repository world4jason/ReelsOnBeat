/** Accept only an explicitly named loopback host for a local benchmark page. */
export function localAppUrl(value) {
  const message = 'Pass a local URL such as http://127.0.0.1:3248/zh-tw';
  if (typeof value !== 'string') throw Error(message);
  const authority = value.match(/^https?:\/\/([^/?#]*)/iu)?.[1];
  if (!authority || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/iu.test(authority)) throw Error(message);
  let url;
  try { url = new URL(value); }
  catch { throw Error(message); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname.toLowerCase())) throw Error(message);
  return url.href;
}
