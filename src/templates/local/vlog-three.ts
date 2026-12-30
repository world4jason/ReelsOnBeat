import { makeVlogTemplate } from './vlog-template';

export const slots = 27;
export const step = 3600 / 102;

export const template = makeVlogTemplate({
  id: 'vlog-three',
  total: 1011,
  slots,
  step,
  boundaries: [0, 156, 191, 261, 297, 332, 367, 402, 437, 473, 508, 543, 579, 614, 649, 684, 720, 755, 791, 826, 862, 897, 932, 967, 1011],
  openerPhotos: 4,
  openerLayout: 'four',
  titleStyle: 'script',
  titleStart: 156,
  titleEnd: 191,
});
