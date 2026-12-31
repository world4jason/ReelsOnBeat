import type { Ctx2D } from '../contract';

// Source pixels at 1276×718. Each rectangle owns one independently timed
// photograph. Extend through the counters so edited years stay filled.
function tile(start: number, digit: number, x: number, y: number, right: number, bottom: number, part?: 'stem' | 'bend') {
  return { start, digit, part, x, y, width: right - x, height: bottom - y };
}

export const MOTION_TILES = [
  tile(13, 0, 202, 158, 280, 341, 'stem'),
  tile(18, 0, 202, 87, 393, 158),
  tile(24, 0, 280, 158, 393, 341, 'bend'),
  tile(28, 0, 202, 341, 393, 465),
  tile(32, 0, 202, 465, 293, 617),
  tile(37, 0, 293, 465, 393, 617),

  tile(70, 1, 415, 87, 627, 192),
  tile(75, 1, 520, 192, 627, 339),
  tile(80, 1, 520, 339, 627, 512),
  tile(84, 1, 415, 512, 627, 617),
  tile(87, 1, 415, 339, 520, 512),
  tile(92, 1, 415, 192, 520, 339),

  tile(124, 2, 649, 159, 746, 351, 'stem'),
  tile(129, 2, 649, 87, 862, 159),
  tile(135, 2, 746, 159, 862, 351, 'bend'),
  tile(139, 2, 649, 351, 862, 489),
  tile(142, 2, 649, 489, 760, 617),
  tile(147, 2, 760, 489, 862, 617),

  tile(180, 3, 988, 87, 1094, 265),
  tile(185, 3, 882, 87, 988, 181),
  tile(191, 3, 882, 181, 988, 369),
  tile(194, 3, 882, 369, 988, 546),
  tile(198, 3, 988, 369, 1094, 546),
  tile(200, 3, 882, 546, 1094, 617),
  tile(202, 3, 988, 265, 1094, 369),
] as const;

// Trace each silhouette separately. The two 2s differ in width and curvature.
const outlines = [
  'M203 292V220C203 132 232 89 296 89C371 89 392 137 392 224V266C392 375 344 404 301 441C285 454 284 478 284 503H374Q388 503 388 520V592Q388 610 373 610H218Q203 610 203 592V502C203 386 245 356 293 319C313 304 312 281 312 210Q312 191 297 191Q282 191 282 207V292Q282 310 266 310H219Q203 310 203 292Z',
  'M520 90C435 90 416 148 416 239V467C416 572 452 616 521 616C600 616 626 558 626 467V238C626 143 597 90 520 90Z M504 207Q504 192 520 192Q537 192 537 207V498Q537 514 520 514Q504 514 504 498Z',
  'M650 292V213C650 128 685 89 752 89C843 89 861 146 861 230V261C861 379 806 404 760 440Q740 455 740 503H841Q857 503 857 522V592Q857 611 841 611H666Q650 611 650 592V493C650 387 690 360 752 315C774 300 772 277 772 209Q772 191 756 191Q740 191 740 209V292Q740 310 724 310H666Q650 310 650 292Z',
  'M1090 263Q1090 281 1074 281H1048C1081 296 1093 336 1093 389V471C1093 571 1064 617 987 617C906 617 883 568 883 467V231C883 137 917 87 988 87C1060 87 1090 135 1090 226Z M970 394Q970 378 987 378Q1005 378 1005 394V498Q1005 514 987 514Q970 514 970 498Z M971 290V211C971 184 1003 184 1003 211V261Q1003 270 1010 274Q986 277 971 290Z',
];

const paths: Path2D[] = [];
export function clipMotionDigit(ctx: Ctx2D, digit: number) {
  const path = paths[digit] ??= new Path2D(outlines[digit]!);
  ctx.clip(path, 'evenodd');
}
