import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FPS } from '../../core/timeline';
import { selectedSoundtrack, soundtrackFile } from '../../media/soundtrack';
import { soundtrackAvailable } from '../../media/audio-availability';
import { isRecap } from '../../templates/adjustments';
import type { Locale } from '../../i18n';
import { PreviewPlayer } from '../../render/preview-player';
import { AudioFrameClock } from '../../render/audio-frame-clock';
import { stageFor, type Template } from '../../templates/contract';
import { gallerySample, loadSample, posterFrame, sampleScene } from '../sample-photos';
import { sourceMediaCount } from '../../templates/media-requirements';
import { initialState } from '../editor-state';

function samplePreviewScene(tpl: Template, locale: Locale) {
  const scene = { ...sampleScene(tpl.id, locale), adjustment: initialState.adjustments[tpl.id] };
  const slots = sourceMediaCount(tpl.id);
  if (slots && slots > scene.photos.length && tpl.partialFrames?.(scene.photos.length) !== undefined) {
    const stock = scene.photos;
    scene.photos = Array.from({ length: slots }, (_, i) => stock[i % stock.length]!);
  }
  if (tpl.id !== 'to-the-moon') {
    const coverId = gallerySample(tpl.id, 0).id;
    const mainId = tpl.assetsAt(posterFrame(tpl), scene)[0]?.id;
    const main = scene.photos.find(photo => photo.id === mainId);
    const cover = scene.photos.find(photo => photo.id === coverId);
    if (main && cover && main !== cover) {
      // Swap every occurrence together when the template repeats the stock sequence.
      scene.photos = scene.photos.map(photo => photo === main ? cover : photo === cover ? main : photo);
    }
  }
  return scene;
}

export default function TemplatePreview({
  tpl, locale, mode, size, paused = false, soundEnabled = false, allowCardAudio = false, seekFrame, onAudioBlocked, onProgress, onEnd, className,
}: {
  tpl: Template;
  locale: Locale;
  mode: 'off' | 'still' | 'play';
  size: 'card' | 'story';
  paused?: boolean;
  soundEnabled?: boolean;
  /** Frame to seek to in an active story preview. */
  seekFrame?: number;
  /** Mounts soundtrack audio on a single hovered desktop card when hover-to-listen is enabled. */
  allowCardAudio?: boolean;
  onAudioBlocked?: () => void;
  onProgress?: (frame: number, total: number) => void;
  onEnd?: () => void;
  className?: string;
}) {
  const enableAudioTrack = (size === 'story' || allowCardAudio) && mode === 'play';
  const canvas = useRef<HTMLCanvasElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const playerRef = useRef<PreviewPlayer | null>(null);
  const audioClock = useRef(new AudioFrameClock());
  const frameRef = useRef(0);
  const seekFrameRef = useRef<number | undefined>(seekFrame);
  const audioEnded = useRef(false);
  const previewEnded = useRef(false);
  const [trackReady, setTrackReady] = useState(false);
  const [trackUnavailable, setTrackUnavailable] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const callbacks = useRef({ onProgress, onEnd, onAudioBlocked });
  const shouldPause = useRef(paused);
  const syncPlaying = useRef<() => void>(null);
  const divisor = size === 'card' ? 3 : 2;
  const stage = stageFor(tpl);
  const landscape = stage.width > stage.height;

  useLayoutEffect(() => {
    callbacks.current = { onProgress, onEnd, onAudioBlocked };
  }, [onProgress, onEnd, onAudioBlocked]);

  useLayoutEffect(() => {
    seekFrameRef.current = seekFrame;
    if (seekFrame === undefined || mode !== 'play') return;
    const frame = Math.max(0, Math.min(tpl.frames(samplePreviewScene(tpl, locale).photos.length) - 1, Math.round(seekFrame)));
    frameRef.current = frame;
    previewEnded.current = false;
    audioEnded.current = false;
    playerRef.current?.seek(frame);
  }, [seekFrame, tpl, locale, mode]);

  useLayoutEffect(() => {
    shouldPause.current = paused;
    if (!paused && (previewEnded.current || audioEnded.current || audio.current?.ended)) {
      previewEnded.current = false;
      audioEnded.current = false;
      frameRef.current = 0;
      if (audio.current) audio.current.currentTime = 0;
    }
    syncPlaying.current?.();
  }, [paused]);

  useEffect(() => {
    const update = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  useLayoutEffect(() => {
    const node = canvas.current!;
    delete node.dataset.live;
    delete node.dataset.frame;
    delete node.dataset.template;
  }, [tpl, locale, size]);

  useEffect(() => {
    const element = audio.current;
    if (!element || !enableAudioTrack) return;
    const scene = samplePreviewScene(tpl, locale);
    const track = selectedSoundtrack(scene, tpl);
    const duration = tpl.frames(scene.photos.length) / FPS;
    const isTemplateTrack = track === tpl.soundtrack;
    const lengthMode = scene.adjustment?.lengthMode;
    const trackOption = isTemplateTrack && isRecap(tpl.id)
      ? lengthMode === 'minute' || lengthMode === 'auto' ? 3 : lengthMode === '30' ? 1 : lengthMode === '45' ? 2
        : scene.adjustment?.option ?? 0
      : 0;
    const trackVariant = isTemplateTrack && tpl.id === 'year-finale' ? scene.adjustment?.variant ?? 0 : 0;
    if (typeof track !== 'string') {
      audioEnded.current = false;
      setTrackReady(false);
      setTrackUnavailable(false);
      return;
    }
    if (!soundtrackAvailable(track, trackOption, trackVariant, duration)) {
      setTrackReady(false);
      setTrackUnavailable(true);
      callbacks.current.onAudioBlocked?.();
      return;
    }
    setTrackUnavailable(false);
    let disposed = false;
    audioEnded.current = false;
    setTrackReady(false);
    void soundtrackFile(track, trackOption, trackVariant, duration).then(({ url }) => {
      if (disposed) return;
      element.src = url;
      element.loop = size === 'card';
      element.load();
      setTrackReady(true);
    }).catch(() => {
      if (!disposed) {
        setTrackUnavailable(true);
        callbacks.current.onAudioBlocked?.();
      }
    });
    return () => {
      disposed = true;
      element.pause();
      element.removeAttribute('src');
      element.load();
      setTrackReady(false);
    };
  }, [tpl, locale, enableAudioTrack, size]);

  useEffect(() => {
    const element = audio.current;
    if (!element || !enableAudioTrack || !trackReady || !soundEnabled || paused || !pageVisible) {
      element?.pause();
      return;
    }
    if (audioEnded.current || element.ended) {
      audioEnded.current = true;
      element.pause();
      playerRef.current?.setFrameClock(null);
      return;
    }
    const total = tpl.frames(samplePreviewScene(tpl, locale).photos.length);
    const startFrame = frameRef.current;
    const repeatAudio = element.loop;
    const requestedTime = startFrame / FPS;
    const startTime = element.duration > 0
      ? repeatAudio ? requestedTime % element.duration : Math.min(requestedTime, element.duration)
      : requestedTime;
    if (!repeatAudio && element.duration > 0 && requestedTime >= element.duration) {
      element.pause();
      element.currentTime = element.duration;
      playerRef.current?.setFrameClock(null);
      return () => playerRef.current?.setFrameClock(null);
    }
    playerRef.current?.setFrameClock(() => startFrame);
    element.currentTime = startTime;
    let active = true;
    void element.play().then(() => {
      if (!active) return;
      if (!Number.isFinite(element.duration) || element.duration <= 0) {
        playerRef.current?.setFrameClock(null);
        return;
      }
      audioClock.current.reset(startFrame, startTime, element.duration);
      playerRef.current?.setFrameClock(() => {
        if (element.paused || element.seeking) return;
        const frame = audioClock.current.read(element.currentTime, element.duration);
        if (frame === undefined) return;
        if (frame >= total) {
          audioEnded.current = true;
          element.pause();
          return total;
        }
        return frame;
      });
    }).catch((error: unknown) => {
      if (!active) return;
      playerRef.current?.setFrameClock(null);
      if (error instanceof Error && error.name === 'AbortError') return;
      callbacks.current.onAudioBlocked?.();
    });
    return () => {
      active = false;
      playerRef.current?.setFrameClock(null);
      element.pause();
    };
  }, [tpl, locale, enableAudioTrack, trackReady, soundEnabled, paused, pageVisible, seekFrame]);

  useLayoutEffect(() => {
    if (mode === 'off') return;
    const node = canvas.current!;
    let player: PreviewPlayer | undefined;
    let started = false;
    let previous = -1;
    previewEnded.current = false;
    const update = () => player?.setPlaying(mode === 'play' && started && !(previewEnded.current && callbacks.current.onEnd) && !shouldPause.current && !document.hidden);
    syncPlaying.current = update;
    document.addEventListener('visibilitychange', update);

    const scene = samplePreviewScene(tpl, locale);
    // The gallery plays the complete demo with its own stock photos.
    // Only the editor shortens the cut when user media are missing.
    const total = tpl.frames(scene.photos.length);
    const poster = posterFrame(tpl);
    player = new PreviewPlayer(node, loadSample, (frame) => {
      frameRef.current = frame;
    }, (frame) => {
      if (frame !== frameRef.current) return;
      if (mode === 'still' && frame !== poster) return;
      node.dataset.live = '';
      if (mode === 'still') {
        // Let draw finish its prefetch before freeing the cache.
        queueMicrotask(() => {
          player?.destroy();
          player = undefined;
        });
        return;
      }
      if (!started) {
        started = true;
        update();
      }
      callbacks.current.onProgress?.(frame, total);
      const reachedEnd = frame >= total - 1;
      const wrappedCard = size === 'card' && previous - frame > total / 2;
      if (!previewEnded.current && (reachedEnd || wrappedCard)) {
        previewEnded.current = true;
        if (size === 'story' && reachedEnd) {
          audioEnded.current = true;
          audio.current?.pause();
        }
        if (callbacks.current.onEnd) {
          update();
          callbacks.current.onEnd();
        }
      }
      previous = frame;
    });
    player.setLooping(size !== 'story');
    playerRef.current = player;
    player.setPlaying(false);
    player.setScene(scene, tpl);
    frameRef.current = mode === 'still' ? poster : seekFrameRef.current ?? 0;
    player.seek(frameRef.current);

    return () => {
      player?.destroy();
      if (playerRef.current === player) playerRef.current = null;
      document.removeEventListener('visibilitychange', update);
      syncPlaying.current = null;
    };
  }, [tpl, locale, mode, size]);

  return (
    <>
    <canvas
      ref={canvas}
      width={Math.round(stage.width / divisor)}
      height={Math.round(stage.height / divisor)}
      aria-hidden="true"
      style={{ objectFit: 'contain', backgroundColor: landscape ? 'black' : undefined }}
      className={`pointer-events-none opacity-0 data-live:opacity-100 motion-safe:transition-opacity motion-safe:duration-200 ${className ?? ''}`}
    />
    {enableAudioTrack && (
      // Instrumental template previews do not contain spoken dialogue.
      // oxlint-disable-next-line jsx-a11y/media-has-caption
      <audio ref={audio} preload="auto" aria-hidden="true" className="hidden" />
    )}
    {size === 'story' && mode === 'play' && trackUnavailable && (
      <output className="pointer-events-none absolute bottom-3 left-3 z-2 rounded-full bg-black/70 px-2.5 py-1 text-xs text-white">
        {locale === 'en' ? 'No music in this build' : locale === 'ja' ? 'このビルドに音源はありません' : locale === 'zh-Hans' ? '此版本未附配乐' : '此版本未附配樂'}
      </output>
    )}
    </>
  );
}
