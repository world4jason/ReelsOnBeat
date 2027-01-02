import { localIds } from '../core/local-names';
import { FPS } from '../core/timeline';
import type { Scene, Template, TemplateId } from './contract';
import { beatMaps, type BeatMapKey } from './beat-map';
import { sceneAtPhotoOffset, scorePhotoOffsetAt, scoreSourceFrameAt, scoreTimingFor, type ScoreTiming } from './score-timing';
import { isMatchedCameraRoll, matchedCameraRollDurationFrames, matchedCameraRollScene, type CameraRollPace } from './camera-roll-pace';

export const SPEED = { min: 75, max: 200, step: 5 };

// Fixed-length audio keeps its opening at the original speed. Stretching
// those frames too would delay the first visual cue on long exports.
const fixedOpening: Partial<Record<TemplateId, number>> = {
  cinema: 450, calling: 162, credits: 150, 'camera-roll': 104, 'dtmf-grid': 147,
  'month-book': 157, 'love-film': 267, 'travel-record': 148, 'film-trip': 162,
  'pop-grid': 147, 'travel-2025': 120, 'plane-window': 267, 'season-end': 170,
  'retro-play': 228, 'wild-travel': 198, 'city-moments': 140, 'end-roll': 171, 'photo-dump': 186,
  'city-recap': 180,
};

const stills: Partial<Record<TemplateId, number>> = {
  'shibuya-night': 171,
  'travel-journal': 42,
  'vlog-three': 170,
  'little-moments': 85,
  'vlog-two': 110,
  'vlog-one': 38,
  'recap-moments': 62,
  'minute-vlog': 50,
  'recap-2025': 80,
  'party-recap': 55,
  'moments-cinema': 140,
  'to-the-moon': 225, 'osaka-neon-tall': 58, 'osaka-neon-stretch': 58,
  'keep-smiling': 186, 'year-finale': 311, 'wild-travel': 53, 'dtmf-grid': 90, 'camera-roll': 48, 'year-dump': 72,
  'year-in-motion': 218, 'platform-diary': 216, 'year-laurels': 75,
  'end-roll': 410, 'travel-record': 145, 'photo-dump': 150, 'love-film': 175, 'season-end': 85,
  'film-trip': 89, 'pop-grid': 116, 'here-with-me': 124, 'travel-2025': 73, 'city-moments': 70,
  'thank-year': 94, 'plane-window': 165, 'month-book': 470, 'retro-play': 197, 'city-recap': 95,
  credits: 65, cinema: 315, 'cinema-memories': 213, 'cinema-2026': 212,
  calling: 96, timeline: 935, nest: 32, pairs: 279, pile: 266, rollover: 68, sticker: 80, portal: 85, mosaic: 164,
};

/** Show a useful frame even when motion is turned off. */
export const representativeFrame = (id: TemplateId, speed = 100) => Math.round((stills[id] ?? 0) * 100 / speed);

/** Integer percentages keep saved speeds and audio filenames unambiguous. */
export type LengthMode = 'minute' | 'auto' | 'original' | '30' | '45';
export type MusicChoice = 'original' | 'carefree' | 'inspired' | 'dreams';
export function durationSeconds(id: TemplateId, mode: LengthMode | undefined, count: number, maxSeconds = 60) {
  const maximum = Math.max(60, maxSeconds);
  if (mode === 'auto') return Math.min(maximum, Math.max(id === 'cinema' ? 18 : 12, 2 * count));
  return mode === 'minute' ? maximum : mode === '30' ? 30 : mode === '45' ? 45 : 0;
}
export type Adjustment = {
  lengthMode?: LengthMode;
  music?: MusicChoice;
  cameraPace?: CameraRollPace;
  speed: number; amount: number; option: number; shuffle: number;
  /** Optional template variant, currently used by the year-finale pair. */
  variant?: 0 | 1;
  countdown?: boolean; celebration?: boolean;
  startYear?: number; endYear?: number;
};

export const recapLengths = [0, 30, 45, 60] as const; // 0 keeps the original cut.
const recapIds = ['cinema', 'calling', ...localIds] as const;
export const isRecap = (id: TemplateId) => recapIds.some(key => id === key);
const originalOnlyScoreIds = new Set<TemplateId>(['year-dump', 'thank-year', 'city-moments']);

export const timelineSpeed = { ...SPEED, step: 25 };
export type Adjustments = Partial<Record<TemplateId, Adjustment>>;

type Controls = {
  min: number; max: number; normal: number;
  soft: [number, number]; dynamic: [number, number];
  shuffle?: boolean;
};
export const controls: Partial<Record<TemplateId, Controls>> = {
  timeline: { min: 60, max: 140, normal: 100, soft: [80, 2], dynamic: [120, 1] },
  nest: { min: 15, max: 42, normal: 25, soft: [20, 0], dynamic: [36, 2], shuffle: true },
  pairs: { min: 60, max: 150, normal: 100, soft: [125, 0], dynamic: [70, 1] },
  pile: { min: 70, max: 130, normal: 100, soft: [85, 0], dynamic: [118, 2], shuffle: true },
  rollover: { min: 65, max: 145, normal: 100, soft: [85, 1], dynamic: [130, 2] },
  sticker: { min: 65, max: 125, normal: 100, soft: [80, 1], dynamic: [118, 2], shuffle: true },
  portal: { min: 70, max: 120, normal: 100, soft: [80, 1], dynamic: [112, 2], shuffle: true },
  mosaic: { min: 0, max: 6, normal: 2, soft: [1, 0], dynamic: [4, 1], shuffle: true },
};

export function preset(id: TemplateId, style: 'soft' | 'original' | 'dynamic' = 'original'): Adjustment {
  const spec = controls[id];
  const [amount, option] = !spec || style === 'original' ? [spec?.normal ?? 100, 0] : spec[style];
  return { amount, option, speed: style === 'soft' ? (id === 'timeline' ? 75 : 80) : style === 'dynamic' ? 125 : 100, shuffle: 0 };
}

export function reshuffle(id: TemplateId, value: Adjustment): Adjustment {
  if (id === 'mosaic') return { ...value, option: (value.option + 1) % 3 };
  let option = value.option;
  if (id === 'pile' && option === 0) option = 1;
  if (id === 'nest' && option === 1) option = 0;
  return { ...value, option, shuffle: (value.shuffle + 1) >>> 0 };
}

/** A missing or damaged preference must never prevent reopening the photos. */
export function readAdjustments(raw: unknown): Adjustments {
  const result: Adjustments = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const id of recapIds) {
    const value = (raw as Adjustments)[id];
    const option = value?.option;
    if (option !== undefined && Number.isInteger(option) && option >= 0 && option < recapLengths.length) {
      const saved: Adjustment = { ...preset(id), option };
      if (value?.variant === 0 || value?.variant === 1) saved.variant = value.variant;
      if (value?.lengthMode && ['minute','auto','original','30','45'].includes(value.lengthMode)) saved.lengthMode = value.lengthMode;
      if (id === 'camera-roll' && (value?.cameraPace === 2 || value?.cameraPace === 4)) saved.cameraPace = value.cameraPace;
      result[id] = saved;
    }
  }
  for (const id of Object.keys(controls) as TemplateId[]) {
    const value = (raw as Adjustments)[id];
    const limits = controls[id]!;
    if (!value) continue;
    const { speed, amount, option, shuffle } = value;
    if (Number.isInteger(speed) && speed >= SPEED.min && speed <= SPEED.max && speed % (id === 'timeline' ? timelineSpeed.step : SPEED.step) === 0 &&
        Number.isInteger(amount) && amount >= limits.min && amount <= limits.max &&
        [0, 1, 2].includes(option) && Number.isInteger(shuffle) && shuffle >= 0 && shuffle <= 0xffffffff) {
      const saved: Adjustment = { speed, amount, option, shuffle };
      if (id === 'timeline') {
        for (const key of ['countdown', 'celebration'] as const) {
          if (typeof value[key] === 'boolean') saved[key] = value[key];
        }
        for (const key of ['startYear', 'endYear'] as const) {
          const year = value[key];
          if (year !== undefined && Number.isInteger(year) && year >= 1000 && year <= 9999) saved[key] = year;
        }
      }
      if (value?.lengthMode && ['minute','auto','original','30','45'].includes(value.lengthMode)) saved.lengthMode = value.lengthMode;
      result[id] = saved;
    }
  }
  return result;
}

export function adjustedScene(scene: Scene, value?: Adjustment): Scene {
  if (!value) return scene;
  return { ...scene, adjustment: value, seed: (scene.seed + value.shuffle * 73) >>> 0 };
}

/** Preview, prefetch and export all sample the same source instant. Continuous
 * camera paths can use subframes. Discrete tile cuts need integer indices. */
export function atSpeed(base: Template, speed = 100, option = 0, lengthMode?: LengthMode,
  adjustment?: Pick<Adjustment, 'cameraPace' | 'music'>): Template {
  const legacy = !lengthMode && isRecap(base.id) ? recapLengths[option] : 0;
  if (!legacy && (!lengthMode || lengthMode === 'original') && speed === 100) return base;
  const matchedCameraRoll = base.id === 'camera-roll'
    && isMatchedCameraRoll({ lengthMode, option, music: adjustment?.music });
  const frames = (n: number) => {
    if (matchedCameraRoll) return matchedCameraRollDurationFrames(n, adjustment?.cameraPace);
    const seconds = durationSeconds(base.id, lengthMode, n, base.durationFor(n)) || legacy;
    return seconds ? seconds * FPS : Math.round(base.frames(n) * 100 / speed);
  };
  const minuteMode = lengthMode === 'minute' || (!lengthMode && isRecap(base.id) && option === 3);
  const scoreKey = (scene: Scene) => base.id === 'year-finale'
    ? `${base.id}:${scene.adjustment?.variant ?? 0}`
    : base.id === 'pop-grid' && scene.adjustment?.music === 'carefree'
      ? 'pop-grid:carefree'
      : base.id;
  const scoreTimingForScene = (scene: Scene): ScoreTiming | undefined => {
    if (!minuteMode) return undefined;
    const music = scene.adjustment?.music;
    const allowed = base.id === 'pop-grid'
      ? music === 'original' || music === 'carefree'
      : originalOnlyScoreIds.has(base.id)
        ? music === undefined || music === 'original'
        : music === undefined;
    return allowed ? scoreTimingFor(scoreKey(scene), scene.photos.length) : undefined;
  };
  const mappedSource = (frame: number, scene: Scene) => {
    const variant = base.id === 'year-finale' ? scene.adjustment?.variant ?? 0 : undefined;
    const key: BeatMapKey = variant === undefined ? base.id : `${base.id}:${variant}`;
    const beatMap = minuteMode
      ? beatMaps[key] ?? beatMaps[base.id]
      : undefined;
    if (!beatMap?.length) return undefined;
    const time = frame / FPS;
    let right = beatMap.findIndex(([output]) => output >= time);
    if (right < 0) right = beatMap.length - 1;
    if (right === 0) return beatMap[0]![1];
    const [rightTime, rightFrame] = beatMap[right]!;
    const [leftTime, leftFrame] = beatMap[right - 1]!;
    const p = (time - leftTime) / Math.max(0.0001, rightTime - leftTime);
    return leftFrame + (rightFrame - leftFrame) * p;
  };
  const source = (f: number, scene: Scene) => {
    // The matched Past Lives version uses its own 60-second photo cadence.
    // Pass timeline frames through to camera-roll so its beat plan can use them directly.
    if (base.id === 'camera-roll' && minuteMode && scene.adjustment?.music === undefined) return f;
    const scoreTiming = scoreTimingForScene(scene);
    if (scoreTiming) {
      const scoreSource = scoreSourceFrameAt(scoreTiming, f, base.frames(scene.photos.length) - 1);
      if (scoreSource !== undefined) return scoreSource;
    }
    const beatFrame = scene.adjustment?.music === undefined
      ? mappedSource(f, scene)
      : undefined;
    if (beatFrame !== undefined) return beatFrame;
    const n = scene.photos.length;
    // Keep the opening synced to the score, including the clicks and the first downbeat.
    const fixed = !minuteMode && (legacy || lengthMode === '30' || lengthMode === '45' || lengthMode === 'auto');
    const intro = fixed && (!adjustment?.music || adjustment.music === 'original')
      ? fixedOpening[base.id] ?? 0
      : base.id === 'cinema' ? 15 * FPS : base.id === 'calling' ? 162 : base.id === 'credits' ? 5 * FPS : 0;
    if (f <= intro) return f;
    const t = intro + (f - intro) * (base.frames(n) - 1 - intro) / (frames(n) - 1 - intro);
    return base.id === 'mosaic' || base.id === 'timeline' ? Math.round(t) : t;
  };
  return {
    ...base, frames,
    brandCardAt: base.brandCardAt === undefined ? undefined : Math.round(base.brandCardAt * 100 / speed),
    durationFor: n => frames(n) / FPS,
    assetsAt: (f, scene) => {
      const timing = scoreTimingForScene(scene);
      const view = timing ? sceneAtPhotoOffset(scene, scorePhotoOffsetAt(timing, f)) : scene;
      return base.assetsAt(source(f, scene), matchedCameraRoll ? matchedCameraRollScene(view) : view);
    },
    draw: (ctx, f, scene, assets, pixelScale = 1) => {
      const timing = scoreTimingForScene(scene);
      const view = timing ? sceneAtPhotoOffset(scene, scorePhotoOffsetAt(timing, f)) : scene;
      base.draw(ctx, source(f, scene), matchedCameraRoll ? matchedCameraRollScene(view) : view, assets, pixelScale);
    },
  };
}
