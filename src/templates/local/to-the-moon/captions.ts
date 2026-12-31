import type { Ctx2D } from '../../contract';
import { beatFrame, repriseFrame } from './storyboard';

type Face = 'slab' | 'plain' | 'heavy' | 'uncial' | 'narrow' | 'thin' | 'round';
type Caption = Readonly<{ text: string; from: number; to: number; x: number; y: number; width: number; color: string; face: Face }>;

const FACES: Record<Face, (px: number) => string> = {
  slab: px => `900 ${px}px Superclarendon, Rockwell, "Arial Black"`,
  plain: px => `400 ${px}px Helvetica, Arial`,
  heavy: px => `900 ${px}px "Arial Black", Arial`,
  uncial: px => `400 ${px}px Luminari, "Instrument Serif"`,
  narrow: px => `italic 400 ${px}px Impact, Anton`,
  thin: px => `400 ${px}px "Gill Sans", "League Spartan"`,
  round: px => `700 ${px}px Futura, "League Spartan"`,
};
const RED = '#f5000f', GOLD = '#ffb400', ORANGE = '#ff9800', YELLOW = '#ffd800', SNOW = '#fdf3fb', INK = '#050505';

/** Words, frames, centres and widths read off the reference, in a 1080 × 1920 frame. */
const CAPTIONS: readonly Caption[] = ([
  ['Take', 0, 40, 605, 965, 265, RED, 'slab'], ['Me', 20, 40, 873, 1020, 165, RED, 'slab'],
  ['To', 40, 48, 290, 650, 172, SNOW, 'slab'], ['To', 48, 53, 540, 1362, 172, GOLD, 'plain'],
  ['To', 53, 63, 345, 487, 220, INK, 'uncial'], ['To', 63, 68, 860, 1350, 207, RED, 'heavy'],
  ['To', 68, 73, 540, 1362, 172, GOLD, 'plain'], ['To', 73, 79, 812, 680, 172, SNOW, 'slab'],
  ['To', 79, 84, 860, 1350, 207, RED, 'heavy'], ['To', 84, 89, 540, 985, 125, INK, 'slab'],
  ['To', 89, 94, 402, 712, 324, ORANGE, 'heavy'], ['To', 94, 97, 290, 650, 172, SNOW, 'slab'],
  ['To', 97, 100, 540, 985, 125, INK, 'slab'], ['The', 100, 137, 750, 615, 195, ORANGE, 'slab'],
  ['Moon', 117, 137, 845, 755, 305, ORANGE, 'slab'], ['Where we both', 137, 173, 545, 1425, 810, '#fff', 'slab'],
  ['Fall in love', 173, 212, 540, 1425, 600, YELLOW, 'slab'], ["My mind's", 286, 308, 290, 1395, 475, YELLOW, 'slab'],
  ['AWAKE', 308, 334, 545, 545, 392, '#ff2438', 'heavy'], ['I feel', 334, 394, 540, 1595, 330, INK, 'slab'],
  ['So', 394, 416, 540, 1365, 195, GOLD, 'plain'], ['So', 416, 422, 770, 520, 190, '#fff', 'slab'],
  ['So', 422, 428, 540, 440, 195, INK, 'uncial'], ['So', 428, 432, 540, 1395, 195, INK, 'uncial'],
  ['So', 432, 440, 540, 1390, 228, RED, 'heavy'], ['So', 440, 444, 540, 1420, 200, GOLD, 'plain'],
  ['So', 444, 448, 540, 1420, 145, '#12526f', 'heavy'], ['So', 448, 454, 540, 1395, 155, '#b0623a', 'thin'],
  ['SO', 454, 458, 545, 1415, 116, '#ff3030', 'narrow'], ['So', 458, 470, 530, 1420, 195, '#ff2f92', 'round'],
] as const).map(([text, from, to, x, y, width, color, face]) => ({ text, from, to, x, y, width, color, face }));

type Look = readonly [x: number, y: number, size: number, color: string, face: Face];
/** Where the producer chops one word on every beat, each repeat takes the next look, like "So" in the reference. */
const CHOPS: readonly Look[] = [
  [540, 1390, 1, GOLD, 'plain'], [770, 560, 0.95, SNOW, 'slab'], [360, 520, 1.05, INK, 'uncial'], [540, 1395, 1.3, RED, 'heavy'],
  [540, 1420, 1, '#ff2f92', 'round'], [300, 700, 0.95, ORANGE, 'slab'], [780, 1340, 1.1, YELLOW, 'heavy'], [540, 1400, 0.9, '#ff3030', 'narrow'],
];
const chopped = (text: string, width: number, firstBeat: number, lastBeat: number): Caption[] =>
  Array.from({ length: lastBeat - firstBeat }, (_, i) => {
    const [x, y, size, color, face] = CHOPS[i % CHOPS.length]!;
    return { text, from: beatFrame(firstBeat + i), to: beatFrame(firstBeat + i + 1), x, y, width: width * size, color, face };
  });

/** The verse between the reference and the returning hook. Each word starts where the voice starts in the soundtrack. */
const VERSE: readonly Caption[] = [
  { text: 'Alive', from: 477, to: beatFrame(48), x: 540, y: 1400, width: 520, color: '#ff2438', face: 'heavy' },
  ...chopped('Alive', 330, 48, 59),
  { text: 'Chasing', from: 612, to: 635, x: 540, y: 1400, width: 640, color: YELLOW, face: 'slab' },
  { text: 'Chasing', from: 635, to: beatFrame(63), x: 540, y: 560, width: 560, color: ORANGE, face: 'slab' },
  ...chopped('Chasing', 420, 63, 71),
  ...([
    ['Hundred', 754, 797, 540, 1390, 600, SNOW, 'slab'], ['Hands', 797, 832, 540, 1400, 520, GOLD, 'heavy'],
    ["I'm out of my", 862, 878, 540, 1420, 700, '#fff', 'slab'], ['Damn mind', 878, 910, 540, 1400, 760, RED, 'heavy'],
    ['Had a rave', 931, 960, 540, 1420, 640, YELLOW, 'slab'], ['Tongue', 960, 970, 330, 620, 400, ORANGE, 'slab'],
    ['Tied', 970, 997, 760, 760, 330, ORANGE, 'slab'], ['You took', 1015, 1030, 540, 1420, 520, '#fff', 'slab'],
    ['My breath', 1030, 1049, 540, 1420, 560, '#fff', 'slab'], ['AWAY', 1049, 1090, 540, 560, 480, SNOW, 'round'],
    ['Fell in love', 1096, 1132, 540, 1425, 600, YELLOW, 'slab'], ['All in a', 1132, 1143, 540, 1425, 420, YELLOW, 'slab'],
    ['HEART', 1143, 1180, 545, 560, 460, '#ff2438', 'heavy'], ['I lost', 1182, 1195, 330, 1395, 400, SNOW, 'slab'],
    ['My sight', 1195, 1222, 540, 1420, 560, SNOW, 'slab'], ['In', 1222, 1242, 540, 1400, 150, GOLD, 'plain'],
    ['Flashing', 1242, 1260, 540, 620, 560, ORANGE, 'slab'], ['Light', 1260, 1270, 720, 780, 420, '#fff', 'heavy'],
  ] as const).map(([text, from, to, x, y, width, color, face]) => ({ text, from, to, x, y, width, color, face })),
];

const REPRISED: readonly Caption[] = CAPTIONS.map(item => ({ ...item, from: repriseFrame(item.from), to: repriseFrame(item.to - 1) + 1 }));

/** Every caption of the full minute, in order. */
export const ALL_CAPTIONS: readonly Caption[] = [...CAPTIONS, ...VERSE, ...REPRISED];

/** Slab captions use small capitals after their first letter, whatever the installed face offers. */
function pieces(caption: Caption): readonly (readonly [string, number])[] {
  return caption.face === 'slab'
    ? [[caption.text[0]!, 1], [caption.text.slice(1).toUpperCase(), 0.76]]
    : [[caption.text, 1]];
}

function paint(ctx: Ctx2D, caption: Caption, fontStack: string) {
  const font = (px: number) => `${FACES[caption.face](px)}, ${fontStack}`;
  const parts = pieces(caption);
  const widths = parts.map(([text, scale]) => { ctx.font = font(100 * scale); return ctx.measureText(text).width; });
  const size = 100 * caption.width / Math.max(1, widths.reduce((sum, width) => sum + width, 0));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = ctx.strokeStyle = caption.color;
  ctx.lineJoin = 'miter';
  let x = caption.x - caption.width / 2;
  parts.forEach(([text, scale], i) => {
    ctx.font = font(size * scale);
    ctx.fillText(text, x, caption.y + size * 0.36);
    if (caption.face === 'slab') {
      // The reference face is heavier than any installed slab.
      ctx.lineWidth = size * 0.045;
      ctx.strokeText(text, x, caption.y + size * 0.36);
    }
    x += widths[i]! * size / 100;
  });
}

/** Captions follow the words in the song. They stop where the closing card starts. */
export function drawCaptions(ctx: Ctx2D, frame: number, cardStart: number, fontStack: string) {
  if (frame >= cardStart) return;
  ctx.save();
  for (const caption of ALL_CAPTIONS)
    if (frame >= caption.from && frame < caption.to) paint(ctx, caption, fontStack);
  ctx.restore();
}

/** Two stacked lines set to the same width, like the closing mark of the reference. */
export function drawMark(ctx: Ctx2D, title: string, subtitle: string, fontStack: string) {
  const lines = [title, subtitle].map(line => line.trim()).filter(Boolean);
  ctx.save();
  ctx.fillStyle = 'rgba(225,225,225,.86)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const font = (px: number) => `900 ${px}px Superclarendon, Rockwell, "Arial Black", ${fontStack}`;
  const sizes = lines.map(line => { ctx.font = font(100); return Math.min(150, 100 * 340 / Math.max(1, ctx.measureText(line).width)); });
  const height = sizes.reduce((sum, size) => sum + size * 0.98, 0);
  let y = 740 - height / 2;
  lines.forEach((line, i) => {
    ctx.font = font(sizes[i]!);
    ctx.fillText(line, 540, y + sizes[i]! * 0.49, 900);
    y += sizes[i]! * 0.98;
  });
  ctx.restore();
}
