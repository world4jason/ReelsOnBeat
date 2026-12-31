import { ease, FPS } from '../../core/timeline';
import { intro } from '../cinema';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template } from '../contract';
import { drawMovieControls } from '../movie-controls';
import { coverPhoto, fitText } from '../shared/draw';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { beatAssets, paintBeat, planBeats, rounded, type Beat } from './batch-motion';

// Measured from the reference at 30 fps: light streaks, "Who's watching?",
// the series page, then full-screen shots inside the player.
const TOTAL = 1337;
const LIGHTS = 70;
const LIGHTS_END = 120;
const PROFILES = 120;
const CLICK = 220;
export const RETRO_SERIES_START = 226;
export const RETRO_PLAYER_START = 293;
const CUTS = [12.114, 14.314, 16.447, 18.48, 20.547, 22.58, 24.614, 26.714,
  28.747, 30.747, 32.814, 34.88, 36.947, 38.98, 40.98, 43.014];
const W = 1280;
const H = 720;
const PLANE = { width: W, height: H } as const;
const RED = '#d3281c';
const WHITE = '#f8f8f6';
const SANS = 'Arial, sans-serif';
const SERIF = 'Rockwell, "Roboto Slab", Georgia, serif';
const SCRIPT = '"Snell Roundhand", "Brush Script MT", "Segoe Script", cursive';
const DISPLAY = 'Anton, Impact, sans-serif';

const TILES = [208, 439, 661, 890] as const;
const TILE_Y = 261;
const TILE = 199;

type Point = readonly [frame: number, x: number, y: number];
// Pointer tips read from the reference every six frames.
const PROFILE_PATH: readonly Point[] = [[140, 880, 730], [144, 840, 665], [150, 793, 531], [156, 758, 419],
  [162, 742, 365], [168, 733, 349], [174, 717, 349], [180, 678, 349], [186, 637, 349], [192, 579, 349],
  [198, 547, 336], [204, 525, 336], [210, 522, 336]];
const SERIES_PATH: readonly Point[] = [[232, 640, 730], [234, 618, 710], [240, 554, 688], [246, 486, 675],
  [252, 419, 653], [258, 352, 630], [264, 285, 611], [270, 218, 592], [276, 163, 579], [282, 166, 582]];

// A clip in first place starts the montage itself, so it is also the profile that gets chosen.
const chosenProfile = (scene: Scene) => scene.photos[0]?.samples ? 0 : 1;

const plans = new Map<string, Beat[]>();
/** An opening clip also fills the series page. The player starts with the next unused item. */
function planFor(scene: Scene) {
  const count = scene.photos.length;
  const series = chosenProfile(scene) % count;
  // The editor already offsets the player photos on its own timeline.
  const firstPlayer = scene.fixedCadence ? 2 : series + 1;
  const key = `${count}:${series}:${firstPlayer}`;
  let plan = plans.get(key);
  if (!plan) {
    const shots = planBeats(TOTAL, RETRO_PLAYER_START, CUTS, count - firstPlayer + 1).slice(1);
    plan = [
      { start: 0, end: RETRO_SERIES_START, photo: 0 },
      { start: RETRO_SERIES_START, end: RETRO_PLAYER_START, photo: series },
      ...shots.map((shot, index) => ({ ...shot, photo: (index + firstPlayer) % count })),
    ];
    plans.set(key, plan);
  }
  return plan;
}

function pathAt(path: readonly Point[], frame: number) {
  const next = path.findIndex(([at]) => at > frame);
  if (next === 0) return undefined;
  if (next < 0) return path.at(-1)!;
  const [from, x0, y0] = path[next - 1]!;
  const [to, x1, y1] = path[next]!;
  const t = (frame - from) / (to - from);
  return [frame, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t] as const;
}

function text(ctx: Ctx2D, value: string, x: number, y: number, size: number, maxWidth: number,
  { color = WHITE, family = SANS, weight = 700, align = 'left' as CanvasTextAlign } = {}) {
  fitText(ctx, value, x, y, { size, family, color, maxWidth, weight, align });
}

function pointer(ctx: Ctx2D, path: readonly Point[], frame: number, pressAt: number) {
  const at = pathAt(path, frame);
  if (!at) return;
  const press = Math.max(0, Math.min(1, (frame - pressAt) / 7));
  const scale = 1.55 * (1 - 0.16 * Math.sin(Math.PI * press));
  ctx.save();
  ctx.translate(at[1], at[2]);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#0b0b0b';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (const [x, y] of [[0, 34], [8, 27], [16, 44], [24, 40], [16, 24], [28, 24]] as const) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

/** An unbranded wordmark in the reference's top-left logo position. */
function wordmark(ctx: Ctx2D, x: number, y: number, size: number) {
  text(ctx, 'LOVE STORIES', x, y, size, 220, { color: RED, family: DISPLAY, weight: 400 });
}

function profilePhotos(scene: Scene) {
  return TILES.map((x, index) => ({ x, photo: scene.photos[index % scene.photos.length]! }));
}

function profiles(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  wordmark(ctx, 36, 60, 46);
  text(ctx, "Who's watching?", W / 2, 84, 46, 620, { weight: 500, align: 'center' });
  const target = chosenProfile(scene);
  // Shift the final approach onto the chosen tile when it is not the second one.
  const shift = (TILES[target]! - TILES[1]) * ease.smooth((frame - 180) / 18);
  const tip = pathAt(PROFILE_PATH, frame);
  const tipX = tip ? tip[1] + shift : -1;
  profilePhotos(scene).forEach(({ x, photo }, index) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, TILE_Y, TILE, TILE);
    ctx.clip();
    coverPhoto(ctx, get(photo.id, 'S', photo.samples ? 0 : undefined), photo, x, TILE_Y, TILE, TILE);
    ctx.restore();
    if (frame >= 165 && frame < CLICK && tipX >= x - 14 && tipX < x + TILE) {
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = 5;
      ctx.strokeRect(x - 2, TILE_Y - 2, TILE + 4, TILE + 4);
    }
    text(ctx, `Episode ${index + 1}`, x + TILE / 2, 500, 25, TILE, { family: SERIF, weight: 400, align: 'center' });
  });
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.strokeRect(441, 634, 394, 54);
  text(ctx, 'Manage profiles', 638, 662, 32, 370, { weight: 500, align: 'center' });
  ctx.save();
  ctx.translate(shift, 0);
  pointer(ctx, PROFILE_PATH, frame, CLICK - 4);
  ctx.restore();
}

function star(ctx: Ctx2D, x: number, y: number, radius: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const r = i % 2 ? radius * 0.4 : radius;
    ctx.lineTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
  }
  ctx.closePath();
  ctx.fillStyle = RED;
  ctx.fill();
}

function play(ctx: Ctx2D, x: number, y: number, size: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(x, y - size / 2);
  ctx.lineTo(x + size * 0.9, y);
  ctx.lineTo(x, y + size / 2);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function searchBar(ctx: Ctx2D, title: string) {
  ctx.strokeStyle = WHITE;
  ctx.fillStyle = WHITE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(848, 19, 286, 36, 18);
  ctx.stroke();
  text(ctx, title, 970, 38, 20, 210, { weight: 500, align: 'center' });
  ctx.beginPath();
  ctx.arc(1113, 35, 8, 0, Math.PI * 2);
  ctx.moveTo(1107, 41);
  ctx.lineTo(1100, 48);
  ctx.stroke();
  // Notification bell and overflow menu.
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.moveTo(1156, 46);
  ctx.quadraticCurveTo(1161, 41, 1161, 33);
  ctx.quadraticCurveTo(1161, 23, 1170, 23);
  ctx.quadraticCurveTo(1179, 23, 1179, 33);
  ctx.quadraticCurveTo(1179, 41, 1184, 46);
  ctx.closePath();
  ctx.fill();
  for (const [x, y, radius] of [[1170, 49, 3.5], [1206, 27, 4], [1206, 38, 4], [1206, 49, 4]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function seriesPage(ctx: Ctx2D, frame: number, scene: Scene) {
  ctx.fillStyle = 'rgba(0,0,0,.42)';
  ctx.fillRect(0, 0, W, H);
  const side = ctx.createLinearGradient(0, 0, 720, 0);
  side.addColorStop(0, 'rgba(0,0,0,.8)');
  side.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, 720, H);
  for (const [edge, inner] of [[0, 130], [H, H - 150]] as const) {
    const bar = ctx.createLinearGradient(0, edge, 0, inner);
    bar.addColorStop(0, 'rgba(0,0,0,.92)');
    bar.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bar;
    ctx.fillRect(0, Math.min(edge, inner), W, Math.abs(inner - edge));
  }
  wordmark(ctx, 44, 40, 34);
  for (const [label, x, width] of [['HOME', 232, 60], ['TV SHOWS', 305, 101], ['MOVIES', 420, 76],
    ['NEW & POPULAR', 508, 164], ['MY LIST', 686, 78]] as const) {
    text(ctx, label, x, 38, 18, width, { weight: 900 });
  }
  searchBar(ctx, scene.title);
  rounded(ctx, 77, 164, 46, 46, 5, RED);
  play(ctx, 93, 187, 21, WHITE);
  text(ctx, 'Series', 145, 189, 48, 220, { family: SERIF, weight: 400 });
  text(ctx, scene.title, 250, 316, 104, 440, { family: SCRIPT, align: 'center' });
  text(ctx, scene.subtitle, 262, 416, 82, 400, { family: SCRIPT, align: 'center' });
  for (let i = 0; i < 5; i++) star(ctx, 161 + i * 36.5, 536, 17);
  rounded(ctx, 116, 563, 93, 35, 3, WHITE);
  play(ctx, 137, 581, 17, '#111');
  text(ctx, 'Play', 162, 581, 15, 42, { color: '#111' });
  rounded(ctx, 218, 563, 129, 35, 3, '#3b3936');
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(245, 581, 9.5, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, 'i', 245, 581, 13, 10, { align: 'center' });
  text(ctx, 'More Info', 264, 581, 15, 78);
  for (const [label, x, width] of [['OVERVIEW', 396, 102], ['EPISODES', 524, 92], ['TRAILER & MORE', 638, 164],
    ['DETAILS', 822, 90]] as const) {
    text(ctx, label, x, 687, 17, width, { weight: 900 });
  }
  pointer(ctx, SERIES_PATH, frame, RETRO_PLAYER_START - 8);
}

function player(ctx: Ctx2D, frame: number, scene: Scene) {
  const now = Math.max(RETRO_PLAYER_START, scene.outputFrame ?? frame);
  const last = scene.remainingFrames === undefined ? TOTAL - 1 : now + scene.remainingFrames - 1;
  const progress = Math.max(0, Math.min(1, (now - RETRO_PLAYER_START) / Math.max(1, last - RETRO_PLAYER_START)));
  const left = 140, width = 1002, y = 647;
  const shade = ctx.createLinearGradient(0, 575, 0, H);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,.5)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 575, W, H - 575);
  wordmark(ctx, 32, 46, 36);
  rounded(ctx, left, y, width, 5, 2, '#f4f4f2');
  rounded(ctx, left, y, width * progress, 5, 2, '#c9150f');
  ctx.beginPath();
  ctx.arc(left + width * progress, y + 2.5, 7.5, 0, Math.PI * 2);
  ctx.fillStyle = '#c9150f';
  ctx.fill();
  const elapsed = Math.floor(now - RETRO_PLAYER_START);
  const seconds = Math.floor(elapsed / FPS);
  const stamp = [0, Math.floor(seconds / 60), seconds % 60, elapsed % FPS].map(value => String(value).padStart(2, '0')).join(':');
  text(ctx, stamp, left + width, 630, 19, 160, { weight: 400, align: 'right' });
  drawMovieControls(ctx, 125, 654, 1053, 64);
}

const openingSample = (scene: Scene, frame: number) => sampleAtVideoFrame(scene.photos[0]!, frame);

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  if (!scene.photos.length) return;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (frame < LIGHTS_END) {
    intro(ctx, frame);
    if (frame < LIGHTS) {
      const photo = scene.photos[0]!;
      ctx.save();
      ctx.globalAlpha *= 1 - ease.smooth((frame - LIGHTS / 2) / (LIGHTS / 2));
      coverPhoto(ctx, get(photo.id, 'L', openingSample(scene, frame)), photo, 0, 0, W, H, 1.025);
      ctx.restore();
    }
    return;
  }
  if (frame < PROFILES) return;
  if (frame < RETRO_SERIES_START) {
    profiles(ctx, frame, scene, get);
    return;
  }
  // The reference cuts hard between shots, without a dissolve.
  paintBeat(ctx, scene, planFor(scene), frame, (photo, sample) => get(photo.id, 'L', sample), W, H,
    { zoom: 1.035, pan: 0.012 });
  if (frame < RETRO_PLAYER_START) {
    seriesPage(ctx, frame, scene);
    if (frame < RETRO_SERIES_START + 6) {
      ctx.fillStyle = `rgba(0,0,0,${0.35 * (1 - (frame - RETRO_SERIES_START) / 6)})`;
      ctx.fillRect(0, 0, W, H);
    }
  } else player(ctx, frame, scene);
}

export const template: Template = {
  id: 'retro-play', soundtrack: 'retro-play', stage: PLANE,
  frames: () => TOTAL, durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    if (!scene.photos.length) return [];
    if (frame < LIGHTS) {
      const sample = openingSample(scene, frame);
      return [{ id: scene.photos[0]!.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
    }
    if (frame < PROFILES) return [];
    if (frame < RETRO_SERIES_START) {
      return profilePhotos(scene).map(({ photo }) => ({ id: photo.id, tier: 'S', ...(photo.samples ? { sample: 0 } : {}) }));
    }
    return beatAssets(scene, planFor(scene), frame, 0);
  },
  draw,
};
