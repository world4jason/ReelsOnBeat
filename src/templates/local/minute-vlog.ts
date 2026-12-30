import { createMomentsTemplate } from './moments-template';

export const slots = 36;
export const step = 50.6;
export const template = createMomentsTemplate({
  id: 'minute-vlog',
  durationFrames: 1840,
  cutsSeconds: [3.233, 3.533, 5.167, 6.867, 8.567, 10.267, 11.967, 13.667, 15.367, 17.067, 18.767, 20.467, 22.167, 23.867, 25.567, 27.267, 28.933, 30.6, 32.267, 33.933, 35.6, 37.3, 38.967, 40.667, 42.3, 44.033, 45.667, 47.333, 49, 50.667, 52.367, 54.033, 55.767, 57.467, 59.1],
  copyStyle: 'chapter',
});
