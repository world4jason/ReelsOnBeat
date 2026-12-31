import { makeVlogTemplate } from './vlog-template';

export const slots = 10;
export const step = 3600 / 95;

export const template = makeVlogTemplate({
  id: 'vlog-two',
  total: 346,
  slots,
  step,
  boundaries: [0, 53, 82, 138, 195, 252, 290, 346],
  opener: {
    enterFrames: [6, 15, 25, 34],
  },
  titleStyle: 'sans',
  titleStart: 43,
  titleEnd: 346,
  outroFadeFrames: 11,
});
