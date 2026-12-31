import type { TimelineAudio } from '../media/timeline-audio';
import type { PairGroups } from './pair-groups';
import type { Adjustment } from './adjustments';
import type { TEMPLATE_IDS } from '../core/template-ids';

/** Logical drawing space. Templates draw in these units; the compositor scales to the output size. */
export const STAGE = { width: 1080, height: 1920 } as const;

export type PhotoId = string;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
/**
 * S: at most 480 px on the long edge. L: at most 1600 px. Both have white where the photo was transparent.
 * C: the photo with its transparency, at most 800 px. Only a photo whose `cutout` is true has one.
 */
export type Tier = 'S' | 'L' | 'C';
export type AssetReq = { id: PhotoId; tier: Tier; sample?: number };
export type AssetLookup = (id: PhotoId, tier: Tier, sample?: number) => CanvasImageSource;
export interface AssetProvider {
  ensure(reqs: readonly AssetReq[], signal?: AbortSignal): Promise<AssetLookup>;
  /** Starts loading what a coming frame needs. */
  prefetch?(reqs: readonly AssetReq[]): void;
}

/** `cutout`: the picked file had transparent parts, as a subject lifted out of a photo has. */
/** Normalized point in the source image to keep near the centre of a cover crop. */
export type FocalPoint = { x: number; y: number };
/** User crop framing. Older projects omit zoom and keep the default 1× scale. */
export type PhotoFraming = FocalPoint & { zoom?: number };
/** The selected source interval for a video and whether its shot may outlast the authored slot. */
export type VideoEdit = { startSeconds: number; endSeconds: number; extend: boolean };
export function readVideoEdit(value: unknown, sourceSeconds?: number): VideoEdit | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const edit = value as Record<string, unknown>;
  if (typeof edit.startSeconds !== 'number' || !Number.isFinite(edit.startSeconds) || edit.startSeconds < 0 ||
    typeof edit.endSeconds !== 'number' || !Number.isFinite(edit.endSeconds) || edit.endSeconds <= edit.startSeconds ||
    typeof edit.extend !== 'boolean' || (sourceSeconds !== undefined && (!Number.isFinite(sourceSeconds) || edit.endSeconds > sourceSeconds))) return undefined;
  return { startSeconds: edit.startSeconds, endSeconds: edit.endSeconds, extend: edit.extend };
}
export type ScenePhoto = { id: PhotoId; aspect: number; caption: string; cutout: boolean; framing?: PhotoFraming; videoEdit?: VideoEdit; samples?: number; videoSeconds?: number; detail?: Uint8Array };

/** Independently editable text used by the Netflix-style Annual Movie template. */
export type CinemaCopy = {
  profileHeading: string;
  title: string;
  description: string;
  episode: string;
};
export const CINEMA_COPY_LIMIT = 48;
export const CINEMA_DESCRIPTION_LIMIT = 180;

export type Scene = {
  creditFrame?: number;
  remainingFrames?: number;
  /** Frame in the finished cut, when an extension replays an authored shot. */
  outputFrame?: number;
  /** Project-wide soundtrack mute, independent of each template's assigned song. */
  musicDisabled?: boolean;
  /** A soundtrack planner already assigns each photo its own shot. */
  fixedCadence?: boolean;
  adjustment?: Adjustment;
  localAudio?: TimelineAudio;
  pairGroups?: PairGroups;
  templateId: TemplateId;
  title: string;
  subtitle: string;
  cinemaCopy?: CinemaCopy;
  /** Optional multiline ending copy for local templates with editable credits. */
  credits?: string;
  photos: readonly ScenePhoto[];
  seed: number;
  strings: { outro: string; months: readonly string[] };
  fontStack: string;
};

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type Stage = Readonly<{ width: number; height: number }>;
export const stageFor = (tpl: Template): Stage => tpl.stage ?? STAGE;

/**
 * `assetsAt` and `draw` depend only on their arguments: no clock, no `Math.random`, no canvas reads.
 * That is what makes a preview and an export of one scene identical.
 */
export interface Template {
  paced?: { used: number; clipped: boolean };
  id: TemplateId;
  videoSlots?: ReadonlyMap<string, { slotSeconds: number; extraSeconds: number; canExtend: boolean }>;
  /** Logical drawing space when a template uses a different aspect ratio. */
  stage?: Stage;
  soundtrack?: TemplateId;
  /** A full-screen brand card already shows the domain in place of the corner watermark. */
  brandCardAt?: number;
  frames(n: number): number;
  partialFrames?(n: number): number | undefined;
  durationFor(n: number): number;
  /** The native start frame whose shot a paced cut should borrow, for a template with its own order of transitions. */
  montageSlot?(index: number, start: number, length: number): number;
  assetsAt(frame: number, scene: Scene): AssetReq[];
  draw(ctx: Ctx2D, frame: number, scene: Scene, assets: AssetLookup, pixelScale?: number): void;
}
