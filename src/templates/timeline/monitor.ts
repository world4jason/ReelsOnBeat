import type { AssetLookup, Ctx2D, ScenePhoto } from '../contract';
import { drawInk, inkPath } from './ink';
import { shortRollLimit, uniqueCuts } from './unique';

// Rebuild the visible monitor using local media, never the reference pixels.
// The 30 fps exposure sheet stores shot IDs, not filenames.

const flashes = [274, 387, 604, 622, 810];
const perforations = [
  [205, 213],
  [241, 248],
  [287, 294],
  [337, 344],
  [486, 496],
  [553, 560],
  [628, 635],
  [724, 731],
  [780, 787],
];
const borders = [
  [277, 280],
  [294, 301],
  [390, 394],
  [607, 610],
  [734, 741],
  [813, 816],
];
const folds = [
  [266, 280],
  [379, 394],
  [596, 610],
  [614, 628],
  [802, 816],
];
// First value is the exclusive end. Each following frame is a hard cut
// inside the triptych, even when all three panels use the same source.
const bursts = [
  [156, 152],
  [429, 418, 422, 425],
  [472, 457, 461, 465, 468],
  [681, 667, 670, 674, 677],
  [780, 770, 773, 777],
  [787, 780, 784],
  [795, 787, 791],
  [851, 841, 844],
  [890, 887],
];
const strokes = [[223, 230], [649, 660], [787, 795], [841, 851], [851, 858]];
// A wide shot and two detail shots travel across the three panels.
const crops = [
  { zoom: 1, x: 0.5, y: 0.5 },
  { zoom: 1.34, x: 0.18, y: 0.32 },
  { zoom: 1.56, x: 0.83, y: 0.65 },
];

function during(f: number, spans: number[][]) {
  return spans.some(([a, b]) => f >= a && f < b);
}
type Rect = [number, number, number, number];
function box(c: Ctx2D, r: Rect, color: string) {
  c.fillStyle = color;
  c.fillRect(...r);
}
function line(c: Ctx2D, ax: number, ay: number, bx: number, by: number, color: string, w = 1) {
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.lineWidth = w;
  c.strokeStyle = color;
  c.stroke();
}
function fold(c: Ctx2D, x: number, y: number, dx: number, dy: number) {
  for (let j = 0; j < 2; j++) {
    c.beginPath();
    for (let k = 0; k <= 140; k++) {
      const jitter = 0.8 * Math.sin(k * 4.1) + 0.45 * Math.sin(k * 0.43) + j * 2;
      c.lineTo(x + (dx * k) / 140 + (dy ? jitter : 0), y + (dy * k) / 140 + (dx ? jitter : 0));
    }
    c.strokeStyle = j ? '#ffffffad' : '#100b0c7d';
    c.lineWidth = j ? 1.5 : 4;
    c.stroke();
  }
}

function frame(c: Ctx2D, film: boolean) {
  const top = film ? 43 : 21,
    side = film ? 0 : 31;
  box(c, [0, 0, 700, 394], '#130f0f');
  c.fillStyle = '#d2af7e';
  c.font = 'bold 9px monospace';
  c.textAlign = 'left';
  for (let n = 0; n < 4; n++) {
    const x = n * 232 + 34;
    c.fillText('WRAPPED  400     ' + (17 + n), x, 11);
    c.fillText('▸  ' + (17 + n) + 'A', x, 391);
  }
  // Keep the film stock stable between cuts. The edge fog belongs to
  // the matte, so it cannot change the colours of the uploaded pictures.
  const fog = c.createLinearGradient(0, 0, 700, 0);
  fog.addColorStop(0, '#e2623038');
  fog.addColorStop(0.18, '#c36c2510');
  fog.addColorStop(0.66, '#0000');
  fog.addColorStop(1, '#f4863d2b');
  c.fillStyle = fog;
  c.fillRect(0, 0, 700, 394);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 18; j++) {
      const x = 152 + i * 232 + j * 3;
      box(c, [x, 383, (i + j * j) % 5 < 2 ? 2 : 1, 7], '#dcab7677');
    }
  }
  if (film) {
    for (let i = 0; i < 20; i++) {
      box(c, [6 + 35 * i, 15, 20, 16], '#030303');
      box(c, [6 + 35 * i, 362, 20, 16], '#030303');
    }
  }
  c.translate(side, top);
  c.scale((700 - 2 * side) / 700, (394 - 2 * top) / 394);
}

export function referenceFrames(photos: ScenePhoto[], length: number) {
  const sheet: Record<number, number[]> = uniqueCuts(photos.length);
  const short = photos.length <= shortRollLimit;
  let ids: number[] = [];
  const start = new Map<number, number>();
  const outlines = new Map<string, ReturnType<typeof inkPath>>();
  return Array.from({ length }, (_, f) => {
    if (f < 124 || f >= 905) return undefined;
    if (sheet[f]) {
      sheet[f].forEach((id) => {
        if (!ids.includes(id)) start.set(id, f);
      });
      ids = sheet[f];
    }
    const burst = bursts.find(([end, begin]) => f >= begin && f < end);
    const beat = burst ? burst.findLastIndex((hit) => hit <= f) - 1 : 0;
    const mirrored = burst && ids.every((id) => id === ids[0]);
    const panels = mirrored ? [ids[0], ids[0], ids[0]] : ids;
    const stroke = strokes.find(([begin, end]) => f >= begin && f < end);
    const slots = panels.map((_, i) => {
      const position = (i + beat) % panels.length;
      const id = panels[position];
      const p = photos[id - 1];
      const age = f - start.get(id)!;
      // When the same side panel repeats, outline just the central subject.
      const outlined = stroke && (f < 649 || f >= 660 || i === Math.floor(panels.length / 2));
      const key = p.id + ':' + panels.length;
      if (outlined && !outlines.has(key)) outlines.set(key, inkPath(p, 700 / panels.length / 394));
      const path = outlined ? outlines.get(key) : undefined;
      // A short clip uses three nearby instants. Clamp each to the source
      // instead of restarting it when the last frame has been reached.
      const sample = p.samples ? Math.min(age + (mirrored ? position * 4 : 0), p.samples - 1) : undefined;
      const crop = mirrored && !p.samples ? crops[position] : undefined;
      return { p, age, sample, crop, path };
    });
    const requests = slots
      .filter(({ p, sample }, i) => slots.findIndex((s) => s.p.id === p.id && s.sample === sample) === i)
      .map(({ p, sample }) => ({ id: p.id, tier: 'L' as const, sample }));
    return {
      requests,
      paint(c: Ctx2D, assets: AssetLookup) {
        const flash = flashes.find((t) => f >= t && f < t + 3);
        if (f === flash || (f >= 323 && f < 326)) {
          box(c, [0, 0, 700, 394], f === flash ? '#fff' : '#000');
          return;
        }
        const film = during(f, perforations),
          border = during(f, borders);
        if (film || border) frame(c, film);
        const tile = (i: number, x: number, y: number, w: number, h: number) => {
          const { p, age, sample, crop, path } = slots[i];
          const zoom = (p.samples ? 1 : (crop?.zoom ?? 1) * (short ? 1 + 0.13 * (1 - Math.exp(-age / 44)) : 1 + 0.0025 * age)) * (p.framing?.zoom ?? 1);
          const height = Math.max(h, w / p.aspect) * zoom,
            width = height * p.aspect;
          c.save();
          c.beginPath();
          c.rect(x, y, w, h);
          c.clip();
          if (p.framing) {
            const focusX = Math.max(w / (2 * width), Math.min(1 - w / (2 * width), p.framing.x));
            const focusY = Math.max(h / (2 * height), Math.min(1 - h / (2 * height), p.framing.y));
            const preferredX = x + w / 2 - focusX * width + (w - width) * ((crop?.x ?? 0.5) - 0.5);
            const preferredY = y + h / 2 - focusY * height + (h - height) * ((crop?.y ?? 0.5) - 0.5);
            c.translate(
              Math.max(x + w - width, Math.min(x, preferredX)),
              Math.max(y + h - height, Math.min(y, preferredY)),
            );
          } else {
            c.translate(x + (w - width) * (crop?.x ?? 0.5), y + (h - height) * (crop?.y ?? 0.5));
          }
          c.drawImage(assets(p.id, 'L', sample), 0, 0, width, height);
          if (stroke && path) drawInk(c, path, (f - stroke[0] + 1) / 5, width, height);
          c.restore();
        };
        if (short && !burst) {
          const age = slots[0].age;
          const ease = (n: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, n)), 3);
          if (slots.length > 1) {
            // Stagger the panel entrances. Reveal each new photo behind its
            // own moving edge without resizing it as the mask opens.
            const cols = slots.length;
            let x = 0;
            for (let i = 0; i < cols; i++) {
              const right =
                i === cols - 1 ? 700 : 700 - Math.round((700 - (700 * (i + 1)) / cols) * ease((age - i * 4) / 8));
              if (right > x) {
                c.save();
                c.beginPath();
                c.rect(x, 0, right - x, 394);
                c.clip();
                const left = Math.round((700 * i) / cols);
                tile(i, left, 0, Math.max(right, Math.round((700 * (i + 1)) / cols)) - left, 394);
                c.restore();
              }
              x = right;
            }
          } else if ([152, 379, 525, 660, 770, 841].includes(f - age) && age < 13) {
            // Three slices of one continuous print settle into alignment.
            for (let j = 0; j < 3; j++) {
              const x = Math.round((j * 700) / 3),
                right = Math.round(((j + 1) * 700) / 3);
              const dy = (j === 1 ? -1 : 1) * 44 * (1 - ease((age - j * 2) / 9));
              c.save();
              c.beginPath();
              c.rect(x, 0, right - x, 394);
              c.clip();
              tile(0, 0, -Math.abs(dy) + dy, 700, 394 + 2 * Math.abs(dy));
              c.restore();
            }
          } else tile(0, 0, 0, 700, 394);
        } else if (slots.length === 4 || slots.length === 7) {
          const cols = slots.length === 4 ? 2 : 3,
            selected = f < 351 ? +(f >= 347) : +(f >= 575);
          box(c, [0, 0, 700, 394], '#0d0c10');
          slots.forEach((_, i) => {
            const w = 318 / cols,
              h = 394 / cols,
              x = 32 + (i % cols) * w,
              y = Math.floor(i / cols) * h;
            tile(i, x, y, w - 2, h - 2);
            if (i === selected) {
              c.strokeStyle = '#e22b48';
              c.lineWidth = 3;
              c.strokeRect(x + 1, y + 1, w - 4, h - 4);
            }
          });
          tile(selected, 350, 0, 318, 394);
        } else if (slots.length === 5) {
          tile(0, 0, 0, 233, 394);
          tile(1, 233, 0, 234, 394);
          for (let j = 0; j < 3; j++) tile(j + 2, 467, 131 * j, 233, 132);
        } else if (slots.length === 6) {
          for (let j = 0; j < 6; j++) tile(j, Math.round(((j % 3) * 700) / 3), j < 3 ? 0 : 137, 234, j < 3 ? 137 : 257);
        } else {
          slots.forEach((_, i) => {
            const x = Math.round((700 * i) / slots.length);
            tile(i, x, 0, Math.round((700 * (i + 1)) / slots.length) - x, 394);
          });
        }
        if (f >= 213 && f < 220) {
          ['#f6911744', '#ff352c44', '#d60a9744'].forEach((color, i) => box(c, [233 * i, 0, 234, 394], color));
        }
        if (during(f, folds)) {
          if (slots.length === 2) fold(c, 350, 0, 0, 394);
          else {
            fold(c, 233, 0, 0, 394);
            fold(c, 466, 0, 0, 394);
          }
          fold(c, 0, f >= 596 && f < 628 ? 264 : 137, 700, 0);
        }
        if (f >= 298 && f < 301) {
          line(c, 0, 0, 700, 394, '#f33c20', 2);
          line(c, 700, 0, 0, 394, '#f33c20', 2);
        }
        if (flash !== undefined) {
          c.globalCompositeOperation = 'difference';
          box(c, [0, 0, 700, 394], '#fff');
          c.globalCompositeOperation = 'color';
          box(c, [0, 0, 700, 394], '#f5763d');
        } else if ((f >= 277 && f < 280) || (f >= 625 && f < 628)) {
          c.globalCompositeOperation = 'saturation';
          box(c, [0, 0, 700, 394], '#999');
        }
      },
    };
  });
}
