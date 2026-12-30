// Offline asset build. No ffmpeg or AAC encoder is needed on a user's phone.
// Run with bun scripts/tempo.ts when replacing an original score.
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { FPS } from '../src/core/timeline';
import { mosaic } from '../src/templates/mosaic';
import { portal } from '../src/templates/portal';
import { SPEED } from '../src/templates/adjustments';

for (const tpl of [mosaic, portal]) {
  const dir = 'public/audio/' + tpl.id;
  mkdirSync(dir, { recursive: true });
  for (let speed = SPEED.min; speed <= SPEED.max; speed += SPEED.step) {
    if (speed === 100) continue;
    const seconds = Math.round(tpl.frames(12) * 100 / speed) / FPS;
    execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-i', dir + '.m4a', '-map_metadata', '-1',
      '-af', `atempo=${speed / 100},apad,atrim=end=${seconds},afade=t=out:st=${seconds - 0.04}:d=0.04`,
      '-ar', '48000', '-c:a', 'aac', '-b:a', '112k', '-movflags', '+faststart', dir + '/' + speed + '.m4a',
    ]);
  }
}
