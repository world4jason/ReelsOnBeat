import { BlobReader, BlobWriter, type FileEntry, ZipReader } from '@zip.js/zip.js';
import { untilAborted } from '../core/abort';
import { MAX_PHOTOS } from '../core/timeline';
import { type PhotoAsset, toAsset } from '../media/photo-pipeline';
import { mediaPath, parseManifest, ProjectError } from './format';

const MAX_BYTES = 500_000_000;
const MAX_MANIFEST = 64 * 1024;
const types: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime',
};

export type Draft = ReturnType<typeof parseManifest> & {
  photos: (PhotoAsset & { caption: string })[];
  seed: number;
};

/** Keep the ZIP on disk. Only the current file and already prepared assets need to be in memory. */
export async function readProject(file: File, signal: AbortSignal, progress: (done: number, total: number) => void): Promise<Draft> {
  signal.throwIfAborted();
  const archive = new ZipReader(new BlobReader(file), {
    strictness: 'strict', filenameValidation: 'strict', checkCrc32: true, checkOverlappingEntry: true,
    useWebWorkers: false,
  });
  try {
    const entries = new Map<string, FileEntry>();
    let size = 0;
    for await (const entry of archive.getEntriesGenerator()) {
      signal.throwIfAborted();
      size += entry.uncompressedSize;
      if (!Number.isSafeInteger(size) || size > MAX_BYTES) throw new ProjectError('projectSize');
      const name = entry.filename;
      if (entry.encrypted || entry.symlink || ![0, 8].includes(entry.compressionMethod)) throw new ProjectError('badArchive');
      if (entry.directory) {
        if (name !== 'media/' || entry.uncompressedSize) throw new ProjectError('badArchive');
        continue;
      }
      if (name === 'project.json' ? entry.uncompressedSize > MAX_MANIFEST : !mediaPath.test(name)) throw new ProjectError('badArchive');
      entries.set(name, entry);
      if (entries.size > MAX_PHOTOS + 1) throw new ProjectError('projectCount');
    }
    const script = entries.get('project.json');
    if (!script) throw new ProjectError('badProject');
    entries.delete('project.json');
    const data = await script.getData(new BlobWriter(), { signal });
    const project = parseManifest(JSON.parse(await data.text()));
    if (project.media.some(path => !entries.has(path)) || entries.size !== project.media.length) throw new ProjectError('badMedia');

    const photos: Draft['photos'] = [];
    progress(0, project.media.length);
    for (const path of project.media) {
      signal.throwIfAborted();
      const type = types[path.split('.').pop()!]!;
      const blob = await entries.get(path)!.getData(new BlobWriter(type), { signal });
      const item = new File([blob], path.slice('media/'.length), { type });
      try {
        const asset = await untilAborted(toAsset(item, !photos.length, signal), signal);
        photos.push({ ...asset, caption: '' });
      } catch {
        signal.throwIfAborted();
        throw new ProjectError('badMedia');
      }
      progress(photos.length, project.media.length);
    }
    return { ...project, photos, seed: crypto.getRandomValues(new Uint32Array(1))[0]! };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof ProjectError) throw error;
    throw new ProjectError(error instanceof SyntaxError ? 'badProject' : 'badArchive');
  } finally {
    await archive.close();
  }
}
