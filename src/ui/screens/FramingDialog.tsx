import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { originalStillSource } from '../../media/photo-pipeline';
import type { Dictionary, Locale } from '../../i18n';
import type { Photo } from '../editor-state';
import type { PhotoFraming, Scene, Stage, VideoEdit } from '../../templates/contract';
import { videoEditInfo } from '../../templates/editor-template';
import { videoEditCopy } from './video-edit-copy';
import Icon from '../Icon';
import css from './framing-dialog.module.css';

type Point = { x: number; y: number };
type Props = {
  locale: Locale;
  t: Dictionary;
  photos: readonly Photo[];
  initialPhotoId: string;
  scene: Scene;
  stage: Stage;
  onClose: () => void;
  onSet: (updates: readonly { id: string; framing: PhotoFraming; videoEdit?: VideoEdit }[]) => void;
};

type Drag = { pointer: number; x: number; y: number; startX: number; startY: number };
type Pinch = { distance: number; zoom: number; anchorX: number; anchorY: number };
type Draft = { framing: PhotoFraming; videoEdit?: VideoEdit };
const MAX_ZOOM = 5;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const navigationCopy = {
  'zh-Hant': { previous: '上一個素材', next: '下一個素材' },
  'zh-Hans': { previous: '上一个素材', next: '下一个素材' },
  en: { previous: 'Previous media item', next: 'Next media item' },
  ja: { previous: '前の素材', next: '次の素材' },
} as const;

export default function FramingDialog({ locale, t, photos, initialPhotoId, scene, stage, onClose, onSet }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  const pinch = useRef<Pinch | undefined>(undefined);
  const pointers = useRef(new Map<number, Point>());
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [selectedId, setSelectedId] = useState(initialPhotoId);
  const photo = photos.find(item => item.id === selectedId) ?? photos[0]!;
  const photoIndex = Math.max(0, photos.findIndex(item => item.id === photo.id));
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [framing, setFraming] = useState<Point>(photo.framing ?? { x: 0.5, y: 0.5 });
  const [zoom, setZoom] = useState(photo.framing?.zoom ?? 1);
  const isVideo = !!photo.videoOriginal;
  const videoSeconds = Math.max(0, photo.videoSeconds ?? 0);
  const [videoEdit, setVideoEdit] = useState<VideoEdit>(() => photo.videoEdit ?? {
    startSeconds: 0,
    endSeconds: videoSeconds,
    extend: false,
  });
  const [playing, setPlaying] = useState(false);
  const copy = videoEditCopy(locale);
  const nav = navigationCopy[locale];

  function saveDraft(nextFraming: Point, nextZoom: number, nextVideoEdit = videoEdit) {
    setDrafts(current => ({
      ...current,
      [photo.id]: {
        framing: { ...nextFraming, zoom: nextZoom },
        ...(isVideo ? { videoEdit: nextVideoEdit } : {}),
      },
    }));
  }

  function changeFraming(next: Point, nextZoom = zoom) {
    setFraming(next);
    setZoom(nextZoom);
    saveDraft(next, nextZoom);
  }

  function changeZoom(next: number) {
    setZoom(next);
    saveDraft(framing, next);
  }

  function updateVideoEdit(next: VideoEdit) {
    setPlaying(false);
    video.current?.pause();
    setVideoEdit(next);
    saveDraft(framing, zoom, next);
    const element = video.current;
    if (element && element.readyState >= 1) element.currentTime = next.startSeconds;
  }

  function selectPhoto(index: number) {
    const nextPhoto = photos[index];
    if (!nextPhoto || nextPhoto.id === photo.id) return;
    video.current?.pause();
    setPlaying(false);
    pointers.current.clear();
    drag.current = undefined;
    pinch.current = undefined;
    setSelectedId(nextPhoto.id);
    const draft = drafts[nextPhoto.id];
    setFraming(draft?.framing ?? nextPhoto.framing ?? { x: 0.5, y: 0.5 });
    setZoom(draft?.framing.zoom ?? nextPhoto.framing?.zoom ?? 1);
    const nextSeconds = Math.max(0, nextPhoto.videoSeconds ?? 0);
    setVideoEdit(draft?.videoEdit ?? nextPhoto.videoEdit ?? {
      startSeconds: 0,
      endSeconds: nextSeconds,
      extend: false,
    });
  }

  const applyWheelZoom = useEffectEvent((delta: number) => changeZoom(clamp(zoom * Math.exp(-delta * 0.002), 1, MAX_ZOOM)));
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      onClose();
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName))) return;
    const nextIndex = photoIndex + (event.key === 'ArrowRight' ? 1 : -1);
    if (nextIndex < 0 || nextIndex >= photos.length) return;
    event.preventDefault();
    selectPhoto(nextIndex);
  });
  const startSeconds = videoEdit.startSeconds;
  const endSeconds = videoEdit.endSeconds;
  const baseVideoInfo = useMemo(() => isVideo
    ? videoEditInfo(scene, photo.id, { startSeconds, endSeconds, extend: false })
    : undefined, [isVideo, scene, photo.id, startSeconds, endSeconds]);
  const activeVideoInfo = useMemo(() => isVideo
    ? videoEditInfo(scene, photo.id, videoEdit)
    : undefined, [isVideo, scene, photo.id, videoEdit]);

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
      applyWheelZoom(delta);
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
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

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
  const selectedSeconds = videoEdit.endSeconds - videoEdit.startSeconds;
  const slotSeconds = activeVideoInfo?.slotSeconds ?? 0;
  const segmentHint = selectedSeconds > slotSeconds
    ? copy.long.replace('{seconds}', timeLabel(slotSeconds))
    : selectedSeconds < slotSeconds ? copy.short : '';

  function playSegment() {
    const element = video.current;
    if (!element) return;
    if (playing) {
      element.pause();
      setPlaying(false);
      return;
    }
    if (element.readyState >= 1) element.currentTime = videoEdit.startSeconds;
    void element.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  }

  function clampStart(value: number) {
    const gap = Math.min(0.1, videoSeconds);
    const startSeconds = clamp(value, 0, Math.max(0, videoEdit.endSeconds - gap));
    updateVideoEdit({ ...videoEdit, startSeconds });
  }

  function clampEnd(value: number) {
    const gap = Math.min(0.1, videoSeconds);
    const endSeconds = clamp(value, Math.min(videoSeconds, videoEdit.startSeconds + gap), videoSeconds);
    updateVideoEdit({ ...videoEdit, endSeconds });
  }

  function resetVideoEdit() {
    updateVideoEdit({ startSeconds: 0, endSeconds: videoSeconds, extend: false });
  }

  function timeLabel(seconds: number) {
    return (Math.round(Math.max(0, seconds) * 10) / 10).toFixed(1);
  }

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
      changeFraming({
        x: clamp(initialPinch.anchorX - (centerX - size.width / 2) / nextWidth, nextVisibleX / 2, 1 - nextVisibleX / 2),
        y: clamp(initialPinch.anchorY - (centerY - size.height / 2) / nextHeight, nextVisibleY / 2, 1 - nextVisibleY / 2),
      }, nextZoom);
      return;
    }
    const initial = drag.current;
    if (!initial || initial.pointer !== event.pointerId) return;
    changeFraming({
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
          {photos.length > 1 && <span className={css.counter} aria-live="polite">{photoIndex + 1} / {photos.length}</span>}
          <button type="button" className={css.close} onClick={onClose} aria-label={t.close}>×</button>
        </header>
        <p className={css.hint}>{t.framingDragHelp} <span className={css.mouseHelp}>{t.framingMouseHelp}</span><span className={css.touchHelp}>{t.framingTouchHelp}</span></p>
        <div className={css.workArea}>
          <div
            ref={frame}
            className={css.frame}
            data-testid="framing-frame"
            style={{
              aspectRatio: String(stageAspect),
              width: `min(86vw, 700px, calc(${isVideo ? 48 : 58}dvh * ${stageAspect}))`,
            }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          >
            {photo.videoOriginal && sourceUrl ? (
              <video ref={video} data-testid="video-segment-preview" src={sourceUrl} muted playsInline preload="auto" className={css.image}
                style={imageStyle}
                onLoadedMetadata={event => { event.currentTarget.currentTime = videoEdit.startSeconds; }}
                onTimeUpdate={event => {
                  if (event.currentTarget.currentTime >= videoEdit.endSeconds) {
                    event.currentTarget.pause();
                    setPlaying(false);
                  }
                }}
                onPause={() => setPlaying(false)}
                onError={() => setSourceUrl(undefined)} />
            ) : (
              // oxlint-disable-next-line nextjs/no-img-element -- local source, released on close
              <img src={sourceUrl ?? photo.thumb} alt="" draggable={false} className={css.image}
                style={imageStyle} onError={() => setSourceUrl(undefined)} />
            )}
          </div>
          {photos.length > 1 && <nav className={css.navigation} aria-label={t.photos}>
            <button type="button" disabled={photoIndex === 0} onClick={() => selectPhoto(photoIndex - 1)} aria-label={nav.previous}>
              <Icon name="chevronLeft" className="size-8" />
            </button>
            <button type="button" disabled={photoIndex === photos.length - 1} onClick={() => selectPhoto(photoIndex + 1)} aria-label={nav.next}>
              <Icon name="chevronRight" className="size-8" />
            </button>
          </nav>}
        </div>
        <label className={css.zoom}>
          <span>−</span>
          <input type="range" min="1" max={MAX_ZOOM} step="0.01" value={zoom}
            aria-label={t.zoom} onChange={event => changeZoom(event.currentTarget.valueAsNumber)} />
          <span>+</span>
          <output aria-label={t.zoom} data-testid="framing-zoom-value">{Math.round(zoom * 100)}%</output>
        </label>
        {isVideo && <section className={css.videoControls} aria-labelledby="video-edit-heading">
          <div className={css.videoHeading}>
            <h3 id="video-edit-heading">{copy.heading}</h3>
            <p>{copy.slot.replace('{seconds}', timeLabel(activeVideoInfo?.slotSeconds ?? 0))}</p>
          </div>
          <div className={css.clipRange}>
            <label>
              <span>{copy.start} · {timeLabel(videoEdit.startSeconds)} {copy.seconds}</span>
              <input data-testid="video-segment-start" type="range" min="0"
                max={Math.max(0, videoEdit.endSeconds - Math.min(0.1, videoSeconds))} step="0.1"
                value={videoEdit.startSeconds} aria-label={copy.start} aria-valuetext={`${timeLabel(videoEdit.startSeconds)} ${copy.seconds}`}
                onChange={event => clampStart(event.currentTarget.valueAsNumber)} />
            </label>
            <label>
              <span>{copy.end} · {timeLabel(videoEdit.endSeconds)} {copy.seconds}</span>
              <input data-testid="video-segment-end" type="range"
                min={Math.min(videoSeconds, videoEdit.startSeconds + Math.min(0.1, videoSeconds))} max={videoSeconds} step="0.1"
                value={videoEdit.endSeconds} aria-label={copy.end} aria-valuetext={`${timeLabel(videoEdit.endSeconds)} ${copy.seconds}`}
                onChange={event => clampEnd(event.currentTarget.valueAsNumber)} />
            </label>
          </div>
          <div className={css.videoActions}>
            <p>{copy.selected.replace('{seconds}', timeLabel(selectedSeconds))}</p>
            <button type="button" className={css.previewButton} data-testid="video-segment-play" onClick={playSegment}>
              {playing ? copy.pause : copy.preview}
            </button>
            <button type="button" className={css.reset} data-testid="video-segment-reset" onClick={resetVideoEdit}>{copy.reset}</button>
          </div>
          {(segmentHint || !videoEdit.extend) && <p className={css.videoHint}>
            {segmentHint} {!videoEdit.extend && copy.timing}
          </p>}
          <label className={css.extendControl}>
            <input data-testid="video-extend" type="checkbox" checked={videoEdit.extend}
              disabled={!baseVideoInfo?.canExtend && !videoEdit.extend}
              onChange={event => updateVideoEdit({ ...videoEdit, extend: event.currentTarget.checked })} />
            <span>{copy.extend}</span>
          </label>
          {baseVideoInfo?.canExtend
            ? <p className={css.videoHint}>{copy.extendHelp.replace('{seconds}', timeLabel(baseVideoInfo.extraSeconds))}</p>
            : selectedSeconds >= slotSeconds && <p className={css.videoHint}>{copy.cannotExtend}</p>}
        </section>}
        <footer className={css.footer}>
          <button type="button" className={css.reset} onClick={() => changeFraming({ x: 0.5, y: 0.5 }, 1)}>{t.centerFraming}</button>
          <button type="button" className={css.cancel} data-testid="video-edit-cancel" onClick={onClose}>{t.cancel}</button>
          <button type="button" className={css.apply} data-testid="framing-apply" onClick={() => onSet(Object.entries(drafts)
            .map(([id, draft]) => ({ id, framing: draft.framing, ...(draft.videoEdit ? { videoEdit: draft.videoEdit } : {}) })))}>{t.applyFraming}</button>
        </footer>
      </dialog>
    </div>
  );
}
