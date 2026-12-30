import { makeVlogTemplate } from './vlog-template';

export const slots = 7;
export const step = 7200 / 117;

export const template = makeVlogTemplate({
  id: 'vlog-one',
  total: 453,
  slots,
  step,
  boundaries: [0, 72, 133, 194, 256, 317, 378, 453],
  openerPhotos: 0,
  openerLayout: 'single',
  titleStyle: 'small-serif',
  titleStart: 0,
  titleEnd: 453,
});
