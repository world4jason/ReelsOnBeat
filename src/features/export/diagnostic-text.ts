import { detectInApp } from '../../platform/env';

type CodecSupport = 'supported' | 'unsupported' | 'unknown';

type DiagnosticInput = {
  quality: number;
  progress: number;
  stage: string;
  assetNumber?: number;
  codecSupport: CodecSupport;
  error: unknown;
  frame?: number;
};

// Browser and media errors may contain a filename, URL, or text from a user's
// project. Copy only exact messages that this application itself creates.
const SAFE_MESSAGES = new Set([
  'cannot read an item',
  'the encoder stopped answering',
  'Missing video sample timing',
  'Video decoder was closed',
  'Video has no decodable video track',
  'Video has no duration',
  'Cannot create preview canvas',
  'Cannot decode video frame',
  'Video frame does not cover requested time',
  'Cannot decode requested video frame',
  'Cannot load music',
  'Cannot load adjusted music',
  'Missing soundtrack',
  'Empty soundtrack',
  'Invalid soundtrack duration',
  'Video encoder could not meet the 18 Mbps video limit',
]);

const SAFE_NAMES = new Set([
  'Error', 'TypeError', 'RangeError', 'AbortError', 'NotSupportedError',
  'EncodingError', 'DataError', 'InvalidStateError', 'OperationError',
  'QuotaExceededError', 'SecurityError', 'NetworkError', 'EncoderError',
  'AssetError',
]);

const SAFE_STAGES = new Set(['check', 'setup', 'music', 'asset', 'frame', 'finalize']);

function numberInRange(value: number | undefined, min: number, max: number): string {
  return value !== undefined && Number.isSafeInteger(value) && value >= min && value <= max
    ? String(value) : 'unknown';
}

function safeVersion(ua: string, pattern: RegExp): string | null {
  const match = ua.match(pattern);
  return match ? match[1].replaceAll('_', '.') : null;
}

function environment(): string[] {
  let ua = '';
  let touch = 0;
  try {
    ua = typeof navigator.userAgent === 'string' ? navigator.userAgent : '';
    touch = navigator.maxTouchPoints;
  } catch { /* The diagnostic remains useful when browser metadata is unavailable. */ }

  const android = safeVersion(ua, /\bAndroid ([0-9]{1,2}(?:\.[0-9]{1,2}){0,2})\b/);
  const ios = safeVersion(ua, /\b(?:iPhone|iPad|iPod).*?\bOS ([0-9]{1,2}(?:_[0-9]{1,2}){0,2})\b/);
  const mac = safeVersion(ua, /\bMac OS X ([0-9]{1,2}(?:_[0-9]{1,2}){0,2})\b/);
  const windows = safeVersion(ua, /\bWindows NT ([0-9]{1,2}(?:\.[0-9]{1,2})?)\b/);
  // Recognize manufacturer model formats only. A general Android UA field can
  // contain arbitrary user text and must not be copied into a report.
  const androidModel = android && /\b(?:Pixel [1-9][0-9]?(?: Pro(?: XL)?|a| XL)?|SM-[A-Z0-9]{3,10}|XQ-[A-Z0-9]{4,8})\b/.exec(ua)?.[0];
  const os = android ? `Android ${android}` : ios ? `iOS ${ios}`
    : /\bMacintosh\b/.test(ua) && touch > 1 ? 'iPadOS (version unknown)'
      : mac ? `macOS ${mac}` : windows ? `Windows ${windows}` : 'unknown';
  const device = /\biPhone\b/.test(ua) ? 'iPhone (model unknown)'
    : /\biPad\b/.test(ua) || /\bMacintosh\b/.test(ua) && touch > 1 ? 'iPad (model unknown)'
      : android ? `${/\bMobile\b/.test(ua) ? 'Android phone' : 'Android device'} (${androidModel || 'model unknown'})`
        : 'unknown';

  const browser = [
    ['Edge', /\bEdg(?:A|iOS)?\/([0-9]{1,3}(?:\.[0-9]{1,3})?)/],
    ['Samsung Internet', /\bSamsungBrowser\/([0-9]{1,3}(?:\.[0-9]{1,3})?)/],
    ['Chrome', /\b(?:Chrome|CriOS)\/([0-9]{1,3}(?:\.[0-9]{1,3})?)/],
    ['Firefox', /\b(?:Firefox|FxiOS)\/([0-9]{1,3}(?:\.[0-9]{1,3})?)/],
    ['Safari', /\bVersion\/([0-9]{1,3}(?:\.[0-9]{1,3})?).*\bSafari\//],
  ] as const;
  const found = browser.find(([, pattern]) => pattern.test(ua));
  const browserName = found ? `${found[0]} ${safeVersion(ua, found[1])}` : 'unknown';
  const app = detectInApp(ua);
  return [`Device: ${device}`, `OS: ${os}`, `Browser: ${browserName}`, `In-app browser: ${app ?? 'unknown'}`];
}

function safeError(error: unknown): string {
  const found: string[] = [];
  const seen = new Set<unknown>();
  let current = error;
  for (let i = 0; i < 5 && current && !seen.has(current); i++) {
    seen.add(current);
    if (!(current instanceof Error)) break;
    try {
      const name = SAFE_NAMES.has(current.name) ? current.name : 'unknown';
      const message = SAFE_MESSAGES.has(current.message) || /^video encoder (?:stalled|failed) at (?:setup|music|asset|frame|finalize)$/.test(current.message)
        ? current.message : null;
      found.push(message ? `${name}: ${message}` : name);
      current = current.cause;
    } catch { break; }
  }
  return found.length ? found.join(' <- ') : 'unknown';
}

/** A local report prepared for an explicit copy action. No project data is read. */
export function diagnosticText(input: DiagnosticInput): string {
  const stage = SAFE_STAGES.has(input.stage) ? input.stage : 'unknown';
  const quality = [720, 1080, 2160].includes(input.quality)
    ? input.quality === 2160 ? '4K' : `${input.quality}p` : 'unknown';
  const codec = ['supported', 'unsupported', 'unknown'].includes(input.codecSupport)
    ? input.codecSupport : 'unknown';
  return [
    'ReelsOnBeat export diagnostic',
    ...environment(),
    `Quality: ${quality}`,
    `Progress: ${numberInRange(input.progress, 0, 100)}%`,
    `Codec support: ${codec}`,
    `Stage: ${stage}`,
    `Asset number: ${numberInRange(input.assetNumber, 1, 10000)}`,
    `Frame: ${numberInRange(input.frame, 1, 10000000)}`,
    `Error: ${safeError(input.error)}`,
  ].join('\n');
}
