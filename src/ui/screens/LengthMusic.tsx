import { type Adjustment, durationSeconds, isRecap, preset } from '../../templates/adjustments';
import type { Template, TemplateId } from '../../templates/contract';
import { type Dictionary, fill } from '../../i18n';
import { matchedMusicFor } from '../../media/matched-music';
import styles from './length-music.module.css';

const modes = ['original', '30', '45', 'minute', 'auto'] as const;
export const songs = {
  inspired: 'Inspired',
  carefree: 'Carefree',
  dreams: 'Dreams Become Real',
};
const codes = { inspired: 'USUAN1600022', carefree: 'USUAN1400037', dreams: 'USUAN1500027' };

/** One fixed audio source per template, including any confirmed variant match. */
export function fixedTrackLabel(id: TemplateId, current?: Adjustment, hasTrack = true): string {
  if (id === 'keep-smiling') return 'Avicii — The Nights';
  if (id === 'timeline') return '自選配樂';
  if (current?.music === 'original') return hasTrack ? '模板原配樂' : '無配樂';
  if (current?.music) return songs[current.music];
  const matched = matchedMusicFor(id, current);
  return matched ? `${matched.artist} — ${matched.name}` : hasTrack ? '模板原配樂' : '無配樂';
}

export function LengthMusic({ id, count, duration, capacity, paced, value, disabled, hasTrack, soundtrackIsAvailable, unavailableLabel, musicDisabled, onMusicDisabled, onAdjust, t }: {
  id: TemplateId; count: number; duration: number; capacity?: number; paced?: Template['paced']; value?: Adjustment; disabled: boolean; hasTrack: boolean;
  soundtrackIsAvailable: boolean; unavailableLabel: string;
  musicDisabled: boolean; onMusicDisabled: (disabled: boolean) => void;
  onAdjust: (next: Adjustment) => void; t: Dictionary;
}) {
  const current = value ?? preset(id);
  const mode = current.lengthMode ?? (isRecap(id) ? modes[current.option] : 'original');
  const song = current.music;
  const pastLives = id === 'camera-roll' && !!matchedMusicFor(id, current);
  const pace = current.cameraPace ?? 4;
  const follow = mode === 'minute' ? !!paced : !current.music || current.music !== 'original'
    || ['keep-smiling','year-dump','photo-dump','thank-year','city-moments','pop-grid','year-finale','wild-travel','portal','mosaic'].includes(id);
  const auto = durationSeconds(id, 'auto', count);
  return <div className={styles.panel}>
    <fieldset className={id === 'keep-smiling' ? styles.quotes : undefined} disabled={disabled} aria-label={t.recapDuration}>
      {modes.map((lengthMode, index) => id === 'keep-smiling' && lengthMode === 'auto' ? null : (
        <button key={lengthMode} type="button" aria-label={index === 3 && follow ? '跟拍' : undefined} aria-pressed={mode === lengthMode}
          title={index === 3 && follow ? '依拍點換圖，最長 60 秒' : lengthMode === 'auto' ? '每個素材約 2 秒，最長 60 秒' : undefined}
          onClick={() => onAdjust({ ...current, lengthMode,
            option: isRecap(id) ? (index === 4 ? 3 : index) : current.option,
            speed: 100 })}>
          {index === 3 && follow ? <>跟拍<small>最長 60 秒</small></> : index === 0 ? t.original : index === 4 ? `自動 ${auto} 秒` : fill(t.durationLabel, [0,30,45,60][index]!)}
        </button>
      ))}
    </fieldset>
    {id === 'keep-smiling' && <p className={styles.cap}>原版 8 張 · 22.03 秒。開場 5.70 秒，前 8 張照原片切換。延長段每 5 拍換一張，24 張達 60 秒。</p>}
    <div className={styles.song}>
      <span>配樂</span>
      <strong>{musicDisabled ? t.noMusicSelected : soundtrackIsAvailable ? fixedTrackLabel(id, current, hasTrack) : unavailableLabel}</strong>
      {soundtrackIsAvailable && <button type="button" className={styles.musicToggle} disabled={disabled} aria-pressed={!musicDisabled}
        onClick={() => onMusicDisabled(!musicDisabled)}>
        {musicDisabled ? t.musicOn : t.musicOff}
      </button>}
      {song && song !== 'original' && <details>
        <summary>署名</summary>
        <div>分享時請附上<br/><a href={'https://incompetech.com/music/royalty-free/index.html?isrc=' + codes[song]} target="_blank" rel="noreferrer">{songs[song]} — Kevin MacLeod (incompetech.com)</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a> · 節錄、調整音量與淡入淡出</div>
      </details>}
    </div>
    {pastLives && mode === 'minute' && <>
      <fieldset className={styles.pace} disabled={disabled} aria-label="換圖節奏">
        {([4, 2] as const).map(beats => (
          <button key={beats} type="button" aria-pressed={pace === beats}
            onClick={() => onAdjust({ ...current, cameraPace: beats })}>
            {beats} 拍 · {beats === 4 ? '2.07' : '1.03'} 秒
          </button>
        ))}
      </fieldset>
    </>}
    {paced && <>
      <div className={styles.timing} aria-live="polite">
        <span>{id === 'keep-smiling' ? '126 BPM · 延長段每張約 2.38 秒' : pastLives ? '116 BPM · 開場 3.73 秒' : id === 'calling' && !!matchedMusicFor(id, current)
          ? '134 BPM · 開場 5.36 秒' : '依素材跟拍 · 最長 60 秒'}</span>
        <strong>片長 {duration.toFixed(2)} 秒</strong>
      </div>
      {id !== 'keep-smiling' && capacity !== undefined && <p className={styles.cap}>
        依目前節奏，60 秒內純照片最多約可排 {capacity} 張；照片較少時影片會較短。
      </p>}
      {(paced.used < count || paced.clipped) && <output className={styles.cap}>
        {paced.used < count && `本次使用 ${paced.used}／${count} 個素材，尚有 ${count - paced.used} 個未排入。`}
        {paced.clipped && '片長已達 60 秒上限，最後一段素材會提早結束。'}
        {pastLives && pace === 4 && '可選 2 拍以容納更多素材。'}
      </output>}
    </>}
  </div>;
}
