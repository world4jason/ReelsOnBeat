import { FPS, TIMELINE_FRAMES as FRAMES } from '../core/timeline';
import type { Adjustment } from '../templates/adjustments';

const RATE = 48000;
const SECONDS = FRAMES / FPS;
const CYCLE = 363407;

// The reference edit has crowd cues mixed into the song. Only replace them
// when the same backing passage exists in this file, one cycle away.
function matches(samples: Float32Array, second: number, shift: number) {
  let xx = 0, xy = 0, yy = 0;
  for (let i = second * RATE; i < (second + .5) * RATE; i++) {
    const x = samples[i], y = samples[i + shift];
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  return xy > .9 * Math.sqrt(xx * yy);
}

function replaceCue(samples: Float32Array, start: number, end: number, shift: number, fadeIn: number, fadeOut: number) {
  const first = Math.round(start * RATE), last = Math.round(end * RATE);
  for (let i = first; i < last; i++) {
    const blend = Math.min(1, fadeIn ? (i - first) / (fadeIn * RATE) : 1, (last - i) / (fadeOut * RATE));
    const gain = Math.min(1, i / (.08 * RATE));
    samples[i] += blend * (samples[i + shift] * gain - samples[i]);
  }
}

async function encode(input: AudioBuffer, speed: number, outputFrames = FRAMES) {
  const { AudioBufferSource, BufferTarget, Mp4OutputFormat, Output } = await import('mediabunny');
  const length = Math.round(outputFrames * 100 / speed) * (RATE / FPS);
  const context = new OfflineAudioContext(2, length, RATE);
  const node = context.createBufferSource();
  node.buffer = input;
  node.playbackRate.value = speed / 100;
  node.connect(context.destination);
  node.start();
  const audio = await context.startRendering();
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const source = new AudioBufferSource({ codec: 'aac', bitrate: 160000 });
  output.addAudioTrack(source);
  await output.start();
  try {
    await source.add(audio);
    source.close();
    await output.finalize();
    return new Blob([output.target.buffer!], { type: 'audio/mp4' });
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  }
}

/** Rebuild the music only when its packaged length differs from the edit. */
export async function fadeAudioToDuration(file: Blob, duration: number, repeat = false) {
  if (!(duration > 0)) throw new Error('Invalid soundtrack duration');
  const decoder = new OfflineAudioContext(2, 1, RATE);
  const decoded = await decoder.decodeAudioData(await file.arrayBuffer());
  const frames = Math.max(1, Math.round(duration * FPS));
  const length = frames * (RATE / FPS);
  const channels = 2;
  const input = new AudioBuffer({ numberOfChannels: channels, length, sampleRate: RATE });
  const fadeFrames = Math.min(length, Math.max(1, Math.round(Math.min(0.8, duration) * RATE)));
  const fadeStart = length - fadeFrames;
  for (let channel = 0; channel < channels; channel++) {
    const source = decoded.getChannelData(Math.min(channel, decoded.numberOfChannels - 1));
    const samples = input.getChannelData(channel);
    for (let frame = 0; frame < length; frame++) {
      const progress = fadeFrames > 1 ? Math.max(0, (frame - fadeStart) / (fadeFrames - 1)) : 1;
      const gain = frame < fadeStart ? 1 : Math.cos(progress * Math.PI / 2);
      samples[frame] = (source[repeat ? frame % source.length : frame] ?? 0) * gain;
    }
  }
  return encode(input, 100, frames);
}

// Keep the selected sound in memory for this edit only. Neither the original
// file nor its audio is uploaded, cached globally, or written into history.
export async function readTimelineAudio(file: File) {
  if (!file.size || file.size > 80 * 1024 * 1024) throw new Error('Audio file size');
  const decoder = new OfflineAudioContext(2, 1, RATE);
  const decoded = await decoder.decodeAudioData(await file.arrayBuffer());
  const frames = Math.round(SECONDS * RATE);
  const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, i) =>
    decoded.getChannelData(i).slice(0, frames));
  const left = channels[0];
  const cues = left.length === frames && matches(left, 5, CYCLE) && matches(left, 29, -CYCLE) && matches(left, 34, -CYCLE);
  const wave = Array.from({ length: Math.floor(SECONDS * 16) }, (_, i) => {
    const start = i * RATE / 16;
    let sum = 0;
    for (let j = start; j < Math.min(left.length, start + RATE / 16); j++) sum += left[j] ** 2;
    return Math.min(1, Math.sqrt(sum / (RATE / 16)) * 4);
  });
  let last: { key: string; file: Promise<Blob> } | undefined;
  function mix(value?: Pick<Adjustment, 'speed' | 'countdown' | 'celebration'>) {
    const speed = value?.speed ?? 100;
    const skipStart = cues && value?.countdown === false;
    const skipEnd = cues && value?.celebration === false;
    const key = [speed, skipStart, skipEnd].join('/');
    if (last?.key === key) return last.file;
    const input = new AudioBuffer({ numberOfChannels: channels.length, length: frames, sampleRate: RATE });
    channels.forEach((channel, i) => {
      const samples = input.getChannelData(i);
      samples.set(channel);
      if (skipStart) replaceCue(samples, 0, 5.25, CYCLE, 0, .3);
      if (skipEnd) replaceCue(samples, 29.86, 34.32, -CYCLE, .18, .26);
    });
    const result = encode(input, speed);
    last = { key, file: result };
    return result;
  }
  await mix();
  return { name: file.name, wave, cues, mix };
}

export type TimelineAudio = Awaited<ReturnType<typeof readTimelineAudio>>;
