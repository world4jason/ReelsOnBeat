import { templateCopy, isTemplateDefault as isLocalizedTemplateDefault } from './template-copy';
import type { PairGroups } from '../templates/pair-groups';
import { offered, templateCatalog } from '../templates/registry';
import { isTemplateReleased } from '../templates/release-status';
import { isRecap, preset, type Adjustment, type Adjustments } from '../templates/adjustments';
import { minimumMedia } from '../templates/media-requirements';
import { mediaCapacity } from '../templates/media-capacity';
import { mediaLimit } from '../core/timeline';
import { fixedPhotoCount } from '../templates/media-requirements';
import { LIMITS, sanitizeDraft, sanitizeLine, sanitizeMultiline } from '../core/text';
import { type Locale, videoStrings } from '../i18n';
import type { UnsupportedReason } from '../media/exporter';
import type { PhotoAsset } from '../media/photo-pipeline';
import { matchedMusicFor } from '../media/matched-music';
import type { Project } from '../storage/history';
import { CINEMA_COPY_LIMIT, CINEMA_DESCRIPTION_LIMIT, readVideoEdit, type CinemaCopy, type PhotoFraming, type Scene, type TemplateId, type VideoEdit } from '../templates/contract';
import type { ExportQuality } from '../core/export-size';

/** Default export quality for brand-new projects and legacy drafts that predate per-draft quality storage. */
export const NEW_PROJECT_EXPORT_QUALITY: ExportQuality = 2160;

/**
 * `thumb` is an object URL of the small tier. The shell creates and revokes it.
 * The caption lives on the photo, so it moves with it and goes when it goes.
 */
export type Photo = PhotoAsset & { thumb: string; caption: string };

export type Toast = { id: number; kind: 'unreadable' | 'truncated' | 'duplicates'; count: number };

export type Failure = {
  /** `stalled` is reported after the automatic retry stalled too. `restart`: the page was left meanwhile. */
  kind: 'unsupported' | 'encoder' | 'media' | 'music' | 'stalled' | 'restart' | 'unknown';
  quality: ExportQuality;
  /** Names the resolution, the step and the frame. The same in every language, so it can be searched for. */
  code: string;
  /** Sanitized report prepared for an explicit copy action. */
  diagnostic: string;
  /** The item that could not be read. */
  photoId?: string;
};

export type Result = { blob: Blob; url: string; seconds: number; quality: ExportQuality; fileName: string; poster: string; audioIncluded: boolean; outputBytes?: number; averageBitrate?: number; averageVideoBitrate?: number; width?: number; height?: number; bitrateRangeMet?: boolean | null };

export type EditorState = {
  phase: 'home' | 'preparing' | 'edit' | 'exporting' | 'done';
  /** Set when no video can be made on this page as it is. */
  unsupported: UnsupportedReason | null;
  percent: number;
  result: Result | null;
  /** Shown as an alert over the editor. */
  failure: Failure | null;
  /** In video order. */
  photos: readonly Photo[];
  /** The photo deleted last and where it was, for as long as it can be put back. */
  removed: { photo: Photo; index: number; pairGroups?: PairGroups } | null;
  /** Absent until manually arranged. */
  pairGroups?: PairGroups;
  adjustments: Adjustments;
  /** Project-wide audio preference, retained while switching templates. */
  musicDisabled: boolean;
  /** Project-wide export resolution, persisted in drafts and saved projects. */
  exportQuality: ExportQuality;
  templateId: TemplateId;
  /** `null` until edited: the video then shows the words of its language. */
  title: string | null;
  subtitle: string | null;
  credits: string | null;
  cinemaCopy: CinemaCopy | null;
  // Keep independently edited titles and end rolls while browsing other looks.
  copyDrafts: Record<string, {title: string | null; subtitle: string | null; credits: string | null; cinemaCopy?: CinemaCopy | null}>;
  /** Every random-looking choice a template makes comes from this. */
  seed: number;
  /** The history record this video is kept in; `null` until it is first made. */
  projectId: string | null;
  /** The language of the video's words when it was reopened from history; `null` means the page's. */
  videoLocale: Locale | null;
  samplePreview: boolean;
  /** A real-media import from the built-in trial is kept separate until it succeeds. */
  trialReplacement: boolean;
  /** A first import can become editable while later files are still decoding. */
  importStage: 'none' | 'processing' | 'usable' | 'completed' | 'cancelled';
  /** The batch being read. It joins `photos` only when the whole batch is done. */
  incoming: readonly Photo[];
  progress: { done: number; total: number };
  toasts: readonly Toast[];
  nextToastId: number;
};

export type Action =
  /** `templateId` is set where the picker was opened for one template; otherwise the chosen one stays. */
  | { type: 'ingestStarted'; total: number; seed: number; progressive?: boolean; templateId?: TemplateId; locale?: Locale; trialReplacement?: boolean }
  | { type: 'reordered'; from: string; to: string }
  | { type: 'captionSet'; id: string; caption: string }
  | { type: 'framingSet'; id: string; framing: PhotoFraming }
  | { type: 'videoEditSet'; id: string; videoEdit: VideoEdit }
  | { type: 'textSet'; title: string; subtitle: string }
  | { type: 'creditsSet'; title: string; credits: string }
  | { type: 'cinemaCopySet'; value: CinemaCopy }
  | { type: 'pairsSet'; groups?: PairGroups }
  | { type: 'adjusted'; value: Adjustment }
  | { type: 'musicDisabledSet'; disabled: boolean }
  | { type: 'exportQualitySet'; quality: ExportQuality }
  | { type: 'templateSet'; templateId: TemplateId }
  | { type: 'photosRead'; done: number; photos: readonly Photo[] }
  | { type: 'ingestFinished'; failed: number; truncated: number; duplicates: number; templateId?: TemplateId; samplePreview?: boolean; updates?: ReadonlyMap<number, Photo> }
  | { type: 'ingestCancelled' }
  | { type: 'removed'; id: string }
  | { type: 'removalUndone' }
  | { type: 'removalDropped' }
  | { type: 'unsupported'; reason: UnsupportedReason }
  | { type: 'exportStarted' }
  | { type: 'exportProgressed'; percent: number }
  | { type: 'exportSucceeded'; result: Result; projectId: string }
  | { type: 'startedFromLibrary'; photos: readonly Photo[]; seed: number; templateId?: TemplateId; locale: Locale }
  | { type: 'restored'; project: Project; photos: readonly Photo[] }
  | { type: 'exportFailed'; failure: Failure }
  | { type: 'exportCancelled' }
  | { type: 'failureDismissed' }
  | { type: 'resultClosed' }
  | { type: 'startedOver' }
  | { type: 'toastExpired'; id: number };

// Only new projects get the one-minute cut. Restored projects retain their saved mix.
function newMixes(samplePreview = false): Adjustments {
  const mixes: Adjustments = {};
  const bundles: Partial<Record<TemplateId, Adjustment['music']>> = {
    nest: 'inspired',
    pairs: 'dreams',
    pile: 'carefree',
    rollover: 'carefree',
    sticker: 'carefree',
  };
  for (const template of templateCatalog) {
    const { id } = template;
    const adjustment: Adjustment = { ...preset(id), lengthMode: samplePreview ? 'original' : 'minute', option: !samplePreview && isRecap(id) ? 3 : 0 };
    const matched = matchedMusicFor(id, adjustment);
    // Keep each supplied soundtrack, use only confirmed matches, and give a
    // fixed bundled instrumental to templates that arrived without audio.
    const music = matched ? undefined : template.soundtrack ? 'original' : bundles[id] ?? 'inspired';
    mixes[id] = { ...adjustment, ...(music === undefined ? {} : { music }) };
  }
  return mixes;
}

function restoredMixes(saved: Adjustments): Adjustments {
  const defaults = newMixes();
  const result = { ...defaults, ...saved };
  for (const template of templateCatalog) {
    result[template.id] = {
      ...defaults[template.id],
      ...saved[template.id],
      music: defaults[template.id]?.music,
    } as Adjustment;
  }
  return result;
}

export const initialState: EditorState = {
  phase: 'home',
  unsupported: null,
  percent: 0,
  result: null,
  failure: null,
  photos: [],
  removed: null,
  adjustments: newMixes(),
  musicDisabled: false,
  exportQuality: NEW_PROJECT_EXPORT_QUALITY,
  templateId: offered.find(template => template.id === 'nest')?.id ?? offered[0]!.id,
  title: null,
  subtitle: null,
  credits: null,
  cinemaCopy: null,
  copyDrafts: {},
  seed: 1,
  projectId: null,
  videoLocale: null,
  samplePreview: false,
  trialReplacement: false,
  importStage: 'none',
  incoming: [],
  progress: { done: 0, total: 0 },
  toasts: [],
  nextToastId: 1,
};

function isTemplateDefault(state: EditorState, templateId: TemplateId, field: 'title' | 'subtitle', value: string) {
  if (isLocalizedTemplateDefault(templateId, field, value)) return true;
  if (state.videoLocale) return value === videoStrings(state.videoLocale)[field];
  return false;
}

function compatibleTemplate(id: TemplateId, count: number, adjustments: Adjustments): TemplateId | undefined {
  const candidates = [
    ...(isTemplateReleased(id) ? [id] : []),
    ...offered.map(template => template.id).filter(templateId => templateId !== id),
  ];
  return candidates.find(templateId => {
    const adjustment = adjustments[templateId];
    const minimum = minimumMedia(templateId, adjustment?.cameraPace, adjustment?.variant);
    return count >= minimum && count <= mediaCapacity(templateId, adjustment);
  });
}

function switchCopy(state: EditorState, next: TemplateId, variant = state.adjustments[next]?.variant) {
  const key = (id: TemplateId, style?: number) => id === 'year-finale' && style === 1 ? 'year-finale-alt' : id;
  const before = key(state.templateId, state.adjustments[state.templateId]?.variant);
  const after = key(next, variant);
  if (before === after) return state;
  const { title, subtitle, credits, cinemaCopy } = state;
  const copyDrafts = { ...state.copyDrafts, [before]: { title, subtitle, credits, cinemaCopy } };
  const saved = copyDrafts[after];
  const carryTitle = title !== null && !isTemplateDefault(state, state.templateId, 'title', title) ? title : null;
  const carrySubtitle = subtitle !== null && !isTemplateDefault(state, state.templateId, 'subtitle', subtitle) ? subtitle : null;
  const savedTitle = saved?.title != null && !isTemplateDefault(state, next, 'title', saved.title) ? saved.title : null;
  const savedSubtitle = saved?.subtitle != null && !isTemplateDefault(state, next, 'subtitle', saved.subtitle) ? saved.subtitle : null;
  return { ...state, templateId: next, copyDrafts,
    title: savedTitle ?? carryTitle,
    subtitle: savedSubtitle ?? carrySubtitle,
    credits: saved?.credits ?? null,
    cinemaCopy: saved?.cinemaCopy ?? null };
}

export function reducer(state: EditorState, action: Action): EditorState {
  switch (action.type) {
    case 'ingestStarted': {
      const compatible = state.phase === 'home' && action.progressive && !state.photos.length && !action.templateId && action.total > 0
        ? compatibleTemplate(state.templateId, action.total, state.adjustments)
        : undefined;
      const requested = action.templateId && isTemplateReleased(action.templateId) ? action.templateId : undefined;
      const releaseFallback = action.templateId && !requested ? offered[0]?.id : undefined;
      const nextTemplate = requested ?? compatible ?? releaseFallback;
      const baseState = nextTemplate ? switchCopy(state, nextTemplate) : state;
      return {
        ...baseState,
        // Commit preview mode only after at least one asset was actually read.
        // This keeps cancelled or wholly unreadable imports from changing it.
        phase: 'preparing',
        removed: null,
        // New projects start at the default 4K quality; adding media to an edit keeps the user's choice.
        ...(state.phase === 'home' && !state.photos.length ? { exportQuality: NEW_PROJECT_EXPORT_QUALITY } : {}),
        // Kept while adding more, so the video does not reshuffle.
        seed: state.photos.length > 0 ? state.seed : action.seed,
        // With no photos left it is a new video, not a change to the one kept.
        projectId: state.photos.length > 0 ? state.projectId : null,
        videoLocale: state.photos.length > 0 ? state.videoLocale : action.locale ?? state.videoLocale,
        incoming: [],
        progress: { done: 0, total: action.total },
        importStage: action.progressive ? 'processing' : 'none',
        trialReplacement: action.trialReplacement ?? false,
        toasts: [],
      };
    }
    case 'reordered': {
      const from = state.photos.findIndex((photo) => photo.id === action.from);
      const to = state.photos.findIndex((photo) => photo.id === action.to);
      if (from < 0 || to < 0 || from === to) return state;
      const photos = [...state.photos];
      photos.splice(to, 0, ...photos.splice(from, 1));
      // Custom month groups keep their slot boundaries when their media move.
      const pairGroups = state.templateId === 'pairs' && state.pairGroups
        ? state.pairGroups.map(group => group.map(id => photos[state.photos.findIndex(p => p.id === id)]?.id ?? id))
        : state.pairGroups;
      return { ...state, photos, pairGroups };
    }
    case 'captionSet':
      return {
        ...state,
        photos: state.photos.map((photo) =>
          photo.id === action.id ? { ...photo, caption: sanitizeLine(action.caption, LIMITS.caption) } : photo,
        ),
      };
    case 'framingSet': {
      const zoom = typeof action.framing.zoom === 'number' && Number.isFinite(action.framing.zoom)
        ? action.framing.zoom : 1;
      const framing = {
        x: Math.max(0, Math.min(1, Number.isFinite(action.framing.x) ? action.framing.x : 0.5)),
        y: Math.max(0, Math.min(1, Number.isFinite(action.framing.y) ? action.framing.y : 0.5)),
        zoom: Math.max(1, Math.min(5, zoom)),
      };
      return { ...state, photos: state.photos.map(photo => photo.id === action.id ? { ...photo, framing } : photo) };
    }
    case 'videoEditSet': {
      const photo = state.photos.find(item => item.id === action.id);
      const videoEdit = readVideoEdit(action.videoEdit, photo?.videoSeconds);
      if (!photo || !videoEdit) return state;
      return { ...state, photos: state.photos.map(item => item.id === action.id ? { ...item, videoEdit } : item) };
    }
    case 'textSet':
      return {
        ...state,
        title: sanitizeLine(action.title, LIMITS.title),
        subtitle: sanitizeLine(action.subtitle, LIMITS.subtitle),
      };
    case 'creditsSet':
      return { ...state, title: sanitizeLine(action.title, LIMITS.title), credits: sanitizeMultiline(action.credits) };
    case 'cinemaCopySet':
      return { ...state, cinemaCopy: {
        profileHeading: sanitizeDraft(action.value.profileHeading, CINEMA_COPY_LIMIT),
        title: sanitizeDraft(action.value.title, CINEMA_COPY_LIMIT),
        description: sanitizeMultiline(action.value.description, CINEMA_DESCRIPTION_LIMIT),
        episode: sanitizeDraft(action.value.episode, CINEMA_COPY_LIMIT),
      } };
    case 'pairsSet':
      return { ...state, pairGroups: action.groups };
    case 'adjusted':
      return { ...switchCopy(state, state.templateId, action.value.variant ?? 0), adjustments: { ...state.adjustments, [state.templateId]: action.value } };
    case 'musicDisabledSet':
      return { ...state, musicDisabled: action.disabled };
    case 'exportQualitySet':
      return state.exportQuality === action.quality ? state : { ...state, exportQuality: action.quality };
    case 'templateSet':
      return isTemplateReleased(action.templateId) ? switchCopy(state, action.templateId) : state;
    case 'photosRead':
      if (state.importStage === 'processing' || state.importStage === 'usable') {
        const firstUsableBatch = state.importStage === 'processing' && action.photos.length > 0;
        return {
          ...state,
          phase: firstUsableBatch ? 'edit' : state.phase,
          importStage: firstUsableBatch ? 'usable' : state.importStage,
          photos: firstUsableBatch ? [...state.photos, ...action.photos] : state.photos,
          incoming: !firstUsableBatch && action.photos.length ? [...state.incoming, ...action.photos] : state.incoming,
          progress: { ...state.progress, done: action.done },
        };
      }
      return {
        ...state,
        incoming: action.photos.length ? [...state.incoming, ...action.photos] : state.incoming,
        progress: { ...state.progress, done: action.done },
      };
    case 'ingestFinished': {
      let id = state.nextToastId;
      const toasts: Toast[] = [];
      if (action.failed > 0) toasts.push({ id: id++, kind: 'unreadable', count: action.failed });
      if (action.duplicates) toasts.push({ id: id++, kind: 'duplicates', count: action.duplicates });
      if (action.truncated > 0) {
        const selected = action.templateId ?? state.templateId;
        const count = fixedPhotoCount(selected, state.adjustments[selected]?.variant) ?? mediaLimit(selected);
        toasts.push({ id: id++, kind: 'truncated', count });
      }
      // Only commit successfully decoded slots. A damaged input never shifts later replacements.
      const remap = new Map<string, string>();
      const photos = state.photos.map((old, index) => {
        const photo = action.updates?.get(index);
        if (!photo) return old;
        remap.set(old.id, photo.id);
        return { ...photo, caption: old.caption };
      });
      const added = action.updates
        ? Array.from(action.updates).filter(([index]) => index >= photos.length).map(([, photo]) => photo)
        : state.incoming;
      const hasImportedAssets = state.importStage === 'usable' || state.incoming.length > 0 || Boolean(action.updates?.size);
      const replacingTrial = state.trialReplacement && added.length > 0;
      const finalPhotos = replacingTrial ? added : [...photos, ...added];
      const isFirstImport = state.importStage === 'processing' || state.importStage === 'usable';
      const nextTemplate = isFirstImport ? state.templateId : action.templateId ?? state.templateId;
      const baseState = nextTemplate === state.templateId ? state : switchCopy(state, nextTemplate);
      return {
        ...baseState,
        phase: 'edit',
        importStage: isFirstImport ? 'completed' : 'none',
        trialReplacement: false,
        templateId: nextTemplate,
        ...(hasImportedAssets ? {
          samplePreview: action.samplePreview ?? false,
          ...(action.samplePreview ? { adjustments: newMixes(true) } : {}),
        } : {}),
        photos: finalPhotos,
        pairGroups: replacingTrial ? undefined : state.photos.length ? state.pairGroups?.map((group, i) => {
          const ids = group.map(id => remap.get(id) ?? id);
          return i === 5 ? [...ids, ...added.map(photo => photo.id)] : ids;
        }) : undefined,
        incoming: [],
        progress: { done: state.progress.total, total: state.progress.total },
        toasts,
        nextToastId: id,
      };
    }
    case 'ingestCancelled': {
      const progressive = state.importStage === 'processing' || state.importStage === 'usable';
      const keptPhotos = progressive ? [...state.photos, ...state.incoming] : state.photos;
      if (keptPhotos.length > 0) return {
        ...state,
        phase: 'edit',
        photos: keptPhotos,
        incoming: [],
        importStage: progressive ? 'cancelled' : state.importStage,
        trialReplacement: false,
        progress: { done: 0, total: 0 },
      };
      // Back home, where the main button gives the default template, whichever card was tapped.
      return {
        ...state,
        phase: 'home',
        templateId: initialState.templateId,
        incoming: [],
        importStage: 'none',
        progress: { done: 0, total: 0 },
      };
    }
    case 'removed': {
      const index = state.photos.findIndex((photo) => photo.id === action.id);
      if (index < 0) return state;
      const removed = { photo: state.photos[index]!, index, pairGroups: state.pairGroups };
      const pairGroups = state.pairGroups?.map(group => group.filter(id => id !== action.id));
      return { ...state, photos: state.photos.filter((photo) => photo.id !== action.id), pairGroups, removed };
    }
    case 'removalUndone': {
      if (!state.removed) return state;
      const photos = [...state.photos];
      photos.splice(state.removed.index, 0, state.removed.photo);
      return { ...state, photos, pairGroups: state.removed.pairGroups, removed: null };
    }
    case 'removalDropped':
      return { ...state, removed: null };
    case 'unsupported':
      return { ...state, unsupported: action.reason };
    case 'exportStarted':
      return { ...state, phase: 'exporting', percent: 0, result: null, failure: null, toasts: [], removed: null };
    case 'exportProgressed':
      // A retry starts again from the first frame; the number shown never goes back.
      return { ...state, percent: Math.max(state.percent, action.percent) };
    case 'exportSucceeded':
      return { ...state, phase: 'done', result: action.result, projectId: action.projectId };
    case 'startedFromLibrary': {
      const requested = action.templateId && isTemplateReleased(action.templateId) ? action.templateId : undefined;
      const compatible = !requested && action.photos.length > 0
        ? compatibleTemplate(initialState.templateId, action.photos.length, initialState.adjustments)
        : undefined;
      const templateId = requested ?? compatible ?? offered[0]!.id;
      return {
        ...initialState,
        unsupported: state.unsupported,
        phase: 'edit',
        photos: action.photos,
        templateId,
        seed: action.seed,
        videoLocale: action.locale,
        importStage: 'completed',
        nextToastId: state.nextToastId,
      };
    }
    case 'restored': {
      // Only from the home page: a slow read must not replace what was started meanwhile.
      if (state.phase !== 'home') return state;
      const { id, locale, templateId, title, subtitle, credits, seed, cinemaCopy } = action.project;
      return {
        ...initialState,
        unsupported: state.unsupported,
        phase: 'edit',
        photos: action.photos,
        templateId,
        title,
        subtitle,
        credits: credits ?? null,
        cinemaCopy: cinemaCopy ?? null,
        seed,
        adjustments: restoredMixes(action.project.adjustments ?? {}),
        pairGroups: action.project.pairGroups,
        copyDrafts: action.project.copyDrafts ?? {},
        musicDisabled: action.project.musicDisabled ?? false,
        exportQuality: action.project.exportQuality ?? NEW_PROJECT_EXPORT_QUALITY,
        projectId: id,
        videoLocale: locale,
        nextToastId: state.nextToastId,
      };
    }
    case 'exportFailed':
      return { ...state, phase: 'edit', failure: action.failure };
    case 'exportCancelled':
      return { ...state, phase: 'edit' };
    case 'failureDismissed':
      return { ...state, failure: null };
    case 'resultClosed':
      return { ...state, phase: 'edit', result: null };
    case 'startedOver':
      return { ...initialState, unsupported: state.unsupported };
    case 'toastExpired':
      return { ...state, toasts: state.toasts.filter((toast) => toast.id !== action.id) };
  }
}

/** The one description of the video. The preview and the export both draw from it. */
export function buildScene(
  state: Pick<EditorState, 'templateId' | 'title' | 'subtitle' | 'seed' | 'pairGroups'> & { credits?: string | null; cinemaCopy?: CinemaCopy | null; photos: readonly Omit<Photo, 'thumb'>[] },
  locale: Locale,
): Scene {
  const words = videoStrings(locale);
  return {
    templateId: state.templateId,
    pairGroups: state.pairGroups,
    title: state.title ?? templateCopy(state.templateId, locale)?.title ?? words.title,
    subtitle: state.subtitle ?? templateCopy(state.templateId, locale)?.subtitle ?? words.subtitle,
    ...(state.cinemaCopy && { cinemaCopy: state.cinemaCopy }),
    ...(state.credits === null || state.credits === undefined ? {} : { credits: sanitizeMultiline(state.credits) }),
    photos: state.photos.map(({ id, width, height, caption, cutout, motion, videoSamples, videoSeconds, videoEdit, detail, framing }) => ({
      id,
      aspect: width / height,
      caption,
      cutout: !!cutout,
      samples: videoSamples ?? motion?.length,
      videoSeconds,
      videoEdit,
      detail,
      framing,
    })),
    seed: state.seed,
    strings: words.strings,
    fontStack: words.fontStack,
  };
}

/** What history keeps of the video just made. */
export function toProject(state: EditorState, id: string, locale: Locale, updatedAt: number): Project {
  const { templateId, title, subtitle, credits, seed, pairGroups, cinemaCopy } = state;
  const photos = state.photos.map(({ id, name, width, height, caption, videoSeconds, videoEdit, framing }) => ({ id, name, width, height, caption, videoSeconds, videoEdit, framing }));
  return { v: 1, id, updatedAt, locale, templateId, title, subtitle, ...(credits !== null && { credits }), seed,
    photos, ...(pairGroups && { pairGroups }), adjustments: state.adjustments,
    ...(Object.keys(state.copyDrafts).length && { copyDrafts: state.copyDrafts }),
    ...(cinemaCopy && { cinemaCopy }),
    ...(state.musicDisabled && { musicDisabled: true }),
    exportQuality: state.exportQuality,
  };
}
