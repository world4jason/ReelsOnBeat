import { BRAND, YEAR } from '../config/brand';

export const VIDEO_FILE_NAME = `${BRAND.toLowerCase()}-${YEAR}.mp4`;

export const videoFile = (blob: Blob, fileName = VIDEO_FILE_NAME) => new File([blob], fileName, { type: 'video/mp4' });

export const canShareVideo = (file: File) =>
  typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }) === true;

export type ShareOutcome = 'shared' | 'cancelled' | 'failed';

/** Call straight from a tap: an `await` before `share` would lose the tap's permission to open the sheet. */
export async function shareVideo(file: File): Promise<ShareOutcome> {
  try {
    await navigator.share({ files: [file] });
    return 'shared';
  } catch (error) {
    // The user closed the share sheet.
    return (error as Error).name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

export type LinkOutcome = ShareOutcome | 'copied';

/** Call straight from a tap, as `shareVideo`. Where the share sheet is missing or refuses, `url` is copied instead. */
export async function shareLink(text: string, url: string): Promise<LinkOutcome> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text, url });
      return 'shared';
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}
