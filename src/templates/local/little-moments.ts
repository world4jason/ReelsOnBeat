import { createMomentsTemplate } from './moments-template';

export const slots = 26;
export const step = 3600 / 124;
export const template = createMomentsTemplate({
  id: 'little-moments',
  durationFrames: 593,
  cutsSeconds: [3.967, 4.933, 5.9, 6.867, 7.833, 8.8, 9.767, 10.733, 11.7, 12.667, 13.633, 14.6, 15.6, 16.567, 17.533, 18, 18.5, 19],
  openingGrid: { columns: 2, rows: 4 },
  copyStyle: 'little',
});
