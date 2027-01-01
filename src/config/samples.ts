export const SAMPLE_LICENCE = 'https://unsplash.com/license';

export const SAMPLES: readonly { id: string; file: string; width: number; height: number; author: string; source: string }[] = [
  { id: 's01', file: '01.webp', width: 480, height: 640, author: 'Ilham Rahmansyah', source: 'https://unsplash.com/photos/DwTZwZYi9Ww' },
  { id: 's02', file: '02.webp', width: 480, height: 640, author: 'Margaret Barley', source: 'https://unsplash.com/photos/Qo51KwK1dKg' },
  { id: 's03', file: '03.webp', width: 640, height: 640, author: 'Justin Leibow', source: 'https://unsplash.com/photos/ZJsseAxEcqM' },
  { id: 's04', file: '04.webp', width: 480, height: 640, author: 'André Spieker', source: 'https://unsplash.com/photos/8wTPqxlnKM4' },
  { id: 's05', file: '05.webp', width: 640, height: 480, author: 'Linh Nguyen', source: 'https://unsplash.com/photos/agkblvPff5U' },
  { id: 's06', file: '06.webp', width: 480, height: 640, author: 'Daniel Robert', source: 'https://unsplash.com/photos/MRxD-J9-4ps' },
  { id: 's07', file: '07.webp', width: 640, height: 480, author: 'Webvilla', source: 'https://unsplash.com/photos/hv1MrBzGGNY' },
  { id: 's08', file: '08.webp', width: 480, height: 640, author: 'Linh Nguyen', source: 'https://unsplash.com/photos/YYegjUYIVeg' },
  { id: 's09', file: '09.webp', width: 480, height: 640, author: 'Matthew Skinner', source: 'https://unsplash.com/photos/t05kfHeygbE' },
  { id: 's10', file: '10.webp', width: 640, height: 480, author: 'Kenneth Thewissen', source: 'https://unsplash.com/photos/D76DklsG-5U' },
  { id: 's11', file: '11.webp', width: 480, height: 640, author: 'Charlie Foster', source: 'https://unsplash.com/photos/A88emaZe7d8' },
  { id: 's12', file: '12.webp', width: 480, height: 640, author: 'Rula Sibai', source: 'https://unsplash.com/photos/-vq7mi4oF0s' },
];

// One-based stock photo numbers in storyboard slot order, shared by the gallery and demo export.
export const moonSamples = [
  8, 2, 1, 5, 12, 10, 6, 9, 2, 11, 10, 5, 6, 1,
  8, 5, 12, 9, 10, 11, 1, 8, 2, 9, 5, 6, 11, 10,
].map(n => SAMPLES[n - 1]!);
