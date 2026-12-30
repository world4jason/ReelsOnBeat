import { type PairGroups, readPairGroups } from '../templates/pair-groups';
import { type Adjustments, readAdjustments } from '../templates/adjustments';
/**
 * The videos made in this browser: their settings and downscaled photos, never the MP4. One IndexedDB database
 * with two stores, and every change is one transaction over both, so a project is never half there.
 */
import { STORAGE_NS } from '../config/storage';
import { TEMPLATE_IDS as TEMPLATES } from '../core/template-ids';
import { LIMITS, sanitizeLine, sanitizeMultiline } from '../core/text';
import { mediaLimit, MIN_PHOTOS } from '../core/timeline';
import { dictionaries, type Locale } from '../i18n';
import type { PhotoAsset } from '../media/photo-pipeline';
import { CINEMA_COPY_LIMIT, CINEMA_DESCRIPTION_LIMIT, type CinemaCopy, type TemplateId } from '../templates/contract';
import { FPS } from '../core/timeline';

const DB_NAME = STORAGE_NS;
export const HISTORY_CAP = 10;
export const LOCAL_DRAFT_ID = '__recap_studio_local_draft__';

export type PhotoFraming = { x: number; y: number };
export type ProjectPhoto = { id: string; name: string; width: number; height: number; caption: string; videoSeconds?: number; framing?: PhotoFraming };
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
  /** In video order. */
  photos: readonly ProjectPhoto[];
};

export type ListedProject = Project & { cover: Blob };
export type SavedProject = { project: Project; photos: (PhotoAsset & { caption: string })[] };

/** Bytes, not Blobs: WebKit cannot store a Blob in a private or ephemeral session. */
type PhotoRow = {
  projectId: string;
  photoId: string;
  large: ArrayBuffer;
  small: ArrayBuffer;
  cutout?: ArrayBuffer;
  motion?: ArrayBuffer[];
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

function parsePhoto(value: unknown): ProjectPhoto | null {
  const { id, name, width, height, caption, framing } = (value ?? {}) as Partial<Record<keyof ProjectPhoto, unknown>>;
  if (!isText(id) || !isText(name) || !isText(caption) || !isSize(width) || !isSize(height)) return null;
  const videoSeconds = (value as { videoSeconds?: unknown } | null)?.videoSeconds;
  const point = framing as { x?: unknown; y?: unknown } | undefined;
  const parsedFraming = point && Number.isFinite(point.x) && Number.isFinite(point.y)
    ? { x: Math.max(0, Math.min(1, point.x as number)), y: Math.max(0, Math.min(1, point.y as number)) }
    : undefined;
  return {
    id, name, width, height, caption: sanitizeLine(caption, LIMITS.caption),
    ...(isSize(videoSeconds) && { videoSeconds: Math.min(60, videoSeconds) }),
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
  const photos = record.photos.map(parsePhoto).filter((photo) => photo !== null);
  if (photos.length !== record.photos.length || photos.length < (draft ? 1 : MIN_PHOTOS) || photos.length > mediaLimit(templateId)) return null;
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
const jpeg = (bytes: ArrayBuffer) => new Blob([bytes], { type: 'image/jpeg' });

const failure = (error: unknown) =>
  new StorageError((error as DOMException | null)?.name === 'QuotaExceededError' ? 'quota' : 'failed', error);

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
          if (row?.small instanceof ArrayBuffer) listed.push({ ...project, cover: jpeg(row.small) });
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
        if (!(row?.large instanceof ArrayBuffer && row.small instanceof ArrayBuffer)) return null;
        const videoSeconds = isSize(photo.videoSeconds) ? photo.videoSeconds
          : isSize(row.videoSeconds) ? row.videoSeconds
            : Array.isArray(row.motion) && row.motion.length ? row.motion.length / FPS : undefined;
        assets.push({
          ...photo,
          large: jpeg(row.large),
          small: jpeg(row.small),
          ...(Array.isArray(row.motion) && { motion: row.motion.map(jpeg) }),
          ...(videoSeconds !== undefined && { videoSeconds: Math.min(60, videoSeconds) }),
          ...(row.detail instanceof Uint8Array && { detail: row.detail }),
          ...(row.cutout instanceof ArrayBuffer && { cutout: new Blob([row.cutout], { type: 'image/png' }) }),
        });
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
  // Read before the transaction opens: it would commit while waiting for these.
  const rows: PhotoRow[] = await Promise.all(
    assets.map(async ({ id, large, small, cutout, motion, videoSeconds, detail }) => ({
      projectId: project.id,
      photoId: id,
      detail,
      ...(videoSeconds !== undefined && { videoSeconds }),
      large: await large.arrayBuffer(),
      small: await small.arrayBuffer(),
      ...(motion && { motion: await Promise.all(motion.map((frame) => frame.arrayBuffer())) }),
      ...(cutout && { cutout: await cutout.arrayBuffer() }),
    })),
  );
  return transact('readwrite', (projects, photos) => {
    projects.put(project);
    // Photos taken out since the last save go too.
    photos.delete(photosOf(project.id));
    for (const row of rows) photos.put(row);
    const all = projects.getAll();
    const keys = photos.getAllKeys();
    let gone = 0;
    keys.onsuccess = () => {
      const { whole, broken } = sortRecords(all.result, keys.result);
      // Broken records take no place in the cap.
      const others = whole.filter((other) => !other.draft && other.id !== project.id).sort((a, b) => b.updatedAt - a.updatedAt);
      // The one just saved always stays, whatever the device clock says.
      for (const old of [...broken.filter(item => !item.draft), ...others.slice(project.draft ? HISTORY_CAP : HISTORY_CAP - 1)]) {
        projects.delete(old.id);
        photos.delete(photosOf(old.id));
        gone++;
      }
    };
    return () => !project.draft && all.result.filter((item: Project) => !item.draft).length - gone === 1;
  });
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
