import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template, TemplateId } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { transitionAt } from './batch-motion';

type Look = 'wild' | 'record' | 'film' | 'recap' | 'plane' | 'city';
type Config = { id: TemplateId; seconds: number; cuts: number[]; look: Look };
type Shot = { start: number; end: number; photo: number };
type Plan = { shots: Shot[] };
const W = 1080;
const H = 1920;
const layers = new WeakMap<Ctx2D, OffscreenCanvas | HTMLCanvasElement>();
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => ease.smooth(clamp(n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function planFor(scene: Scene, total: number, cuts: readonly number[], plans: WeakMap<Scene, Plan>): Plan {
  const found = plans.get(scene);
  if (found) return found;
  const authored = [0, ...new Set(cuts.map(s => Math.round(s * FPS)).filter(n => n > 0 && n < total)), total].sort((a, b) => a - b);
  let boundaries = authored;
  if (scene.templateId === 'film-trip') {
    // Keep the 5.4s title teaser, but give its first three photos one slot
    // each. The original thirteen quick cuts wrapped small photo sets.
    const teaserEnd = Math.min(total, Math.round(5.4 * FPS));
    boundaries = [0, Math.round(teaserEnd / 3), Math.round(teaserEnd * 2 / 3),
      ...authored.filter(frame => frame >= teaserEnd)];
  }
  const count = Math.max(1, scene.photos.length);
  while (!scene.fixedCadence && boundaries.length - 1 < count) {
    let longest = 0;
    for (let i = 1; i < boundaries.length - 1; i++)
      if (boundaries[i + 1]! - boundaries[i]! > boundaries[longest + 1]! - boundaries[longest]!) longest = i;
    if (boundaries[longest + 1]! - boundaries[longest]! < 3) break;
    boundaries.splice(longest + 1, 0, Math.floor((boundaries[longest]! + boundaries[longest + 1]!) / 2));
  }
  const shots = boundaries.slice(0, -1).map((start, i) => ({ start, end: boundaries[i + 1]!, photo: i % count }));
  const result = { shots };
  plans.set(scene, result);
  return result;
}

function active(plan: Plan, frame: number) {
  const index = Math.max(0, plan.shots.findIndex(s => frame < s.end));
  return { index, shot: plan.shots[index]!, previous: plan.shots[index - 1] };
}

function imageFor(get: AssetLookup, photo: ScenePhoto, frame: number, start: number, end: number) {
  const sample = photo.samples
    ? Math.min(photo.samples - 1, Math.floor(clamp((frame - start) / Math.max(1, end - start)) * photo.samples))
    : undefined;
  return get(photo.id, 'L', sample);
}

function req(scene: Scene, config: Config, frame: number, total: number, plans: WeakMap<Scene, Plan>): AssetReq[] {
  if (!scene.photos.length) return [];
  const plan = planFor(scene, total, config.cuts, plans);
  const currentPlan = active(plan, Math.max(0, frame));
  const useFade = config.look !== 'record' && config.look !== 'recap' && config.look !== 'plane';
  const transition = useFade ? transitionAt(plan.shots, Math.max(0, frame), 8) : undefined;
  const { shot } = currentPlan;
  const currentPhoto = scene.photos[shot.photo]!;
  const result: AssetReq[] = [];
  const seen = new Set<string>();
  const add = (item: ScenePhoto, at: number, start: number, end: number) => {
    const sample = item.samples
      ? Math.min(item.samples - 1, Math.floor(clamp((at - start) / Math.max(1, end - start)) * item.samples))
      : undefined;
    const key = `${item.id}:${sample ?? 'poster'}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ id: item.id, tier: 'L', ...(sample === undefined ? {} : { sample }) });
  };
  add(currentPhoto, frame, shot.start, shot.end);
  if (transition?.previous) {
    const other = transition.beat === shot ? transition.previous : transition.beat;
    const old = scene.photos[other.photo]!;
    const at = Math.min(frame, other.end - 1);
    add(old, at, other.start, other.end);
  }
  if (config.look === 'record' && frame < 148 && scene.photos.length > 1) {
    add(scene.photos[0]!, frame, 0, 148);
    add(scene.photos[1]!, frame, 0, 148);
  }
  if (config.look === 'recap' && frame < 120 && scene.photos.length > 1) {
    for (let i = 0; i < 4; i++) add(scene.photos[i] ?? currentPhoto, frame, 0, 120);
  }
  if (config.look === 'plane' && frame >= 130 && frame < 310 && scene.photos.length > 1) {
    const offset = Math.floor(frame / 24);
    for (let i = 0; i < 4; i++) add(scene.photos[(i + offset) % scene.photos.length]!, frame, 130, 310);
  }
  return result;
}

function label(ctx: Ctx2D, value: string, y: number, size: number, color: string, opts: { x?: number; align?: CanvasTextAlign; weight?: number; italic?: boolean; family?: string; max?: number } = {}) {
  const x = opts.x ?? W / 2;
  fitText(ctx, value, x, y, { size, family: opts.family ?? (opts.italic ? 'Georgia, serif' : 'Anton, Arial, sans-serif'), color, weight: opts.weight ?? 600, align: opts.align ?? 'center', maxWidth: opts.max ?? W * 0.86 });
}

function tint(ctx: Ctx2D, color: string, amount: number) {
  ctx.save(); ctx.globalAlpha = amount; ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); ctx.restore();
}

function drawMasked(ctx: Ctx2D, image: CanvasImageSource, photo: ScenePhoto, value: string, size: number, y: number, outputScale: number) {
  let layer = layers.get(ctx);
  if (!layer) {
    const pixelScale = Math.max(1, outputScale);
    layer = typeof OffscreenCanvas === 'undefined'
      ? Object.assign(document.createElement('canvas'), { width: Math.round(W * pixelScale), height: Math.round(H * pixelScale) })
      : new OffscreenCanvas(Math.round(W * pixelScale), Math.round(H * pixelScale));
    layers.set(ctx, layer);
  }
  const m = layer.getContext('2d') as Ctx2D | null;
  if (!m) return;
  const pixelScale = layer.width / W;
  m.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
  m.imageSmoothingQuality = 'high';
  m.clearRect(0, 0, W, H);
  m.fillStyle = '#fff'; m.textAlign = 'center'; m.textBaseline = 'middle';
  fitText(m, value, W / 2, y, { size, family: 'Anton, Arial, sans-serif', color: '#fff', weight: 900, maxWidth: W * .9 });
  m.globalCompositeOperation = 'source-in';
  coverPhoto(m, image, photo, 0, 0, W, H, 1.04);
  m.globalCompositeOperation = 'source-over';
  ctx.drawImage(layer, 0, 0, W, H);
}

function iconPlane(ctx: Ctx2D, cx: number, cy: number, scale: number, color: string) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, -220); ctx.lineTo(28, -65); ctx.lineTo(178, 34); ctx.lineTo(175, 64);
  ctx.lineTo(38, 27); ctx.lineTo(30, 142); ctx.lineTo(86, 182); ctx.lineTo(85, 202); ctx.lineTo(0, 180);
  ctx.lineTo(-85, 202); ctx.lineTo(-86, 182); ctx.lineTo(-30, 142); ctx.lineTo(-38, 27);
  ctx.lineTo(-175, 64); ctx.lineTo(-178, 34); ctx.lineTo(-28, -65); ctx.closePath(); ctx.fill(); ctx.restore();
}

function drawWild(ctx: Ctx2D, frame: number, scene: Scene, image: CanvasImageSource, photo: ScenePhoto, total: number) {
  const intro = Math.round(5.8 * FPS);
  coverPhoto(ctx, image, photo, 0, 0, W, H, 1.035 + .04 * smooth(frame / intro));
  tint(ctx, '#061411', .31);
  if (frame < intro) {
    const p = smooth(frame / 22);
    label(ctx, 'Travel', 0.405 * H, 74, '#fff', { italic: true, weight: 500 });
    label(ctx, scene.title, mix(H * .488, H * .49, p), 116, '#f7eb12', { weight: 900 });
    label(ctx, scene.subtitle, H * .54, 29, '#f8f6ea', { italic: true, weight: 500 });
  }
  if (frame > total - 36) tint(ctx, '#07100e', smooth((frame - (total - 36)) / 36) * .48);
}

function drawRecord(ctx: Ctx2D, frame: number, scene: Scene, photos: readonly ScenePhoto[], image: CanvasImageSource, photo: ScenePhoto, total: number, get: AssetLookup) {
  const intro = 148;
  const plan = frame < intro;
  if (plan && photos.length > 1) {
    const left = photos[0]!, right = photos[1]!;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W / 2 - 4, H); ctx.clip();
    coverPhoto(ctx, imageFor(get, left, frame, 0, intro), left, 0, 0, W / 2 - 4, H, 1.04 + .08 * smooth(frame / intro)); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(W / 2 + 4, 0, W / 2 - 4, H); ctx.clip();
    coverPhoto(ctx, imageFor(get, right, frame, 0, intro), right, W / 2 + 4, 0, W / 2 - 4, H, 1.08 - .04 * smooth(frame / intro)); ctx.restore();
    ctx.fillStyle = '#f1efde'; ctx.fillRect(W / 2 - 4, 0, 8, H);
    tint(ctx, '#d6723d', .12);
  } else coverPhoto(ctx, image, photo, 0, 0, W, H, 1.05 + .05 * smooth(frame / total));
  const introAlpha = 1 - smooth((frame - 104) / 44);
  if (introAlpha > .01) {
    ctx.save(); ctx.globalAlpha = introAlpha;
    label(ctx, scene.title, H * .17, 45, '#fff2de', { weight: 800 });
    label(ctx, scene.subtitle, H * .205, 92, '#f3a06e', { weight: 900 });
    ctx.restore();
  }
  if (frame > intro) {
    const count = Math.min(30, Math.ceil(frame / total * 30));
    label(ctx, String(count).padStart(2, '0'), H * .84, 76, '#fff', { weight: 800 });
    ctx.fillStyle = '#ffffffa0'; ctx.fillRect(W * .3, H * .855, W * .4, 2);
  }
  tint(ctx, '#171a16', .12);
}

function drawFilm(ctx: Ctx2D, frame: number, scene: Scene, image: CanvasImageSource, photo: ScenePhoto, total: number, outputScale: number) {
  const titleEnd = 158;
  coverPhoto(ctx, image, photo, 0, 0, W, H, 1.02 + .06 * smooth(frame / titleEnd));
  tint(ctx, '#0e191a', .19);
  if (frame < titleEnd) {
    const alpha = ease.outCubic(frame / 36);
    ctx.save(); ctx.globalAlpha = alpha;
    drawMasked(ctx, image, photo, scene.title, 194, H * .45, outputScale);
    label(ctx, 'CINEMATIC', H * .51, 94, '#f1e7cf', { weight: 900 });
    label(ctx, scene.subtitle.trim() ? 'A Video by ' + scene.subtitle.trim() : '', H * .555, 27, '#fff', { italic: true, weight: 500 });
    ctx.restore();
  }
  if (frame > total - 28) {
    const p = smooth((frame - (total - 28)) / 28);
    tint(ctx, '#091114', .34 * p);
    label(ctx, scene.title, H * .5, 116, '#fff', { weight: 900 });
  }
}

function drawRecap(ctx: Ctx2D, frame: number, scene: Scene, photos: readonly ScenePhoto[], image: CanvasImageSource, photo: ScenePhoto, total: number, get: AssetLookup) {
  const intro = 120;
  const date = scene.subtitle.trim();
  const endDate = expandMonth(date);
  if (frame < intro && photos.length > 1) {
    const imgs = photos.slice(0, 4);
    for (let i = 0; i < 4; i++) {
      const p = imgs[i] ?? photo;
      const x = (i % 2) * W / 2, y = Math.floor(i / 2) * H / 2;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, W / 2 - 3, H / 2 - 3); ctx.clip();
      coverPhoto(ctx, imageFor(get, p, frame, 0, intro), p, x, y, W / 2, H / 2, 1.08); ctx.restore();
    }
    ctx.fillStyle = '#fff'; ctx.fillRect(W / 2 - 3, 0, 6, H); ctx.fillRect(0, H / 2 - 3, W, 6);
  } else coverPhoto(ctx, image, photo, 0, 0, W, H, 1.035 + .035 * smooth(frame / total));
  tint(ctx, '#10201b', .14);
  if (frame < intro) {
    const p = smooth(frame / 24);
    ctx.fillStyle = `rgba(8,12,15,${.38 + p * .15})`; ctx.fillRect(0, H * .32, W, H * .22);
    label(ctx, date, H * .455, 48, '#faf2e7', { weight: 500 });
    label(ctx, 'TRAVEL', H * .555, 205, '#fff', { weight: 900, max: W * .88 });
    label(ctx, 'recap', H * .605, 82, '#fff', { italic: true, family: 'Brush Script MT, Segoe Script, cursive', weight: 600 });
    label(ctx, scene.title.trim() ? 'Video by ' + scene.title.trim() : '', H * .675, 28, '#fff', { weight: 500 });
  } else {
    label(ctx, 'TRAVEL  RECAP', H * .095, 26, '#fff', { weight: 700 });
    ctx.fillStyle = '#dcad68'; ctx.fillRect(W * .35, H * .11, W * .3, 3);
  }
  if (frame > total - 50) label(ctx, endDate, H * .89, 24, '#fff', { weight: 500 });
}

function expandMonth(value: string) {
  const match = /^([a-z]{3,9})\.?\s+(.+)$/i.exec(value.trim());
  if (!match) return value.toUpperCase();
  const months: Record<string, string> = {
    jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June',
    jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December',
  };
  const month = Object.entries(months).find(([short, full]) => short === match[1]!.toLowerCase() || full.toLowerCase() === match[1]!.toLowerCase())?.[1];
  return `${month ?? match[1]} ${match[2]}`.toUpperCase();
}

function drawPlane(ctx: Ctx2D, frame: number, scene: Scene, image: CanvasImageSource, photo: ScenePhoto, total: number, get: AssetLookup, outputScale: number) {
  if (frame < 130) {
    ctx.fillStyle = '#050708'; ctx.fillRect(0, 0, W, H);
    const t = smooth(frame / 100);
    const scale = .28 + 1.42 * t;
    iconPlane(ctx, W / 2, H * .35, scale, frame < 75 ? '#c9e1df' : '#dcebea');
    drawMasked(ctx, image, photo, scene.title, 116, H * .62, outputScale);
    return;
  }
  if (frame < 310 && scene.photos.length > 1) {
    const p = scene.photos;
    ctx.fillStyle = '#faf8ef'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * W / 2, y = Math.floor(i / 2) * H / 2;
      const source = p[(i + Math.floor(frame / 24)) % p.length]!;
      ctx.save(); ctx.beginPath(); ctx.rect(x + 10, y + 10, W / 2 - 20, H / 2 - 20); ctx.clip();
      coverPhoto(ctx, imageFor(get, source, frame, 130, 310), source, x + 10, y + 10, W / 2 - 20, H / 2 - 20, 1.04); ctx.restore();
    }
    ctx.strokeStyle = '#f7f4eb'; ctx.lineWidth = 12; ctx.strokeRect(0, 0, W, H);
    label(ctx, 'TRAVEL', H * .5, 64, '#fff', { weight: 900 });
    return;
  }
  coverPhoto(ctx, image, photo, 0, 0, W, H, 1.04 + .07 * smooth(frame / total));
  tint(ctx, '#10282d', .13);
  if (frame < 470) {
    label(ctx, scene.title, H * .09, 45, '#f1f2ea', { weight: 700 });
    label(ctx, '✈', H * .09, 48, '#fff', { x: W * .79, weight: 600 });
  }
}

function drawCity(ctx: Ctx2D, frame: number, scene: Scene, image: CanvasImageSource, photo: ScenePhoto, total: number) {
  coverPhoto(ctx, image, photo, 0, 0, W, H, 1.07 + .06 * smooth(frame / total));
  tint(ctx, frame < total * .5 ? '#173a44' : '#0b1224', .24);
  const title = scene.title;
  const rec = scene.subtitle;
  if (frame < 155) {
    const p = smooth(frame / 22);
    ctx.save(); ctx.globalAlpha = p;
    label(ctx, title.toUpperCase(), H * .115, 39, '#f6f4ee', { weight: 800, italic: true, align: 'left', x: W * .09, max: W * .72 });
    label(ctx, rec.toUpperCase(), H * .115, 39, '#df8a49', { weight: 900, italic: true, align: 'right', x: W * .91, max: W * .4 });
    ctx.restore();
  } else if (frame < total - 65) {
    label(ctx, `${title.toUpperCase()}  ${rec.toUpperCase()}`, H * .1, 30, '#fff', { weight: 700, italic: true });
  } else {
    const p = smooth((frame - (total - 65)) / 24);
    ctx.save(); ctx.globalAlpha = p;
    ctx.fillStyle = '#09131b55'; ctx.fillRect(0, 0, W, H);
    label(ctx, rec.toUpperCase(), H * .77, 36, '#f5b76c', { weight: 900, italic: true });
    ctx.restore();
  }
}

export function createTravelTemplate(config: Config): Template {
  const total = Math.round(config.seconds * FPS);
  const plans = new WeakMap<Scene, Plan>();
  return {
    id: config.id,
    soundtrack: config.id,
    stage: { width: W, height: H },
    frames: () => total,
    durationFor: () => total / FPS,
    assetsAt(frame, scene) { return req(scene, config, frame, total, plans); },
    draw(ctx, frame, scene, get, outputScale = 1) {
      ctx.fillStyle = '#080b0d'; ctx.fillRect(0, 0, W, H);
      if (!scene.photos.length) return;
      const plan = planFor(scene, total, config.cuts, plans);
      const current = active(plan, frame);
      const useFade = config.look !== 'record' && config.look !== 'recap' && config.look !== 'plane';
      const transition = useFade ? transitionAt(plan.shots, frame, 8) : undefined;
      const shot = transition?.beat ?? current.shot;
      const previous = transition?.previous;
      const photo = scene.photos[shot.photo]!;
      const sample = photo.samples ? Math.min(photo.samples - 1, Math.floor(clamp((frame - shot.start) / Math.max(1, shot.end - shot.start)) * photo.samples)) : undefined;
      const image = get(photo.id, 'L', sample);
      if (previous && transition) {
        const old = scene.photos[previous.photo]!;
        const oldFrame = Math.min(frame, previous.end - 1);
        const oldSample = old.samples ? Math.min(old.samples - 1, Math.floor(clamp((oldFrame - previous.start) / Math.max(1, previous.end - previous.start)) * old.samples)) : undefined;
        const alpha = smooth((frame - transition.fadeStart) / transition.fadeFrames);
        ctx.save(); ctx.globalAlpha = 1 - alpha; coverPhoto(ctx, get(old.id, 'L', oldSample), old, 0, 0, W, H, 1.04); ctx.restore();
        ctx.save(); ctx.globalAlpha = alpha;
      }
      switch (config.look) {
        case 'wild': drawWild(ctx, frame, scene, image, photo, total); break;
        case 'record': drawRecord(ctx, frame, scene, scene.photos, image, photo, total, get); break;
        case 'film': drawFilm(ctx, frame, scene, image, photo, total, outputScale); break;
        case 'recap': drawRecap(ctx, frame, scene, scene.photos, image, photo, total, get); break;
        case 'plane': drawPlane(ctx, frame, scene, image, photo, total, get, outputScale); break;
        case 'city': drawCity(ctx, frame, scene, image, photo, total); break;
      }
      if (previous && transition) ctx.restore();
    },
  };
}
