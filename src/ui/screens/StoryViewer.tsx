import { BRAND } from '../../config/brand';
import { SAMPLES } from '../../config/samples';
import { formatDurationClock } from '../../core/duration';
import { type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fixedMediaLabel, mediaRangeHint, minimumMediaLabel, referenceSeconds } from './media-hint';
import type { Dictionary, Locale } from '../../i18n';
import { stageFor, type TemplateId } from '../../templates/contract';
import { sourceMediaCount } from '../../templates/media-requirements';
import { offered } from '../../templates/registry';
import { getTemplateLimit } from '../template-limits';
import TemplateArt from '../TemplateArt';
import Icon from '../Icon';
import { preferTrial } from '../trial-preference';
import { templateName } from '../template-names';
import { discoveryCopy, similarTemplates, templateMusicVibe, templateSongLabel } from './template-discovery';
import TemplatePreview from './TemplatePreview';

type Direction = -1 | 1;
type Drag = {
  id: number;
  x: number;
  y: number;
  started: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  axis: 'x' | 'y' | 'none' | null;
  held: boolean;
  timer: ReturnType<typeof setTimeout>;
};

const wrap = (index: number) => (index + offered.length) % offered.length;
const clampTurn = (turn: number) => Math.max(-1, Math.min(1, turn));
const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
function aspectLabel(locale: Locale, width: number, height: number) {
  const divisor = gcd(width, height) || 1;
  const ratio = `${width / divisor}:${height / divisor}`;
  const landscape = width > height;
  if (locale === 'en') return `${landscape ? 'Landscape' : 'Portrait'} ${ratio}`;
  if (locale === 'ja') return `${landscape ? '横型' : '縦型'} ${ratio}`;
  if (locale === 'zh-Hans') return `${landscape ? '横屏' : '竖屏'} ${ratio}`;
  return `${landscape ? '橫式' : '直式'} ${ratio}`;
}
const referenceLength = (locale: Locale) => locale === 'en' ? 'Reference' : locale === 'ja' ? '参考尺' : locale === 'zh-Hans' ? '参考片长' : '參考片長';
const previewFrameCount = (tpl: (typeof offered)[number]) => Math.max(1, tpl.frames(sourceMediaCount(tpl.id) ?? SAMPLES.length));
const videoHintLabel = (locale: Locale) => locale === 'en' ? 'Video clip tips' : locale === 'ja' ? '動画素材のヒント' : locale === 'zh-Hans' ? '视频素材说明' : '影片素材說明';
function compactMediaRange(id: TemplateId, locale: Locale, t: Dictionary) {
  const { min, max } = getTemplateLimit(id);
  const full = mediaRangeHint(id, t);
  if (full === t.mediaRangeArchived) return full;
  if (min === max) return fixedMediaLabel(locale, min);
  const minimum = minimumMediaLabel(locale, min);
  const maximum = locale === 'en' ? `Up to ${max} photos`
    : locale === 'ja' ? `写真は最大 ${max} 枚`
      : locale === 'zh-Hans' ? `纯照片最多 ${max} 张`
        : `純照片最多 ${max} 張`;
  return `${minimum} · ${maximum}`;
}
function useSampleTrial(templateId: TemplateId, onSamples: (id: TemplateId, signal: AbortSignal) => Promise<boolean>) {
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState<TemplateId>();
  const [failed, setFailed] = useState<TemplateId>();

  useLayoutEffect(() => {
    setFailed(undefined);
    setPending(undefined);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [templateId]);

  async function runSampleTrial(id: TemplateId) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(id);
    setFailed(undefined);
    const imported = await onSamples(id, controller.signal);
    if (controller.signal.aborted) return;
    request.current = null;
    setPending(undefined);
    if (!imported) setFailed(id);
  }

  return { trialFailed: failed === templateId, trialPending: pending === templateId, runSampleTrial };
}

function TrialLoadFailure({ t, onRetry }: { t: Dictionary; onRetry: () => void }) {
  return (
    <div role="alert" data-testid="trial-load-error" className="pointer-events-auto flex w-full items-center justify-between gap-3 rounded-lg bg-red-950/80 px-3 py-2 text-xs text-white">
      <span>{t.trialLoadFailed}</span>
      <button type="button" data-testid="trial-retry-btn" onClick={onRetry} className="h-9 shrink-0 rounded-md bg-white px-3 font-semibold text-black">{t.retry}</button>
    </div>
  );
}

const poolStartLabel = (locale: Locale, count: number) =>
  locale === 'en'
    ? `Use ${count} from Media`
    : locale === 'ja'
      ? `素材 ${count} 件で開始`
      : locale === 'zh-Hans'
        ? `用素材库的 ${count} 个素材开始`
        : `用素材庫的 ${count} 個素材開始`;

function MobileStoryViewer({
  t, locale, start, origin, ready, libraryCount = 0, isFavorite, onToggleFavorite, onUseLibrary, onPick, onSamples, onClose,
}: {
  t: Dictionary;
  locale: Locale;
  start: number;
  origin: string;
  ready: boolean;
  libraryCount?: number;
  isFavorite?: (id: TemplateId) => boolean;
  onToggleFavorite?: (id: TemplateId) => void;
  onUseLibrary?: (id: TemplateId) => void;
  onPick: (id: TemplateId) => void;
  onSamples: (id: TemplateId, signal: AbortSignal) => Promise<boolean>;
  onClose: (at: number) => void;
}) {
  const [at, setAt] = useState(start);
  const [incoming, setIncoming] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [closing, setClosing] = useState(false);
  const { trialFailed, trialPending, runSampleTrial } = useSampleTrial(offered[at]!.id, onSamples);
  const viewer = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const drag = useRef<Drag>(null);
  const turn = useRef<{ amount: number; dir: Direction }>(null);
  const busy = useRef(false);
  const finished = useRef(false);
  const leaving = useRef(false);
  const restoreCloseFocus = useRef(true);
  const raf = useRef(0);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pullTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tpl = offered[at]!;
  const name = templateName(locale, t, tpl.id);
  const dCopy = discoveryCopy[locale];
  const vibeLabel = dCopy.vibes[templateMusicVibe(tpl.id)];
  const songLabel = templateSongLabel(tpl.id);
  const similar = similarTemplates(tpl.id, offered, 4);
  const starred = isFavorite?.(tpl.id) ?? false;
  const trialFirst = libraryCount === 0 && preferTrial();
  const stageFormat = stageFor(tpl);
  const [previewTotals, setPreviewTotals] = useState<Partial<Record<TemplateId, number>>>({});
  const previewFrames = previewTotals[tpl.id] ?? previewFrameCount(tpl);
  const scrubber = useRef<HTMLInputElement>(null);
  const [seekFrame, setSeekFrame] = useState<number>();
  const resumeAfterSeek = useRef(false);


  function beginSeek() {
    if (!resumeAfterSeek.current) resumeAfterSeek.current = !paused;
    if (!paused) setPaused(true);
  }

  function finishSeek() {
    if (resumeAfterSeek.current) setPaused(false);
    resumeAfterSeek.current = false;
  }

  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const face = (index: number) => stage.current?.querySelector<HTMLElement>(`[data-face="${index}"]`);

  function paintTurn() {
    const pose = turn.current;
    if (!pose || !stage.current) return;
    const { amount, dir } = pose;
    const width = stage.current.clientWidth;
    const front = face(at);
    const back = face(wrap(at + dir));
    if (front) {
      front.style.transformOrigin = dir > 0 ? '100% 50%' : '0% 50%';
      front.style.transform = `translateX(${-dir * amount * width}px) rotateY(${-dir * 90 * amount}deg)`;
      front.style.setProperty('--shade', String(amount * 0.5));
    }
    if (back) {
      back.style.transformOrigin = dir > 0 ? '0% 50%' : '100% 50%';
      back.style.transform = `translateX(${dir * (1 - amount) * width}px) rotateY(${dir * 90 * (1 - amount)}deg)`;
      back.style.setProperty('--shade', String((1 - amount) * 0.5));
    }
  }

  function place(value: number, dir: Direction) {
    if (turn.current?.dir !== dir) setIncoming(wrap(at + dir));
    turn.current = { amount: Math.abs(value), dir };
    paintTurn();
  }

  // The incoming face may have just mounted or swapped to the other side of the cube.
  useLayoutEffect(() => {
    paintTurn();
  });

  useLayoutEffect(() => {
    if (!restoreCloseFocus.current) return;
    restoreCloseFocus.current = false;
    closeButton.current?.focus({ preventScroll: true });
  }, [at]);

  useLayoutEffect(() => () => {
    cancelAnimationFrame(raf.current);
    clearTimeout(drag.current?.timer);
    clearTimeout(closeTimer.current);
    clearTimeout(pullTimer.current);
  }, []);

  function show(index: number) {
    cancelAnimationFrame(raf.current);
    clearTimeout(drag.current?.timer);
    drag.current = null;
    viewer.current?.removeAttribute('data-held');
    const next = wrap(index === at && finished.current ? at + 1 : index);
    finished.current = false;
    restoreCloseFocus.current = next !== at && document.activeElement === closeButton.current;
    for (const pane of stage.current?.querySelectorAll<HTMLElement>('[data-face]') ?? []) {
      pane.style.transform = '';
      pane.style.transformOrigin = '';
      pane.style.removeProperty('--shade');
    }
    turn.current = null;
    busy.current = false;
    setIncoming(null);
    setAt(next);
    setSeekFrame(undefined);
    setPaused(false);
  }

  function triggerDockAction(run: (id: TemplateId) => void) {
    if (leaving.current) return;
    const targetIndex = turn.current && turn.current.amount > 0.5 && incoming !== null ? incoming : at;
    const targetId = offered[targetIndex]!.id;
    if (busy.current || drag.current) show(targetIndex);
    run(targetId);
  }

  function close() {
    if (leaving.current) return;
    leaving.current = true;
    cancelAnimationFrame(raf.current);
    clearTimeout(drag.current?.timer);
    drag.current = null;
    if (reduced()) {
      onClose(at);
      return;
    }
    setClosing(true);
    closeTimer.current = setTimeout(() => onClose(at), 150);
  }

  function settle(from: number, target: number, dir: Direction, velocity = 0) {
    cancelAnimationFrame(raf.current);
    if (!Number.isFinite(from) || !Number.isFinite(velocity)) {
      show(at + target);
      return;
    }
    busy.current = true;
    place(from, dir);
    let x = from;
    let v = velocity;
    let then = performance.now();
    const stiffness = 260;
    const damping = 2 * Math.sqrt(stiffness);
    const step = (time: number) => {
      const dt = Math.max(0, Math.min(32, time - then)) / 1000;
      then = time;
      v += (stiffness * (target - x) - damping * v) * dt;
      x += v * dt;
      if (Math.abs(target - x) < 0.004 && Math.abs(v) < 0.05) {
        show(at + target);
        return;
      }
      place(dir * Math.max(0, Math.min(1, x * dir)), dir);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }

  function glide(dir: Direction) {
    if (busy.current || drag.current || leaving.current) return;
    if (reduced()) {
      show(at + dir);
      return;
    }
    setPaused(true);
    settle(0, dir, dir);
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (busy.current || drag.current || leaving.current || (event.target as Element).closest('button, input, select, textarea') || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { clientX: x, clientY: y, timeStamp: started } = event;
    drag.current = {
      id: event.pointerId, x, y, started, lastX: x, lastY: y, lastTime: started,
      dx: 0, dy: 0, vx: 0, vy: 0, axis: null, held: false,
      timer: setTimeout(() => {
        if (!drag.current || drag.current.axis) return;
        drag.current.held = true;
        viewer.current?.setAttribute('data-held', '');
        setPaused(true);
      }, 220),
    };
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const { clientX: x, clientY: y, timeStamp } = event;
    const dx = x - gesture.x;
    const dy = y - gesture.y;
    const dt = Math.max(1, timeStamp - gesture.lastTime);
    gesture.vx = 0.6 * gesture.vx + 0.4 * (x - gesture.lastX) / dt;
    gesture.vy = 0.6 * gesture.vy + 0.4 * (y - gesture.lastY) / dt;
    Object.assign(gesture, { lastX: x, lastY: y, lastTime: timeStamp, dx, dy });
    if (!gesture.axis) {
      if (Math.hypot(dx, dy) < 8) return;
      clearTimeout(gesture.timer);
      gesture.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : dy > 0 ? 'y' : 'none';
      viewer.current?.removeAttribute('data-held');
      setPaused(true);
    }
    if (reduced()) return;
    if (gesture.axis === 'x') {
      place(clampTurn(-dx / event.currentTarget.clientWidth), dx === 0 ? turn.current?.dir ?? 1 : dx < 0 ? 1 : -1);
    }
    if (gesture.axis === 'y') {
      const pull = Math.max(0, dy);
      const share = Math.min(1, pull / window.innerHeight);
      event.currentTarget.style.transform = `translateY(${pull}px) scale(${1 - 0.3 * share})`;
      viewer.current?.style.setProperty('--dim', String(Math.max(0, 1 - 1.6 * share)));
    }
  }

  function release(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const { axis, dx, dy, vx, vy, held, started } = gesture;
    clearTimeout(gesture.timer);
    drag.current = null;
    viewer.current?.removeAttribute('data-held');
    const pager = event.currentTarget;
    const width = pager.clientWidth;
    if (axis === 'x') {
      const dir = dx === 0 ? turn.current?.dir ?? 1 : dx < 0 ? 1 : -1;
      const go = !cancelled && width > 0 && (Math.abs(dx) > width * 0.2 || (Math.abs(vx) > 0.4 && Math.sign(vx) === Math.sign(dx)));
      if (reduced() || width <= 0) show(at + (go ? dir : 0));
      else settle(clampTurn(-dx / width), go ? dir : 0, dir, -vx * 1000 / width);
      return;
    }
    if (axis === 'y') {
      if (!cancelled && (dy > 110 || vy > 0.5)) {
        close();
        return;
      }
      if (!reduced()) {
        clearTimeout(pullTimer.current);
        pager.style.transition = 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)';
        pager.style.transform = '';
        viewer.current?.style.removeProperty('--dim');
        pullTimer.current = setTimeout(() => { pager.style.transition = ''; }, 220);
      }
    }
    if (cancelled || held || axis || event.timeStamp - started >= 220) {
      if (finished.current) show(at + 1);
      else setPaused(false);
      return;
    }
    const left = pager.getBoundingClientRect().left;
    show(at + (event.clientX - left < width * 0.3 ? -1 : 1));
  }

  useLayoutEffect(() => {
    function storyKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || document.querySelector('dialog[role="alertdialog"][open]')) return;
      if (event.target instanceof HTMLInputElement && event.target.type === 'range') return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        glide(event.key === 'ArrowRight' ? 1 : -1);
      }
    }

    window.addEventListener('keydown', storyKeyDown);
    return () => window.removeEventListener('keydown', storyKeyDown);
  });

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the modal loops Tab across its controls
    <div
      ref={viewer}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the viewer animates in place and manages modal focus
      role="dialog"
      aria-modal="true"
      aria-label={name}
      data-closing={closing ? '' : undefined}
      style={{ transformOrigin: origin }}
      className="kit-story fixed inset-0 z-40 isolate flex flex-col overflow-clip text-white desk:items-center desk:justify-center"
      onKeyDown={(event) => {
        if (event.key === 'Tab') {
          const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled');
          const first = buttons[0];
          const last = buttons[buttons.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-black opacity-[var(--dim,1)] desk:bg-[#1a1a1a]" />
      <div
        ref={stage}
        data-testid="story-stage"
        className="kit-story-stage relative aspect-[9/16] min-h-0 w-full flex-[0_1_auto] touch-none cursor-grab select-none perspective-[1100px] active:cursor-grabbing"
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={(event) => release(event)}
        onPointerCancel={(event) => release(event, true)}
        onLostPointerCapture={(event) => release(event, true)}
        onContextMenu={(event) => event.preventDefault()}
        onDragStart={(event) => event.preventDefault()}
      >
        {(incoming === null ? [at] : [at, incoming]).map((index) => {
          const pane = offered[index]!;
          const current = index === at;
          const label = templateName(locale, t, pane.id);
          const length = formatDurationClock(referenceSeconds(pane));
          return (
            <div
              key={pane.id}
              data-face={index}
              inert={!current}
              aria-hidden={current ? undefined : true}
              className="kit-story-face absolute inset-0 isolate overflow-hidden rounded-lg bg-kit-surface-2 backface-hidden will-change-transform"
            >
              <TemplateArt index={index} templateId={pane.id} />
              <TemplatePreview
                tpl={pane}
                locale={locale}
                mode={current ? 'play' : 'still'}
                size="story"
                paused={paused || closing}
                soundEnabled={current && soundEnabled}
                onAudioBlocked={() => setSoundEnabled(false)}
                className="absolute inset-0 size-full object-cover"
                onProgress={current ? (frame, total) => {
                  face(index)?.style.setProperty('--played', String(frame / Math.max(1, total - 1)));
                  if (!resumeAfterSeek.current && scrubber.current) scrubber.current.value = String(frame);
                  setPreviewTotals(previous => previous[pane.id] === total ? previous : { ...previous, [pane.id]: total });
                } : undefined}
                seekFrame={current ? seekFrame : undefined}
                onEnd={current ? () => {
                  finished.current = true;
                  if (!busy.current && !leaving.current && !drag.current) show(at + 1);
                } : undefined}
              />
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-1 h-[120px] bg-linear-to-b from-black/50 to-transparent" />
              <div aria-hidden="true" className="kit-story-chrome pointer-events-none absolute inset-x-2 top-2.5 z-3 flex gap-[3px] transition-opacity duration-150">
                {offered.map(({ id }, i) => (
                  <span key={id} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/35">
                    <span className={`block size-full origin-left bg-white ${i === index ? 'scale-x-[var(--played,0)]' : i > index ? 'scale-x-0' : ''}`} />
                  </span>
                ))}
              </div>
              <div className="kit-story-chrome absolute top-5 right-2.5 left-3 z-3 flex flex-col gap-1 transition-opacity duration-150 [text-shadow:0_1px_2px_#0005]">
                <div className="flex items-start gap-2 sm:gap-2.5">
                  <TemplateArt index={index} templateId={pane.id} avatar />
                  <div className="min-w-0 flex-1">
                  <p className="truncate text-sm leading-[18px]"><b className="font-semibold">{pane.id === 'timeline' && '🔥 '}{label}</b></p>
                  <p className="text-[11px] leading-4 text-white/70 tabular-nums">{referenceLength(locale)} {length}</p>
                  <p data-testid="story-template-range" className="text-xs leading-snug break-words" title={mediaRangeHint(pane.id, t)}>{compactMediaRange(pane.id, locale, t)}</p>
                  {current && (
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-white/80">
                      <span data-testid="story-aspect-ratio" className="inline-flex rounded-full bg-black/35 px-2 py-0.5 text-[10px] text-white/75">{aspectLabel(locale, stageFormat.width, stageFormat.height)}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 font-medium backdrop-blur-xs">
                        <Icon name="music" className="size-3" />
                        {vibeLabel}
                      </span>
                      {songLabel && <span className="truncate text-white/65">{songLabel}</span>}
                    </p>
                  )}
                  </div>
                  {current && onToggleFavorite && (
                    <button
                      type="button"
                      aria-pressed={starred}
                      aria-label={starred ? dCopy.starRemove(label) : dCopy.starAdd(label)}
                      title={starred ? dCopy.starRemove(label) : dCopy.starAdd(label)}
                      data-testid="story-star-button"
                      onClick={() => onToggleFavorite(pane.id)}
                      className={`focus-inset grid size-9 shrink-0 place-items-center rounded-lg active:opacity-60 desk:size-10 ${starred ? 'bg-[#2a1e07]/80 text-[#f6c453]' : 'bg-black/25 text-white'}`}
                    >
                      <Icon name="star" filled={starred} className="size-5 drop-shadow-[0_1px_2px_#0006]" />
                    </button>
                  )}
                  {current && (
                    <button type="button" aria-label={soundEnabled ? t.mute : t.listen} title={soundEnabled ? t.mute : t.listen}
                      onClick={() => setSoundEnabled(value => !value)}
                      className="focus-inset grid size-9 shrink-0 place-items-center rounded-lg bg-black/25 active:opacity-60 desk:size-10">
                      <Icon name={soundEnabled ? 'sound' : 'muted'} className="size-5 drop-shadow-[0_1px_2px_#0006]" />
                    </button>
                  )}
                  {current && (
                    <button type="button" ref={closeButton} aria-label={t.close} onClick={close} className="focus-inset -ml-1 grid size-10 shrink-0 place-items-center rounded-lg active:opacity-50 desk:size-11">
                      <Icon name="cross" className="size-6 drop-shadow-[0_1px_2px_#0006]" />
                    </button>
                  )}
                </div>
                {current && <input
                  ref={scrubber}
                  data-testid="story-preview-seek"
                  aria-label={locale === 'en' ? 'Preview position' : locale === 'ja' ? 'プレビュー位置' : locale === 'zh-Hans' ? '预览进度' : '預覽進度'}
                  type="range"
                  min={0}
                  max={previewFrames - 1}
                  defaultValue={0}
                  onPointerDown={(event) => { event.stopPropagation(); beginSeek(); }}
                  onPointerUp={(event) => { event.stopPropagation(); finishSeek(); }}
                  onPointerCancel={(event) => { event.stopPropagation(); finishSeek(); }}
                  onKeyDown={(event) => {
                    if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') {
                      event.stopPropagation();
                      beginSeek();
                    }
                  }}
                  onKeyUp={finishSeek}
                  onBlur={finishSeek}
                  onChange={(event) => setSeekFrame(Number(event.currentTarget.value))}
                  className="h-5 w-full accent-white"
                />}
              </div>
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-5 bg-black opacity-[var(--shade,0)]" />
            </div>
          );
        })}
      </div>
      <div className="kit-story-dock flex flex-wrap gap-2 shrink-0 px-4 pt-3 pb-[18px] opacity-[var(--dim,1)] desk:px-0 desk:pb-0">
        {similar.length > 0 && (
          <div className="pointer-events-auto flex w-full items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-testid="story-similar-strip">
            <span className="shrink-0 text-[11px] font-medium text-white/60">{dCopy.similarLabel}</span>
            {similar.map((item) => (
              <button
                key={item.tpl.id}
                type="button"
                onClick={() => show(item.index)}
                className="shrink-0 rounded-full border border-white/18 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/90 transition-colors hover:bg-white/20 active:opacity-70"
              >
                {templateName(locale, t, item.tpl.id)}
                <span className="ml-1 text-white/60 tabular-nums">{(item.fixed ? fixedMediaLabel(locale, item.min, true) : minimumMediaLabel(locale, item.min, true))}</span>
              </button>
            ))}
          </div>
        )}
        <details className="pointer-events-auto w-full text-center text-xs text-white/85 drop-shadow-md">
          <summary className="cursor-pointer">{videoHintLabel(locale)}</summary>
          <p className="mt-1 leading-snug">{t.videoPickHint}</p>
        </details>
        {libraryCount > 0 && onUseLibrary && (
          <button
            type="button"
            disabled={!ready || closing}
            onClick={() => triggerDockAction(onUseLibrary)}
            className="pointer-events-auto h-11 w-full rounded-full bg-white px-4 text-[15px] font-semibold text-black transition-opacity duration-150 enabled:hover:bg-[#e8e8e8] enabled:active:opacity-70 disabled:opacity-30"
          >
            {poolStartLabel(locale, libraryCount)}
          </button>
        )}
        <button
          type="button"
          aria-label={t.cardPick.replace('{name}', name)}
          data-testid="story-pick-btn"
          disabled={!ready || closing}
          onClick={() => triggerDockAction(onPick)}
          className={`pointer-events-auto h-11 flex-1 rounded-full px-4 text-[15px] font-semibold transition-opacity duration-150 enabled:active:opacity-70 disabled:opacity-30 ${(libraryCount > 0 && onUseLibrary !== undefined) || trialFirst ? 'bg-white/15 text-white hover:bg-white/25 text-sm' : 'bg-white text-black enabled:hover:bg-[#e8e8e8]'}`}
        >
          {t.useOwnMedia}
        </button>
        <button type="button" data-testid="story-sample-btn" disabled={!ready || closing || trialPending} aria-busy={trialPending || undefined} onClick={() => triggerDockAction(runSampleTrial)}
          className={`pointer-events-auto h-11 flex-1 rounded-full px-2 font-semibold transition-opacity duration-150 enabled:active:opacity-70 disabled:opacity-30 ${trialFirst ? 'bg-white text-black text-[15px] enabled:hover:bg-[#e8e8e8]' : 'bg-white/15 text-sm text-white hover:bg-white/25'}`}>
          {t.trySamplePhotos}
        </button>
        {trialFailed && <TrialLoadFailure t={t} onRetry={() => void runSampleTrial(tpl.id)} />}
      </div>
      {([-1, 1] as const).map((dir) => (
        <button
          key={dir}
          type="button"
          aria-label={templateName(locale, t, offered[wrap(at + dir)]!.id)}
          onClick={() => glide(dir)}
          className="kit-story-arrow absolute z-5 grid size-11 place-items-center rounded-full active:opacity-60"
          data-direction={dir}
        >
          <span className="grid size-8 place-items-center rounded-full bg-white/85 text-black">
            <Icon name={dir === 1 ? 'chevronRight' : 'chevronLeft'} className="size-4" />
          </span>
        </button>
      ))}
    </div>
  );
}


function DesktopTemplateGallery({
  t, locale, start, ready, libraryCount = 0, isFavorite, onToggleFavorite, onUseLibrary, onPick, onSamples, onClose,
}: {
  t: Dictionary;
  locale: Locale;
  start: number;
  ready: boolean;
  libraryCount?: number;
  isFavorite?: (id: TemplateId) => boolean;
  onToggleFavorite?: (id: TemplateId) => void;
  onUseLibrary?: (id: TemplateId) => void;
  onPick: (id: TemplateId) => void;
  onSamples: (id: TemplateId, signal: AbortSignal) => Promise<boolean>;
  onClose: (at: number) => void;
}) {
  const [at, setAt] = useState(start);
  const [paused, setPaused] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const { trialFailed, trialPending, runSampleTrial } = useSampleTrial(offered[at]!.id, onSamples);
  const playButton = useRef<HTMLButtonElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const tpl = offered[at]!;
  const name = templateName(locale, t, tpl.id);
  const length = formatDurationClock(referenceSeconds(tpl));
  const stage = stageFor(tpl);
  const ratio = stage.width / stage.height;
  const dCopy = discoveryCopy[locale];
  const vibeLabel = dCopy.vibes[templateMusicVibe(tpl.id)];
  const songLabel = templateSongLabel(tpl.id);
  const similar = similarTemplates(tpl.id, offered, 4);
  const starred = isFavorite?.(tpl.id) ?? false;
  const trialFirst = libraryCount === 0 && preferTrial();
  const [previewTotals, setPreviewTotals] = useState<Partial<Record<TemplateId, number>>>({});
  const previewFrames = previewTotals[tpl.id] ?? previewFrameCount(tpl);
  const scrubber = useRef<HTMLInputElement>(null);
  const [seekFrame, setSeekFrame] = useState<number>();
  const resumeAfterSeek = useRef(false);


  function selectTemplate(index: number) {
    setAt(index);
    setSeekFrame(undefined);
    setPaused(false);
    if (scrubber.current) scrubber.current.value = '0';
  }

  function beginSeek() {
    if (!resumeAfterSeek.current) resumeAfterSeek.current = !paused;
    if (!paused) setPaused(true);
  }

  function finishSeek() {
    if (resumeAfterSeek.current) setPaused(false);
    resumeAfterSeek.current = false;
  }
  // Reserve space inside the flex panel for the actions, gap and breathing room.
  const screenHeight = `min(40dvh, ${(ratio > 1 ? 76 : 56) / ratio}vw, calc(100% - 180px))`;

  useLayoutEffect(() => {
    playButton.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    strip.current?.querySelector<HTMLElement>('[data-template-index="' + at + '"]')?.scrollIntoView({
      block: 'nearest', inline: 'nearest', behavior: 'smooth',
    });
  }, [at]);

  useLayoutEffect(() => {
    const node = strip.current;
    if (!node) return;
    const fitCards = () => {
      const style = getComputedStyle(node);
      const inner = node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const gap = parseFloat(style.columnGap) || 0;
      const minimum = 92;
      const count = Math.max(1, Math.floor((inner + gap) / (minimum + gap)));
      const width = (inner - gap * (count - 1)) / count;
      node.style.setProperty('--kit-gallery-card-width', `${width}px`);
    };
    fitCards();
    const observer = new ResizeObserver(fitCards);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || document.querySelector('dialog[role="alertdialog"][open]')) return;
      if (event.target instanceof HTMLInputElement && event.target.type === 'range') return;
      if (event.key === ' ' && !event.altKey && !event.metaKey && !event.ctrlKey &&
          (!(event.target instanceof HTMLElement) || !event.target.closest('button, input, textarea, select, [contenteditable]') || event.target.closest('[data-template-index]'))) {
        event.preventDefault();
        if (!event.repeat) setPaused(current => !current);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onClose(at);
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        selectTemplate(wrap(at + (event.key === 'ArrowRight' ? 1 : -1)));
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [at, onClose]);

  return (
    <dialog
      open
      aria-modal="true"
      aria-label={name}
      className="kit-gallery fixed inset-0 z-40 flex flex-col overflow-hidden text-white"
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:enabled');
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <header className="kit-gallery-header flex shrink-0 items-center gap-4 px-7 py-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-white/45">
            {BRAND} · {locale === 'zh-Hant' ? '模板預覽' : locale === 'zh-Hans' ? '模板预览' : 'Template preview'}
          </p>
          <h1 className="mt-1 truncate text-xl font-semibold">{name}</h1>
        </div>
        <span data-testid="story-aspect-ratio" className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs text-white/75">{aspectLabel(locale, stage.width, stage.height)}</span>
        <p className="shrink-0 text-sm tabular-nums text-white/60">{referenceLength(locale)} {length}</p>
        {onToggleFavorite && (
          <button
            type="button"
            aria-pressed={starred}
            aria-label={starred ? dCopy.starRemove(name) : dCopy.starAdd(name)}
            title={starred ? dCopy.starRemove(name) : dCopy.starAdd(name)}
            data-testid="story-star-button"
            onClick={() => onToggleFavorite(tpl.id)}
            className={`grid size-11 shrink-0 place-items-center rounded-full transition-colors ${starred ? 'bg-[#362709] text-[#f6c453] ring-1 ring-[#f6c453]/45 hover:bg-[#46330d]' : 'bg-white/10 text-white hover:bg-white/20'}`}
          >
            <Icon name="star" filled={starred} className="size-5" />
          </button>
        )}
        <button type="button" aria-label={soundEnabled ? t.mute : t.listen} title={soundEnabled ? t.mute : t.listen}
          onClick={() => setSoundEnabled(value => !value)}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          <Icon name={soundEnabled ? 'sound' : 'muted'} className="size-5" />
        </button>
        <button type="button" ref={playButton} aria-label={paused ? (locale === 'zh-Hant' ? '播放預覽' : 'Play preview') : (locale === 'zh-Hant' ? '暫停預覽' : 'Pause preview')}
          onClick={() => setPaused(value => !value)}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          {paused ? <Icon name="play" className="size-5" /> : <span aria-hidden="true" className="flex h-4 items-center gap-1"><i className="h-4 w-1 rounded-sm bg-white" /><i className="h-4 w-1 rounded-sm bg-white" /></span>}
        </button>
        <button type="button" aria-label={t.close} onClick={() => onClose(at)}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          <Icon name="cross" className="size-5" />
        </button>
      </header>
      <main className="kit-gallery-main flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6">
        <div className="kit-gallery-screen relative max-h-full min-h-0 shrink-0 overflow-hidden rounded-xl bg-black shadow-2xl ring-1 ring-white/10"
          style={{ aspectRatio: stage.width + ' / ' + stage.height, height: screenHeight }}>
          <TemplateArt index={at} templateId={tpl.id} />
          <TemplatePreview
            key={tpl.id}
            tpl={tpl}
            locale={locale}
            mode="play"
            size="story"
            paused={paused}
            soundEnabled={soundEnabled}
            onAudioBlocked={() => setSoundEnabled(false)}
            onProgress={(frame, total) => {
              if (!resumeAfterSeek.current && scrubber.current) scrubber.current.value = String(frame);
              setPreviewTotals(previous => previous[tpl.id] === total ? previous : { ...previous, [tpl.id]: total });
            }}
            seekFrame={seekFrame}
            onEnd={() => setPaused(true)}
            className="absolute inset-0 size-full object-cover"
          />
        </div>
        <input
          ref={scrubber}
          data-testid="story-preview-seek"
          aria-label={locale === 'en' ? 'Preview position' : locale === 'ja' ? 'プレビュー位置' : locale === 'zh-Hans' ? '预览进度' : '預覽進度'}
          type="range"
          min={0}
          max={previewFrames - 1}
          defaultValue={0}
          onPointerDown={beginSeek}
          onPointerUp={finishSeek}
          onPointerCancel={finishSeek}
          onKeyDown={(event) => { if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') beginSeek(); }}
          onKeyUp={finishSeek}
          onBlur={finishSeek}
          onChange={(event) => setSeekFrame(Number(event.currentTarget.value))}
          className="kit-gallery-scrubber h-5 w-full max-w-5xl accent-white"
        />
        <div className="flex w-full max-w-5xl items-center justify-between gap-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold">{name}</p>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white/85">
                <Icon name="music" className="size-3" />
                {vibeLabel}
              </span>
              {songLabel && <span className="truncate text-xs text-white/55">{songLabel}</span>}
            </div>
            <p data-testid="story-template-range" className="mt-0.5 text-xs text-white/55" title={mediaRangeHint(tpl.id, t)}>{compactMediaRange(tpl.id, locale, t)}</p>
            <details className="mt-1 text-xs text-white/80">
              <summary className="cursor-pointer text-white/70">{videoHintLabel(locale)}</summary>
              <p className="mt-1 max-w-prose leading-relaxed">{t.videoPickHint}</p>
            </details>
            {similar.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="story-similar-strip">
                <span className="text-[11px] font-medium text-white/50">{dCopy.similarLabel}：</span>
                {similar.map((item) => (
                  <button
                    key={item.tpl.id}
                    type="button"
                    onClick={() => selectTemplate(item.index)}
                    className="rounded-full border border-white/14 bg-white/8 px-2.5 py-1 text-[11px] font-medium text-white/85 transition-colors hover:border-white/30 hover:bg-white/16"
                  >
                    {templateName(locale, t, item.tpl.id)}
                    <span className="ml-1 text-white/50 tabular-nums">{(item.fixed ? fixedMediaLabel(locale, item.min, true) : minimumMediaLabel(locale, item.min, true))}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" data-testid="story-sample-btn" disabled={!ready || trialPending} aria-busy={trialPending || undefined} onClick={() => void runSampleTrial(tpl.id)}
              className={`h-11 rounded-full px-5 text-sm font-semibold disabled:opacity-40 ${trialFirst ? 'bg-white text-black hover:bg-white/85' : 'bg-white/10 hover:bg-white/20'}`}>
              {t.trySamplePhotos}
            </button>
            <button type="button" data-testid="story-pick-btn" disabled={!ready} onClick={() => onPick(tpl.id)}
              className={(libraryCount > 0 && onUseLibrary !== undefined) || trialFirst
                ? 'h-11 rounded-full bg-white/15 px-5 text-sm font-semibold text-white hover:bg-white/25 disabled:opacity-40'
                : 'h-11 rounded-full bg-white px-6 text-sm font-semibold text-black hover:bg-white/85 disabled:opacity-40'}>
              {t.useOwnMedia}
            </button>
            {libraryCount > 0 && onUseLibrary && (
              <button type="button" disabled={!ready} onClick={() => onUseLibrary(tpl.id)}
                className="h-11 rounded-full bg-white px-6 text-sm font-semibold text-black hover:bg-white/85 disabled:opacity-40">
                {poolStartLabel(locale, libraryCount)}
              </button>
            )}
          </div>
          {trialFailed && <div className="w-full max-w-5xl"><TrialLoadFailure t={t} onRetry={() => void runSampleTrial(tpl.id)} /></div>}
        </div>
      </main>
      <nav ref={strip} aria-label={locale === 'zh-Hant' ? '選擇模板' : 'Choose a template'}
        className="kit-gallery-strip flex shrink-0 items-stretch gap-3 overflow-x-auto pt-3 pb-5">
        {offered.map((item, index) => {
          const itemName = templateName(locale, t, item.id);
          const selected = index === at;
          return (
            <button key={item.id} type="button" data-template-index={index} aria-current={selected ? 'true' : undefined}
              aria-label={itemName + (selected ? (locale === 'zh-Hant' ? '，目前選取' : ', selected') : '')}
              onClick={() => selectTemplate(index)}
              className={'group flex w-[var(--kit-gallery-card-width,92px)] shrink-0 snap-start flex-col gap-1.5 rounded-lg p-1.5 text-left transition-colors ' + (selected ? 'bg-white text-black' : 'text-white/70 hover:bg-white/10 hover:text-white')}>
              <span className="relative block aspect-[9/16] w-full overflow-hidden rounded-md bg-[#222]">
                <TemplateArt index={index} templateId={item.id} />
                <TemplatePreview tpl={item} locale={locale} mode="still" size="card" className="absolute inset-0 size-full object-cover" />
                {isFavorite?.(item.id) && (
                  <span aria-hidden="true" className="absolute top-1 right-1 grid size-4.5 place-items-center rounded-full bg-black/70 text-[#f6c453]">
                    <Icon name="star" filled className="size-3" />
                  </span>
                )}
              </span>
              <span className="w-full truncate px-0.5 text-xs font-medium">{itemName}</span>
            </button>
          );
        })}
      </nav>
    </dialog>
  );
}

export default function StoryViewer(props: {
  t: Dictionary;
  locale: Locale;
  start: number;
  origin: string;
  ready: boolean;
  libraryCount?: number;
  isFavorite?: (id: TemplateId) => boolean;
  onToggleFavorite?: (id: TemplateId) => void;
  onUseLibrary?: (id: TemplateId) => void;
  onPick: (id: TemplateId) => void;
  onSamples: (id: TemplateId, signal: AbortSignal) => Promise<boolean>;
  onClose: (at: number) => void;
}) {
  const [desktop, setDesktop] = useState<boolean | null>(null);
  useEffect(() => {
    const query = matchMedia('(min-width: 951px)');
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  if (desktop === null) return null;
  if (desktop) return <DesktopTemplateGallery {...props} />;
  return <MobileStoryViewer {...props} />;
}
