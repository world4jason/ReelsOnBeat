export type InApp = 'threads' | 'instagram' | 'facebook' | 'line' | 'wechat' | 'xiaohongshu' | 'tiktok';

// Ordered: Threads is checked before Instagram.
const IN_APP: readonly (readonly [InApp, RegExp])[] = [
  ['threads', /Barcelona/],
  ['instagram', /Instagram/],
  ['facebook', /FBAN|FBAV|FB_IAB/],
  ['line', /\bLine\//],
  ['wechat', /MicroMessenger/],
  // UNVERIFIED on a real device.
  ['xiaohongshu', /xhsdiscover|XiaoHongShu/i],
  ['tiktok', /musical_ly|BytedanceWebview|TikTok/i],
];

export const detectInApp = (ua: string): InApp | null => IN_APP.find(([, pattern]) => pattern.test(ua))?.[0] ?? null;

/** An iPhone or iPad, in any browser or app. */
export function isIos() {
  const ua = navigator.userAgent;
  // iPadOS calls itself a Mac.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** Safari itself on an iPhone or iPad: not another browser and not a web view inside an app. */
export function isIosSafari() {
  const ua = navigator.userAgent;
  return isIos() && /Version\/.*Safari\//.test(ua) && !detectInApp(ua);
}

/** Opened from the Home Screen. */
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** LINE opens an address carrying this parameter in the phone's own browser. */
export function lineExternalUrl(href: string) {
  const url = new URL(href);
  url.searchParams.set('openExternalBrowser', '1');
  return url.href;
}
