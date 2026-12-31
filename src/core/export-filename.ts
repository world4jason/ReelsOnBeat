import { VIDEO_FILE_NAME } from '../platform/share';

/** Turn an editable title into one safe MP4 download and share filename. */
export function exportFileName(input: string): string {
  if (typeof input !== 'string') return VIDEO_FILE_NAME;

  const title = input.normalize('NFC')
    // Keep ordinary Unicode, including Chinese and joined emoji. Exclude path,
    // filesystem and bidirectional control characters from the final name.
    .replace(/[<>:"/\\|?*\p{Cc}\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2060\u2066-\u2069\ufeff]/gu, ' ')
    .trim()
    .replace(/[.\s]+$/gu, '')
    .replace(/(?:\s*\.mp4)+$/iu, '')
    .replace(/^[.\s]+|[.\s]+$/gu, '');

  const stem = [...title].slice(0, 120).join('').replace(/[.\s]+$/gu, '');
  if (!stem || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu.test(stem)) {
    return VIDEO_FILE_NAME;
  }
  return `${stem}.mp4`;
}
