import { makeVlogTemplate } from './vlog-template';

export const slots = 29;
export const step = 3600 / 102;

export const template = makeVlogTemplate({
  id: 'vlog-three',
  total: 1011,
  slots,
  step,
  boundaries: [0, 156, 191, 226, 261, 297, 332, 367, 402, 437, 473, 508, 543, 579, 614, 649, 684, 720, 755, 791, 826, 862, 897, 932, 967, 1011],
  opener: {
    enterFrames: [13, 31, 48, 66],
    revealFrames: [84, 102, 120, 137],
  },
  titleStyle: 'script',
  titleStart: 84,
  titleEnd: 226,
  flash: { start: 222, peak: 225, end: 229 },
  outroFadeFrames: 10,
});
