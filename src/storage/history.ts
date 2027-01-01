import { type PairGroups, readPairGroups } from '../templates/pair-groups';
import { type Adjustments, readAdjustments } from '../templates/adjustments';
/** One IndexedDB database with two stores, and every project/media change is atomic. */
import { STORAGE_NS } from '../config/storage';
import type { ExportQuality } from '../core/export-size';
import { TEMPLATE_IDS as TEMPLATES } from '../core/template-ids';
import { LIMITS, sanitizeLine, sanitizeMultiline } from '../core/text';
import { MAX_PHOTOS, MIN_PHOTOS } from '../core/timeline';
import { dictionaries, type Locale } from '../i18n';
import { originalStillSource, restoreOriginalStillSource, type PhotoAsset } from '../media/photo-pipeline';
import { CINEMA_COPY_LIMIT, CINEMA_DESCRIPTION_LIMIT, readVideoEdit, type CinemaCopy, type PhotoFraming, type TemplateId, type VideoEdit } from '../templates/contract';
import { FPS } from '../core/timeline';

export type { PhotoFraming };

const DB_NAME = STORAGE_NS;
export const HISTORY_CAP = 10;
export const LOCAL_DRAFT_ID = '__recap_studio_local_draft__';

export type ProjectPhoto = { id: string; name: string; width: number; height: number; caption: string; videoSeconds?: number; videoEdit?: VideoEdit; framing?: PhotoFraming };
export type CopyDraft = { title: string | null; subtitle: string | null; credits: string | null; cinemaCopy?: CinemaCopy | null };

export type Project = {
  v: 1;
  id: string;
  updatedAt: number;
  /** The language of the words in the video, which need not be that of the page it is reopened on. */
  locale: Locale;
  templateId: TemplateId;
  title: string | null;
  subtitle: string | null;
  credits?: string | null;
  cinemaCopy?: CinemaCopy | null;
  seed: number;
  adjustments?: Adjustments;
  pairGroups?: PairGroups;
  /** True only for the autosaved edit kept outside finished history. */
  draft?: boolean;
  copyDrafts?: Record<string, CopyDraft>;
  musicDisabled?: boolean;
  /** Chosen export resolution for this draft or project; absent on older saves. */
  exportQuality?: ExportQuality;
  /** Actual exported file metadata; absent on records created before this was stored. */
  outputSeconds?: number;
  outputBytes?: number;
  /** In video order. */
  photos: readonly ProjectPhoto[];
};

export type ListedProject = Project & { cover: Blob };
export type SavedProject = { project: Project; photos: (PhotoAsset & { caption: string })[] };

/** Legacy rows use ArrayBuffers; new source videos stay Blobs to avoid a full-file JS copy. */
type StoredBytes = ArrayBuffer | Blob;

type PhotoRow = {
  projectId: string;
  photoId: string;
  large: StoredBytes;
  small: StoredBytes;
  cutout?: StoredBytes;
  motion?: StoredBytes[];
  /** Original video file, retained as a Blob except on WebKit's unsupported-Blob fallback. */
  videoOriginal?: StoredBytes;
  videoOriginalType?: string;
  /** Original still file, retained for full-resolution exports. */
  originalStill?: StoredBytes;
  originalStillType?: string;
  videoSamples?: number;
  videoSeconds?: number;
  detail?: Uint8Array;
};

export class StorageError extends Error {
  constructor(
    readonly reason: 'unavailable' | 'quota' | 'failed',
    cause?: unknown,
  ) {
    super(`history storage: ${reason}`, { cause });
    this.name = 'StorageError';
  }
}

const TEMPLATE_IDS: ReadonlySet<string> = new Set<TemplateId>(TEMPLATES);

const isText = (value: unknown): value is string => typeof value === 'string';
const isSize = (value: unknown): value is number => Number.isFinite(value) && (value as number) > 0;
const isTextOrNull = (value: unknown): value is string | null => value === null || isText(value);
const isExportQuality = (value: unknown): value is ExportQuality => value === 720 || value === 1080 || value === 2160;

function parsePhoto(value: unknown): ProjectPhoto | null {
  const { id, name, width, height, caption, framing } = (value ?? {}) as Partial<Record<keyof ProjectPhoto, unknown>>;
  if (!isText(id) || !isText(name) || !isText(caption) || !isSize(width) || !isSize(height)) return null;
  const videoSeconds = (value as { videoSeconds?: unknown } | null)?.videoSeconds;
  const videoEdit = readVideoEdit((value as { videoEdit?: unknown } | null)?.videoEdit, isSize(videoSeconds) ? videoSeconds : undefined);
  const point = framing as { x?: unknown; y?: unknown; zoom?: unknown } | undefined;
  const zoom = typeof point?.zoom === 'number' && Number.isFinite(point.zoom)
    ? Math.max(1, Math.min(5, point.zoom)) : undefined;
  const parsedFraming = point && Number.isFinite(point.x) && Number.isFinite(point.y)
    ? { x: Math.max(0, Math.min(1, point.x as number)), y: Math.max(0, Math.min(1, point.y as number)), ...(zoom !== undefined && { zoom }) }
    : undefined;
  return {
    id, name, width, height, caption: sanitizeLine(caption, LIMITS.caption),
    ...(isSize(videoSeconds) && { videoSeconds }),
    ...(videoEdit && { videoEdit }),
    ...(parsedFraming && { framing: parsedFraming }),
  };
}

function parseCinemaCopy(value: unknown): CinemaCopy | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const fields = value as Record<string, unknown>;
  if (![fields.profileHeading, fields.title, fields.description, fields.episode].every(isText)) return undefined;
  return {
    profileHeading: sanitizeLine(fields.profileHeading as string, CINEMA_COPY_LIMIT),
    title: sanitizeLine(fields.title as string, CINEMA_COPY_LIMIT),
    description: sanitizeMultiline(fields.description as string, CINEMA_DESCRIPTION_LIMIT),
    episode: sanitizeLine(fields.episode as string, CINEMA_COPY_LIMIT),
  };
}

/** `null` for a record this version cannot use. Such a record is skipped, never deleted. */
function parseCopyDrafts(value: unknown): Record<string, CopyDraft> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const result: Record<string, CopyDraft> = {};
  for (const [id, raw] of Object.entries(value)) {
    if (!TEMPLATE_IDS.has(id) && id !== 'year-finale-alt') continue;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const fields = raw as Record<string, unknown>;
    if (![fields.title, fields.subtitle, fields.credits].every(item => item === null || typeof item === 'string')) continue;
    const cinemaCopy = fields.cinemaCopy === null ? null : parseCinemaCopy(fields.cinemaCopy);
    result[id] = {
      title: fields.title === null ? null : sanitizeLine(fields.title as string, LIMITS.title),
      subtitle: fields.subtitle === null ? null : sanitizeLine(fields.subtitle as string, LIMITS.subtitle),
      credits: fields.credits === null ? null : sanitizeMultiline(fields.credits as string),
      ...(fields.cinemaCopy === undefined ? {} : { cinemaCopy }),
    };
  }
  return result;
}

function parseProject(value: unknown): Project | null {
  const record = (value ?? {}) as Partial<Record<keyof Project, unknown>>;
  const { v, id, updatedAt, locale, templateId, title, subtitle, credits, seed } = record;
  if (v !== 1 || !isText(id) || !Number.isFinite(updatedAt) || !Number.isInteger(seed)) return null;
  if (!isText(locale) || !Object.hasOwn(dictionaries, locale)) return null;
  if (!isText(templateId) || !TEMPLATE_IDS.has(templateId)) return null;
  if (!isTextOrNull(title) || !isTextOrNull(subtitle) || !Array.isArray(record.photos)) return null;
  if (credits !== undefined && !isTextOrNull(credits)) return null;
  const cinemaCopy = record.cinemaCopy === null ? null : parseCinemaCopy(record.cinemaCopy);
  const draft = record.draft === true;
  if (record.draft !== undefined && typeof record.draft !== 'boolean') return null;
  if (record.musicDisabled !== undefined && typeof record.musicDisabled !== 'boolean') return null;
  const exportQuality = isExportQuality(record.exportQuality) ? record.exportQuality : undefined;
  const outputSeconds = isSize(record.outputSeconds) ? record.outputSeconds : undefined;
  const outputBytes = isSize(record.outputBytes) ? record.outputBytes : undefined;
  if (record.outputSeconds !== undefined && outputSeconds === undefined) return null;
  if (record.outputBytes !== undefined && outputBytes === undefined) return null;
  const photos = record.photos.map(parsePhoto).filter((photo) => photo !== null);
  // A project keeps its items when it moves to a template that shows fewer.
  if (photos.length !== record.photos.length || photos.length < (draft ? 1 : MIN_PHOTOS) || photos.length > MAX_PHOTOS) return null;
  if (new Set(photos.map((photo) => photo.id)).size !== photos.length) return null;
  const copyDrafts = parseCopyDrafts(record.copyDrafts);
  return {
    v,
    id,
    updatedAt: updatedAt as number,
    locale: locale as Locale,
    templateId: templateId as TemplateId,
    title: title === null ? null : sanitizeLine(title, LIMITS.title),
    subtitle: subtitle === null ? null : sanitizeLine(subtitle, LIMITS.subtitle),
    ...(credits === undefined ? {} : { credits: credits === null ? null : sanitizeMultiline(credits) }),
    ...(record.cinemaCopy === undefined ? {} : { cinemaCopy }),
    seed: seed as number,
    adjustments: readAdjustments(record.adjustments),
    pairGroups: readPairGroups(record.pairGroups, photos),
    ...(draft && { draft: true }),
    ...(copyDrafts && { copyDrafts }),
    ...(record.musicDisabled === true && { musicDisabled: true }),
    ...(exportQuality !== undefined && { exportQuality }),
    ...(outputSeconds !== undefined && { outputSeconds }),
    ...(outputBytes !== undefined && { outputBytes }),
    photos,
  };
}

/**
 * The readable records, split by whether every photo is there. `photoKeys` are the keys of the photo store, so
 * no picture is read. Only a `whole` one is listed. A `broken` one can never be opened again.
 */
function sortRecords(records: unknown[], photoKeys: IDBValidKey[]) {
  const kept = new Set(photoKeys.map((key) => JSON.stringify(key)));
  const whole: Project[] = [];
  const broken: Project[] = [];
  for (const project of records.map(parseProject)) {
    if (!project) continue;
    const complete = project.photos.every((photo) => kept.has(JSON.stringify([project.id, photo.id])));
    (complete ? whole : broken).push(project);
  }
  return { whole, broken };
}

const photosOf = (projectId: string) => IDBKeyRange.bound([projectId], [projectId, []]);
const storedBlob = (bytes: StoredBytes, type: string) => bytes instanceof Blob ? bytes : new Blob([bytes], { type });
const isStoredBytes = (value: unknown): value is StoredBytes => value instanceof Blob || value instanceof ArrayBuffer;

function photoIdsFor(projectId: string): Promise<Set<string>> {
  return transact('readonly', (_projects, photos) => {
    const request = photos.getAllKeys(photosOf(projectId));
    return () => new Set(request.result.flatMap(key => Array.isArray(key) && typeof key[1] === 'string' ? [key[1]] : []));
  });
}

function rowFor(projectId: string, asset: PhotoAsset): PhotoRow {
  const { id, large, small, cutout, motion, videoOriginal, videoSamples, videoSeconds, detail } = asset;
  const originalStill = originalStillSource(asset);
  return {
    projectId,
    photoId: id,
    detail,
    ...(videoSeconds !== undefined && { videoSeconds }),
    ...(videoSamples !== undefined && { videoSamples }),
    large, small,
    ...(motion && { motion }),
    ...(videoOriginal && { videoOriginal }),
    ...(originalStill && { originalStill, originalStillType: originalStill.type }),
    ...(cutout && { cutout }),
  };
}

const failure = (error: unknown) =>
  new StorageError((error as DOMException | null)?.name === 'QuotaExceededError' ? 'quota' : 'failed', error);

const blobStorageUnsupported = (error: unknown) => error instanceof StorageError && error.reason === 'failed' &&
  ['UnknownError', 'NotSupportedError', 'DataCloneError'].includes((error.cause as DOMException | null)?.name ?? '');

// WebKit private storage can stall an entire batch when a Blob write fails
// between other requests. Test one tiny value in isolation before the first batch.
let mediaBlobSupport: Promise<boolean> | undefined;
function canStoreMediaBlob() {
  return mediaBlobSupport ??= transact('readwrite', (_, photos) => {
    const key = crypto.randomUUID();
    const probe = photos.put({ projectId: key, photoId: key, probe: new Blob(['1']) });
    probe.onsuccess = () => { photos.delete([key, key]); };
    return () => true;
  }).catch(error => {
    if (blobStorageUnsupported(error)) return false;
    mediaBlobSupport = undefined;
    throw error;
  });
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('projects', { keyPath: 'id' });
      request.result.createObjectStore('photos', { keyPath: ['projectId', 'photoId'] });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error: unknown) => {
    throw new StorageError('unavailable', error);
  });
}

/**
 * Runs one transaction over both stores: all of it happens or none of it. `run` issues the requests and returns
 * how to read the answer once they are committed. The connection is not kept: Safari drops idle ones.
 */
async function transact<T>(
  mode: IDBTransactionMode,
  run: (projects: IDBObjectStore, photos: IDBObjectStore) => () => T,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['projects', 'photos'], mode);
      try {
        const answer = run(tx.objectStore('projects'), tx.objectStore('photos'));
        tx.oncomplete = () => resolve(answer());
        tx.onabort = () => reject(failure(tx.error));
      } catch (error) {
        // A `put` that throws leaves the earlier requests queued. Without this they would commit.
        tx.abort();
        reject(failure(error));
      }
    });
  } finally {
    db.close();
  }
}

/** Newest first. */
export function listProjects(): Promise<ListedProject[]> {
  return transact('readonly', (projects, photos) => {
    const listed: ListedProject[] = [];
    const all = projects.getAll();
    const keys = photos.getAllKeys();
    // Requests answer in order, so `all` is there too.
    keys.onsuccess = () => {
      for (const project of sortRecords(all.result, keys.result).whole.filter(project => !project.draft)) {
        const cover = photos.get([project.id, project.photos[0]!.id]);
        cover.onsuccess = () => {
          const row = cover.result as PhotoRow | undefined;
          if (row && isStoredBytes(row.small)) listed.push({ ...project, cover: storedBlob(row.small, 'image/jpeg') });
        };
      }
    };
    return () => listed.sort((a, b) => b.updatedAt - a.updatedAt);
  });
}

/** `null` when the record or one of its photos is damaged or gone. */
export function loadProject(id: string): Promise<SavedProject | null> {
  return transact('readonly', (projects, photos) => {
    const record = projects.get(id);
    const rows = photos.getAll(photosOf(id));
    return () => {
      const project = parseProject(record.result);
      if (!project) return null;
      const byId = new Map((rows.result as PhotoRow[]).map((row) => [row.photoId, row]));
      const assets: SavedProject['photos'] = [];
      for (const photo of project.photos) {
        const row = byId.get(photo.id);
        if (!(row && isStoredBytes(row.large) && isStoredBytes(row.small))) return null;
        const videoSeconds = isSize(photo.videoSeconds) ? photo.videoSeconds
          : isSize(row.videoSeconds) ? row.videoSeconds
            : isSize(row.videoSamples) ? row.videoSamples / FPS
              : Array.isArray(row.motion) && row.motion.length ? row.motion.length / FPS : undefined;
        const asset: PhotoAsset & { caption: string } = {
          ...photo,
          large: storedBlob(row.large, 'image/jpeg'),
          small: storedBlob(row.small, 'image/jpeg'),
          ...(Array.isArray(row.motion) && { motion: row.motion.map(frame => storedBlob(frame, 'image/jpeg')) }),
          ...(isStoredBytes(row.videoOriginal) && {
            videoOriginal: storedBlob(row.videoOriginal, row.videoOriginalType || 'video/mp4'),
          }),
          ...(isSize(row.videoSamples) && { videoSamples: Math.max(1, Math.floor(row.videoSamples)) }),
          ...(videoSeconds !== undefined && { videoSeconds }),
          ...(row.detail instanceof Uint8Array && { detail: row.detail }),
          ...(isStoredBytes(row.cutout) && { cutout: storedBlob(row.cutout, 'image/png') }),
        };
        if (isStoredBytes(row.originalStill)) {
          restoreOriginalStillSource(asset, storedBlob(row.originalStill, row.originalStillType || 'image/jpeg'));
        }
        assets.push(asset);
      }
      return { project, photos: assets };
    };
  });
}

/**
 * Writes the project, over an earlier save of it if there is one, and drops the oldest beyond the cap and every
 * record with a photo gone, so their photos are freed. Resolves to true when it is the only one kept.
 */
export async function saveProject(project: Project, assets: readonly PhotoAsset[]): Promise<boolean> {
  // IDs identify immutable source media. Find existing rows before converting image bytes,
  // so a text edit or reorder neither rereads nor recopies any media. Store source video as
  // a Blob to avoid materializing the entire original file in a JS ArrayBuffer.
  const existingIds = await photoIdsFor(project.id);
  const newAssets = assets.filter(asset => !existingIds.has(asset.id));
  const rows = newAssets.map(asset => rowFor(project.id, asset));
  let writeFailure: StorageError | undefined;
  const commit = (records: PhotoRow[]) => transact('readwrite', (projects, photos) => {
    projects.put(project);
    let gone = 0;
    let retainedNonDraftCount = 0;
    const existing = photos.getAllKeys(photosOf(project.id));
    existing.onerror = () => { try { existing.transaction?.abort(); } catch { /* already complete */ } };
    existing.onsuccess = () => {
      try {
        const wanted = new Set(assets.map(asset => asset.id));
        const present = new Set<string>();
        for (const key of existing.result) {
          const photoId = Array.isArray(key) ? key[1] : undefined;
          if (typeof photoId !== 'string') continue;
          present.add(photoId);
          // Remove media only when its owning project no longer references it.
          if (!wanted.has(photoId)) photos.delete(key);
        }
        // A second tab may have removed media since the initial key read.
        // Fail atomically instead of committing a draft with missing clips.
        for (const id of wanted) {
          if (existingIds.has(id) && !present.has(id)) {
            existing.transaction?.abort();
            return;
          }
        }
        for (const row of records) if (!present.has(row.photoId)) photos.put(row);

        // Queue these after inserts/deletes so history pruning sees the committed shape.
        const all = projects.getAll();
        const keys = photos.getAllKeys();
        let pruned = false;
        let allReady = false;
        let keysReady = false;
        const prune = () => {
          if (pruned || !allReady || !keysReady) return;
          pruned = true;
          const { whole, broken } = sortRecords(all.result, keys.result);
          // Broken records take no place in the cap.
          const others = whole.filter((other) => !other.draft && other.id !== project.id).sort((a, b) => b.updatedAt - a.updatedAt);
          // The one just saved always stays, whatever the device clock says.
          for (const old of [...broken.filter(item => !item.draft), ...others.slice(project.draft ? HISTORY_CAP : HISTORY_CAP - 1)]) {
            projects.delete(old.id);
            photos.delete(photosOf(old.id));
            gone++;
          }
          retainedNonDraftCount = all.result.filter((item: Project) => !item.draft).length - gone;
        };
        all.onsuccess = () => { allReady = true; prune(); };
        keys.onsuccess = () => { keysReady = true; prune(); };
      } catch (error) {
        // Explicit abort loses the synchronous put() error on some browsers.
        writeFailure = failure(error);
        try { existing.transaction?.abort(); } catch { /* already complete */ }
      }
    };
    return () => !project.draft && retainedNonDraftCount === 1;
  });
  if (!rows.length) return commit(rows);
  if (await canStoreMediaBlob()) {
    try {
      return await commit(rows);
    } catch (error) {
      if (!blobStorageUnsupported(writeFailure ?? error)) throw writeFailure ?? error;
      mediaBlobSupport = Promise.resolve(false);
    }
  }
  // Older WebKit cannot clone Blobs into IndexedDB. Convert one asset at a
  // time so fallback reads do not compete with playback across the entire batch.
  const bytes = (value: StoredBytes) => value instanceof Blob ? value.arrayBuffer() : value;
  for (const row of rows) {
    const originalStillSharesLarge = row.originalStill === row.large;
    const large = await bytes(row.large);
    row.small = row.small === row.large ? large : await bytes(row.small);
    row.large = large;
    if (row.motion) row.motion = await Promise.all(row.motion.map(bytes));
    if (row.cutout) row.cutout = await bytes(row.cutout);
    if (row.videoOriginal instanceof Blob) {
      row.videoOriginalType = row.videoOriginal.type;
      row.videoOriginal = await row.videoOriginal.arrayBuffer();
    }
    if (row.originalStill) row.originalStill = originalStillSharesLarge ? large : await bytes(row.originalStill);
  }
  return commit(rows);
}

export function deleteProject(id: string): Promise<void> {
  return transact('readwrite', (projects, photos) => {
    projects.delete(id);
    photos.delete(photosOf(id));
    return () => {};
  });
}

export async function saveLocalDraft(project: Project, assets: readonly PhotoAsset[]): Promise<void> {
  await saveProject({ ...project, id: LOCAL_DRAFT_ID, draft: true }, assets);
}

export async function loadLocalDraftInfo(): Promise<Project | null> {
  return transact('readonly', (projects) => {
    const request = projects.get(LOCAL_DRAFT_ID);
    return () => {
      const project = parseProject(request.result);
      return project?.draft ? project : null;
    };
  });
}

export function deleteLocalDraft(): Promise<void> {
  return deleteProject(LOCAL_DRAFT_ID);
}

/** Delete the local draft only when the row still matches the version this tab saved or read. */
export function deleteLocalDraftIfVersion(expected: Project): Promise<boolean> {
  return transact('readwrite', (projects, photos) => {
    const request = projects.get(LOCAL_DRAFT_ID);
    let deleted = false;
    request.onsuccess = () => {
      const current = parseProject(request.result);
      const sameVersion = current?.draft && expected.draft && current.id === expected.id
        && current.updatedAt === expected.updatedAt && current.locale === expected.locale
        && current.seed === expected.seed && current.templateId === expected.templateId
        && current.title === expected.title && current.subtitle === expected.subtitle
        && current.exportQuality === expected.exportQuality
        && current.photos.length === expected.photos.length
        && current.photos.every((photo, index) => photo.id === expected.photos[index]?.id);
      if (!sameVersion) return;
      projects.delete(LOCAL_DRAFT_ID);
      photos.delete(photosOf(LOCAL_DRAFT_ID));
      deleted = true;
    };
    return () => deleted;
  });
}
