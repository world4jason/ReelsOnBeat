import { isFixedMusicTemplate } from '../templates/fixed-music';
import { isRecap } from '../templates/adjustments';
import type { MusicChoice } from '../templates/adjustments';
import type { Scene, Template, TemplateId } from '../templates/contract';
import { fadeAudioToDuration, type TimelineAudio } from './timeline-audio';
import { matchedMusicFor } from './matched-music';

type GeneratedMusic = Exclude<MusicChoice, 'original'>;
type Track = string;
const generatedMusic = new Set<GeneratedMusic>(['carefree', 'inspired', 'dreams']);

export function selectedSoundtrack(scene: Scene, template: Template): Track | TimelineAudio | undefined {
  if (scene.musicDisabled) return undefined;
  const selection = scene.adjustment?.music;
  if (selection !== undefined) return selection === 'original' ? scene.localAudio ?? template.soundtrack : selection;
  return scene.localAudio ?? matchedMusicFor(scene.templateId, scene.adjustment)?.track ?? template.soundtrack;
}

export function isGeneratedMusic(track: string): track is GeneratedMusic {
  return generatedMusic.has(track as GeneratedMusic);
}

// Some static hosts ignore Range. A local blob gives the player a seekable timeline
// and makes the exact same bytes available to the exporter, even after going offline.
// One URL per score for the lifetime of the page. WebKit may finish loading a
// detached audio element after a template switch, so share one URL until unload.
const files = new Map<string, Promise<{ file: Blob; url: string }>>();
const originalOnlyMusic = new Set<TemplateId>(['year-dump', 'travel-journal', 'minute-vlog']);
const sourceLengthMusic = new Set<TemplateId>(['city-moments', 'thank-year']);
const nativeRecapDuration: Partial<Record<TemplateId, number>> = { 'cinema-2026': 1249 / 30 };

export function soundtrackFileName(track: Track, _option = 0, variant = 0, requiredDuration?: number) {
  if (isGeneratedMusic(track)) return track;
  if (track.startsWith('matched:')) return `${track.slice('matched:'.length)}-matched-60`;
  const base = `${track}${variant === 1 ? '-alt' : ''}`;
  if (isFixedMusicTemplate(track as TemplateId, variant === 1 ? 1 : 0)) return base;
  if (originalOnlyMusic.has(track as TemplateId)) return base;
  if (sourceLengthMusic.has(track as TemplateId) && requiredDuration !== undefined && requiredDuration > 60) return base;
  const nativeDuration = nativeRecapDuration[track as TemplateId];
  if (nativeDuration !== undefined && requiredDuration !== undefined && requiredDuration <= nativeDuration) return base;
  return isRecap(track as TemplateId) ? `${base}-60` : base;
}

export function soundtrackFile(track: Track, option = 0, variant = 0, requiredDuration?: number) {
  const name = soundtrackFileName(track, option, variant, requiredDuration);
  let pending = files.get(name);
  if (!pending) {
    pending = fetch(`/audio/${name}.m4a`).then(async (response) => {
      if (!response.ok) throw new Error('Cannot load music');
      const file = await response.blob();
      return { file, url: URL.createObjectURL(file) };
    }).catch((error) => {
      files.delete(name);
      throw error;
    });
    files.set(name, pending);
  }
  return pending;
}

/** The score is already AAC. Copy its packets to MP4, even on browsers without an AAC encoder. */
export async function score(music: Track | Blob, speed = 100, duration?: number, repeat = true) {
  // Keep the original seekable preview cached. Only fetch a pitch-preserving
  // alternate mix for a custom speed at export, never while dragging the slider.
  const file = music instanceof Blob ? music : speed === 100 || isGeneratedMusic(music) ? (await soundtrackFile(music)).file :
    await fetch(`/audio/${music}/${speed}.m4a`).then(response => {
      if (!response.ok) throw new Error('Cannot load adjusted music');
      return response.blob();
    });
  return packetScore(file, duration, false, repeat);
}

async function packetScore(file: Blob, duration?: number, rendered = false, repeat = true) {
  const { Input, MP4, BufferSource, EncodedAudioPacketSource, EncodedPacketSink, EncodedPacket } = await import('mediabunny');
  const input = new Input({ formats: [MP4], source: new BufferSource(await file.arrayBuffer()) });
  try {
    const track = await input.getPrimaryAudioTrack();
    const decoderConfig = await track?.getDecoderConfig();
    if (!track || !decoderConfig) throw new Error('Missing soundtrack');
    const source = new EncodedAudioPacketSource('aac');
    const packets: import('mediabunny').EncodedPacket[] = [];
    for await (const packet of new EncodedPacketSink(track).packets()) {
      // A newly encoded AAC track needs its priming packets and original
      // timestamps so the MP4 edit list can trim the encoder delay.
      if (rendered || packet.timestamp >= 0) packets.push(packet);
    }
    if (!packets.length) throw new Error('Empty soundtrack');
    const start = rendered ? 0 : packets[0]!.timestamp;
    const end = Math.max(...packets.map(packet => packet.timestamp + packet.duration));
    const sourceDuration = end - start;
    if (duration !== undefined && (!(duration > 0) || !(sourceDuration > 0))) throw new Error('Invalid soundtrack duration');
    // Keep packaged fixed-length mixes byte-for-byte. Dynamic edits need a
    // short fade at their actual end, so render an exact-length AAC track once.
    if (!rendered && duration !== undefined && (repeat || sourceDuration > duration) && Math.abs(sourceDuration - duration) > 0.075) {
      try {
        const faded = await fadeAudioToDuration(file, duration, repeat);
        return await packetScore(faded, duration, true, repeat);
      } catch {
        // Engines with AAC packet decoding but no AAC encoder can still use
        // the untouched packet-copy path below.
      }
    }
    return {
      source,
      async write() {
        if (duration === undefined) {
          for (const packet of packets) await source.add(packet, { decoderConfig });
        } else {
          let offset = 0;
          let sequence = 0;
          while (offset < (repeat ? duration : Math.min(duration, sourceDuration))) {
            for (const packet of packets) {
              const timestamp = offset + packet.timestamp - start;
              if (timestamp >= duration) break;
              const packetDuration = Math.min(packet.duration, duration - timestamp);
              const copy = new EncodedPacket(
                packet.data, packet.type, timestamp, packetDuration, sequence++, packet.byteLength, packet.sideData,
              );
              await source.add(copy, { decoderConfig });
            }
            if (rendered || !repeat) break;
            offset += sourceDuration;
          }
        }
        source.close();
      },
    };
  } finally {
    input.dispose();
  }
}
