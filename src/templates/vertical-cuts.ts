/** Frame-based source timings for the two vertical Netflix-style references.
 *
 * Measured from the provided 30 fps MP4s. These positions start at the first
 * replaceable full-screen media shot, excluding the animated N and title UI.
 * The video track begins 46 ms after audio in both sources. On the audio
 * clock at 30 fps this puts each cut one frame after its decoded index.
 */
export const VERTICAL_MOVIE_CUTS = {
  memories: {
    fps: 30,
    sourceFrames: 1544,
    mediaStarts: [
      292, 341, 393, 446, 525, 605, 657, 710, 776, 869, 921, 988, 1132,
      1159, 1186, 1211, 1238, 1265, 1291, 1316, 1344, 1373, 1397, 1422,
      1449, 1474, 1502,
    ],
    extensionCadenceFrames: [27, 27, 25, 27, 27, 26, 25, 28],
    sourceMediaCount: 27,
  },
  recap2026: {
    fps: 30,
    sourceFrames: 1249,
    // The reference opens its first shot at F270, half a second after the click.
    // Keep the cover visible through the mouse-up and align the full-screen cut.
    mediaStarts: [
      270, 288, 305, 321, 337, 354, 370, 392, 401, 419, 435, 451, 467, 483,
      500, 516, 533, 549, 566, 581, 597, 614, 630, 647, 662, 679, 695,
      711, 728, 744, 761, 776, 793, 809, 825, 842, 857, 874, 890, 906,
      923, 939, 955, 971, 988, 1004, 1020, 1036, 1052, 1069, 1086, 1102,
      1118, 1134, 1150, 1167, 1183, 1199, 1215, 1232,
    ],
    extensionCadenceFrames: [16, 16, 17, 16],
    sourceMediaCount: 60,
  },
} as const;

export type VerticalMovieCutId = keyof typeof VERTICAL_MOVIE_CUTS;
