import { createMomentsTemplate } from './moments-template';

export const slots = 29;
export const step = 20.25;
export const template = createMomentsTemplate({
  id: 'recap-moments',
  durationFrames: 563,
  cutsSeconds: [3.867, 4.567, 5.233, 5.733, 6.433, 7.133, 7.6, 8.3, 9, 9.5, 10.133, 10.8, 11.367, 12.067, 12.667, 13.167, 13.867, 14.533, 15, 15.7, 16.367, 16.9, 17.633, 18.3],
  openingGrid: { columns: 2, rows: 2 },
  openingBasePhoto: 0,
  openingCells: [
    { start: 27, cell: 0, photo: 1 },
    { start: 48, cell: 1, photo: 2 },
    { start: 61, cell: 3, photo: 3 },
    { start: 82, cell: 2, photo: 4 },
  ],
  omitLastCutWhenPhotoCount: 28,
  copyStyle: 'recap',
});
