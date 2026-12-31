import type { Page } from '@playwright/test';

/** Flat backgrounds with a big number in the middle, so the corners of a video frame stay plain. */
export const PHOTOS = [
  { width: 4032, height: 3024, color: '#b03a2e' },
  { width: 3024, height: 4032, color: '#1f618d' },
  { width: 1200, height: 1200, color: '#1e8449' },
  { width: 1920, height: 1080, color: '#7d3c98' },
  { width: 1080, height: 1920, color: '#b9770e' },
  { width: 2000, height: 1500, color: '#117a65' },
];

/** The same pictures at a quarter of the size, for tests where the size of a photo does not matter. */
export const SMALL = PHOTOS.map((photo) => ({ ...photo, width: photo.width / 4, height: photo.height / 4 }));

export type PhotoSpec = { width: number; height: number; color: string; png?: boolean };

/**
 * Eight photos of eight colours, so that a test can tell from a video which photos are in it. The colours stay apart
 * under the shade 跨年 lays over its photos.
 */
export const EIGHT: readonly PhotoSpec[] = ['#b03a2e', '#1f618d', '#1e8449', '#7d3c98', '#b9770e', '#d4c21a', '#e0559a', '#18bcd0'].map(
  (color, i) => ({ ...PHOTOS[i % PHOTOS.length]!, color }),
);
export type PhotoFile = { name: string; mimeType: string; buffer: Buffer };

/** Each drawing is made once in a worker: the same photo, asked for again, is the same bytes. */
const drawn = new Map<string, Buffer>();

/**
 * Draws the photos in the page, so no binary file lives in the repository. A JPEG is filled with its
 * colour; a PNG is transparent except for a disc of that colour.
 */
export async function makePhotos(page: Page, specs: readonly PhotoSpec[] = PHOTOS): Promise<PhotoFile[]> {
  // The number drawn on a JPEG is its place in the list, so the place is part of what the picture is.
  const wanted = specs.map((spec, i) => ({ ...spec, number: i + 1 }));
  const key = ({ width, height, color, png, number }: (typeof wanted)[number]) =>
    png ? `png ${width}x${height} ${color}` : `jpeg ${width}x${height} ${color} ${number}`;
  const missing = wanted.filter((photo) => !drawn.has(key(photo)));
  if (missing.length) {
    const encoded = await page.evaluate(
      (photos) =>
        photos.map(({ width, height, color, png, number }) => {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = color;
          if (png) {
            ctx.arc(width / 2, height / 2, Math.min(width, height) / 3, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(0, 0, width, height);
            ctx.fillStyle = '#fff';
            ctx.font = `700 ${Math.min(width, height) / 3}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(number), width / 2, height / 2);
          }
          return canvas.toDataURL(png ? 'image/png' : 'image/jpeg', 0.9).split(',')[1]!;
        }),
      missing,
    );
    encoded.forEach((base64, i) => drawn.set(key(missing[i]!), Buffer.from(base64, 'base64')));
  }
  return wanted.map((photo) => ({
    name: `photo-${photo.number}.${photo.png ? 'png' : 'jpg'}`,
    mimeType: `image/${photo.png ? 'png' : 'jpeg'}`,
    buffer: drawn.get(key(photo))!,
  }));
}

/** `count` files made from the drawings above, named `photo-1.jpg` upwards. */
export async function makeMany(page: Page, count: number, specs: readonly PhotoSpec[] = SMALL) {
  const base = await makePhotos(page, specs);
  return Array.from({ length: count }, (_, i) => ({ ...base[i % base.length]!, name: `photo-${i + 1}.jpg` }));
}

/** Opens the picker the way a user does: a button on screen. */
export async function pickPhotos(page: Page, files: PhotoFile[], button: string | RegExp = '選取照片或影片') {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await chooser).setFiles(files);
}
