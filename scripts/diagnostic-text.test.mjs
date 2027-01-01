import { afterEach, expect, test } from 'bun:test';
import { diagnosticText } from '../src/features/export/diagnostic-text.ts';

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

afterEach(() => {
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else Reflect.deleteProperty(globalThis, 'navigator');
});

test('includes diagnostic fields while omitting private text from errors and user agents', () => {
  const secret = 'PRIVATE_FILE_Birthday_2027.mp4';
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      userAgent: `Mozilla/5.0 (Linux; Android 13; ${secret} Build/123) AppleWebKit/537.36 Chrome/159.0.8154.112 Mobile Safari/537.36 Instagram 460.0`,
      maxTouchPoints: 5,
    },
  });
  const cause = new DOMException(`Could not open https://private.example/${secret}`, 'NotSupportedError');
  const error = new Error(`Decode ${secret}`, { cause });
  const report = diagnosticText({ quality: 2160, progress: 42, stage: 'asset', assetNumber: 7, codecSupport: 'supported', error, frame: 123 });
  expect(report).toContain('Quality: 4K');
  expect(report).toContain('Progress: 42%');
  expect(report).toContain('Asset number: 7');
  expect(report).toContain('Frame: 123');
  expect(report).toContain('OS: Android 13');
  expect(report).toContain('Browser: Chrome 159.0');
  expect(report).toContain('In-app browser: instagram');
  expect(report).toContain('Error: Error <- NotSupportedError');
  expect(report).not.toContain(secret);
  expect(report).not.toContain('private.example');
  expect(report).not.toContain('Decode');
});

test('copies only exact known application error messages', () => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'unknown', maxTouchPoints: 0 } });
  const good = diagnosticText({ quality: 720, progress: 0, stage: 'frame', codecSupport: 'unknown', error: new Error('Cannot decode video frame') });
  expect(good).toContain('Error: Error: Cannot decode video frame');
  const bad = diagnosticText({ quality: 720, progress: 0, stage: 'frame', codecSupport: 'unknown', error: new Error('Cannot decode video frame /Users/private/file.mp4') });
  expect(bad).toContain('Error: Error');
  expect(bad).not.toContain('/Users/private');
});

test('recognizes a known Android model format without copying nearby UA text', () => {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { userAgent: 'Mozilla/5.0 (Linux; Android 13; XQ-DQ72 Build/SECRET_MARKER) Chrome/159.0 Mobile Instagram', maxTouchPoints: 5 },
  });
  const report = diagnosticText({ quality: 1080, progress: 1, stage: 'setup', codecSupport: 'unknown', error: null });
  expect(report).toContain('Device: Android phone (XQ-DQ72)');
  expect(report).not.toContain('SECRET_MARKER');
});

test('rejects untrusted numbers and stage text from the copied report', () => {
  const report = diagnosticText({ quality: 123, progress: Number.NaN, stage: 'asset /tmp/private.mp4', assetNumber: -5, codecSupport: 'unknown', error: 'private.mp4' });
  expect(report).toContain('Quality: unknown');
  expect(report).toContain('Progress: unknown%');
  expect(report).toContain('Stage: unknown');
  expect(report).toContain('Asset number: unknown');
  expect(report).toContain('Error: unknown');
  expect(report).not.toContain('private.mp4');
});
