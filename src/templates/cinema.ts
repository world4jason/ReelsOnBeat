import motion from './cinema-motion.json' with { type: 'json' };
import { ease, FPS } from '../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template } from './contract';
import { coverPhoto, fitText } from './shared/draw';
import { sampleAtVideoFrame } from './shared/video-timing';
import { drawMovieControls } from './movie-controls';
import { drawCinemaBrand } from './cinema-brand';

const TOTAL = 963;
const W = 1280;
const H = 720;
// Keep the reference's four profile slots stable when switching years.
export const cinemaYears = [2023, 2026, 2025, 2024] as const;
export function cinemaProfileIndex(title: string) {
  const index = cinemaYears.findIndex(year => String(year) === title.trim());
  return index < 0 ? 1 : index;
}

function cinemaPhoto(scene: Scene, index: number) {
  return scene.photos[((index % scene.photos.length) + scene.photos.length) % scene.photos.length]!;
}

function sampleAt(photo: Scene['photos'][number], frame: number, start: number) {
  return sampleAtVideoFrame(photo, frame - start);
}

const PROFILES = 135;
// Mouse-down transients in the shared 30 fps soundtrack intro.
const LOADING = 187;
const DETAIL = 282;
const PLAYER = 322;
const FULL = 446;
const unit = (f: number, a: number, b: number) => Math.max(0, Math.min(1, (f - a) / (b - a)));
const smooth = (f: number, a: number, b: number) => ease.smooth(unit(f, a, b));
const sans = 'Arial, sans-serif';
const headline = 'Anton, Impact, sans-serif';

function box(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number, color: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

function text(ctx: Ctx2D, value: string, x: number, y: number, size: number, color = '#fff',
  align: CanvasTextAlign = 'left', family = sans, weight = 700, maxWidth = W) {
  fitText(ctx, value, x, y, { size, family, color, maxWidth, weight, align });
}

function descriptionLines(ctx: Ctx2D, value: string, maxWidth: number, maxLines: number) {
  ctx.save();
  ctx.font = `400 15px ${sans}`;
  const lines: string[] = [];
  for (const paragraph of value.trim().split(/\n/u)) {
    let line = '';
    for (const token of paragraph.match(/[A-Za-z0-9’'-]+|./gu) ?? []) {
      if (line && ctx.measureText(line + token).width > maxWidth) {
        lines.push(line.trimEnd());
        line = '';
      }
      line += line ? token : token.trimStart();
    }
    lines.push(line.trimEnd());
  }
  const overflow = lines.length > maxLines;
  if (overflow) lines.length = maxLines;
  ctx.restore();
  if (overflow && lines.length === maxLines) {
    let last = lines[maxLines - 1]!;
    ctx.save();
    ctx.font = `400 15px ${sans}`;
    while (last && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    ctx.restore();
    lines[maxLines - 1] = last.trimEnd() + '…';
  }
  return lines;
}

export function intro(ctx: Ctx2D, f: number) {
  // A warm projector beam opens the reel without a service mark or letterform.
  if (f < 70) {
    const progress = ease.outCubic(unit(f, 0, 70));
    ctx.fillStyle = '#211b20';
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * (0.28 + 0.44 * progress), H * 0.48, 8, W * 0.5, H * 0.5, W * 0.74);
    glow.addColorStop(0, '#8a4e39');
    glow.addColorStop(0.4, '#37252a');
    glow.addColorStop(1, '#211b20');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-0.14 + 0.12 * progress);
    ctx.globalAlpha = 0.25 + 0.24 * progress;
    const beam = ctx.createLinearGradient(0, -90, 0, 90);
    beam.addColorStop(0, '#f0c08400');
    beam.addColorStop(0.42, '#f0c08455');
    beam.addColorStop(0.5, '#fff0d6b8');
    beam.addColorStop(0.58, '#f0c08455');
    beam.addColorStop(1, '#f0c08400');
    ctx.fillStyle = beam;
    ctx.fillRect(-W, -105 + 85 * progress, W * 2, 210);
    ctx.globalAlpha *= 0.55;
    ctx.fillStyle = '#f0c084';
    ctx.fillRect(-W, 126 - 114 * progress, W * 2, 2);
    ctx.restore();
    return;
  }
  const strip = motion.lights[Math.floor(f) - 70];
  ctx.fillStyle = '#211b20';
  ctx.fillRect(0, 0, W, H);
  if (!strip) return;
  const light = ctx.createLinearGradient(0, 0, W, 0);
  for (let i = 0; i < strip.length; i += 6)
    light.addColorStop(i / (strip.length - 6), '#' + strip.slice(i, i + 6));
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawCinemaLights(ctx: Ctx2D, decodedFrame: number) {
  const strip = motion.lights[Math.floor(decodedFrame) - 70];
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (!strip) return;
  const light = ctx.createLinearGradient(0, 0, W, 0);
  for (let i = 0; i < strip.length; i += 6)
    light.addColorStop(i / (strip.length - 6), '#' + strip.slice(i, i + 6));
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);
}

function cursor(ctx: Ctx2D, x: number, y: number, click: number) {
  ctx.save();
  ctx.translate(x, y);
  const s = 1 - 0.22 * Math.sin(Math.PI * click);
  ctx.scale(s, s);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#121212';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (const [a, b] of [[2, 33], [10, 24], [16, 38], [22, 35], [16, 22], [29, 22]] as const) ctx.lineTo(a, b);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

function profiles(ctx: Ctx2D, f: number, scene: Scene, get: AssetLookup) {
  const year = Number(scene.title) || 2026;
  const selected = cinemaProfileIndex(scene.title);
  const labels = cinemaYears[selected] === year ? cinemaYears : [year - 3, year, year - 1, year - 2];
  const selectedX = 169 + selected * 314;
  const loading = f >= LOADING;
  const move = smooth(f, LOADING, LOADING + 15);
  const lift = smooth(f, LOADING + 22, LOADING + 37);
  ctx.globalAlpha = smooth(f, PROFILES, 145) * (1 - smooth(f, 277, DETAIL));
  if (!loading) {
    text(ctx, scene.cinemaCopy?.profileHeading || "Who's watching?", 640, 154, 38, '#fff', 'center', sans, 700, 720);
    text(ctx, 'MEMORIES FAVORITE', 640, 587, 17, '#ddd', 'center');
  }
  for (const [i, label] of labels.entries()) {
    if (loading && i !== selected) continue;
    const side = 194 - 50 * move + 49 * lift;
    const x = 72 + i * 314 + move * (640 - selectedX) - side / 2 + 97;
    const y = 264 + 24 * move - 111 * lift;
    const p = cinemaPhoto(scene, i);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, side, side, 32);
    ctx.clip();
    coverPhoto(ctx, get(p.id, 'S', sampleAt(p, f, PROFILES)), p, x, y, side, side,
      1 + (i === selected ? 0.06 * smooth(f, LOADING - 12, LOADING) : 0));
    ctx.restore();
    if (!loading) {
      text(ctx, String(label), x + side / 2, 490, 17, '#fff', 'center');
      if (i === selected) text(ctx, '♥', x + side / 2 + 28, 490, 17, '#eb3274');
    }
  }
  if (lift > 0) {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(640, 446, 24 * lift, f * 0.21, f * 0.21 + 4.6);
    ctx.stroke();
  } else if (!loading) {
    const p = smooth(f, 145, LOADING - 4);
    cursor(ctx, 980 + (selectedX + 45 - 980) * p, 600 - 160 * p, unit(f, LOADING - 4, LOADING + 2));
  }
}

function detail(ctx: Ctx2D, f: number, scene: Scene, get: AssetLookup) {
  const photo = cinemaPhoto(scene, cinemaProfileIndex(scene.title));
  const copy = scene.cinemaCopy;
  ctx.globalAlpha = smooth(f, DETAIL, 290);
  coverPhoto(ctx, get(photo.id, 'L', sampleAt(photo, f, DETAIL)), photo, 430, 108, 850, 612, 1.03 + 0.07 * unit(f, DETAIL, PLAYER));
  const shade = ctx.createLinearGradient(430, 0, 820, 0);
  shade.addColorStop(0, '#000');
  shade.addColorStop(1, '#0000');
  ctx.fillStyle = shade;
  ctx.fillRect(430, 108, 390, 612);
  const floor = ctx.createLinearGradient(0, 470, 0, H);
  floor.addColorStop(0, '#0000');
  floor.addColorStop(1, '#000e');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 470, W, 250);
  text(ctx, 'LOVE STORIES', 116, 77, 36, '#e20920', 'left', headline, 400);
  text(ctx, 'Vlogs                TV Shows                Movies', 550, 76, 19);
  box(ctx, 110, 178, 31, 31, 3, '#da0020');
  text(ctx, '▶', 125, 194, 16, '#fff', 'center');
  text(ctx, "IT’S MY MEMORIES", 153, 194, 13);
  // Preserve the compact year lockup. A longer CJK title gets two balanced
  // lines in the same space, with the recap label in the metadata below.
  const legacyTitle = /^\d{4}$/u.test(scene.title.trim()) ? `${scene.title.trim()} RECAP` : scene.title.trim();
  const title = copy?.title.trim() || legacyTitle;
  const letters = Array.from(title);
  const wrap = letters.length > 7 && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(title);
  if (wrap) {
    const mid = Math.ceil(letters.length / 2);
    text(ctx, letters.slice(0, mid).join(''), 110, 259, 58, '#fff', 'left', scene.fontStack, 900, 444);
    text(ctx, letters.slice(mid).join(''), 110, 324, 58, '#fff', 'left', scene.fontStack, 900, 444);
  } else {
    text(ctx, title, 110, 299, 98, '#fff', 'left', headline, 400, 444);
  }
  const label = wrap ? cinemaYears[cinemaProfileIndex(scene.title)] : scene.title;
  text(ctx, label + '  ·  RECAP MEMORY', 110, 382, 22, '#fff', 'left', sans, 700, 308);
  text(ctx, 'HD', 460, 382, 22);
  text(ctx, scene.subtitle, 110, 425, 19, '#fff', 'left', scene.fontStack, 600, 409);
  if (copy?.description.trim()) {
    descriptionLines(ctx, copy.description, 409, 3).forEach((line, index) => {
      text(ctx, line, 110, 452 + index * 18, 15, '#ddd', 'left', sans, 400, 409);
    });
  } else {
    text(ctx, 'All the little things, the people and the places', 110, 452, 16, '#ddd', 'left', sans, 400);
    text(ctx, 'that made this year ours.', 110, 472, 16, '#ddd', 'left', sans, 400);
  }
  box(ctx, 110, 510, 110, 42, 4, f >= PLAYER - 2 ? '#a7000c' : '#e0081d');
  text(ctx, '▶ Play', 165, 531, 21, '#fff', 'center');
  box(ctx, 246, 510, 156, 42, 4, '#292929');
  text(ctx, '↓ Download', 324, 531, 19, '#fff', 'center');
  text(ctx, 'Overview              Episode              More like this              Details', 640, 674, 17, '#fff', 'center');
  const m = smooth(f, 291, PLAYER - 4);
  if (f > 291) cursor(ctx, 640 - 478 * m, 610 - 78 * m, unit(f, PLAYER - 4, PLAYER + 2));
}

function player(ctx: Ctx2D, f: number, total: number, title: string) {
  const x = 86, y = 644;
  const played = (W - 2 * x) * unit(f, PLAYER, total - 1);
  const shade = ctx.createLinearGradient(0, 565, 0, 720);
  shade.addColorStop(0, '#0000');
  shade.addColorStop(1, '#0009');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 565, W, 155);
  box(ctx, 65, 78, 5, 39, 1, '#db0018');
  ctx.save();
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 1;
  text(ctx, title, 89, 98, 24, '#fff', 'left', sans, 700, 530);
  ctx.restore();
  box(ctx, x, y, W - x * 2, 4, 2, '#fff8');
  box(ctx, x, y, played, 4, 2, '#e20922');
  box(ctx, x + played - 8, y - 6, 16, 16, 8, '#d90519');
  drawMovieControls(ctx, 95, 655, 1090, 58);
}

function television(ctx: Ctx2D, f: number, scene: Scene, get: AssetLookup) {
  // Rotate the side and face around their shared edge, then push through the glass.
  const [x = 640, yaw = 0, scale = 1] = motion.poses[Math.round(unit(f, PLAYER, FULL - 1) * (motion.poses.length - 1))]!;
  const angle = yaw * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const photo = scene.photos[0]!;
  ctx.save();
  ctx.translate(x, 364);
  ctx.scale(scale, scale);
  ctx.rotate(-0.055 * s);
  ctx.globalAlpha = smooth(f, PLAYER, PLAYER + 6);
  // Side panel, foreshortened as the television turns.
  ctx.save();
  ctx.transform(s * .63, 0.09 * s * c, 0, 1, 255 * c, 0);
  box(ctx, -98, -150, 196, 300, 16, '#454546');
  box(ctx, -88, -141, 176, 282, 13, '#191b1c');
  for (let j = 0; j < 14; j++) box(ctx, -53, -90 + 9 * j, 110, 4, 2, '#080909');
  ctx.restore();
  ctx.transform(Math.abs(c), -0.07 * s, 0, 1, -61 * s * Math.sign(c), 0);
  const metal = ctx.createLinearGradient(-264, -163, 248, 176);
  for (const [offset, color] of [[0, '#545554'], [0.19, '#e9e4d6'], [0.49, '#7b796e'], [0.8, '#a59e8f'], [1, '#262727']] as const)
    metal.addColorStop(offset, color);
  ctx.fillStyle = metal;
  ctx.beginPath();
  ctx.roundRect(-265, -155, 530, 310, 23);
  ctx.fill();
  if (c > 0) {
    box(ctx, -253, -142, 422, 284, 21, '#141515');
    box(ctx, -244, -135, 404, 270, 24, '#333533');
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-234, -126, 384, 252, 29);
    ctx.clip();
    coverPhoto(ctx, get(photo.id, 'L', sampleAt(photo, f, PLAYER)), photo, -234, -126, 384, 252, 1.04);
    const glass = ctx.createLinearGradient(0, -125, 0, 126);
    glass.addColorStop(0, '#fffffa4d');
    glass.addColorStop(0.48, '#fff0');
    glass.addColorStop(1, '#0a100f55');
    ctx.fillStyle = glass;
    ctx.fillRect(-234, -126, 384, 252);
    ctx.restore();
    for (const [dx, dy, radius] of [[188,-99,21],[235,-82,19],[207,-10,47],[187,83,20],[235,68,19]] as const) {
      const rim = ctx.createRadialGradient(dx-6,dy-6,2,dx,dy,radius);
      rim.addColorStop(0, dx === 235 && dy < 0 ? '#ba1619' : '#555854');
      rim.addColorStop(.63, '#101315');
      rim.addColorStop(.85, '#282929');
      rim.addColorStop(.95, '#030505');
      rim.addColorStop(1, '#c5c0af');
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(dx,dy,radius,0,Math.PI*2);
      ctx.fill();
      if (radius > 30) {
        for (let n=0; n<12; n++) {
          const a = n * Math.PI / 6;
          box(ctx, dx + 32*Math.cos(a)-2,dy + 32*Math.sin(a)-2,4,4,2,'#aca89b');
        }
      }
    }
  } else {
    box(ctx, -249, -140, 498, 280, 16, '#2b2b27');
    for (let j = 0; j < 20; j++) box(ctx, -173 + j * 18, -106, 9, 133, 3, '#101111');
    box(ctx, -81, 61, 162, 44, 4, '#111');
  }
  ctx.restore();
}

function montageAt(f: number, scene: Scene) {
  const count = scene.photos.length;
  const next = motion.cuts.findIndex(cut => cut > f);
  const shot = (next < 0 ? motion.cuts.length : next) - 1;
  const index = shot % count;
  const start = motion.cuts[shot]!;
  const end = motion.cuts[shot + 1] ?? TOTAL;
  const t = unit(f, start, end);
  const photo = cinemaPhoto(scene, index);
  const sample = sampleAtVideoFrame(photo, f - start, FPS, (end - start) / FPS);
  return { photo, sample, t };
}

function requests(f: number, scene: Scene): AssetReq[] {
  if (f < PROFILES) return [];
  if (f < LOADING) return scene.photos.slice(0, 4).map(p => {
    const sample = sampleAt(p, f, PROFILES);
    return { id: p.id, tier: 'S', ...(sample === undefined ? {} : { sample }) };
  });
  if (f < DETAIL) {
    const photo = cinemaPhoto(scene, cinemaProfileIndex(scene.title));
    const sample = sampleAt(photo, f, PROFILES);
    return [{ id: photo.id, tier: 'S', ...(sample === undefined ? {} : { sample }) }];
  }
  if (f < FULL) {
    const photo = cinemaPhoto(scene, f < PLAYER ? cinemaProfileIndex(scene.title) : 0);
    const sample = sampleAt(photo, f, f < PLAYER ? DETAIL : PLAYER);
    return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
  }
  const { photo, sample } = montageAt(f, scene);
  return [{ id: photo.id, tier: 'L', sample }];
}

export const cinema: Template = {
  id: 'cinema',
  soundtrack: 'cinema',
  stage: { width: W, height: H },
  partialFrames: n => motion.cuts[n],
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt: requests,
  draw(ctx, f, scene, get) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (f < PROFILES) {
      const decodedFrame = f - 1;
      if (decodedFrame >= 0 && decodedFrame < 70) {
        if (decodedFrame >= 2) drawCinemaBrand(ctx, W / 2, H / 2, 244, decodedFrame);
      } else if (decodedFrame >= 70 && decodedFrame < 120) {
        drawCinemaLights(ctx, decodedFrame);
      }
      return;
    }
    if (f < DETAIL) return profiles(ctx, f, scene, get);
    if (f < PLAYER) return detail(ctx, f, scene, get);
    if (f < FULL) television(ctx, f, scene, get);
    else {
      const { photo, sample, t } = montageAt(f, scene);
      coverPhoto(ctx, get(photo.id, 'L', sample), photo, 0, 0, W, H, 1 + 0.065 * t);
    }
    if (f < motion.cuts[1]!) {
      ctx.save();
      ctx.shadowColor = '#080403cc';
      ctx.shadowBlur = 9;
      ctx.shadowOffsetY = 2;
      const yellow = '#ffe56b';
      text(ctx, 'THANK', 210, 331, 59, yellow, 'center', headline, 400);
      text(ctx, 'YOU', 210, 394, 59, yellow, 'center', headline, 400);
      text(ctx, scene.title, 1068, 365, 58, yellow, 'center', headline, 400, 300);
      ctx.restore();
    }
    const legacyTitle = /^\d{4}$/u.test(scene.title.trim()) ? `${scene.title.trim()} Recap` : scene.title.trim();
    const playerTitle = scene.cinemaCopy?.title.trim() || legacyTitle;
    const episode = scene.cinemaCopy?.episode.trim();
    // Extra photos replay the last shot, so the bar follows the finished cut.
    const played = scene.outputFrame ?? f;
    const total = scene.remainingFrames === undefined ? TOTAL : played + scene.remainingFrames;
    player(ctx, played, total, episode ? `${playerTitle}  ·  ${episode}` : playerTitle);
  },
};
