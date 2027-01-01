import { type Adjustment, preset } from '../../templates/adjustments';
import { formatDurationClock } from '../../core/duration';
import type { Template, TemplateId } from '../../templates/contract';
import type { Dictionary } from '../../i18n';
import { matchedMusicFor } from '../../media/matched-music';
import styles from './length-music.module.css';

export const songs = {
  inspired: 'Inspired',
  carefree: 'Carefree',
  dreams: 'Dreams Become Real',
};
const codes = { inspired: 'USUAN1600022', carefree: 'USUAN1400037', dreams: 'USUAN1500027' };

/** One fixed audio source per template, including any confirmed variant match. */
export function fixedTrackLabel(id: TemplateId, current: Adjustment | undefined, hasTrack: boolean, t: Dictionary): string {
  if (id === 'keep-smiling') return 'Avicii — The Nights';
  if (id === 'travel-record') return t.travelDiaryMusic;
  if (id === 'timeline') return t.customMusic;
  if (current?.music === 'original') return hasTrack ? t.templateMusic : t.noMusicSelected;
  if (current?.music) return songs[current.music];
  const matched = matchedMusicFor(id, current);
  return matched ? matched.artist + ' — ' + matched.name : hasTrack ? t.templateMusic : t.noMusicSelected;
}

function formatMessage(message: string, values: Record<string, string | number>) {
  let result = message;
  for (const [key, value] of Object.entries(values)) result = result.split('{' + key + '}').join(String(value));
  return result;
}

export function LengthMusic({ id, value, disabled, hasTrack, soundtrackIsAvailable, unavailableLabel, musicDisabled, onMusicDisabled, onAdjust, t }: {
  id: TemplateId; value?: Adjustment; disabled: boolean; hasTrack: boolean;
  soundtrackIsAvailable: boolean; unavailableLabel: string;
  musicDisabled: boolean; onMusicDisabled: (disabled: boolean) => void;
  onAdjust: (next: Adjustment) => void; t: Dictionary;
}) {
  const current = value ?? preset(id);
  const song = current.music;
  const pastLives = id === 'camera-roll' && !!matchedMusicFor(id, current);
  const fixedTemplateTrack = id !== 'timeline' && hasTrack && (song === undefined || song === 'original');
  const pace = current.cameraPace ?? 4;
  return <div className={styles.panel}>
    <div className={styles.song}>
      <span>{fixedTemplateTrack ? t.templateFixedMusic : t.musicLabel}</span>
      <strong>{musicDisabled ? t.noMusicSelected : soundtrackIsAvailable ? fixedTrackLabel(id, current, hasTrack, t) : unavailableLabel}</strong>
      {soundtrackIsAvailable && <button type="button" className={styles.musicToggle} disabled={disabled} aria-pressed={!musicDisabled}
        onClick={() => onMusicDisabled(!musicDisabled)}>
        {musicDisabled ? t.musicStateOff : t.musicStateOn}
      </button>}
      {song && song !== 'original' && <details>
        <summary>{t.musicCreditHeading}</summary>
        <div>{t.musicCredits}<br/><a href={'https://incompetech.com/music/royalty-free/index.html?isrc=' + codes[song]} target="_blank" rel="noreferrer">{songs[song]} — Kevin MacLeod (incompetech.com)</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a> · {t.musicCreditDetails}</div>
      </details>}
    </div>
    {pastLives && current.lengthMode === 'minute' && <>
      <fieldset className={styles.pace} disabled={disabled} aria-label={t.beatPace}>
        {([4, 2] as const).map(beats => (
          <button key={beats} type="button" aria-pressed={pace === beats}
            onClick={() => onAdjust({ ...current, cameraPace: beats })}>
            {formatMessage(t.beatDuration, { n: beats, seconds: beats === 4 ? '2.07' : '1.03' })}
          </button>
        ))}
      </fieldset>
    </>}
  </div>;
}

export function TimingDetails({ id, count, duration, capacity, maxSeconds, paced, value, t }: {
  id: TemplateId; count: number; duration: number; capacity?: number; maxSeconds: number;
  paced?: Template['paced']; value?: Adjustment; t: Dictionary;
}) {
  if (!paced && id !== 'keep-smiling' && id !== 'photo-dump') return null;
  const current = value ?? preset(id);
  const pastLives = id === 'camera-roll' && !!matchedMusicFor(id, current);
  const pace = current.cameraPace ?? 4;
  return <div className={styles.info}>
      {id === 'keep-smiling' && <p className={styles.cap}>{t.keepSmilingPace}</p>}
      {paced && <>
      <div className={styles.timing} aria-live="polite">
        <span>{id === 'keep-smiling' ? t.keepSmilingTiming : pastLives ? t.cameraRollTiming : id === 'calling' && !!matchedMusicFor(id, current) ? t.callingTiming : formatMessage(t.followingMediaTiming, { n: maxSeconds })}</span>
        <strong>{formatMessage(t.durationWithSeconds, { n: formatDurationClock(duration) })}</strong>
      </div>
      {id !== 'keep-smiling' && capacity !== undefined && <p className={styles.cap}>
        {formatMessage(t.photoCapacityHint, { seconds: maxSeconds, capacity })}
      </p>}
      {(paced.used < count || paced.clipped) && <output className={styles.cap}>
        {paced.used < count && formatMessage(t.pacingUsage, { used: paced.used, total: count, n: count - paced.used })}
        {paced.clipped && id !== 'photo-dump' && formatMessage(t.pacingClipped, { n: maxSeconds })}
        {pastLives && pace === 4 && t.fasterPaceHint}
      </output>}
      </>}
      {id === 'photo-dump' && <p className={styles.cap}>{t.photoDumpTiming}</p>}
  </div>;
}
