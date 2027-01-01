import { useCallback, useLayoutEffect } from 'react';
import FramingDialog from './FramingDialog';
import { mediaCountHint, mediaRangeHint, minimumHint, referenceSeconds } from './media-hint';
import { requiredMedia } from '../../templates/media-requirements';
import { mediaUsage } from '../../templates/media-usage';
import { isFixedMusicTemplate } from '../../templates/fixed-music';
import { mixedPhotoCapacity } from '../../templates/media-capacity';
import { editorTemplate } from '../../templates/editor-template';
import { type CSSProperties, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { exportDimensions, exportQualityEstimate, exportVideoBitrate, type ExportQuality } from '../../core/export-size';
import { formatDurationClock } from '../../core/duration';
import { FPS, MIN_PHOTOS } from '../../core/timeline';
import { LOCALE_PATH, type Dictionary, type Locale, fill } from '../../i18n';
import { readTimelineAudio, type TimelineAudio } from '../../media/timeline-audio';
import type { Hold } from '../../render/preview-player';
import { stageFor, type PhotoFraming, type Scene, type Template, type TemplateId, type VideoEdit } from '../../templates/contract';
import { fieldLabels } from '../field-labels';
import { getTemplateLimit } from '../template-limits';
import { pairLabel } from '../../templates/pair-groups';
import { offered, templates } from '../../templates/registry';
import type { Photo, EditorState } from '../editor-state';
import { cinemaProfileIndex, cinemaYears } from '../../templates/cinema';
import type { CinemaCopy } from '../../templates/contract';
import { CinemaCopyFields, DEFAULT_CINEMA_COPY } from './CinemaCopyMode';
import Icon from '../Icon';
import AlertDialog, { ALERT_ROW, returnTarget } from '../AlertDialog';
import { editorScene } from '../editor-scene';
import { VIDEO_FILE_NAME } from '../../platform/share';
import { type Adjustment, controls, preset, reshuffle } from '../../templates/adjustments';
import { fixedTrackLabel, LengthMusic, TimingDetails } from './LengthMusic';
import { selectedSoundtrack } from '../../media/soundtrack';
import { selectedSoundtrackAvailable } from '../../media/audio-availability';
import { templateName } from '../template-names';
import AdjustmentSheet, { type Panel } from './AdjustmentSheet';
import css from './editor.module.css';
import { dismissSheet, EditorSheet } from './EditorSheet';
import { ExportBar, ExportOverlay } from './ExportScreen';
import PreviewCanvas from './PreviewCanvas';
import TemplatePicker from './TemplatePicker';
import { frameTimecode, renderedTimeline, videoSlotHints } from './timeline-model';
import PhotoGrid from './PhotoGrid';
import ExportQualityEstimate, { sizeRangeLabel } from './ExportQualityEstimate';
import summaryCss from './media-summary.module.css';

/** An icon alone: a word under it would reach the template's heading. The hit area is 44 px. */
function Tool({ label, onClick, children }: { label: string; onClick: (button: HTMLElement) => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(event) => onClick(event.currentTarget)}
      className="focus-inset pointer-events-auto grid size-11 place-items-center rounded-full"
    >
      {children}
    </button>
  );
}

function formatMessage(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => String(values[key] ?? ''));
}

function localDateStamp(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function RemovalOffer({ t, onUndo, onExpire }: { t: Dictionary; onUndo: () => void; onExpire: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onExpire, 6000);
    return () => window.clearTimeout(timer);
  }, [onExpire]);
  return <div className={css.removalOffer} role="status" data-testid="editor-undo-bar">
    <span>{t.photoRemoved}</span>
    <button type="button" onClick={onUndo}>{t.undo}</button>
  </div>;
}

function TextInspector({ t, fields, title, subtitle, disabled, onSetText, onSetCinemaCopy, cinema, cinemaCopy, creditsEditor, creditsPrimary = false }: {
  cinema: boolean;
  cinemaCopy?: CinemaCopy;
  creditsEditor?: ReactNode;
  creditsPrimary?: boolean;
  t: Dictionary;
  fields: Partial<{ title: string; subtitle: string }>;
  title: string;
  subtitle: string;
  disabled: boolean;
  onSetText: (title: string, subtitle: string) => void;
  onSetCinemaCopy: (value: CinemaCopy) => void;
}) {
  return (
    <section id="editor-text-section" className={css.textInspector} aria-label={t.textPanel}>
      <h2>{t.textPanel}</h2>
      <p className={css.textLocationHint}>{t.textLocationHint}</p>
      {!cinema && fields.title !== undefined && <InspectorTextField
        t={t} label={fields.title || t.titleLabel} value={title} disabled={disabled}
        onCommit={value => onSetText(value, subtitle)} />}
      {fields.subtitle !== undefined && <InspectorTextField
        t={t} label={fields.subtitle || t.subtitleLabel} value={subtitle} disabled={disabled}
        onCommit={value => onSetText(title, value)} />}
      {cinema && <CinemaCopyFields t={t} value={cinemaCopy ?? DEFAULT_CINEMA_COPY}
        titlePlaceholder={/^\d{4}$/u.test(title.trim()) ? `${title.trim()} RECAP` : title}
        disabled={disabled} onChange={onSetCinemaCopy} />}
      {creditsEditor && creditsPrimary && <div className="mt-3 text-sm">{creditsEditor}</div>}
      {creditsEditor && !creditsPrimary && <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold">{t.creditsHeading}</summary>
        {creditsEditor}
      </details>}
    </section>
  );
}

function InspectorTextField({ t, label, value, disabled, onCommit }: {
  t: Dictionary;
  label: string;
  value: string;
  disabled: boolean;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const id = useId();
  useEffect(() => setDraft(value), [value]);
  return (
    <div className={css.textField}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        aria-label={label}
        value={draft}
        disabled={disabled}
        onChange={event => setDraft(event.currentTarget.value)}
        onBlur={() => { if (draft !== value) onCommit(draft); }}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) event.currentTarget.blur();
        }}
      />
      <button type="button" disabled={disabled || draft.length === 0} aria-label={t.clearField.replace("{label}", label)}
        onClick={() => { setDraft(''); if (value) onCommit(''); }}>
        <Icon name="cross" className="size-4" />
      </button>
    </div>
  );
}

type TimelinePlaybackUI = {
  seek: HTMLInputElement | null;
  time: HTMLSpanElement | null;
  marker: HTMLDivElement | null;
  scrubber: HTMLInputElement | null;
};
type TimelinePlaybackElement = keyof TimelinePlaybackUI;

function MediaDock({ t, samplePreview, template, scene, lockAtMinimum, photos, spans, used, countLabel, included, minimum, total, frame, playing, track, disabled, setPlaybackElement, onReplace, onReorder, onRemove, onSeek, onToggle, onAdd, canAdd, onFrame, appended }: {
  t: Dictionary;
  template: Template;
  scene: Scene;
  photos: readonly Photo[];
  onAdd: () => void;
  canAdd: boolean;
  onFrame: (id: string) => void;
  appended: boolean;
  spans: ReturnType<typeof renderedTimeline>;
  used: number;
  samplePreview: boolean;
  countLabel: string;
  included: ReadonlySet<number>;
  minimum: number;
  lockAtMinimum: boolean;
  total: number;
  frame: number;
  playing: boolean;
  disabled: boolean;
  track?: string;
  setPlaybackElement: (key: TimelinePlaybackElement, element: TimelinePlaybackUI[TimelinePlaybackElement]) => void;
  onReplace: (index?: number) => void;
  onReorder: (from: string, to: string) => void;
  onRemove: (id: string) => void;
  onSeek: (frame: number) => void;
  onToggle: () => void;
}) {
  const [detailed, setDetailed] = useState(false);
  const videoHints = useMemo(() => videoSlotHints(template, scene), [template, scene]);
  const grid = useRef<HTMLDivElement>(null);
  const previousCount = useRef(photos.length);
  useLayoutEffect(() => {
    const added = appended && previousCount.current < photos.length;
    previousCount.current = photos.length;
    if (added) grid.current?.querySelector('[data-photo-index="' + (photos.length - 1) + '"]')?.scrollIntoView({ block: 'nearest' });
  }, [appended, photos.length]);
  const safeTotal = Math.max(total, 1);
  const progress = Math.max(0, Math.min(100, frame / Math.max(1, safeTotal - 1) * 100));
  const photoById = useMemo(() => new Map(photos.map((photo, index) => [photo.id, { photo, index }])), [photos]);
  const [hover, setHover] = useState<{ span: typeof spans[number]; x: number; y: number }>();
  const hovered = hover && spans.includes(hover.span) ? photoById.get(hover.span.id) : undefined;
  const laneCount = Math.max(1, ...spans.map(span => span.lane + 1));
  const laneHeight = 18;
  const timelineWidth = Math.max(900, safeTotal / FPS * 48);
  const pixelPerSecond = timelineWidth / (safeTotal / FPS);
  return (
    <section className={css.mediaDock} aria-label={t.replaceMedia} data-testid="editor-media-dock">
      <div className={css.mediaBar}>
        <div className={css.mediaTools}>
          <button type="button" disabled={disabled} onClick={() => onReplace()} aria-label={t.batchReplace} className={css.batchReplace}>
            <Icon name="squares" />{t.batchReplace}
          </button>
          <span aria-live="polite">{photos.length < minimum
            ? fill(t.mediaNeedMore, minimum - photos.length)
            : used < photos.length ? formatMessage(t.mediaPlacedSummary, { used, total: photos.length, omitted: photos.length - used })
            : countLabel}</span>
        </div>
        <div className={css.playBar}>
          <button type="button" aria-label={t.playPauseLabel} disabled={disabled || !total} onClick={onToggle}>
            {playing ? <span aria-hidden="true" className={css.pauseGlyph} /> : <Icon name="play" filled className="size-4" />}
          </button>
          <input type="range" aria-label={t.previewPosition} disabled={disabled || !total} min={0} max={safeTotal - 1}
            ref={node => setPlaybackElement('seek', node)} defaultValue={frame}
            onChange={event => onSeek(Number(event.currentTarget.value))}
            style={{ '--played': progress + '%' } as CSSProperties} />
          <span ref={node => setPlaybackElement('time', node)}>{frameTimecode(frame)}</span>
          <span className={css.timelineDivider}>/</span>
          <span>{frameTimecode(safeTotal)}</span>
        </div>
        <button type="button" className={css.modeToggle} aria-expanded={detailed}
          onClick={() => { setHover(undefined); setDetailed(!detailed); }}>
          {detailed ? <Icon name="squares" className="size-4" /> : <svg viewBox="0 0 18 18" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M2 5h14M2 9h7m3 0h4M2 13h14M6 2v14" /></svg>}
          {detailed ? t.collapseTimeline : t.templateTimeline}
        </button>
      </div>
      <div ref={grid} hidden={detailed} className={css.gridScroll}>
        <PhotoGrid {...{ t, samplePreview, photos, spans, minimum, lockAtMinimum, included, disabled, onReplace, onRemove, onReorder, onFrame, onAdd, canAdd, videoHints }} />
      </div>
      {detailed && (
          <div className={css.actualTimeline}>
        <strong>{t.actualTimeline}</strong>
            <p className={css.timelineHelp}>{t.timelineHelp}</p>
        <div className={css.timelineScroll} onScroll={() => setHover(undefined)}>
          <div className={css.actualTimelineContent} style={{ width: timelineWidth }}>
            <div className={css.timelineRuler} aria-hidden="true">
              {Array.from({ length: 9 }, (_, index) => <span key={index}>{frameTimecode(Math.round(safeTotal * index / 8))}</span>)}
            </div>
            <div className={css.timelineLanes} style={{ height: laneCount * laneHeight, '--second-width': pixelPerSecond + 'px' } as CSSProperties} data-testid="rendered-timeline">
              {spans.map(span => {
                const entry = photoById.get(span.id);
                const label = entry ? String(entry.index + 1) : t.mediaItem;
                return <span key={span.id + ':' + span.start} className={css.timelineSegment}
                  data-photo-index={entry?.index}
                  data-start-frame={span.start}
                  data-end-frame={span.end}
                  style={{ left: (span.start / safeTotal * 100) + '%', width: ((span.end - span.start) / safeTotal * 100) + '%', top: span.lane * laneHeight }}>
                  {entry && (span.end - span.start) * timelineWidth / safeTotal >= 21 && label}
                </span>;
              })}
              <div ref={node => setPlaybackElement('marker', node)} className={css.timelinePlayhead} style={{ left: progress + '%' }} aria-hidden="true" />
              <input type="range" aria-label={t.timelinePosition} disabled={disabled} min={0} max={safeTotal - 1}
                ref={node => {
                  setPlaybackElement('scrubber', node);
                  if (node) node.value = String(Math.min(frame, safeTotal - 1));
                }}
                defaultValue={Math.min(frame, safeTotal - 1)} onChange={event => onSeek(Number(event.currentTarget.value))}
                onPointerMove={event => {
                  if (event.pointerType === 'touch' || event.buttons) return;
                  // The range control covers every lane, including one-frame clips.
                  const rect = event.currentTarget.getBoundingClientRect();
                  const lane = Math.floor((event.clientY - rect.top) / laneHeight);
                  const at = (event.clientX - rect.left) * safeTotal / rect.width;
                  const span = spans.find(item => item.lane === lane && item.start <= at && at < item.end);
                  setHover(span ? { span, x: event.clientX, y: rect.top + lane * laneHeight } : undefined);
                }}
                onPointerLeave={() => setHover(undefined)}
                onPointerDown={() => setHover(undefined)}
                className={css.timelineScrubber} style={{ '--played': progress + '%' } as CSSProperties} />
            </div>
            {hover && hovered && (
              <div className={css.clipHint} role="tooltip" style={{ left: `clamp(142px, ${hover.x}px, 100vw - 142px)`, top: hover.y }}>
                {/* oxlint-disable-next-line nextjs/no-img-element -- already decoded local thumbnail. */}
                <img src={hovered.photo.thumb} alt="" />
                <div>
                  <strong>{hovered.index + 1} · {hovered.photo.name}</strong>
                  <span>{frameTimecode(hover.span.start)} – {frameTimecode(hover.span.end)}</span>
                </div>
              </div>
            )}
            {track && <div className={css.timelineAudio}>
              <Icon name="music" className="size-4 shrink-0" />
              <span>{track}</span>
              <div aria-hidden="true" className={css.audioWave} />
            </div>}
          </div>
        </div>
      </div>
      )}
    </section>
  );
}

/** The editor. It stays in place under an export, so the preview and the button do not move. */
export default function EditorScreen({
  locale,
  t,
  photos,
  quality,
  onQualityChange,
  exportName,
  onExportNameChange,
  openExportOnReturn,
  onExportSettingsOpened,
  onExportSettingsOpenChange,
  appended,
  samplePreview,
  onReplaceTrialMedia,
  importing,
  draftSaveStatus,
  importProgress,
  onCancelImport,
  scene,
  adjustments,
  musicDisabled,
  onMusicDisabled,
  onAdjust,
  onAudio,
  covered,
  percent,
  onAdd,
  onReplace,
  onReorder,
  deletionMinimum,
  onRemove,
  removedId,
  onUndoRemoval,
  onRemovalExpire,
  onFramePhoto,
  onVideoEdit,
  onOpenPhotos,
  onOpenPairs,
  onEditTitle,
  creditsEditor,
  onSetText,
  onSetCinemaCopy,
  onSelectCinemaYear,
  onTemplate,
  onClose,
  onMake,
  onCancel,
}: {
  locale: Locale;
  t: Dictionary;
  photos: readonly Photo[];
  quality: ExportQuality;
  onQualityChange: (quality: ExportQuality) => void;
  exportName: string;
  onExportNameChange: (name: string) => void;
  openExportOnReturn: boolean;
  onExportSettingsOpened: () => void;
  onExportSettingsOpenChange: (open: boolean) => void;
  appended: boolean;
  samplePreview: boolean;
  onReplaceTrialMedia: () => void;
  importing: boolean;
  draftSaveStatus: { state: 'saving' | 'saved' | 'failed' | 'pending'; label: string };
  importProgress: { done: number; total: number } | null;
  onCancelImport: () => void;
  scene: Scene;
  adjustments: EditorState['adjustments'];
  musicDisabled: boolean;
  onMusicDisabled: (disabled: boolean) => void;
  onAudio: (audio?: TimelineAudio) => void;
  onAdjust: (value: Adjustment) => void;
  /** A sheet, a text mode or an alert is in front. */
  covered: boolean;
  /** `null` unless an export is running. */
  percent: number | null;
  onAdd: () => void;
  onReplace: (index?: number) => void;
  onReorder: (from: string, to: string) => void;
  deletionMinimum: number;
  onRemove: (id: string) => void;
  removedId: string | null;
  onUndoRemoval: () => void;
  onRemovalExpire: () => void;
  onFramePhoto: (id: string, framing: PhotoFraming) => void;
  onVideoEdit: (id: string, videoEdit: VideoEdit) => void;
  onOpenPhotos: () => void;
  onOpenPairs: () => void;
  onEditTitle: () => void;
  creditsEditor?: ReactNode;
  onSetText: (title: string, subtitle: string) => void;
  onSetCinemaCopy: (value: CinemaCopy) => void;
  onSelectCinemaYear: (year: string) => void;
  onTemplate: (id: TemplateId) => void;
  onClose: (button: HTMLElement) => void;
  onMake: (quality: ExportQuality, name: string) => void;
  onCancel: () => void;
}) {
  const exporting = percent !== null;
  const locked = exporting || importing;

  const audioInput = useRef<HTMLInputElement>(null);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const audioRequest = useRef(0);
  useEffect(() => () => { audioRequest.current++; }, []);
  async function selectAudio(file: File) {
    const request = ++audioRequest.current;
    setLoadingAudio(true);
    setAudioError(false);
    try {
      const audio = await readTimelineAudio(file);
      if (audioRequest.current === request) onAudio(audio);
    } catch {
      if (audioRequest.current === request) setAudioError(true);
    } finally {
      if (audioRequest.current === request) setLoadingAudio(false);
    }
  }
  const missing = Math.max(0, (scene.templateId === 'timeline' ? MIN_PHOTOS : 1) - photos.length);
  const id = scene.templateId;
  const adjustment = adjustments[id];
  const textFields = fieldLabels(id, t);
  const showTitleTool = textFields === undefined ? id !== 'timeline' : Object.keys(textFields).length > 0;
  const inspectorFields = creditsEditor
    ? { title: t.creditsYear, ...(id === 'year-finale' ? { subtitle: t.subtitleLabel } : {}) }
    : textFields ?? { title: t.titleLabel, subtitle: t.subtitleLabel };
  const empty = id === 'pairs' ? scene.pairGroups?.findIndex(group => !group.length) ?? -1 : -1;
  const [panel, setPanel] = useState<Panel | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const previousTemplate = useRef(id);
  const [templateNotice, setTemplateNotice] = useState(false);
  useEffect(() => {
    if (previousTemplate.current === id) return;
    previousTemplate.current = id;
    setTemplateNotice(true);
    const timer = window.setTimeout(() => setTemplateNotice(false), 3500);
    return () => window.clearTimeout(timer);
  }, [id]);
  const [exportSettingsOpen, setExportSettingsOpen] = useState(false);
  useEffect(() => onExportSettingsOpenChange(exportSettingsOpen), [exportSettingsOpen, onExportSettingsOpenChange]);
  const [cancelExportOpen, setCancelExportOpen] = useState(false);
  useEffect(() => {
    if (!openExportOnReturn) return;
    setExportSettingsOpen(true);
    onExportSettingsOpened();
  }, [openExportOnReturn, onExportSettingsOpened]);
  const exportTrigger = useRef<HTMLButtonElement | null>(null);
  const generatedExportName = useRef<string | null>(null);
  const exportSettingsWasOpen = useRef(false);
  const requestExport = (trigger: HTMLButtonElement) => {
    exportTrigger.current = trigger;
    if (!exportName.trim() || exportName === generatedExportName.current) {
      const nextDefault = `${templateName(locale, t, id)}-${localDateStamp()}`;
      generatedExportName.current = nextDefault;
      onExportNameChange(nextDefault);
    }
    setExportSettingsOpen(true);
  };
  const [pickerMounted, setPickerMounted] = useState(false);
  const [original, compare] = useState(false);
  const [notice, setNotice] = useState(0);
  const [profileSeek, setProfileSeek] = useState(0);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const sheet = useRef<HTMLElement>(null);
  const spec = controls[id];
  const value = panel?.value ?? adjustment;
  const active = original ? undefined : value;
  const preview = useMemo(() => editorScene(scene, active), [scene, active]);
  const tpl = useMemo(() => editorTemplate(templates[id], preview), [id, preview]);
  const soundtrackIsAvailable = selectedSoundtrackAvailable(preview, tpl);
  const timelineTrack = !musicDisabled && soundtrackIsAvailable && selectedSoundtrack(preview, tpl)
    ? preview.localAudio?.name ?? fixedTrackLabel(id, active, !!tpl.soundtrack, t)
    : undefined;
  const photoLimit = getTemplateLimit(id, value).max;
  const nativeSeconds = referenceSeconds(templates[id]);
  const fixedMusic = isFixedMusicTemplate(id, value?.variant);
  const maxSeconds = Number((fixedMusic ? nativeSeconds : Math.max(60, nativeSeconds)).toFixed(2));
  const spans = useMemo(() => importing || missing ? [] : renderedTimeline(tpl, preview), [importing, missing, tpl, preview]);
  const { used, reused, repeats, indices } = useMemo(() => mediaUsage(tpl, preview, spans), [tpl, preview, spans]);
  const included = useMemo(() => new Set(indices), [indices]);
  const selectedVideoCount = photos.filter(photo => (photo.videoSeconds ?? 0) > 0).length;
  const usedVideoCount = indices.filter(index => (photos[index]?.videoSeconds ?? 0) > 0).length;
  const selectedCountHint = mediaCountHint(t, 'selected', photos.length - selectedVideoCount, selectedVideoCount);
  const usedCountHint = mediaCountHint(t, 'used', used - usedVideoCount, usedVideoCount);
  const extraStills = useMemo(() => importing ? undefined : mixedPhotoCapacity(id, preview, active), [importing, id, preview, active]);
  const mixedPhotoHint = extraStills === undefined ? undefined : t.mediaMixedPhotoCapacity.replace('{photos}', String(extraStills));
  const rangeHint = mediaRangeHint(id, t, value, selectedVideoCount > 0);
  const omitted = photos.length - used;
  const usageNotice = [
    omitted > 0 && fill(t.omittedMediaStatus, omitted),
    reused > 0 && formatMessage(t.reusedMediaStatus, { n: reused, repeats }),
  ].filter(Boolean).join(' · ');
  const required = useMemo(() => requiredMedia(preview, samplePreview), [preview, samplePreview]);
  const shortfall = Math.max(0, required - photos.length);
  const excess = Math.max(0, photos.length - photoLimit);
  const overCapacity = excess > 0;
  const addLabel = formatMessage(t.addMediaCount, { n: shortfall });
  const outputRequirement = formatMessage(t.exportMediaRequired, { required, shortfall });
  const overCapacityMessage = fill(t.overCapacity, excess);

  const count = fill(t.mediaCount, photos.length);
  const unavailableLabel = t.audioNotIncluded;

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(0), 1100);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function open(mode: Panel['mode'], button: HTMLButtonElement) {
    trigger.current = button;
    setPanel({ mode, value: adjustment ?? preset(id) });
  }

  function close(save: boolean) {
    if (!panel) return;
    dismissSheet(sheet.current, () => {
      if (save) onAdjust(panel.value);
      setPanel(null);
      requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    });
  }

  function swipe(step: number) {
    if (panel || exporting || importing) return;
    const index = offered.findIndex(item => item.id === id);
    const next = index < 0
      ? (step > 0 ? 0 : offered.length - 1)
      : (index + step + offered.length) % offered.length;
    onTemplate(offered[next]!.id);
  }
  const seconds = Math.round(tpl.durationFor(Math.max(photos.length, MIN_PHOTOS)));
  const [framingId, setFramingId] = useState<string | null>(null);
  const framingPhoto = framingId ? photos.find(photo => photo.id === framingId) : undefined;
  const obscured = covered || !!framingPhoto || exportSettingsOpen;
  const hold: Hold = exporting ? 'frozen' : obscured || importing ? 'covered' : 'none';
  useEffect(() => {
    if (exportSettingsWasOpen.current && !exportSettingsOpen && !exporting) exportTrigger.current?.focus({ preventScroll: true });
    exportSettingsWasOpen.current = exportSettingsOpen;
  }, [exportSettingsOpen, exporting]);
  const totalFrames = tpl.frames(photos.length);
  const landscape = tpl.stage && tpl.stage.width > tpl.stage.height;
  const exportPreviewWarning = t.previewQuality.replace('{quality}', quality === 2160 ? '4K' : quality + 'p');
  const outputSize = exportDimensions(stageFor(tpl), quality);
  const has4KSource = photos.some(photo => Math.max(photo.width, photo.height) >= 3840);
  const hasVideo = photos.some(photo => !!(photo.videoOriginal || photo.motion));
  const stage = stageFor(tpl);
  const qualityEstimate = <ExportQualityEstimate locale={locale} t={t} stage={stage} quality={quality}
    durationSeconds={totalFrames / FPS} withAudio={!!timelineTrack} has4KSource={has4KSource} hasVideo={hasVideo} />;
  const qualityOptionLabel = (option: ExportQuality) => {
    const estimate = exportQualityEstimate(stage, option, totalFrames / FPS, exportVideoBitrate(option), !!timelineTrack, hasVideo);
    const name = option === 2160 ? '4K' : `${option}p`;
    const size = sizeRangeLabel(estimate.estimatedMinBytes, estimate.estimatedMaxBytes);
    return formatMessage(t.exportQualityOption, { quality: name, size });
  };
  const qualityPicker = (
    <div className={css.qualityControl}>
      <label className={css.quality}>
        畫質
        <select aria-label="匯出畫質" value={quality} disabled={locked}
          onChange={event => onQualityChange(event.target.value === '2160' ? 2160 : event.target.value === '1080' ? 1080 : 720)}>
          <option value="720">{qualityOptionLabel(720)}</option>
          <option value="1080">{qualityOptionLabel(1080)}</option>
          <option value="2160">{qualityOptionLabel(2160)}</option>
        </select>
      </label>
    </div>
  );
  const editorFrame = useRef<HTMLDivElement>(null);
  function scrollEditorSection(sectionId: string) {
    editorFrame.current?.querySelector<HTMLElement>('#' + sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const playheadFrame = useRef(0);
  const playbackUI = useRef<TimelinePlaybackUI>({ seek: null, time: null, marker: null, scrubber: null });
  const setPlaybackElement = useCallback((key: TimelinePlaybackElement, element: TimelinePlaybackUI[TimelinePlaybackElement]) => {
    playbackUI.current[key] = element as never;
  }, []);
  const [playing, setPlaying] = useState(true);
  const [seekRequest, setSeekRequest] = useState<{ frame: number }>();
  const handlePlayingChange = useCallback((next: boolean) => {
    setPlaying(next);
  }, []);
  const [toggleRequest, setToggleRequest] = useState(0);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 951px)');
    const mountOnDesktop = () => {
      if (desktop.matches) setPickerMounted(true);
    };
    mountOnDesktop();
    desktop.addEventListener('change', mountOnDesktop);
    return () => desktop.removeEventListener('change', mountOnDesktop);
  }, []);

  useEffect(() => {
    playheadFrame.current = Math.min(playheadFrame.current, totalFrames - 1);
  }, [totalFrames]);

  // Only touch the thumbnail DOM when the visible set changes, not on every animation frame.
  const highlight = useMemo(() => {
    const indices = new Map(photos.map((photo, index) => [photo.id, index]));
    let last = '';
    return (frame: number) => {
      const active = spans.filter(span => span.start <= frame && frame < span.end).map(span => indices.get(span.id));
      const key = active.join(',');
      const root = editorFrame.current;
      if (!root || key === last) return;
      last = key;
      root.querySelectorAll('[data-photo-index][data-active]').forEach(node => node.removeAttribute('data-active'));
      for (const index of active) root.querySelector('[data-photo-index="' + index + '"]')?.setAttribute('data-active', 'true');
    };
  }, [spans, photos]);
  useLayoutEffect(() => {
    editorFrame.current?.querySelectorAll('[data-photo-index][data-active]').forEach(node => node.removeAttribute('data-active'));
    highlight(playheadFrame.current);
  }, [highlight]);

  function syncTimelineFrame(frame: number, total: number) {
    const safeTotal = Math.max(total, 1);
    const safeFrame = Math.min(Math.max(frame, 0), safeTotal - 1);
    const progress = Math.max(0, Math.min(100, safeFrame / Math.max(1, safeTotal - 1) * 100));
    const ui = playbackUI.current;
    highlight(safeFrame);
    if (ui.seek) {
      ui.seek.value = String(safeFrame);
      ui.seek.style.setProperty('--played', progress + '%');
    }
    if (ui.time) ui.time.textContent = frameTimecode(safeFrame);
    if (ui.marker) ui.marker.style.left = progress + '%';
    if (ui.scrubber) {
      ui.scrubber.max = String(safeTotal - 1);
      ui.scrubber.value = String(safeFrame);
      ui.scrubber.style.setProperty('--played', progress + '%');
    }
  }

  useEffect(() => {
    if (obscured || exporting || importing) return;
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape' && panel) close(false);
      if (panel) return;
      if (window.matchMedia('(min-width: 951px)').matches && event.code === 'Space') {
        const target = event.target;
        if (target instanceof Element && target.closest('input, textarea, select, button, [contenteditable="true"], [role="dialog"], dialog')) return;
        event.preventDefault();
        if (!event.repeat) setToggleRequest(value => value + 1);
        return;
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const tooFew = (
    <>
      <div aria-hidden="true" className="absolute inset-0 bg-black" />
      <div aria-hidden="true" className="absolute inset-0 grid grid-cols-2 grid-rows-2 gap-0.5 opacity-30">
        {photos.slice(0, 4).map((photo) => (
          // oxlint-disable-next-line nextjs/no-img-element -- the photo is a local blob URL, which next/image cannot optimise
          <img key={photo.id} src={photo.thumb} alt="" className="size-full min-h-0 object-cover" />
        ))}
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <Icon name="image" className="size-8.5 opacity-85" />
        <p className="mt-2.5 text-base font-medium tabular-nums">{fill(t.needMoreToPreview, missing)}</p>
        <p className="mt-1 text-[13px] text-white/80">{id === 'timeline' ? t.timelineRange : minimumHint(id, locale, value) ?? t.range}</p>
        {shortfall > 0 && <p className="mt-1 max-w-[90%] text-xs text-white/65">{outputRequirement}</p>}
        <button
          type="button"
          disabled={importing}
          onClick={onAdd}
          className="mt-4 flex h-11 items-center gap-1.5 rounded-full bg-white px-4 text-[15px] font-semibold text-black"
        >
          <Icon name="plus" className="size-4.5" />
          {t.pickMore}
        </button>
      </div>
    </>
  );

  return (
    <>
    <div inert={obscured} aria-hidden={obscured || undefined} className={css.editor}>
      <div className={css.frame} ref={editorFrame} data-settings={settingsOpen} data-panel={panel?.mode}
        data-original={original || undefined} data-importing={importing || undefined}>
        <div className={css.stage} data-testid="editor-stage">
          <div className={css.movie} data-landscape={tpl.stage && tpl.stage.width > tpl.stage.height || undefined}>
            {missing > 0 ? tooFew : (
              <PreviewCanvas t={t} scene={preview} tpl={tpl} photos={photos} hold={hold} importing={importing}
                onCinemaYear={id === 'cinema' ? onSelectCinemaYear : undefined}
                profileSeek={profileSeek}
                onFrameChange={(frame, total) => {
                  playheadFrame.current = frame;
                  syncTimelineFrame(frame, total);
                }}
                onPlayingChange={handlePlayingChange}
                seekRequest={seekRequest}
                toggleRequest={toggleRequest}
                onCompare={compare} onSwipe={importing ? undefined : swipe} />
            )}
            {exporting && <ExportOverlay t={t} percent={percent} />}
            {original && <span className={css.stamp}>{t.original}</span>}
            {!!notice && !original && <output className={css.stamp}>{t.shuffleDone}</output>}
          </div>
          {!exporting && !panel && !importing && (
            <div className={css.header}>
              <Tool label={t.closeEditor} onClick={onClose}><Icon name="cross" /></Tool>
              <button className={css.meta} type="button" onClick={onOpenPhotos} aria-label={count}>
                <strong>{templateName(locale, t, id)}</strong>
                <span>{samplePreview ? t.sampleEdit : count}</span>
                {!samplePreview && <output
                  className={css.draftStatus}
                  data-state={draftSaveStatus.state}
                  data-testid="draft-save-status"
                  aria-live="polite"
                  title={draftSaveStatus.state === 'failed' ? t.draftSaveFailed : undefined}
                >{draftSaveStatus.label}</output>}
              </button>
              <Tool label={t.photos} onClick={onOpenPhotos}><Icon name="squares" className="size-5" /></Tool>
              {samplePreview ? (
                <button type="button" className={css.switchMedia} onClick={onReplaceTrialMedia} disabled={locked}>{t.replaceTrialMedia}</button>
              ) : photos.length < photoLimit && (
                <Tool label={t.addPhotos} onClick={onAdd}><Icon name="plus" /></Tool>
              )}
            </div>
          )}
        </div>
        <aside className={css.desktopInspector}>
          <div className={css.desktopControls} inert={locked || undefined}>
          <nav className={css.desktopSectionNav} aria-label={t.editorSections}>
            {showTitleTool && <button type="button" onClick={() => scrollEditorSection('editor-text-section')}>{t.textPanel}</button>}
            {!importing && <button type="button" onClick={() => scrollEditorSection('editor-template-section')}>{t.templatePicker}</button>}
            {!importing && id !== 'timeline' && <button type="button" onClick={() => scrollEditorSection('editor-music-section')}>{t.musicLabel}</button>}
          </nav>
          {templateNotice && <output className={css.templateNotice}>{t.templateSwitchNotice}</output>}
          {importProgress && <div className={css.importProgress} role="status" data-testid="progressive-import-progress">
            <div className={css.importProgressCopy}>
              <span>{t.preparingHeading}</span>
              <span className={css.importProgressCount}>{importProgress.done} / {importProgress.total}</span>
            </div>
            <div className={css.importProgressTrack} role="progressbar" aria-label={t.preparingHeading}
              aria-valuemin={0} aria-valuemax={importProgress.total} aria-valuenow={importProgress.done}>
              <span style={{ width: `${importProgress.total ? importProgress.done / importProgress.total * 100 : 0}%` }} />
            </div>
            <button type="button" data-testid="progressive-import-cancel" onClick={onCancelImport}>{t.cancel}</button>
          </div>}
          {id === 'keep-smiling' ? (
            <section className={css.textInspector}><h2>{t.perPhotoCaptions}</h2>{creditsEditor}</section>
          ) : showTitleTool && (
            <TextInspector key={id} cinema={id === 'cinema'} cinemaCopy={scene.cinemaCopy} creditsEditor={creditsEditor}
              creditsPrimary={id === 'credits' || id === 'end-roll' || id === 'year-finale'} t={t} fields={inspectorFields} title={scene.title} subtitle={scene.subtitle}
              disabled={exporting} onSetText={onSetText} onSetCinemaCopy={onSetCinemaCopy} />
          )}
          </div>
        <div className={css.dock} hidden={!!panel}>
          <div className={css.mobileTabs}>
            {!importing && <button type="button" disabled={locked} aria-pressed={!settingsOpen} onClick={() => setSettingsOpen(false)}>{t.mediaGrid}</button>}
            {showTitleTool && <button type="button" disabled={locked} onClick={onEditTitle}>{t.textPanel}</button>}
            {!importing && <button type="button" disabled={locked} aria-pressed={settingsOpen} onClick={() => { setPickerMounted(true); setSettingsOpen(true); }}>{t.templateMusicTab}</button>}
          </div>
          {templateNotice && <output className={css.mobileTemplateNotice}>{t.templateSwitchNotice}</output>}
          <div className={css.dockContent} data-settings={settingsOpen} inert={locked || undefined}>
          <div className={css.durationChoice} data-testid="media-range-summary" data-short={shortfall > 0 || overCapacity || omitted > 0}>
            <div className={summaryCss.content} aria-live="polite" data-testid="media-range-desktop-summary" aria-label={t.mediaRangeSummary}>
              <strong data-testid="cut-length" data-frames={totalFrames}>
                {formatMessage(t.durationWithSeconds, { n: formatDurationClock(totalFrames / FPS) })} · {omitted > 0 ? formatMessage(t.placedCount, { used, total: photos.length }) : count}{samplePreview && ` · ${t.sampleEdit}`}
              </strong>
              {usageNotice && <span className={summaryCss.usage}>{omitted > 0 ? fill(t.omittedMediaStatus, omitted) : t.repeatHint}</span>}
              {shortfall > 0 && <span className={summaryCss.alert}>{outputRequirement}</span>}
              {overCapacity && <span className={summaryCss.alert}>{overCapacityMessage}</span>}
              <details className={summaryCss.details}>
                <summary>{t.mediaDetails}</summary>
                <div>
                  <p>{rangeHint}</p>
                  <p>{selectedCountHint}</p>
                  <p>{usedCountHint}</p>
                  {usageNotice && <span data-testid="usage-notice">{formatMessage(t.placedCount, { used, total: photos.length })} · {usageNotice}</span>}
                  {mixedPhotoHint && <p>{mixedPhotoHint}</p>}
                  {id !== 'timeline' && <TimingDetails id={id} count={photos.length} duration={tpl.durationFor(photos.length)} capacity={selectedVideoCount ? undefined : photoLimit} maxSeconds={maxSeconds} paced={tpl.paced ? { ...tpl.paced, used } : undefined} value={preview.adjustment} t={t} />}
                  {!tpl.paced && !shortfall && !overCapacity && selectedVideoCount === 0 && <p>{fixedMusic ? t.reorderOrReplace : photos.length >= photoLimit ? t.templateAtLimit : totalFrames >= FPS * maxSeconds ? formatMessage(t.durationAtLimit, { n: maxSeconds }) : formatMessage(t.extendByAdding, { n: maxSeconds })}</p>}
                </div>
              </details>
            </div>
          </div>
          <div className={css.mobileSettings}>
          {!importing && pickerMounted && <div id="editor-template-section" className={css.editorTemplateSection}>
            <h2>{t.templatePicker}</h2>
            <TemplatePicker adjustments={adjustments} locale={locale} t={t} scene={scene} photos={photos} disabled={exporting} onSelect={onTemplate}>
            {id !== 'timeline' && <div id="editor-music-section" className={css.editorMusicSection}><LengthMusic id={id} value={preview.adjustment}
              soundtrackIsAvailable={soundtrackIsAvailable} unavailableLabel={unavailableLabel}
              musicDisabled={musicDisabled} onMusicDisabled={onMusicDisabled}
              disabled={exporting || !!missing} t={t} hasTrack={!!tpl.soundtrack} onAdjust={onAdjust} /></div>}
            </TemplatePicker>
          </div>}
          {id === 'year-finale' && (
            <fieldset className={css.tools} aria-label={t.variantStyles}>
              <button type="button" disabled={exporting || !!missing}
                aria-label={t.creditsVariant} aria-pressed={(value?.variant ?? 0) === 0}
                onClick={() => onAdjust({ ...(adjustment ?? preset(id)), variant: 0 })}>
                {t.creditsHeading}
              </button>
              <button type="button" disabled={exporting || !!missing}
                aria-label={t.yearTrend} aria-pressed={(value?.variant ?? 0) === 1}
                onClick={() => onAdjust({ ...(adjustment ?? preset(id)), variant: 1 })}>
                {t.yearTrend}
              </button>
            </fieldset>
          )}
          {id === 'cinema' && (
            <fieldset className={css.cinemaYears}>
              <legend>{t.recapYears}</legend>
              {cinemaYears.map((year, index) => (
                <button key={year} type="button" disabled={exporting || !!missing}
                  aria-label={String(year)} aria-pressed={cinemaProfileIndex(scene.title) === index}
                  onClick={() => {
                    onSelectCinemaYear(String(year));
                    setProfileSeek((value) => value + 1);
                  }}>
                  {photos[index]?.thumb && (
                    // oxlint-disable-next-line nextjs/no-img-element -- this is a local thumbnail blob URL.
                    <img src={photos[index]!.thumb} alt="" aria-hidden="true" />
                  )}
                  <span>{year}</span>
                </button>
              ))}
            </fieldset>
          )}
          {spec && (
            <div className={css.tools}>
              <button type="button" disabled={exporting || !!missing} onClick={e => open('tune', e.currentTarget)}>
                <Icon name="tune" />{t.adjust}
              </button>
              {id === 'timeline' && <button type="button" disabled={exporting || !!missing} onClick={e => open('speed', e.currentTarget)}
                aria-label={t.speed + ' ' + (value?.speed ?? 100) / 100 + '×'}>
                <Icon name="speed" />{(value?.speed ?? 100) / 100}×
              </button>}
              {id === 'timeline' && (
                <>
                  <input ref={audioInput} type="file" hidden accept="audio/*,video/*" onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (file) void selectAudio(file);
                  }} />
                  <button type="button" disabled={exporting || loadingAudio} onClick={() => audioInput.current?.click()}>
                    <Icon name="music" />{loadingAudio ? '…' : t.audioFile}
                  </button>
                </>
              )}
              {id === 'pairs' && (
                <button type="button" disabled={exporting || !!missing} onClick={onOpenPairs}>
                  <Icon name="squares" />{t.pairGroups}
                </button>
              )}
              {spec.shuffle && (
                <button type="button" disabled={exporting || !!missing} onClick={() => {
                  onAdjust(reshuffle(id, value ?? preset(id)));
                  setNotice(n => n + 1);
                }}>
                  <Icon name="shuffle" />{t.shuffle}
                </button>
              )}
            </div>
          )}
          {id === 'timeline' && audioError && <p role="alert" className="px-4 pt-2 text-sm">{t.audioFailed}</p>}
          {scene.localAudio && !exporting && (
            <div className="flex items-center gap-2 px-4 text-sm text-kit-text-2">
              <span className="min-w-0 flex-1 truncate">{scene.localAudio.name}</span>
              <button type="button" disabled={loadingAudio} aria-label={t.removeAudio} className="grid place-items-center"
                onClick={() => { onAudio(undefined); setAudioError(false); }}><Icon name="cross" className="size-4" /></button>
            </div>
          )}
          <section className={css.exportSummary} aria-label={t.videoInfo}>
            <h2>{t.videoInfo}</h2>
            <dl>
              <div><dt>{t.durationShort}</dt><dd>{formatMessage(t.durationWithSeconds, { n: formatDurationClock(totalFrames / FPS) })}</dd></div>
              <div><dt>{t.placed}</dt><dd>{fill(t.mediaCount, used)}</dd></div>
              <div><dt>{t.videoInfo}</dt><dd>{landscape ? t.landscape : t.portrait} · {outputSize.width} × {outputSize.height}</dd></div>
              <div><dt>{t.formatLabel}</dt><dd>MP4 · {FPS} fps</dd></div>
            </dl>
          </section>
          </div>
          </div>
          <div className={css.bottom}>
            {exporting ? <ExportBar t={t} percent={percent} onCancel={() => setCancelExportOpen(true)} /> : (
              <>
                {!missing && empty < 0 && qualityPicker}
                <span className={missing ? css.minimum : 'sr-only'} data-testid="duration">
                  {missing ? minimumHint(id, locale, value) ?? t.atLeast : fill(t.length, seconds)}
                </span>
                {!missing && empty >= 0 ? (
                  <button type="button" className={css.make} disabled={locked} onClick={onOpenPairs}>
                    {pairLabel(t.monthNames.split(' '), empty)} · {t.addPhotos}
                  </button>
                ) : (
                  <button type="button" className={css.make} data-return="make" disabled={locked || loadingAudio || overCapacity} onClick={event => shortfall ? onAdd() : overCapacity ? undefined : requestExport(event.currentTarget)}>
                    {shortfall ? addLabel : overCapacity ? overCapacityMessage : t.make}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        </aside>
        {!importing && (
          <MediaDock
            samplePreview={samplePreview}
            t={t} template={tpl} scene={preview} appended={appended} onAdd={onAdd} onFrame={setFramingId} canAdd={!samplePreview && photos.length < photoLimit}
            used={used}
            included={included}
            photos={photos}
            spans={spans}
            minimum={deletionMinimum} lockAtMinimum={id === 'portal'}
            total={totalFrames}
            frame={Math.min(playheadFrame.current, totalFrames - 1)}
            playing={playing}
            disabled={locked}
            track={timelineTrack}
            countLabel={count}
            setPlaybackElement={setPlaybackElement}
            onReplace={onReplace}
            onReorder={onReorder}
            onRemove={onRemove}
            onSeek={frame => {
              const target = Math.max(0, Math.min(totalFrames - 1, frame));
              playheadFrame.current = target;
              syncTimelineFrame(target, totalFrames);
              setSeekRequest({ frame: target });
            }}
            onToggle={() => setToggleRequest(value => value + 1)}
          />
        )}
        <header className={css.desktopTopbar}>
          {!exporting && !importing && <Tool label={t.closeEditor} onClick={onClose}><Icon name="cross" /></Tool>}
          <div className={css.desktopProjectName}>
            <strong>{templateName(locale, t, id)}</strong>
            <span>{count}</span>
            {!samplePreview && <output
              className={css.draftStatus}
              data-state={draftSaveStatus.state}
              data-testid="draft-save-status"
              aria-live="polite"
              title={draftSaveStatus.state === 'failed' ? t.draftSaveFailed : undefined}
            >{draftSaveStatus.label}</output>}
          </div>
          {!importing && <button type="button" className={css.desktopPhotoButton} disabled={locked} onClick={onOpenPhotos} aria-label={t.photos}>
            <Icon name="squares" />
            <span>{count}</span>
          </button>}
          {!importing && (samplePreview ? (
            <button type="button" className={css.switchMedia} onClick={onReplaceTrialMedia} disabled={locked}>{t.replaceTrialMedia}</button>
          ) : photos.length < photoLimit && (
            <button type="button" className={css.desktopAddButton} disabled={locked} onClick={onAdd} aria-label={t.addPhotos}>
              <Icon name="plus" />
            </button>
          ))}
          <div className={css.desktopTopbarSpacer} />
          {!exporting && empty < 0 && qualityPicker}
          {exporting ? <ExportBar t={t} percent={percent} onCancel={() => setCancelExportOpen(true)} /> : empty >= 0 ? (
            <button type="button" className={css.desktopExport} disabled={locked} onClick={onOpenPairs}>
              {pairLabel(t.monthNames.split(' '), empty)} · {t.addPhotos}
            </button>
          ) : (
            <button type="button" className={css.desktopExport} disabled={locked || loadingAudio || overCapacity} onClick={event => shortfall ? onAdd() : overCapacity ? undefined : requestExport(event.currentTarget)}>
              {shortfall ? addLabel : overCapacity ? overCapacityMessage : t.make}
            </button>
          )}
        </header>
        {panel && <AdjustmentSheet hasCues={scene.localAudio?.cues} ref={sheet} t={t} locale={locale} panel={panel} id={id} seconds={tpl.durationFor(photos.length)}
          onChange={value => setPanel({ ...panel, value })} onClose={close} />}
      </div>
    </div>
    {removedId && !covered && <RemovalOffer key={removedId} t={t} onUndo={onUndoRemoval} onExpire={onRemovalExpire} />}
    {exportSettingsOpen && <EditorSheet
      t={t}
      title={t.exportSettings}
      label={t.exportSettings}
      doneLabel={t.startExport}
      doneClassName={css.exportStart}
      centered
      keyboard
      onCancel={() => setExportSettingsOpen(false)}
      onSwipeClose={() => setExportSettingsOpen(false)}
      onDone={() => { setExportSettingsOpen(false); onMake(quality, exportName); }}
    >
      <div className={css.exportOptions} data-testid="editor-export-panel">
        <section className={css.exportMediaSummary} data-testid="media-range-summary" aria-label={t.mediaRangeSummary}>
          <h2>{t.mediaRangeSummary}</h2>
          <p><strong>{templateName(locale, t, id)}</strong> · {formatMessage(t.durationWithSeconds, { n: formatDurationClock(totalFrames / FPS) })} · {count}{samplePreview ? ` · ${t.sampleEdit}` : ''}</p>
          <details>
            <summary>{t.mediaDetails}</summary>
            <div className={css.exportMediaDetails}>
              <p>{rangeHint}</p>
              <p>{selectedCountHint}</p>
              <p>{usedCountHint}</p>
              {mixedPhotoHint && <p>{mixedPhotoHint}</p>}
              {shortfall > 0 && <p>{outputRequirement}</p>}
              {overCapacity && <p>{overCapacityMessage}</p>}
            </div>
          </details>
        </section>
        <label htmlFor="export-file-name">{t.exportFileName}</label>
        <div className={css.exportNameField}>
          <input id="export-file-name" aria-label={t.exportFileName} type="text" autoComplete="off" enterKeyHint="done" maxLength={100}
            placeholder={VIDEO_FILE_NAME.slice(0, -4)} value={exportName} onChange={event => onExportNameChange(event.currentTarget.value)} />
          {!/\.mp4$/iu.test(exportName.trim()) && <span aria-hidden="true">.mp4</span>}
        </div>
        <label htmlFor="export-resolution">{t.exportResolution}</label>
        <p className={css.qualityHint}>{t.lineExportQualityHint}</p>
        <select id="export-resolution" aria-describedby="export-quality-hint export-estimate" aria-label={t.exportResolution} value={quality} onChange={event => onQualityChange(event.target.value === '2160' ? 2160 : event.target.value === '1080' ? 1080 : 720)}>
          <option value="720">{qualityOptionLabel(720)}</option>
          <option value="1080">{qualityOptionLabel(1080)}</option>
          <option value="2160">{qualityOptionLabel(2160)}</option>
        </select>
        <p id="export-quality-hint" className={css.qualityHint}>{t.exportQualityHint}</p>
        <p className={css.exportPreviewWarning} data-testid="export-preview-warning">{exportPreviewWarning}</p>
        <div id="export-estimate" className={css.exportEstimate}>{qualityEstimate}</div>
        {timelineTrack && <p className={css.exportMusicNotice}>{t.musicRightsNotice} <a href={`${LOCALE_PATH[locale]}/licenses`} target="_blank" rel="noreferrer">{t.viewMusicLicense}</a></p>}
      </div>
    </EditorSheet>}
    {cancelExportOpen && exporting && <AlertDialog
      title={t.exportCancelTitle}
      home={() => returnTarget('cancel-export')}
      onCancel={() => setCancelExportOpen(false)}
    >
      <div className="grid">
        <button type="button" className={ALERT_ROW} onClick={() => setCancelExportOpen(false)}>{t.continueExport}</button>
        <button type="button" className={`${ALERT_ROW} font-bold text-danger`} onClick={() => { setCancelExportOpen(false); onCancel(); }}>{t.cancelExport}</button>
      </div>
    </AlertDialog>}
    {framingPhoto && <FramingDialog locale={locale} t={t} photos={photos} initialPhotoId={framingPhoto.id} scene={preview} stage={stageFor(tpl)}
      onClose={() => setFramingId(null)}
      onSet={updates => {
        for (const update of updates) {
          onFramePhoto(update.id, update.framing);
          if (update.videoEdit) onVideoEdit(update.id, update.videoEdit);
        }
        setFramingId(null);
      }} />}
    </>
  );
}
