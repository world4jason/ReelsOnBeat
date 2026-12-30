import { makeVlogTemplate } from './vlog-template';

export const slots = 9;
export const step = 3600 / 95;

export const template = makeVlogTemplate({
  id: 'vlog-two',
  total: 346,
  slots,
  step,
  boundaries: [0, 53, 82, 138, 195, 252, 290, 346],
  openerPhotos: 3,
  openerLayout: 'three',
  titleStyle: 'sans',
  titleStart: 53,
  titleEnd: 346,
});
