import { useEffect, useState } from 'react';
import { loadSamples } from './sample-photos';
import { SAMPLES } from '../config/samples';

/** Share a sample photo between the story avatar and its cover while the live preview loads. */
export default function TemplateArt({ index, avatar = false, lazy = false }: {
  index: number;
  avatar?: boolean;
  lazy?: boolean;
}) {
  const sample = SAMPLES[index % SAMPLES.length]!;
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let disposed = false;
    let url: string | undefined;
    void loadSamples().then(blobs => {
      const blob = blobs.get(sample.id);
      if (!disposed && blob) {
        url = URL.createObjectURL(blob);
        setSrc(url);
      }
    }).catch(() => { /* Keep the card background when offline. */ });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [sample.id]);
  if (!src) return null;
  return (
    // oxlint-disable-next-line nextjs/no-img-element -- static export with local, pre-sized WebP images
    <img
      src={src}
      alt=""
      width={sample.width}
      height={sample.height}
      loading={lazy ? 'lazy' : undefined}
      decoding="async"
      className={avatar
        ? 'pointer-events-none size-8 shrink-0 rounded-full object-cover ring-1 ring-white/20'
        : 'pointer-events-none absolute inset-0 size-full object-cover'}
    />
  );
}
