import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { originalStillSource } from '../../media/photo-pipeline';
import type { Dictionary } from '../../i18n';
import type { Photo } from '../editor-state';
import type { PhotoFraming, Stage } from '../../templates/contract';
import css from './framing-dialog.module.css';

type Point = { x: number; y: number };
type Props = {
  t: Dictionary;
  photo: Photo;
  stage: Stage;
  onClose: () => void;
  onSet: (framing: PhotoFraming) => void;
};

type Drag = { pointer: number; x: number; y: number; startX: number; startY: number };
type Pinch = { distance: number; zoom: number; anchorX: number; anchorY: number };
const MAX_ZOOM = 5;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export default function FramingDialog({ t, photo, stage, onClose, onSet }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  const pinch = useRef<Pinch | undefined>(undefined);
  const pointers = useRef(new Map<number, Point>());
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [framing, setFraming] = useState<Point>(photo.framing ?? { x: 0.5, y: 0.5 });
  const [zoom, setZoom] = useState(photo.framing?.zoom ?? 1);

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      setSize(current => current.width === rect.width && current.height === rect.height
        ? current : { width: rect.width, height: rect.height });
    };
    function wheel(event: WheelEvent) {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element!.clientHeight : 1);
      setZoom(value => clamp(value * Math.exp(-delta * 0.002), 1, MAX_ZOOM));
    }
    element.addEventListener('wheel', wheel, { passive: false });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => {
      element.removeEventListener('wheel', wheel);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const source = photo.videoOriginal ?? originalStillSource(photo) ?? photo.large;
  const [sourceUrl, setSourceUrl] = useState<string>();
  useEffect(() => {
    const url = URL.createObjectURL(source);
    setSourceUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [source]);

  const aspect = photo.width / photo.height;
  const baseImageWidth = Math.max(1, size.width, size.height * aspect);
  const imageWidth = baseImageWidth * zoom;
  const imageHeight = imageWidth / aspect;
  const visibleX = Math.min(1, size.width / imageWidth);
  const visibleY = Math.min(1, size.height / imageHeight);
  const focusX = clamp(framing.x, visibleX / 2, 1 - visibleX / 2);
  const focusY = clamp(framing.y, visibleY / 2, 1 - visibleY / 2);
  const imageLeft = size.width / 2 - focusX * imageWidth;
  const imageTop = size.height / 2 - focusY * imageHeight;

  const imageStyle = { width: imageWidth, height: imageHeight, left: imageLeft, top: imageTop };

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!size.width || !size.height) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [first, second] = Array.from(pointers.current.values());
      const bounds = frame.current?.getBoundingClientRect();
      if (!first || !second || !bounds) return;
      const centerX = (first.x + second.x) / 2 - bounds.left;
      const centerY = (first.y + second.y) / 2 - bounds.top;
      pinch.current = {
        distance: Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)),
        zoom,
        anchorX: (centerX - imageLeft) / imageWidth,
        anchorY: (centerY - imageTop) / imageHeight,
      };
      drag.current = undefined;
      return;
    }
    if (pointers.current.size === 1) {
      drag.current = { pointer: event.pointerId, x: focusX, y: focusY, startX: event.clientX, startY: event.clientY };
    } else {
      drag.current = undefined;
      pinch.current = undefined;
    }
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const bounds = frame.current?.getBoundingClientRect();
    const activePointers = Array.from(pointers.current.values());
    const initialPinch = pinch.current;
    if (initialPinch && activePointers.length === 2 && bounds) {
      const [first, second] = activePointers;
      if (!first || !second) return;
      const distance = Math.max(1, Math.hypot(first.x - second.x, first.y - second.y));
      const nextZoom = clamp(initialPinch.zoom * distance / initialPinch.distance, 1, MAX_ZOOM);
      const nextWidth = baseImageWidth * nextZoom;
      const nextHeight = nextWidth / aspect;
      const nextVisibleX = Math.min(1, size.width / nextWidth);
      const nextVisibleY = Math.min(1, size.height / nextHeight);
      const centerX = (first.x + second.x) / 2 - bounds.left;
      const centerY = (first.y + second.y) / 2 - bounds.top;
      setZoom(nextZoom);
      setFraming({
        x: clamp(initialPinch.anchorX - (centerX - size.width / 2) / nextWidth, nextVisibleX / 2, 1 - nextVisibleX / 2),
        y: clamp(initialPinch.anchorY - (centerY - size.height / 2) / nextHeight, nextVisibleY / 2, 1 - nextVisibleY / 2),
      });
      return;
    }
    const initial = drag.current;
    if (!initial || initial.pointer !== event.pointerId) return;
    setFraming({
      x: clamp(initial.x - (event.clientX - initial.startX) / imageWidth, visibleX / 2, 1 - visibleX / 2),
      y: clamp(initial.y - (event.clientY - initial.startY) / imageHeight, visibleY / 2, 1 - visibleY / 2),
    });
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    pinch.current = undefined;
    if (pointers.current.size === 1) {
      const [remainingId, point] = Array.from(pointers.current.entries())[0]!;
      drag.current = { pointer: remainingId, x: focusX, y: focusY, startX: point.x, startY: point.y };
    } else {
      drag.current = undefined;
    }
  }

  const stageAspect = stage.width / stage.height;
  return (
    <div className={css.overlay} role="presentation" onPointerDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <dialog open className={css.dialog} aria-modal="true" aria-labelledby="framing-title">
        <header className={css.header}>
          <div>
            <h2 id="framing-title">{t.compositionTitle}</h2>
            <p>{photo.name}</p>
          </div>
          <button type="button" className={css.close} onClick={onClose} aria-label={t.close}>×</button>
        </header>
        <p className={css.hint}>{t.framingDragHelp} <span className={css.mouseHelp}>{t.framingMouseHelp}</span><span className={css.touchHelp}>{t.framingTouchHelp}</span></p>
        <div className={css.workArea}>
          <div
            ref={frame}
            className={css.frame}
            style={{
              aspectRatio: String(stageAspect),
              width: `min(86vw, 700px, calc(58dvh * ${stageAspect}))`,
            }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          >
            {photo.videoOriginal && sourceUrl ? (
              <video src={sourceUrl} muted playsInline preload="auto" className={css.image}
                style={imageStyle} onError={() => setSourceUrl(undefined)} />
            ) : (
              // oxlint-disable-next-line nextjs/no-img-element -- local source, released on close
              <img src={sourceUrl ?? photo.thumb} alt="" draggable={false} className={css.image}
                style={imageStyle} onError={() => setSourceUrl(undefined)} />
            )}
          </div>
        </div>
        <label className={css.zoom}>
          <span>−</span>
          <input type="range" min="1" max={MAX_ZOOM} step="0.01" value={zoom}
            aria-label={t.zoom} onChange={event => setZoom(event.currentTarget.valueAsNumber)} />
          <span>+</span>
          <output>{Math.round(zoom * 100)}%</output>
        </label>
        <footer className={css.footer}>
          <button type="button" className={css.reset} onClick={() => { setFraming({ x: 0.5, y: 0.5 }); setZoom(1); }}>{t.centerFraming}</button>
          <button type="button" className={css.apply} onClick={() => onSet({ x: focusX, y: focusY, zoom })}>{t.applyFraming}</button>
        </footer>
      </dialog>
    </div>
  );
}
