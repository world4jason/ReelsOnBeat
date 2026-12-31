import { FPS, TIMELINE_FRAMES as LENGTH } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template, STAGE } from '../contract';
import { coverPhoto } from '../shared/draw';
import { BRAND, YEAR } from '../../config/brand';
import { referenceFrames } from './monitor';
import tracks from './tracks.json' with { type: 'json' };

const BRAND_CARD = 1008;
const W = 720,
  H = 1280;
const tau = Math.PI * 2;
const noise = (n: number) => {
  let x = Math.imul(n + 13, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
};

type Options = {
  countdown: boolean;
  celebration: boolean;
  start: string;
  end: string;
  palette: number;
  density: number;
  wave: number[];
};
const two = (n: number) => String(n).padStart(2, '0');
const timecode = (f: number) => '00:00:' + two(Math.floor(f / FPS)) + ':' + two(Math.floor(f % FPS));

function rect(ctx: Ctx2D, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
function label(
  ctx: Ctx2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = 'left',
  mono = false,
) {
  ctx.fillStyle = color;
  ctx.font = '500 ' + size + 'px ' + (mono ? 'Menlo, monospace' : 'system-ui, sans-serif');
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

const digits = [
  [
    '.#####.',
    '#######',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '#######',
    '.#####.',
  ],
  [
    '...##..',
    '..###..',
    '.####..',
    '#####..',
    '##.##..',
    '...##..',
    '...##..',
    '...##..',
    '...##..',
    '...##..',
    '...##..',
    '...##..',
    '...##..',
    '#######',
    '#######',
  ],
  [
    '.#####.',
    '#######',
    '##...##',
    '.....##',
    '.....##',
    '....###',
    '...###.',
    '..###..',
    '.###...',
    '###....',
    '##.....',
    '##.....',
    '##.....',
    '#######',
    '#######',
  ],
  [
    '.#####.',
    '#######',
    '##...##',
    '.....##',
    '.....##',
    '.....##',
    '..####.',
    '..####.',
    '.....##',
    '.....##',
    '.....##',
    '.....##',
    '##...##',
    '#######',
    '.#####.',
  ],
  [
    '....##.',
    '...###.',
    '...###.',
    '..####.',
    '..####.',
    '.##.##.',
    '.##.##.',
    '##..##.',
    '#######',
    '#######',
    '....##.',
    '....##.',
    '....##.',
    '....##.',
    '....##.',
  ],
  [
    '#######',
    '#######',
    '##.....',
    '##.....',
    '##.....',
    '##.....',
    '######.',
    '#######',
    '.....##',
    '.....##',
    '.....##',
    '.....##',
    '##...##',
    '#######',
    '.#####.',
  ],
  [
    '.#####.',
    '#######',
    '##...##',
    '##.....',
    '##.....',
    '##.....',
    '######.',
    '#######',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '#######',
    '.#####.',
  ],
  [
    '#######',
    '#######',
    '.....##',
    '.....##',
    '....##.',
    '....##.',
    '...##..',
    '...##..',
    '..##...',
    '..##...',
    '.##....',
    '.##....',
    '.##....',
    '##.....',
    '##.....',
  ],
  [
    '.#####.',
    '#######',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '.#####.',
    '.#####.',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '#######',
    '.#####.',
  ],
  [
    '.#####.',
    '#######',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '#######',
    '.######',
    '.....##',
    '.....##',
    '.....##',
    '##...##',
    '#######',
    '.#####.',
  ],
];
const trackY = (r: number) => Math.round(r < 10 ? 611.2 + r * 27.27 : 887 + (r - 10) * 27.35);
const white = '#dddbe0',
  grey = '#a8a5ab',
  blue = '#649cde';
function box(c: Ctx2D, color: string, x: number, y: number, w: number, h: number, r = 3) {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

// The stationary editor chrome, rulers, track switches and real score envelope
// are painted once. All coordinates here are in output pixels.
function desk(opts: Options) {
  const layer = document.createElement('canvas');
  layer.width = W;
  layer.height = H;
  const c = layer.getContext('2d')!;
  const text = (s: string, x: number, y: number, size = 8, color = grey) => label(c, s, x, y, size, color);
  const line = (y: number, x = 0, w = W, color = '#343137') => rect(c, color, x, y, w, 1);
  rect(c, '#1d1b20', 0, 0, W, H);
  for (let i = 0; i < 3; i++) box(c, '#403d42', 8 + i * 14, 9, 8, 8, 4);
  text('⌂', 74, 12, 15);
  text('Import', 107, 13, 9);
  text('Edit', 150, 13, 9, white);
  text('Export', 180, 13, 9);
  line(19, 150, 15, white);
  text('VERTICAL', 473, 13, 8, white);
  ['◫', '⇧', '☰', '⌕', '◀', '⤢'].forEach((s, i) => text(s, 515 + i * 29, 13, 12));
  box(c, '#55a9e0', 689, 6, 14, 14, 7);
  text('Source: (no clips)', 9, 34);
  text('Program: ' + opts.start + '_RECAP    ≡', 95, 34, 8, white);
  line(41, 95, 89);
  rect(c, '#09080b', 9, 51, 704, 397);
  box(c, '#429474', 87, 461, 5, 5);
  for (const x of [104, 576]) {
    box(c, '#100e11', x, 456, 49, 15);
    text(x === 104 ? 'Fit' : 'Full', x + 6, 464);
    text('⌄', x + 37, 462, 10);
  }
  text('⚒', 628, 464, 10);
  text(timecode(951), 646, 464, 9, white);
  for (let i = 0; i < 49; i++) rect(c, '#676469', 25 + 14.2 * i, 484 - (i % 10 ? 0 : 4), 0.8, i % 10 ? 4 : 8);
  box(c, '#403d43', 10, 497, 702, 9, 5);
  for (const x of [11, 704]) {
    box(c, grey, x, 498, 7, 7, 4);
    box(c, '#19171c', x + 1, 499, 5, 5, 3);
  }
  ['◩', '▾', '{', '}', '⇤', '◂Ⅰ', '▶', 'Ⅰ▸', '⇥', '◲', '◱', '◉', '◧', '▥', '◀'].forEach((s, i) =>
    text(s, 217 + i * 21, 518, 10),
  );
  text('✥', 356, 534, 9);
  text('＋', 694, 526, 12);
  line(552, 0, W, '#080809');
  text('×', 8, 561);
  rect(c, '#393610', 18, 557, 7, 7);
  text(opts.start + '_RECAP    ≡', 32, 561, 8, white);
  for (let i = 0; i < 6; i++) {
    if (i > 0 && i < 4) box(c, '#4d4a50', 10 + i * 21, 588, 16, 16);
    text(['☷', '∩', '◩', '↹', '▾', '⚒'][i], 13 + i * 21, 596, 10, white);
  }
  line(608, 139, 489, '#d3cd94');
  for (let i = 0; i < 80; i++) {
    const x = 138 + 7.3 * i;
    rect(c, '#77727b', x, 604, 1, i % 12 ? 2 : 4);
    if (i % 12 === 0) text(i === 0 ? ':00:00' : '00:00:' + two((i / 12) * 5) + ':00', i === 0 ? x : x - 18, 596, 7.5);
  }
  for (let r = 0; r < 19; r++) {
    const y = trackY(r),
      audio = r >= 10;
    const name = audio ? 'A' + (r - 9) : 'V' + (10 - r);
    line(y - 1, 0, 699, '#2d292f');
    for (const x of [9, 41]) {
      const active = x === 9 ? r < 10 || r > 12 : r >= 9;
      if (active) box(c, '#204eaa', x, y, 16, 27);
      if (x === 41 || active) label(c, name, x + 8, y + 14, 7.5, active ? '#e0eaff' : grey, 'center');
    }
    box(c, grey, 31, y + 13, 5, 5, 1);
    text('⌒', 30, y + 11, 6);
    text('⚿', 61, y + 14, 9);
    if (audio) text('M      S     ♩', 78, y + 14, 7);
    else {
      c.beginPath();
      c.ellipse(81, y + 14, 3.5, 2, 0, 0, tau);
      c.strokeStyle = grey;
      c.stroke();
      rect(c, grey, 80, y + 13, 2, 2);
    }
  }
  line(884);
  line(885);
  rect(c, '#28252a', 700, 612, 9, 548);
  for (const [y, h] of [
    [624, 257],
    [891, 225],
  ]) {
    box(c, '#524f55', 701, y, 7, h);
    for (const pos of [y, y + h - 7]) {
      box(c, grey, 701, pos, 7, 7, 4);
      box(c, '#141218', 702, pos + 1, 5, 5, 3);
    }
  }
  box(c, '#393f0b', 138, 1106, 427, 27, 2);
  line(1120, 138, 427, '#9f9b6a');
  text('L', 140, 1126, 6, white);
  text('◀   ƒx', 537, 1112, 7, white);
  opts.wave.forEach((peak, i) => {
    const h = 1 + peak ** 2 * 11;
    rect(c, '#9ab633', 144 + (420 * i) / opts.wave.length, 1132 - h, 420 / opts.wave.length + 0.2, h);
  });
  line(1141, 137, 561, '#88838c');
  text('▣    Mix             0.0               ◀', 31, 1147, 8);
  box(c, '#3d3a40', 8, 1163, 700, 8, 4);
  for (const x of [9, 147]) {
    box(c, grey, x, 1163, 8, 8, 4);
    box(c, '#111014', x + 1, 1164, 6, 6, 3);
  }
  line(1179, 0, W, '#060509');
  line(1180, 0, W, '#060509');
  text('Project: Untitled    ≡', 9, 1192, 8, white);
  line(1198, 9, 65, grey);
  text(
    'Effects               Graphics Templates               Libraries               Media Browser               Events',
    89,
    1192,
    8,
  );
  text('▣   Untitled.prproj', 14, 1210);
  box(c, '#100f12', 12, 1222, 133, 16);
  text('⚲', 17, 1230, 10);
  text('◩', 154, 1230, 10);
  text('1 of 55 items selected', 636, 1230);
  text('Name  ↑', 34, 1253);
  line(1259, 12, 694, '#121015');
  box(c, '#6a6530', 17, 1264, 9, 9, 2);
  text('▤    ' + opts.start + '_RECAP.mp4', 77, 1269);
  [
    'Frame Rate',
    'Media Start',
    'Media End',
    'Media Duration',
    'Video In Point',
    'Video Out Point',
    'Video Duration',
    'Subclip Start',
  ].forEach((s, i) => {
    text(s, 167 + 66 * i, 1253, 7.5);
    text(
      i === 0 ? '30.00 fps' : timecode([0, 0, 428, 429, 0, 428, 429, 0][i]),
      167 + 66 * i,
      1269,
      7.5,
      i === 4 || i === 5 ? blue : grey,
    );
  });
  return layer;
}

// Each track cue stores runs of [track, x, width, colour]. Only positions and
// colour indices are stored. The clip contents come from the current project.
const palettes = [
  ['#1b405b', '#605b25', '#3a109d', '#86225e', '#7b1230', '#184241', '#631c74', '#76391a'],
  ['#753d2c', '#956933', '#a93432', '#943950', '#883118', '#9b5528', '#803562', '#af683a'],
  ['#185983', '#22745b', '#5235a4', '#205791', '#623385', '#177070', '#33489b', '#21646a'],
];
function yearRuns(year: string, source: number[]) {
  const out: number[] = [];
  for (let n = 0; n < 4; n++) {
    const start = 156 + n * 137;
    const color = source.findIndex((x, i) => i % 4 === 1 && x >= start && x < start + 113);
    digits[Number(year[n])].forEach((row, y) => {
      for (const match of row.matchAll(/#+/g))
        out.push(y + 2, start + match.index * 15, match[0].length * 15, color < 0 ? n : source[color + 2]);
    });
  }
  return out;
}
function tracksAt(opts: Options) {
  const cues: number[][] = [];
  let run: number[] = [];
  const sheet: Record<number, number[]> = tracks;
  for (let f = 0; f < BRAND_CARD; f++) {
    if (sheet[f]) {
      run = sheet[f];
      if (f >= 104 && f < 124 && opts.start !== '2026') run = yearRuns(opts.start, run);
      if (f >= 883 && opts.end !== '2027') run = yearRuns(opts.end, run);
    }
    cues.push(run);
  }
  // The first four three-frame cues assemble the 3. The poster is independent.
  if (!opts.countdown) cues.fill(cues[104], 0, 104);
  return cues;
}
function drawTracks(c: Ctx2D, runs: number[], tiles: HTMLCanvasElement[], opts: Options, f: number) {
  const palette = palettes[opts.palette];
  const assembling = opts.countdown && (f < 15 || (f >= 37 && f < 49) || (f >= 67 && f < 79) || (f >= 95 && f < 104));
  const selection = assembling ? 0.72 : f >= 124 && f < 883 ? 0.16 : 0;
  const density = f >= 124 && f < 855 ? opts.density : 1;
  c.save();
  c.beginPath();
  c.rect(137, 611, 562, 494);
  c.clip();
  for (let i = 0; i < runs.length; i += 4) {
    const row = runs[i],
      left = runs[i + 1],
      span = runs[i + 2],
      color = runs[i + 3];
    const y = trackY(row),
      audio = row >= 10,
      h = 26;
    const count = span > 30 ? Math.round(span / 12) : 1;
    for (let j = 0; j < count; j++) {
      const seed = left * 3 + row * 919 + j;
      if (noise(seed) > density) continue;
      const x = left + Math.round((j * span) / count);
      const w = left + Math.round(((j + 1) * span) / count) - x - 1;
      const tint = palette[color];
      const thumb = noise(seed + 3) < 0.31 || w > 17;
      const active = noise(seed + 8) < selection;
      rect(c, tint, x, y, w, h);
      // Keep the exposure of each chip stable while the playhead crosses it.
      const exposure = noise(seed + 17);
      if (exposure < 0.22) rect(c, '#0003', x, y, w, h);
      if (exposure > 0.86) rect(c, '#ffffff1c', x, y, w, h);
      rect(c, '#ffffff30', x, y, w, 1);
      rect(c, '#ffffff22', x, y, 1, h);
      rect(c, '#ffffff5e', x, y + 13, w, 1);
      if (w > 15) label(c, 'ƒx', x + w / 2, y + 7, 7, '#fffb', 'center');
      if (audio) {
        c.fillStyle = ['#87c6fc', '#ffe59d', '#c6a0ff', '#ff99d3', '#ff839b', '#70ecd6', '#edaaff', '#ffc78c'][color];
        c.beginPath();
        c.moveTo(x, y + 25);
        for (let k = 0; k < w; k++) c.lineTo(x + k, y + 15 + noise(seed + k) * 6);
        c.lineTo(x + w, y + 25);
        c.fill();
        if (w > 6) label(c, 'L', x + 1, y + 18, 6, '#15131ba1');
      } else if (thumb) {
        // Vary the crop across nearby clips without decoding off-screen photos.
        const tile = tiles[seed % tiles.length];
        const width = Math.min(48, Math.max(12, 2 * w));
        c.drawImage(tile, Math.floor(noise(seed + 4) * (48 - width)), 0, width, 24, x, y + 14, w, 12);
      }
      if (active) {
        c.strokeStyle = '#fff';
        c.lineWidth = assembling ? 1.5 : 1;
        c.beginPath();
        c.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 2);
        c.stroke();
      }
      if (density > 1 && noise(seed + 5) < density - 1) {
        rect(c, tint, x + (x > 410 ? 33 : -33), y + (row > 8 ? 27 : -27), w * 0.8, 25);
      }
    }
  }
  c.restore();
}
// Paper tumbles in from both corners of the monitor. Evaluate its path from
// the frame number so a scrub, replay and export see the same pieces.
const paperColors = [
  ['#ffdd73', '#ff7075', '#ff9fbf', '#94e6fd', '#fff3dc'],
  ['#ffcc69', '#ff7949', '#ffada1', '#ffe9ae', '#ffebe1'],
  ['#97f6dc', '#9aaeff', '#d8abff', '#77dafa', '#edfbff'],
];
function celebrate(c: Ctx2D, f: number, palette: number) {
  const colors = paperColors[palette];
  c.save();
  c.translate(11, 52);
  c.beginPath();
  c.rect(0, 0, 700, 394);
  c.clip();
  for (let i = 0; i < 118; i++) {
    const seed = 13 * i;
    const t = (f - 905) / FPS - noise(seed) * 0.38;
    if (t < 0) continue;
    const side = i % 2 === 0 ? 1 : -1,
      phase = noise(seed + 1) * tau;
    const drift = (1 - Math.exp(-1.65 * t)) * (65 + noise(seed + 2) * 425);
    const x = 350 - side * (351 - drift) + Math.sin(phase + 5 * t) * 15 * t;
    const y = 384 - (480 + noise(seed + 3) * 352) * t + 310 * t * t + 11 * Math.sin(phase + 7 * t);
    if (y > 412 || y < -20) continue;
    const size = 6 + noise(seed + 4) * 9;
    const face = Math.cos(phase + t * (7 + noise(seed + 5) * 6));
    c.save();
    c.translate(x, y);
    c.rotate(phase + side * t * (3 + noise(seed + 6) * 5));
    c.scale(1, Math.max(0.12, Math.abs(face)));
    c.globalAlpha = face > 0 ? 0.98 : 0.72;
    rect(c, colors[i % colors.length], -size / 2, -size * 0.22, size, size * 0.44);
    c.restore();
  }
  c.restore();
}

function saveProject(c: Ctx2D, frame: number, end: string) {
  const progress = frame >= 983;
  c.save();
  c.shadowColor = '#000b';
  c.shadowBlur = 32;
  c.shadowOffsetY = 12;
  box(c, '#302e33', 73, progress ? 482 : 438, 574, progress ? 132 : 219, 17);
  c.restore();
  if (progress) {
    label(c, 'Save Project', 100, 517, 19, white);
    label(c, 'Saving ' + end + '.prproj', 100, 549, 18, grey);
    box(c, '#524e56', 100, 574, 520, 10, 5);
    box(c, '#0879ef', 100, 574, 520 * (frame < 986 ? 0.18 : frame < 990 ? 0.46 : frame < 993 ? 0.79 : 1), 10, 5);
    return;
  }
  label(c, 'Save Project', 360, 467, 19, white, 'center');
  label(c, 'Save As:', 201, 517, 19, white, 'right');
  label(c, 'Where:', 201, 565, 19, white, 'right');
  box(c, '#117ffc', 212, 495, 410, 42, 9);
  box(c, '#1e1c21', 215, 498, 404, 36, 6);
  box(c, '#49464b', 212, 548, 409, 35, 7);
  const count = [958, 961, 965, 968].filter((hit) => frame >= hit).length;
  const value = count ? end.slice(0, count) : 'Untitled';
  if (!count) rect(c, '#214e81', 222, 502, 89, 28);
  label(c, value, 224, 517, 23, 'white');
  if (count) rect(c, '#7cadf9', 225 + c.measureText(value).width, 503, 2, 26);
  label(c, BRAND, 225, 567, 19, white);
  label(c, '⌃', 596, 563, 17, white);
  label(c, '⌄', 596, 570, 17, white);
  box(c, '#58555a', 380, 604, 115, 34, 8);
  box(c, frame >= 976 ? '#06479f' : '#0875ec', 505, 604, 116, 34, 8);
  label(c, 'Cancel', 437, 622, 19, 'white', 'center');
  label(c, 'Save', 563, 622, 19, 'white', 'center');
}
function outro(c: Ctx2D, f: number) {
  rect(c, '#000', 0, 0, W, H);
  if (f < 1010 || f >= 1070) return;
  const step = Math.floor(Math.min(f - 1010, 1069 - f) / 2);
  c.save();
  c.translate(360, 640);
  c.shadowColor = '#ffefff';
  c.shadowBlur = step < 6 ? 13 : 5;
  c.font = 'italic bold 54px Georgia, serif';
  const wordWidth = Math.min(c.measureText(BRAND).width, W * 0.78);
  if (step < 4) {
    const width = [6, wordWidth * (f < 1040 ? 0.4 : 0.2), wordWidth * 1.08, wordWidth * 1.04][step];
    box(c, '#fff', -width / 2, -2, width, 4, 2);
  } else {
    c.scale(1, step === 4 ? 0.43 : 0.73);
    c.fillStyle = '#fffcff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(BRAND, 0, 0, wordWidth);
  }
  c.restore();
}

// Retain the precomputed cut sheet and static editor layer for the life of a scene.
function compose(scene: Scene) {
  const { photos, adjustment } = scene;
  const start = String(adjustment?.startYear ?? YEAR);
  const end = String(adjustment?.endYear ?? YEAR + 1);
  const opts: Options = {
    countdown: adjustment?.countdown !== false,
    celebration: adjustment?.celebration !== false,
    start,
    end,
    palette: adjustment?.option ?? 0,
    density: (adjustment?.amount ?? 100) / 100,
    wave: scene.localAudio?.wave ?? [],
  };
  const scenes = referenceFrames(photos.slice(1, -1), LENGTH);
  const cues = tracksAt(opts);
  const requests: AssetReq[][] = scenes.map((shot, f) => {
    if (shot) return shot.requests;
    if (f >= BRAND_CARD) return [];
    const p = f < 124 ? photos[0] : photos[photos.length - 1];
    return [{ id: p.id, tier: 'L', sample: p.samples ? Math.min(f < 124 ? f : f - 905, p.samples - 1) : undefined }];
  });
  let layer: HTMLCanvasElement | undefined;
  const byId = new Map(photos.map((p) => [p.id, p]));
  const thumbnails = new Map<string, HTMLCanvasElement>();
  return {
    requests,
    draw(c: Ctx2D, f: number, assets: AssetLookup) {
      c.save();
      c.scale(STAGE.width / W, STAGE.height / H);
      if (f >= BRAND_CARD) {
        outro(c, f);
        c.restore();
        return;
      }
      // Derive the tiny thumbnails from the active shot. Don't decode
      // hundreds of 480px bitmaps just to draw the clip strip.
      const tiles = requests[f].map(({ id, sample }, index) => {
        const p = byId.get(id)!;
        const key = p.samples ? id + ':' + index : id;
        const cached = thumbnails.get(key);
        if (cached && !p.samples) return cached;
        const tile = cached ?? document.createElement('canvas');
        if (!cached) {
          tile.width = 48;
          tile.height = 24;
          thumbnails.set(key, tile);
        }
        coverPhoto(tile.getContext('2d')!, assets(id, 'L', sample), p, 0, 0, 48, 24);
        return tile;
      });
      layer ??= desk(opts);
      c.drawImage(layer, 0, 0);
      c.save();
      c.translate(11, 52);
      c.beginPath();
      c.rect(0, 0, 700, 394);
      c.clip();
      const shot = scenes[f];
      if (shot) shot.paint(c, assets);
      else {
        const p = f < 124 ? photos[0] : photos[photos.length - 1];
        const age = f < 124 ? f : f - 905;
        coverPhoto(c, assets(p.id, 'L'), p, 0, 0, 700, 394, p.samples ? 1 : 1 + Math.min(age, 90) * 0.0007);
      }
      c.restore();
      if (opts.celebration && f >= 905) celebrate(c, f, opts.palette);
      label(c, f >= 997 ? opts.end : (f >= 983 ? opts.end : 'Untitled') + ' - Edited', 340, 13, 9, white, 'center');
      const clock = timecode(Math.min(947, f));
      label(c, clock, 15, 464, 9, blue);
      label(c, clock, 12, 579, 9, blue);
      drawTracks(c, cues[f], tiles, opts, f);
      const progress = Math.min(f / 947, 1);
      for (const [x, y, h] of [
        [13 + 689 * progress, 479, 10],
        [138 + 426 * progress, 601, 560],
      ]) {
        rect(c, '#528ac7', Math.round(x), y, 1, h);
        c.fillStyle = '#528ac7';
        c.beginPath();
        c.moveTo(x - 2, y);
        c.lineTo(x + 3, y);
        c.lineTo(x + 3, y + 5);
        c.lineTo(x - 2, y + 9);
        c.fill();
      }
      if (f >= 951 && f < 997) saveProject(c, f, opts.end);
      c.restore();
    },
  };
}

const cache = new WeakMap<Scene, ReturnType<typeof compose>>();
function sequence(scene: Scene) {
  let edit = cache.get(scene);
  if (!edit) {
    edit = compose(scene);
    cache.set(scene, edit);
  }
  return edit;
}

export const timeline: Template = {
  id: 'timeline',
  brandCardAt: BRAND_CARD,
  frames: () => LENGTH,
  durationFor: () => LENGTH / FPS,
  assetsAt: (f, scene) => sequence(scene).requests[f],
  draw: (ctx, f, scene, assets) => sequence(scene).draw(ctx, f, assets),
};
