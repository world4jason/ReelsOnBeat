import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { Photo } from '../editor-state';
import type { Stage } from '../../templates/contract';
import css from './framing-dialog.module.css';

type FocalPoint = { x: number; y: number };
type Props = {
  photo: Photo;
  stage: Stage;
  onClose: () => void;
  onSet: (framing: FocalPoint) => void;
};

type Drag = { pointer: number; x: number; y: number; startX: number; startY: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export default function FramingDialog({ photo, stage, onClose, onSet }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [framing, setFraming] = useState<FocalPoint>(photo.framing ?? { x: 0.5, y: 0.5 });

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      setSize(current => current.width === rect.width && current.height === rect.height
        ? current : { width: rect.width, height: rect.height });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const aspect = photo.width / photo.height;
  const imageWidth = Math.max(1, size.width, size.height * aspect);
  const imageHeight = imageWidth / aspect;
  const visibleX = Math.min(1, size.width / imageWidth);
  const visibleY = Math.min(1, size.height / imageHeight);
  const focusX = clamp(framing.x, visibleX / 2, 1 - visibleX / 2);
  const focusY = clamp(framing.y, visibleY / 2, 1 - visibleY / 2);
  const imageLeft = size.width / 2 - focusX * imageWidth;
  const imageTop = size.height / 2 - focusY * imageHeight;

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!size.width || !size.height) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, x: focusX, y: focusY, startX: event.clientX, startY: event.clientY };
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const initial = drag.current;
    if (!initial || initial.pointer !== event.pointerId) return;
    const visibleX = Math.min(1, size.width / imageWidth);
    const visibleY = Math.min(1, size.height / imageHeight);
    setFraming({
      x: clamp(initial.x - (event.clientX - initial.startX) / imageWidth, visibleX / 2, 1 - visibleX / 2),
      y: clamp(initial.y - (event.clientY - initial.startY) / imageHeight, visibleY / 2, 1 - visibleY / 2),
    });
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer === event.pointerId) drag.current = undefined;
  }

  const stageAspect = stage.width / stage.height;
  return (
    <div className={css.overlay} role="presentation" onPointerDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <dialog open className={css.dialog} aria-modal="true" aria-labelledby="framing-title">
        <header className={css.header}>
          <div>
            <h2 id="framing-title">調整構圖</h2>
            <p>{photo.name}</p>
          </div>
          <button type="button" className={css.close} onClick={onClose} aria-label="關閉">×</button>
        </header>
        <p className={css.hint}>拖動照片，調整模板畫面要保留的位置。</p>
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
            {/* Local blob URL supplied by the editor, so next/image cannot optimise it. */}
            {/* oxlint-disable-next-line nextjs/no-img-element */}
            <img
              src={photo.thumb}
              alt="照片構圖預覽"
              draggable={false}
              className={css.image}
              style={{ width: imageWidth, height: imageHeight, left: imageLeft, top: imageTop }}
            />
          </div>
        </div>
        <footer className={css.footer}>
          <button type="button" className={css.reset} onClick={() => setFraming({ x: 0.5, y: 0.5 })}>置中</button>
          <button type="button" className={css.apply} onClick={() => onSet({ x: focusX, y: focusY })}>套用構圖</button>
        </footer>
      </dialog>
    </div>
  );
}
