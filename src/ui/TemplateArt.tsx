import { gallerySample } from './sample-photos';
import type { TemplateId } from '../templates/contract';

/** Use a stable cover photo so cards and story previews stay recognizable. */
export default function TemplateArt({ index, templateId, avatar = false, visible = true }: {
  index: number;
  templateId: TemplateId;
  avatar?: boolean;
  visible?: boolean;
}) {
  const sample = gallerySample(templateId, index);
  return (
    // oxlint-disable-next-line nextjs/no-img-element -- static local sample imagery with native lazy loading
    <img
      src={visible ? `/samples/${sample.file}` : undefined}
      data-gallery-sample={sample.id}
      alt=""
      width={sample.width}
      height={sample.height}
      loading="lazy"
      decoding="async"
      className={avatar
        ? 'pointer-events-none size-8 shrink-0 rounded-full object-cover ring-1 ring-white/20'
        : 'pointer-events-none absolute inset-0 size-full object-cover'}
    />
  );
}
