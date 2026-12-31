import type { PhotoFraming } from '../contract';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Source-normalized rectangle used when filling a destination box with a still or video frame. */
export function coverCrop(aspect: number, width: number, height: number, zoom = 1, framing?: PhotoFraming) {
  const cropZoom = Math.max(1, zoom * (framing?.zoom ?? 1));
  const boxAspect = width / height;
  const cropWidth = Math.min(1, (aspect > boxAspect ? boxAspect / aspect : 1) / cropZoom);
  const cropHeight = Math.min(1, (aspect > boxAspect ? 1 : aspect / boxAspect) / cropZoom);
  const focusX = clamp(framing?.x ?? 0.5, 0, 1);
  const focusY = clamp(framing?.y ?? 0.5, 0, 1);
  return {
    x: clamp(focusX - cropWidth / 2, 0, 1 - cropWidth),
    y: clamp(focusY - cropHeight / 2, 0, 1 - cropHeight),
    width: cropWidth,
    height: cropHeight,
  };
}
