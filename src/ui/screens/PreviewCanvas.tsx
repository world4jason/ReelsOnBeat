import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { type Dictionary } from '../../i18n';
import { FPS } from '../../core/timeline';
import { isGeneratedMusic, selectedSoundtrack, soundtrackFile } from '../../media/soundtrack';
import { soundtrackAvailable } from '../../media/audio-availability';
import { blobOfTier, type PhotoAsset } from '../../media/photo-pipeline';
import { type Hold, PreviewPlayer } from '../../render/preview-player';
import { AudioFrameClock } from '../../render/audio-frame-clock';
import { type Scene, stageFor, type Template } from '../../templates/contract';
import { isRecap, representativeFrame } from '../../templates/adjustments';
import { cinemaProfileIndex, cinemaYears } from '../../templates/cinema';
import Icon from '../Icon';
import css from './editor.module.css';

const clock = (n: number) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');

/** User-added tracks keep their existing loop behavior. Template music plays once. */
function trackPosition(audio: HTMLAudioElement, seconds: number, repeat: boolean) {
  if (!(audio.duration > 0)) return seconds;
  return repeat ? seconds % audio.duration : Math.min(seconds, audio.duration);
}

export default function PreviewCanvas({
  t,
  scene,
  tpl,
  photos,
  hold,
  importing = false,
  onCompare,
  onSwipe,
  onCinemaYear,
  profileSeek = 0, onFrameChange, onPlayingChange, seekRequest, toggleRequest,
}: {
  t: Dictionary;
  scene: Scene;
  tpl: Template;
  photos: readonly PhotoAsset[];
  hold: Hold;
  importing?: boolean;
  onCompare?: (original: boolean) => void;
  onSwipe?: (step: number) => void;
  onCinemaYear?: (year: string) => void;
  profileSeek?: number;
  onFrameChange?: (frame: number, total: number) => void;
  onPlayingChange?: (playing: boolean) => void;
  seekRequest?: {frame: number};
  toggleRequest?: number;
}) {
  const reportFrame = useEffectEvent((f: number, n: number) => onFrameChange?.(f, n));
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<PreviewPlayer | null>(null);
  const byId = useRef(new Map<string, PhotoAsset>());
  const music = useRef<HTMLAudioElement>(null);
  const audioClock = useRef(new AudioFrameClock());
  const [audible, setAudible] = useState(false);
  const [loadedTrack, setLoadedTrack] = useState<ReturnType<typeof selectedSoundtrack>>();
  const trackName = selectedSoundtrack(scene, tpl);
  const isTemplateTrack = trackName === tpl.soundtrack;
  const lengthMode = scene.adjustment?.lengthMode;
  const trackOption = isTemplateTrack && isRecap(tpl.id)
    ? lengthMode === 'minute' || lengthMode === 'auto' ? 3 : lengthMode === '30' ? 1 : lengthMode === '45' ? 2
      : scene.adjustment?.option ?? 0 : 0;
  const trackVariant = isTemplateTrack && tpl.id === 'year-finale' ? scene.adjustment?.variant ?? 0 : 0;
  const total = tpl.frames(photos.length);
  const trackAvailable = soundtrackAvailable(trackName, trackOption, trackVariant, total / FPS);
  const repeatAudio = typeof trackName === 'object';
  useEffect(() => {
    if (!trackName || !trackAvailable) setAudible(false);
  }, [trackName, trackAvailable]);
  const localSettings = scene.localAudio ? scene.adjustment : undefined;
  const { speed: localSpeed = 100, countdown, celebration } = localSettings ?? {};
  const ready = !!trackName && trackAvailable && loadedTrack === trackName;
  const scrubber = useRef<HTMLInputElement>(null);
  const segments = useRef<HTMLDivElement>(null);
  const [reduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)'));
  const [playing, setPlaying] = useState(() => !reduced.matches && !importing);
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const visibility = () => {
      if (document.hidden) {
        // Release decoder surfaces before the browser suspends this tab.
        player.current?.setHold('frozen');
        music.current?.pause();
      } else {
        player.current?.setHold(hold);
      }
      setHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [hold]);
  const [showCinemaProfiles, setShowCinemaProfiles] = useState(false);
  const showCinemaProfilesRef = useRef(false);
  const templateId = useRef(tpl.id);
  const selectYear = useRef(onCinemaYear);
  useEffect(() => { templateId.current = tpl.id; }, [tpl.id]);
  useEffect(() => { selectYear.current = onCinemaYear; }, [onCinemaYear]);
  const previousId = useRef<Template['id'] | undefined>(undefined);
  useEffect(() => {
    const changed = () => { if (reduced.matches) setPlaying(false); };
    reduced.addEventListener('change', changed);
    return () => reduced.removeEventListener('change', changed);
  }, [reduced]);
  const paused = useEffectEvent(() => !playing);
  const time = useRef<HTMLTimeElement>(null);
  const speed = (scene.adjustment?.speed ?? 100) / 100;
  // A user-selected file is already rendered at the requested speed.
  const selectedGenerated = typeof trackName === 'string' && isGeneratedMusic(trackName);
  const audioSpeed = scene.localAudio || scene.adjustment?.lengthMode || selectedGenerated ? 1 : speed;
  const playback = useRef({ speed, audioSpeed, frame: 0, total: 0 });
  const gesture = useRef<{ x: number; y: number; start: number; timer: number; comparing: boolean } | null>(null);
  useEffect(() => () => window.clearTimeout(gesture.current?.timer), []);
  const cancel = () => {
    const touch = gesture.current;
    gesture.current = null;
    window.clearTimeout(touch?.timer);
    if (touch?.comparing) onCompare?.(false);
  };
  const stage = stageFor(tpl);

  // Effects run in this order, so the player exists before it gets its first scene.
  useEffect(() => {
    const input = scrubber.current!;
    const track = segments.current!;
    const created = new PreviewPlayer(
      canvas.current!,
      (id, tier, sample) => blobOfTier(byId.current.get(id)!, tier, sample),
      (frame, count) => {
        // The player owns progress. Updating the timeline needn't render the React tree.
        const current = playback.current;
        current.frame = frame;
        reportFrame(frame, count);
        current.total = count;
        const showProfiles = templateId.current === 'cinema' && frame >= 138 && frame < 217;
        if (showCinemaProfilesRef.current !== showProfiles) {
          showCinemaProfilesRef.current = showProfiles;
          setShowCinemaProfiles(showProfiles);
        }
        const elapsed = clock(Math.floor(frame / FPS)) + ' / ' + clock(Math.round(count / FPS));
        if (time.current && time.current.textContent !== elapsed) time.current.textContent = elapsed;
        const audio = music.current;
        if (audio && !audio.paused) {
          const editSeconds = count / FPS;
          const trackSeconds = audio.duration / current.audioSpeed;
          const fadeSeconds = 0.8;
          const volume = Math.abs(trackSeconds - editSeconds) > 0.075
            ? Math.sin(Math.PI / 2 * Math.max(0, Math.min(1, (editSeconds - frame / FPS) / fadeSeconds)))
            : 1;
          if (Math.abs(audio.volume - volume) > 0.0001) audio.volume = volume;
        }
        input.value = String(frame);
        input.style.setProperty('--played', `${(frame / (count - 1)) * 100}%`);
        // A gapless strip only needs one fill, even on a 100-photo project.
        track.style.setProperty('--photos', String((frame / count) * track.childElementCount));
      },
      undefined,
      () => setPlaying(false),
      (id) => byId.current.get(id),
    );
    player.current = created;
    return () => { created.destroy(); previousId.current = undefined; };
  }, []);
  useEffect(() => player.current!.setHold(hidden ? 'frozen' : hold), [hidden, hold]);
  useEffect(() => {
    byId.current = new Map(photos.map((photo) => [photo.id, photo]));
    const previous = playback.current;
    const changed = previousId.current !== tpl.id;
    previousId.current = tpl.id;
    // On a speed change keep the same shot, including during press-to-compare.
    let target: number | undefined;
    if (changed && reduced.matches && paused()) target = representativeFrame(tpl.id, scene.adjustment?.speed);
    else if (changed) target = 0;
    else if (!changed && !importing && (previous.speed !== speed || previous.total !== total) && previous.total > 1)
      // All Cinema lengths share the first 15 seconds, including the profile picker.
      target = tpl.id === 'cinema' && previous.frame <= 15 * FPS
        ? previous.frame : Math.round(previous.frame * (total - 1) / (previous.total - 1));
    previous.speed = speed;
    previous.audioSpeed = audioSpeed;
    // The editor preview ends with the edit. The player and soundtrack both stop
    // there, and pressing play from the last frame starts a fresh preview.
    player.current!.setLooping(false);
    player.current!.setScene(scene, tpl);
    if (target !== undefined && target !== previous.frame) player.current!.seek(target);
  }, [scene, tpl, photos, speed, audioSpeed, total, reduced, importing]);
  useEffect(() => player.current!.setPlaying(playing), [playing]);
  useEffect(() => {
    if (importing) setPlaying(false);
    else if (!reduced.matches) setPlaying(true);
  }, [importing, reduced, tpl.id]);
  useEffect(() => {
    onPlayingChange?.(playing);
    if (!playing) reportFrame(playback.current.frame, playback.current.total);
  }, [playing, onPlayingChange]);
  useEffect(() => {
    if (!seekRequest) return;
    setPlaying(false);
    player.current?.seek(Math.round(seekRequest.frame));
  }, [seekRequest]);
  useEffect(() => {
    if (toggleRequest && !importing) setPlaying(current => !current);
  }, [toggleRequest, importing]);
  useEffect(() => {
    if (tpl.id === 'cinema' && profileSeek > 0) player.current?.seek(176);
  }, [profileSeek, tpl.id]);

  useEffect(() => {
    const audio = music.current;
    if (importing || !audio || !trackName || !trackAvailable) {
      setLoadedTrack(undefined);
      return;
    }
    let disposed = false;
    let localUrl: string | undefined;
    const source = typeof trackName === 'string' ? soundtrackFile(trackName, trackOption, trackVariant, total / FPS) : trackName.mix({ speed: localSpeed, countdown, celebration });
    void source.then(result => {
      if (disposed) return;
      audio.src = result instanceof Blob ? (localUrl = URL.createObjectURL(result)) : result.url;
      setLoadedTrack(trackName);
    }).catch(() => { if (!disposed) setLoadedTrack(undefined); });
    return () => {
      disposed = true;
      setLoadedTrack(undefined);
      audio.pause();
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [trackName, trackOption, trackVariant, trackAvailable, total, localSpeed, countdown, celebration, importing]);

  useEffect(() => {
    const audio = music.current;
    if (!audio) {
      setAudible(false);
      return;
    }
    if (!hidden && ready && audible && playing && hold === 'none') {
      let finished = false;
      const stopAudioAtEnd = () => {
        if (finished) return false;
        finished = true;
        audio.currentTime = trackPosition(audio, playback.current.total * audioSpeed / FPS, repeatAudio);
        audio.pause();
        return true;
      };
      const stopWhenAudioReachesEnd = () => {
        if (audio.paused) return;
        const frame = audioClock.current.read(audio.currentTime, audio.duration);
        if (frame !== undefined && frame >= playback.current.total && stopAudioAtEnd()) {
          player.current?.seek(playback.current.total - 1);
          setPlaying(false);
        }
      };
      audio.preservesPitch = true;
      audio.playbackRate = audioSpeed;
      if (audio.volume !== 1) audio.volume = 1;
      const startFrame = playback.current.frame;
      const requestedTime = startFrame * audioSpeed / FPS;
      const startTime = trackPosition(audio, requestedTime, repeatAudio);
      if (!repeatAudio && audio.duration > 0 && requestedTime >= audio.duration) {
        audio.pause();
        audio.currentTime = audio.duration;
        player.current?.setFrameClock(null);
        return () => player.current?.setFrameClock(null);
      }
      // Keep the displayed frame steady until the browser starts the audio.
      player.current?.setFrameClock(() => startFrame);
      audio.currentTime = startTime;
      let active = true;
      void audio.play().then(() => {
        if (!active) return;
        audioClock.current.reset(startFrame, startTime, audio.duration, audioSpeed);
        audio.addEventListener('timeupdate', stopWhenAudioReachesEnd);
        player.current?.setFrameClock(() => {
          if (audio.paused || audio.seeking) return;
          const frame = audioClock.current.read(audio.currentTime, audio.duration);
          if (frame === undefined) return;
          if (frame >= playback.current.total) {
            stopAudioAtEnd();
            return playback.current.total;
          }
          return frame;
        });
      }).catch((error: Error) => {
        if (active) {
          player.current?.setFrameClock(null);
          if (error.name !== 'AbortError') setAudible(false);
        }
      });
      return () => {
        active = false;
        audio.removeEventListener('timeupdate', stopWhenAudioReachesEnd);
        player.current?.setFrameClock(null);
        audio.pause();
      };
    }
    return () => audio.pause();
  }, [hidden, ready, audible, playing, hold, tpl.id, trackName, audioSpeed, total, profileSeek, repeatAudio]);

  return (
    <>
      <div className={css.canvasStage}>
      <canvas
        ref={canvas}
        data-testid="preview-canvas"
        width={stage.width / 2}
        height={stage.height / 2}
        onContextMenu={e => e.preventDefault()}
        onPointerDown={e => {
          if (importing || !e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const timer = window.setTimeout(() => {
            if (!gesture.current) return;
            gesture.current.comparing = true;
            onCompare?.(true);
          }, 220);
          gesture.current = { x: e.clientX, y: e.clientY, start: e.timeStamp, timer, comparing: false };
        }}
        onPointerMove={e => {
          const touch = gesture.current;
          if (touch && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 8) window.clearTimeout(touch.timer);
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onPointerUp={e => {
          const touch = gesture.current;
          cancel();
          if (!touch || touch.comparing) return;
          const dx = Math.abs(e.clientX - touch.x);
          const dy = Math.abs(e.clientY - touch.y);
          const elapsed = e.timeStamp - touch.start;
          if (Math.hypot(dx, dy) < 8 && elapsed < 220) setPlaying(p => !p);
          else if (dx > dy && dx > 8 && (dx > e.currentTarget.clientWidth * 0.2 || dx > elapsed * 0.4))
            onSwipe?.(e.clientX < touch.x ? 1 : -1);
        }}
        aria-label={t.preview}
        role="img"
        className="size-full cursor-pointer touch-pan-y select-none"
      />
      {showCinemaProfiles && onCinemaYear && (
        <div className={css.cinemaProfileTargets}>
          {cinemaYears.map((year, index) => (
            <button
              key={year}
              type="button"
              aria-label={`${year} ${t.titleHeading}`}
              aria-pressed={cinemaProfileIndex(scene.title) === index}
              onClick={() => {
                selectYear.current?.(String(year));
                player.current?.seek(176);
              }}
              className={css.cinemaProfileTarget}
              style={{ left: `${((169 + 314 * index) / 1280) * 100}%`, top: `${(361 / 720) * 100}%` }}
            >
              <span className="sr-only">{year}</span>
            </button>
          ))}
        </div>
      )}
      </div>
      <div
        aria-hidden="true"
        ref={segments}
        data-testid="segments"
        className={css.segments} style={photos.length > 30 ? { gap: 0 } : undefined}
      >
        {(photos.length > 30 ? photos.slice(0, 1) : photos).map((photo, i) => (
          <i key={photo.id} className="h-0.5 flex-1 overflow-hidden rounded-[1px] bg-white/35">
            <i
              className="block h-full origin-left bg-white"
              style={{ transform: `scaleX(clamp(0, var(--photos, 0) - ${i}, 1))` }}
            />
          </i>
        ))}
      </div>
      <div className={css.transport}>
        <button
          type="button"
          aria-label={playing ? t.pause : t.play}
          disabled={importing}
          onClick={() => setPlaying(!playing)}
          className="grid size-11 shrink-0 place-items-center rounded-full"
        >
          {playing ? (
            <span aria-hidden="true" className="h-3.5 w-3 border-x-4 border-white" />
          ) : (
            <Icon name="play" filled className="size-5" />
          )}
        </button>
        <input
          type="range"
          aria-label={t.scrubber}
          disabled={importing}
          min={0}
          max={total - 1}
          ref={scrubber}
          defaultValue={0}
          onChange={(event) => {
            setPlaying(false);
            player.current!.seek(Number(event.target.value));
          }}
          className={css.seek}
        />
        <time ref={time} />
        {trackName && (
          <>
            <audio ref={music} preload="auto" loop={repeatAudio} />
            <button
              type="button"
              disabled={importing || !ready}
              aria-label={audible ? t.mute : t.listen}
              className="grid size-11 shrink-0 place-items-center rounded-full"
              onClick={() => {
                if (!audible) setPlaying(true);
                setAudible(!audible);
              }}
            >
              <Icon name={audible ? 'sound' : 'muted'} className="size-5" />
            </button>
          </>
        )}
      </div>
    </>
  );
}
