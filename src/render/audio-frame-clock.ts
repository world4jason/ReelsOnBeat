import { FPS } from '../core/timeline';

/** Maps a looping media-element clock to an unwrapped edit-frame position. */
export class AudioFrameClock {
  private baseFrame = 0;
  private baseTime = 0;
  private lastTime = 0;
  private duration = 0;
  private loops = 0;
  private speed = 1;

  reset(frame: number, mediaTime: number, duration: number, speed = 1) {
    this.baseFrame = frame;
    this.baseTime = mediaTime;
    this.lastTime = mediaTime;
    this.duration = duration;
    this.loops = 0;
    this.speed = speed;
  }

  read(mediaTime: number, duration: number): number | undefined {
    if (!(duration > 0) || !Number.isFinite(mediaTime) || Math.abs(duration - this.duration) > 0.05) return;
    if (mediaTime < this.lastTime - duration / 2) this.loops++;
    this.lastTime = mediaTime;
    const elapsed = this.loops * duration + mediaTime - this.baseTime;
    return Math.max(0, Math.floor(this.baseFrame + elapsed * FPS / this.speed + 1e-7));
  }
}
