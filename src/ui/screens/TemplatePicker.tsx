import { SAMPLES } from '../../config/samples';
import { TemplateFilters, DEFAULT_TEMPLATE_FILTERS, matchesTemplateFilters, templateStyle } from './TemplateFilters';
import { localCopy } from '../../templates/local-copy';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { MIN_PHOTOS } from '../../core/timeline';
import type { Dictionary, Locale } from '../../i18n';
import { representativeFrame } from '../../templates/adjustments';
import { type Scene, stageFor, type TemplateId } from '../../templates/contract';
import { offered } from '../../templates/registry';
import type { Photo } from '../editor-state';
import { templateName } from '../template-names';
import { minimumHint } from './media-hint';
import css from './template-picker.module.css';

// One still per template. Only the small local thumbnails needed for the
// chosen frames are decoded. Discard their references after painting.
export default function TemplatePicker({ locale, t, scene, photos, disabled, onSelect }: {
  locale: Locale; t: Dictionary; scene: Scene; photos: readonly Photo[]; disabled: boolean; onSelect: (id: TemplateId) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const selected = scene.templateId;
  const [filters, setFilters] = useState(DEFAULT_TEMPLATE_FILTERS);
  const choices = useMemo(() => offered.filter(tpl => {
    const stage = stageFor(tpl);
    return matchesTemplateFilters(filters, {
      orientation: stage.width > stage.height ? 'landscape' : 'portrait',
      durationSeconds: Math.round(tpl.durationFor(SAMPLES.length)),
      style: templateStyle(tpl.id),
    });
  }), [filters]);
  const [edges, setEdges] = useState({ left: false, right: false });

  const syncEdges = useCallback(() => {
    const element = row.current;
    if (!element) return;
    const next = {
      left: element.scrollLeft > 2,
      right: element.scrollLeft + element.clientWidth < element.scrollWidth - 2,
    };
    setEdges(current => current.left === next.left && current.right === next.right ? current : next);
  }, []);

  const scrollRow = useCallback((direction: number) => {
    const element = row.current;
    element?.scrollBy({ left: direction * Math.max(160, element.clientWidth * 0.72) });
  }, []);

  useEffect(() => {
    const element = row.current;
    if (!element) return;
    const revealSelection = () => {
      const button = element.querySelector<HTMLButtonElement>('[aria-pressed=true]');
      if (!element.clientWidth) return;
      if (!button) {
        element.scrollLeft = 0;
        syncEdges();
        return;
      }
      const viewport = element.getBoundingClientRect();
      const item = button.getBoundingClientRect();
      if (item.left < viewport.left || item.right > viewport.right) {
        const offset = item.left - viewport.left + (item.width - viewport.width) / 2;
        element.scrollTo({ left: element.scrollLeft + offset, behavior: 'instant' });
      }
      syncEdges();
    };
    // The mobile settings tab initially has no layout. Reveal its active
    // template when the row becomes visible as well as on selection.
    const observer = new ResizeObserver(revealSelection);
    observer.observe(element);
    element.addEventListener('scroll', syncEdges, { passive: true });
    revealSelection();
    return () => {
      element.removeEventListener('scroll', syncEdges);
      observer.disconnect();
    };
  }, [selected, choices, syncEdges]);

  // Changing only the selected template doesn't change the stills.
  const latestScene = useEffectEvent(() => scene);
  useEffect(() => {
    const current = latestScene();
    let cancelled = false;
    const targets = row.current!.querySelectorAll('canvas');
    const images = new Map<string, HTMLImageElement>();
    async function paint() {
      await document.fonts.load('400 120px Anton');
      for (const [i, tpl] of choices.entries()) {
        if (cancelled) return;
        const canvas = targets[i]!;
        const ctx = canvas.getContext('2d')!;
        const f = representativeFrame(tpl.id);
        const stillScene = tpl.id === current.templateId ? current :
          { ...current, templateId: tpl.id, credits: undefined, ...localCopy[tpl.id] };
        if (photos.length < MIN_PHOTOS) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          continue;
        }
        for (const { id } of tpl.assetsAt(f, stillScene)) {
          if (images.has(id)) continue;
          const img = new Image();
          img.src = photos.find(p => p.id === id)!.thumb;
          await img.decode();
          if (cancelled) return;
          images.set(id, img);
        }
        ctx.save();
        const stage = stageFor(tpl);
        const scale = Math.max(canvas.width / stage.width, canvas.height / stage.height);
        ctx.translate((canvas.width - stage.width * scale) / 2, (canvas.height - stage.height * scale) / 2);
        ctx.scale(scale, scale);
        tpl.draw(ctx, f, stillScene, id => images.get(id)!);
        ctx.restore();
      }
    }
    void paint().catch(() => { /* A revoked thumbnail can disappear while leaving or editing. */ });
    return () => { cancelled = true; };
  }, [photos, choices, scene.templateId, scene.title, scene.subtitle, scene.pairGroups, scene.credits]);
  return (
    <>
    <p className={css.selectedName} aria-live="polite">
      <span>{locale === 'en' ? 'Selected template' : locale === 'ja' ? '選択中のテンプレート' : locale === 'zh-Hans' ? '当前模板' : '目前選擇'}</span>
      <strong>{templateName(locale, t, selected)}</strong>
      <span>{minimumHint(selected, locale)}</span>
    </p>
    <TemplateFilters value={filters} onChange={setFilters} locale={locale} compact />
    <div className={css.picker}>
      <button
        className={css.arrow}
        type="button"
        disabled={disabled || !edges.left}
        aria-label="向左查看更多模板"
        title="向左查看更多模板"
        onClick={() => scrollRow(-1)}
      >
        ‹
      </button>
      <div ref={row} role="group" aria-label={t.templatePicker} className={css.rail}>
        {!choices.length && <output>沒有符合的模板，請清除篩選</output>}
        {choices.map(tpl => {
          const { id } = tpl;
          const stage = stageFor(tpl);
          return (
            <button key={id} type="button" title={minimumHint(id, locale)} disabled={disabled} aria-pressed={id === selected} onClick={event => {
              // Mouse selection should leave Space available for preview playback.
              // Keyboard activation keeps focus on the template for navigation.
              if (event.detail > 0 && window.matchMedia('(min-width: 951px)').matches) event.currentTarget.blur();
              onSelect(id);
            }}>
              <canvas aria-hidden="true" width={Math.round(stage.width * 192 / stage.height)} height={192} />
              <span>{templateName(locale, t, id)}</span>
            </button>
          );
        })}
      </div>
      <button
        className={css.arrow}
        type="button"
        disabled={disabled || !edges.right}
        aria-label="向右查看更多模板"
        title="向右查看更多模板"
        onClick={() => scrollRow(1)}
      >
        ›
      </button>
      <span className={css.hint} aria-hidden="true">{edges.left || edges.right ? '可左右滑動查看更多模板' : ''}</span>
    </div>
    </>
  );
}
