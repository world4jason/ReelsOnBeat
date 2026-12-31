import { ease, FPS } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, STAGE, type Template } from '../contract';
import { fitText, measure } from '../shared/draw';
import { addVignette, beatAssets, paintBeat, planBeats } from './batch-motion';

const TOTAL = 973;
const CUTS = [78, 224, 305, 446, 528, 678, 785].map(frame => frame / FPS);
const W = STAGE.width;
const H = STAGE.height;
const SERIF = 'Georgia, "Times New Roman", serif';
const GOLD = '#ebc56c';
const SMALL_SIZE = 34;
const BIG_SIZE = 108;
const SMALL_SCALE_X = 1.14;
const BIG_SCALE_X = 1.18;
const TOP_BASE = 891;
const BIG_BASE = 979;
const LOW_BASE = 1026;

type Cue = readonly [at: number, text: string];
type Phrase = Readonly<{
  start: number;
  end: number;
  bigFull: string;
  top?: readonly Cue[];
  big: readonly Cue[];
  low?: readonly Cue[];
}>;

/** Sung phrases measured directly on the 30 fps reference video. */
const PHRASES: readonly Phrase[] = [
  {
    start: 28, end: 115, bigFull: "DON'T",
    top: [[28, 'I']],
    big: [[54, "DON'T"]],
    low: [[84, 'CARE']],
  },
  {
    start: 118, end: 220, bigFull: 'LONG',
    top: [[118, 'HOW']],
    big: [[129, 'LONG']],
    low: [[160, 'IT'], [184, 'IT TAKES']],
  },
  {
    start: 224, end: 307, bigFull: "I'M WITH",
    top: [[224, 'AS'], [233, 'AS LONG'], [243, 'AS LONG AS']],
    big: [[256, "I'M"], [269, "I'M WITH"]],
    low: [[284, 'YOU']],
  },
  {
    start: 307, end: 447, bigFull: 'SMILE ON',
    top: [[307, "I'VE"], [318, "I'VE GOT"], [328, "I'VE GOT A"]],
    big: [[343, 'SMILE'], [354, 'SMILE ON']],
    low: [[363, 'MY'], [383, 'MY FACE']],
  },
  {
    start: 448, end: 529, bigFull: 'YOUR',
    top: [[448, 'SAVE']],
    big: [[474, 'YOUR']],
    low: [[503, 'TEARS']],
  },
  {
    start: 530, end: 679, bigFull: 'OKAY',
    top: [[530, "IT'LL"], [539, "IT'LL BE"]],
    big: [[578, 'OKAY']],
  },
  {
    start: 680, end: 783, bigFull: 'KNOW',
    top: [[680, 'ALL'], [691, 'ALL I']],
    big: [[708, 'KNOW']],
  },
];

const INTERLUDE = { start: 787, end: 811, text: "IS YOU'RE" } as const;
const FINALE = {
  start: 812,
  withCues: [[872, 'W'], [878, 'WI'], [884, 'WIT'], [890, 'WITH']] as readonly Cue[],
  meAt: 918,
  fadeStart: 938,
  end: 956,
} as const;

const plans = new WeakMap<Scene, ReturnType<typeof planBeats>>();
const plan = (scene: Scene) => {
  let result = plans.get(scene);
  if (!result) {
    result = planBeats(TOTAL, 0, CUTS, scene.photos.length);
    // Partial previews end at one of the reference cuts. Stop the plan there
    // so a centered crossfade cannot reveal the next (reused) input early.
    if (scene.adjustment?.lengthMode === 'original' && scene.photos.length < CUTS.length + 1) {
      result = result.slice(0, scene.photos.length);
    }
    plans.set(scene, result);
  }
  return result;
};

function drawProgressive(
  ctx: Ctx2D,
  cues: readonly Cue[],
  frame: number,
  x: number,
  baseline: number,
  size: number,
  scaleX: number,
) {
  let active = -1;
  for (let i = 0; i < cues.length; i++) {
    if (frame >= cues[i]![0]) active = i;
  }
  if (active < 0) return;
  const [at, text] = cues[active]!;
  const previous = active > 0 ? cues[active - 1]![1] : '';
  const reveal = ease.smooth((frame - at) / 5);
  ctx.save();
  ctx.translate(x, 0);
  ctx.scale(scaleX, 1);
  ctx.font = `400 ${size}px ${SERIF}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (previous && text.startsWith(previous)) {
    const suffix = text.slice(previous.length);
    const offset = measure(ctx, previous).width;
    ctx.globalAlpha = 1;
    ctx.fillText(previous, 0, baseline);
    if (suffix && reveal > 0.01) {
      ctx.globalAlpha = reveal;
      ctx.fillText(suffix, offset, baseline);
    }
  } else if (reveal > 0.01) {
    ctx.globalAlpha = reveal;
    ctx.fillText(text, 0, baseline);
  }
  ctx.restore();
}

function drawLyrics(ctx: Ctx2D, frame: number, scene: Scene) {
  if (frame < PHRASES[0]!.start || frame >= FINALE.end) return;

  ctx.save();
  ctx.fillStyle = GOLD;
  ctx.shadowColor = 'rgba(0,0,0,.68)';
  ctx.shadowBlur = 8;

  const phrase = PHRASES.find(item => frame >= item.start && frame < item.end);
  if (phrase) {
    ctx.font = `400 ${BIG_SIZE}px ${SERIF}`;
    const fullWidth = measure(ctx, phrase.bigFull).width * BIG_SCALE_X;
    const x = (W - fullWidth) / 2;
    if (phrase.top) drawProgressive(ctx, phrase.top, frame, x, TOP_BASE, SMALL_SIZE, SMALL_SCALE_X);
    drawProgressive(ctx, phrase.big, frame, x, BIG_BASE, BIG_SIZE, BIG_SCALE_X);
    if (phrase.low) drawProgressive(ctx, phrase.low, frame, x, LOW_BASE, SMALL_SIZE, SMALL_SCALE_X);
    ctx.restore();
    return;
  }

  if (frame >= INTERLUDE.start && frame < INTERLUDE.end) {
    const fadeIn = ease.smooth((frame - INTERLUDE.start) / 5);
    const fadeOut = 1 - ease.smooth((frame - (INTERLUDE.end - 5)) / 5);
    const alpha = Math.max(0, Math.min(1, fadeIn * fadeOut));
    if (alpha > 0.01) {
      ctx.save();
      ctx.translate(W / 2, 0);
      ctx.scale(SMALL_SCALE_X, 1);
      ctx.globalAlpha = alpha;
      ctx.font = `400 ${SMALL_SIZE}px ${SERIF}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(INTERLUDE.text, 0, 955);
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (frame >= FINALE.start && frame < FINALE.end) {
    const fadeOut = frame < FINALE.fadeStart
      ? 1
      : 1 - ease.smooth((frame - FINALE.fadeStart) / (FINALE.end - FINALE.fadeStart));
    if (fadeOut <= 0.01) {
      ctx.restore();
      return;
    }
    const custom = scene.title.trim();
    const isDefault = !custom || custom.toLowerCase() === 'here with me';
    if (isDefault) {
      ctx.font = `400 ${BIG_SIZE}px ${SERIF}`;
      const hereWidth = measure(ctx, 'HERE').width * BIG_SCALE_X;
      const x = (W - hereWidth) / 2;
      const hereIn = ease.smooth((frame - FINALE.start) / 6);
      ctx.save();
      ctx.translate(x, 0);
      ctx.scale(BIG_SCALE_X, 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.globalAlpha = hereIn * fadeOut;
      ctx.fillText('HERE', 0, 924);
      ctx.restore();

      const withCue = FINALE.withCues.findLast(([at]) => frame >= at);
      if (withCue) {
        ctx.save();
        ctx.translate(x + 4, 0);
        ctx.scale(SMALL_SCALE_X, 1);
        ctx.font = `400 ${SMALL_SIZE}px ${SERIF}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.globalAlpha = fadeOut;
        ctx.fillText(withCue[1], 0, 964);
        ctx.restore();
      }

      if (frame >= FINALE.meAt) {
        const meIn = ease.smooth((frame - FINALE.meAt) / 8);
        ctx.save();
        ctx.translate(W / 2, 0);
        ctx.scale(BIG_SCALE_X, 1);
        ctx.font = `400 ${BIG_SIZE}px ${SERIF}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.globalAlpha = meIn * fadeOut;
        ctx.fillText('ME', 0, 1054);
        ctx.restore();
      }
    } else {
      const customIn = ease.smooth((frame - FINALE.start) / 8);
      ctx.globalAlpha = customIn * fadeOut;
      fitText(ctx, custom.toLocaleUpperCase(), W / 2, 944, {
        size: BIG_SIZE, family: SERIF, color: GOLD, maxWidth: W * 0.84, weight: 400,
      });
    }
    if (scene.subtitle.trim()) {
      ctx.globalAlpha = ease.smooth((frame - FINALE.start) / 10) * fadeOut;
      fitText(ctx, scene.subtitle.trim(), W / 2, 1110, {
        size: 28, family: SERIF, color: 'rgba(255,244,218,.92)', maxWidth: W * 0.74, weight: 400,
      });
    }
  }
  ctx.restore();
}

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  if (!scene.photos.length) return;
  const beats = plan(scene);
  paintBeat(ctx, scene, beats, frame, (photo, sample) => get(photo.id, 'L', sample), W, H,
    { crossfade: 8, zoom: 1.055, pan: 0.012 });
  addVignette(ctx, W, H, 0.56);

  // Follow the real output clock so an extended 60-second cut plays the sung
  // lyrics once during the opening chorus and never repeats the last phrase.
  drawLyrics(ctx, scene.outputFrame ?? frame, scene);

  if (frame > TOTAL - 22) {
    ctx.fillStyle = `rgba(0,0,0,${ease.smooth((frame - (TOTAL - 22)) / 21)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

export const template: Template = {
  id: 'here-with-me', soundtrack: 'here-with-me', stage: { width: W, height: H },
  partialFrames: n => n <= CUTS.length ? Math.round(CUTS[n - 1]! * FPS) : undefined,
  frames: () => TOTAL, durationFor: () => TOTAL / FPS,
  assetsAt: (frame, scene): AssetReq[] => beatAssets(scene, plan(scene), frame, 8),
  draw,
};
