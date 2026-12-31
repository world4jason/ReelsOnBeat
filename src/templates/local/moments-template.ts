import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template, TemplateId } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { drawRecapLettering } from './recap-lettering';

const W = 1080;
const H = 1920;

type Grid = { columns: number; rows: number };
type CopyStyle = 'little' | 'recap' | 'chapter';

type Options = {
  id: TemplateId;
  durationFrames: number;
  cutsSeconds: readonly number[];
  openingGrid?: Grid;
  openingCells?: readonly { start: number; cell: number; photo?: number }[];
  openingBasePhoto?: number;
  omitLastCutWhenPhotoCount?: number;
  copyStyle: CopyStyle;
};

type Segment = { start: number; end: number; photo: number };

const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));

function sampleAt(photo: ScenePhoto, start: number, end: number, frame: number) {
  if (!photo.samples) return undefined;
  const progress = clamp((frame - start) / Math.max(1, end - start), 0, 0.999999);
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function copy(ctx: Ctx2D, frame: number, scene: Scene, style: CopyStyle, openingEnd: number) {
  if (style === 'little') {
    if (frame < 61) return;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.52)';
    ctx.shadowBlur = 10;
    fitText(ctx, scene.title, W / 2, H * 0.46, {
      size: 108, family: 'Segoe Script, Brush Script MT, cursive', color: '#fff', maxWidth: W * 0.8, weight: 500,
    });
    fitText(ctx, scene.subtitle, W / 2, H * 0.52, {
      size: 108, family: 'Segoe Script, Brush Script MT, cursive', color: '#fff', maxWidth: W * 0.86, weight: 500,
    });
    ctx.restore();
    return;
  }

  const entrance = ease.outCubic(clamp(frame / 19));
  ctx.save();
  ctx.globalAlpha *= entrance;
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.fillRect(0, 0, W, H);
  ctx.shadowColor = 'rgba(0,0,0,.48)';
  ctx.shadowBlur = 7;
  fitText(ctx, 'MINI VLOG', W / 2, 120, {
    size: 28, family: 'Arial, sans-serif', color: '#fff', maxWidth: W * 0.72, weight: 500,
  });
  const title = scene.title.trim();
  const split = title.lastIndexOf(' ');
  const lines = split > 0 ? [title.slice(0, split), title.slice(split + 1)] : [title];
  lines.forEach((line, index) => fitText(ctx, line, W / 2, H * 0.455 + (index - (lines.length - 1) / 2) * 101, {
    size: 115, family: 'Arial, sans-serif', color: '#fff', maxWidth: W * 0.85, weight: 500,
  }));
  fitText(ctx, scene.subtitle, W / 2, H * 0.535, {
    size: 24, family: 'Arial, sans-serif', color: '#fff', maxWidth: W * 0.78, weight: 500,
  });
  ctx.restore();
}

type OpeningCell = { index: number; photo: ScenePhoto; start: number };

function visibleOpeningCells(frame: number, scene: Scene, grid: Grid, sequence?: readonly { start: number; cell: number; photo?: number }[]): OpeningCell[] {
  const cells: OpeningCell[] = [];
  const reveals: readonly { start: number; cell: number; photo?: number }[] = sequence ?? Array.from({ length: grid.columns * grid.rows }, (_, cell) => ({ start: 0, cell }));
  for (let photoIndex = 0; photoIndex < reveals.length && photoIndex < scene.photos.length; photoIndex++) {
    const reveal = reveals[photoIndex]!;
    const { start, cell } = reveal;
    const sourceIndex = reveal.photo ?? photoIndex;
    const photo = scene.photos[sourceIndex];
    if (!photo) continue;
    if (frame >= start) cells.push({ index: cell, photo, start });
  }
  return cells;
}

function drawGrid(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, grid: Grid, end: number, sequence?: readonly { start: number; cell: number; photo?: number }[]) {
  const cellWidth = W / grid.columns;
  const cellHeight = H / grid.rows;
  for (const { index, photo, start } of visibleOpeningCells(frame, scene, grid, sequence)) {
    const x = (index % grid.columns) * cellWidth;
    const y = Math.floor(index / grid.columns) * cellHeight;
    const image = get(photo.id, 'L', sampleAt(photo, start, end, frame));
    coverPhoto(ctx, image, photo, x, y, cellWidth, cellHeight, photo.samples ? 1 : 1.015 + 0.035 * clamp((frame - start) / Math.max(1, end - start - 1)));
  }
}

export function createMomentsTemplate(options: Options): Template {
  const total = options.durationFrames;
  const cuts = options.cutsSeconds.map(seconds => Math.max(0, Math.min(total, Math.round(seconds * FPS))));
  const openingEnd = options.openingGrid ? cuts[0] ?? total : 0;
  const openingSlots = (options.openingGrid ? options.openingGrid.columns * options.openingGrid.rows : 0) + (options.openingBasePhoto === undefined ? 0 : 1);

  function createMainSegments(omitTail = false): Segment[] {
    const mainCuts = omitTail ? cuts.slice(1, -1) : cuts.slice(1);
    const boundaries = options.openingGrid ? [openingEnd, ...mainCuts, total] : [0, ...cuts, total];
    return boundaries.slice(1).map((end, index) => ({
      start: boundaries[index]!,
      end,
      photo: openingSlots + index,
    }));
  }
  const fullMainSegments = createMainSegments();
  const shortenedMainSegments = createMainSegments(true);
  const mainSegments = (photoCount: number) => photoCount === options.omitLastCutWhenPhotoCount ? shortenedMainSegments : fullMainSegments;

  function segmentAt(frame: number, scene: Scene) {
    const segments = mainSegments(scene.photos.length);
    const at = Math.max(0, Math.min(total - 1, frame));
    let low = 0;
    let high = segments.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (at >= segments[mid]!.start) low = mid;
      else high = mid - 1;
    }
    return segments[low]!;
  }

  function partialFrames(count: number) {
    const segments = mainSegments(count);
    const sourceSlots = openingSlots + segments.length;
    if (count >= sourceSlots) return undefined;
    if (openingSlots) {
      if (count <= openingSlots) return Math.max(1, openingEnd);
      const usedMain = Math.min(segments.length, count - openingSlots);
      return segments[Math.max(0, usedMain - 1)]?.end ?? Math.max(1, openingEnd);
    }
    return segments[Math.max(0, Math.min(segments.length - 1, count - 1))]?.end;
  }

  return {
    id: options.id,
    soundtrack: options.id,
    stage: { width: W, height: H },
    frames: () => total,
    durationFor: () => total / FPS,
    partialFrames,
    assetsAt(frame, scene): AssetReq[] {
      if (options.openingGrid && frame < openingEnd) {
        const backgroundVisible = !options.openingCells?.length || frame < options.openingCells.at(-1)!.start;
        const backgroundPhoto = options.openingBasePhoto === undefined ? undefined : scene.photos[options.openingBasePhoto];
        const backgroundSample = backgroundPhoto && sampleAt(backgroundPhoto, 0, openingEnd, frame);
        const background: AssetReq[] = !backgroundVisible || !backgroundPhoto
          ? []
          : [{ id: backgroundPhoto.id, tier: 'L', ...(backgroundSample === undefined ? {} : { sample: backgroundSample }) }];
        return [...background, ...visibleOpeningCells(frame, scene, options.openingGrid, options.openingCells).map(({ photo, start }) => {
          const sample = sampleAt(photo, start, openingEnd, frame);
          return { id: photo.id, tier: 'L' as const, ...(sample === undefined ? {} : { sample }) };
        })];
      }
      const segment = segmentAt(frame, scene);
      const photo = scene.photos[segment.photo];
      if (!photo) return [];
      const sample = sampleAt(photo, segment.start, segment.end, frame);
      return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
    },
    draw(ctx, frame, scene, get) {
      ctx.fillStyle = options.id === 'little-moments' && options.openingGrid && frame < openingEnd ? '#000' : '#050506';
      ctx.fillRect(0, 0, W, H);
      if (options.openingGrid && frame < openingEnd) {
        const backgroundVisible = !options.openingCells?.length || frame < options.openingCells.at(-1)!.start;
        if (options.openingBasePhoto !== undefined && backgroundVisible) {
          const photo = scene.photos[options.openingBasePhoto];
          if (photo) coverPhoto(ctx, get(photo.id, 'L', sampleAt(photo, 0, openingEnd, frame)), photo, 0, 0, W, H, 1);
        }
        drawGrid(ctx, frame, scene, get, options.openingGrid, openingEnd, options.openingCells);
        if (options.copyStyle === 'recap') drawRecapLettering(ctx, scene);
        else copy(ctx, frame, scene, options.copyStyle, openingEnd);
        return;
      }
      const segment = segmentAt(frame, scene);
      const photo = scene.photos[segment.photo];
      if (!photo) return;
      const progress = clamp((frame - segment.start) / Math.max(1, segment.end - segment.start - 1));
      coverPhoto(ctx, get(photo.id, 'L', sampleAt(photo, segment.start, segment.end, frame)), photo, 0, 0, W, H,
        photo.samples ? 1 : 1.025 + 0.045 * ease.inOutCubic(progress));
      if (options.copyStyle === 'chapter' && frame < Math.min(segment.end, 100)) copy(ctx, frame, scene, options.copyStyle, openingEnd);
    },
  };
}
