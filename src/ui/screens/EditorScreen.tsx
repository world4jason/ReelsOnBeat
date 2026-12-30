import { createContext, useCallback, useContext } from 'react';
import FramingDialog from './FramingDialog';
import { minimumHint } from './media-hint';
import { requiredMedia, minimumMedia } from '../../templates/media-requirements';
import { mediaUsage } from '../../templates/media-usage';
import { mediaCapacity } from '../../templates/media-capacity';
import { editorTemplate } from '../../templates/editor-template';
import { type CSSProperties, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { exportDimensions, type ExportQuality } from '../../core/export-size';
import { FPS, MIN_PHOTOS } from '../../core/timeline';
import { type Dictionary, type Locale, fill } from '../../i18n';
import { readTimelineAudio, type TimelineAudio } from '../../media/timeline-audio';
import type { Hold } from '../../render/preview-player';
import { stageFor, type Scene, type TemplateId } from '../../templates/contract';
import { editableCopy } from '../../templates/local-copy';
import { pairLabel } from '../../templates/pair-groups';
import { offered, templates } from '../../templates/registry';
import type { Photo, EditorState } from '../editor-state';
import { cinemaProfileIndex, cinemaYears } from '../../templates/cinema';
import type { CinemaCopy } from '../../templates/contract';
import { CinemaCopyFields, DEFAULT_CINEMA_COPY } from './CinemaCopyMode';
import Icon from '../Icon';
import { editorScene } from '../editor-scene';
import { type Adjustment, controls, preset, reshuffle } from '../../templates/adjustments';
import { fixedTrackLabel, LengthMusic } from './LengthMusic';
import { selectedSoundtrack } from '../../media/soundtrack';
import { selectedSoundtrackAvailable } from '../../media/audio-availability';
import { templateName } from '../template-names';
import AdjustmentSheet, { type Panel } from './AdjustmentSheet';
import css from './editor.module.css';
import { dismissSheet } from './EditorSheet';
import { ExportBar, ExportOverlay } from './ExportScreen';
import PreviewCanvas from './PreviewCanvas';
import TemplatePicker from './TemplatePicker';
import { frameTimecode, renderedTimeline } from './timeline-model';
import { closestCenter, DndContext, type DragEndEvent, DragOverlay } from '@dnd-kit/core';
import { horizontalListSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { usePhotoDrag } from './use-photo-drag';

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

const FramePhoto = createContext<(id: string) => void>(() => {});

function MovePhotoButtons({ photos, index, disabled, onReorder }: {
  photos: readonly Photo[];
  index: number;
  disabled: boolean;
  onReorder: (from: string, to: string) => void;
}) {
  const photo = photos[index]!;
  const openFraming = useContext(FramePhoto);
  return (
    <div className={css.clipOrder} aria-label={`調整第 ${index + 1} 張順序與構圖`}>
      <button type="button" disabled={disabled || index === 0} aria-label={`第 ${index + 1} 張往前移`} onClick={() => onReorder(photo.id, photos[index - 1]!.id)}>←</button>
      <button type="button" disabled={disabled} title="調整構圖"
        aria-label={`調整第 ${index + 1} 張構圖`} onClick={() => openFraming(photo.id)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14M10 14l4-4" />
        </svg>
      </button>
      <button type="button" disabled={disabled || index === photos.length - 1} aria-label={`第 ${index + 1} 張往後移`} onClick={() => onReorder(photo.id, photos[index + 1]!.id)}>→</button>
    </div>
  );
}

function AddMediaTile({ count, minimum, appended, disabled, onAdd }: {
  count: number; minimum: number; appended: boolean; disabled: boolean; onAdd: () => void;
}) {
  const tile = useRef<HTMLButtonElement>(null);
  const needed = Math.max(0, minimum - count);
  useEffect(() => {
    const row = tile.current?.parentElement;
    if (!appended || !row) return;
    if (!needed) row.scrollLeft = row.scrollWidth;
    else if (tile.current) {
      const delta = tile.current.getBoundingClientRect().right - row.getBoundingClientRect().right;
      if (delta > 0) row.scrollLeft += delta;
    }
  }, [appended, count, needed]);
  return <>
    <button type="button" ref={tile} className={css.addMediaTile} disabled={disabled} onClick={onAdd}
      data-empty-slot={needed ? count + 1 : undefined}
      aria-label={`從第 ${count + 1} 張開始新增素材，可多選`} title="新增照片或短片，可多選">
      <Icon name="plus" className="size-5" />
      <span>{needed ? `補第 ${count + 1} 格` : '可再加'}</span>
    </button>
    {Array.from({ length: Math.max(0, needed - 1) }, (_, i) => (
      <button key={count + i + 2} type="button" className={css.emptySlot} disabled={disabled}
        data-empty-slot={count + i + 2} onClick={onAdd}
        aria-label={`第 ${count + i + 2} 格待補，從第 ${count + 1} 格依序填入，可多選`}
        title="可多選，從第一個空格依序填入">{count + i + 2}</button>
    ))}
  </>;
}

function MobileReplaceTile({ photo, photos, index, included, minimum, disabled, onReplace, onReorder, onRemove }: {
  photo: Photo; photos: readonly Photo[]; index: number; included: ReadonlySet<number>; minimum: number; disabled: boolean;
  onReplace: (index?: number) => void; onReorder: (from: string, to: string) => void; onRemove: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: photo.id });
  return (
    <div ref={setNodeRef} className={`${css.mobileClip}${isDragging ? ` ${css.mobileClipDragging}` : ''}`}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition }}>
      <button type="button" {...attributes} {...listeners} className={css.mobileClipReplace}
        data-omitted={!included.has(index) || undefined} disabled={disabled} onClick={() => onReplace(index)}
        onContextMenu={event => event.preventDefault()} aria-label={`替換第 ${index + 1} 張照片，長按可拖曳排序`} title="長按拖曳排序">
        {/* oxlint-disable-next-line nextjs/no-img-element -- the shell owns these local blob thumbnails. */}
        <img draggable={false} src={photo.thumb} alt="" />
        <span>{index + 1}{!included.has(index) && ' 未排入'}</span>
        <svg className={css.mobileDragHandle} width="13" height="13" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="2" r="1" /><circle cx="9" cy="2" r="1" /><circle cx="3" cy="6" r="1" /><circle cx="9" cy="6" r="1" /><circle cx="3" cy="10" r="1" /><circle cx="9" cy="10" r="1" />
        </svg>
      </button>
      {index >= minimum && <button type="button" disabled={disabled} className={css.slotDelete} aria-label={`刪除第 ${index + 1} 個素材`} title="刪除此素材" onClick={() => onRemove(photo.id)}><Icon name="cross" className="size-4" /></button>}
      <MovePhotoButtons photos={photos} index={index} disabled={disabled} onReorder={onReorder} />
    </div>
  );
}

function MobileReplaceStrip({ t, addTile, photos, used, included, minimum, disabled, onReplace, onReorder, onRemove }: { t: Dictionary; addTile: ReactNode; photos: readonly Photo[]; used: number; included: ReadonlySet<number>; minimum: number; disabled: boolean; onReplace: (index?: number) => void; onReorder: (from: string, to: string) => void; onRemove: (id: string) => void }) {
  const [dragging, setDragging] = useState<string | null>(null);
  const { grid, sensors, accessibility } = usePhotoDrag<HTMLDivElement>(t, photos.map(photo => photo.id));
  const held = photos.find(photo => photo.id === dragging);
  function drop({ active, over }: DragEndEvent) {
    setDragging(null);
    if (over && active.id !== over.id) onReorder(String(active.id), String(over.id));
  }
  return (
    <section className={css.mobileReplace} aria-label="替換素材">
      <div className={css.mobileReplaceHead}>
        <span aria-live="polite">{photos.length < minimum ? `已有 ${photos.length}／${minimum} · 還缺 ${minimum - photos.length} 格` : `已排入 ${used}／${photos.length} 個素材`}{used < photos.length && <b> · 另保留 {photos.length - used} 個</b>}</span>
        <button type="button" disabled={disabled} onClick={() => onReplace()} aria-label="批次替換" className={css.batchReplace}>
          <Icon name="squares" />批次替換
        </button>
      </div>
      <DndContext id="mobile-replace" sensors={sensors} collisionDetection={closestCenter} autoScroll={{ threshold: { x: 0.06, y: 0 } }}
        onDragStart={({ active }) => setDragging(String(active.id))} onDragEnd={drop}
        onDragCancel={() => setDragging(null)} accessibility={accessibility}>
        <div ref={grid} className={css.mobileReplaceList}>
          <SortableContext items={photos.map(photo => photo.id)} strategy={horizontalListSortingStrategy}>
            {photos.map((photo, index) => <MobileReplaceTile key={photo.id} photo={photo} photos={photos} index={index}
              included={included} minimum={minimum} disabled={disabled} onReplace={onReplace} onReorder={onReorder} onRemove={onRemove} />)}
          </SortableContext>
          {addTile}
        </div>
        <DragOverlay>
          {held && <div className={css.mobileClipOverlay} data-testid="mobile-lifted">
            {/* oxlint-disable-next-line nextjs/no-img-element -- the shell owns these local blob thumbnails. */}
            <img src={held.thumb} alt="" draggable={false} />
            <span>{photos.indexOf(held) + 1}</span>
          </div>}
        </DragOverlay>
      </DndContext>
    </section>
  );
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

function TextInspector({ t, fields, title, subtitle, disabled, onSetText, onSetCinemaCopy, cinema, cinemaCopy, creditsEditor }: {
  cinema: boolean;
  cinemaCopy?: CinemaCopy;
  creditsEditor?: ReactNode;
  t: Dictionary;
  fields: Partial<{ title: string; subtitle: string }>;
  title: string;
  subtitle: string;
  disabled: boolean;
  onSetText: (title: string, subtitle: string) => void;
  onSetCinemaCopy: (value: CinemaCopy) => void;
}) {
  return (
    <section className={css.textInspector} aria-label="文字">
      <h2>文字</h2>
      {!cinema && fields.title !== undefined && <InspectorTextField
        label={fields.title || t.titleLabel} value={title} disabled={disabled}
        onCommit={value => onSetText(value, subtitle)} />}
      {fields.subtitle !== undefined && <InspectorTextField
        label={fields.subtitle || t.subtitleLabel} value={subtitle} disabled={disabled}
        onCommit={value => onSetText(title, value)} />}
      {cinema && <CinemaCopyFields value={cinemaCopy ?? DEFAULT_CINEMA_COPY}
        titlePlaceholder={/^\d{4}$/u.test(title.trim()) ? `${title.trim()} RECAP` : title}
        disabled={disabled} onChange={onSetCinemaCopy} />}
      {creditsEditor && <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold">{t.creditsHeading}</summary>
        {creditsEditor}
      </details>}
    </section>
  );
}

function InspectorTextField({ label, value, disabled, onCommit }: {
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
      <button type="button" disabled={disabled || draft.length === 0} aria-label={`清除 ${label}`}
        onClick={() => { setDraft(''); if (value) onCommit(''); }}>
        <Icon name="cross" className="size-4" />
      </button>
    </div>
  );
}

type TimelinePlaybackUI = {
  time: HTMLSpanElement | null;
  marker: HTMLDivElement | null;
  scrubber: HTMLInputElement | null;
};
type TimelinePlaybackElement = keyof TimelinePlaybackUI;

function DesktopTimeline({ addTile, photos, spans, used, included, minimum, total, frame, playing, track, disabled, setPlaybackElement, onReplace, onReorder, onRemove, onSeek, onToggle }: {
  addTile: ReactNode; photos: readonly Photo[];
  spans: ReturnType<typeof renderedTimeline>;
  used: number;
  included: ReadonlySet<number>;
  minimum: number;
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
  const dragged = useRef<string | null>(null);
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
    <section className={css.desktopTimeline} aria-label="時間軸">
      <div className={css.timelineHead}>
        <div className={css.timelineCount}>
          <strong aria-live="polite">{photos.length < minimum
            ? `已有 ${photos.length}／${minimum} · 還缺 ${minimum - photos.length} 格`
            : used < photos.length
            ? <span style={{ color: '#ffd28a' }}>已排入 {used}／{photos.length} · 另保留 {photos.length - used} 個</span>
            : `已排入 ${used}／${photos.length} 個素材`}</strong>
          <span>{frameTimecode(safeTotal)}</span>
        </div>
        <div className={css.timelineTransport}>
          <button type="button" aria-label="播放/暫停" disabled={disabled} onClick={onToggle}>
            {playing ? <span aria-hidden="true" className={css.pauseGlyph} /> : <Icon name="play" filled className="size-4" />}
          </button>
          <span ref={node => setPlaybackElement('time', node)}>{frameTimecode(frame)}</span>
          <span className={css.timelineDivider}>/</span>
          <span>{frameTimecode(safeTotal)}</span>
        </div>
        <button type="button" disabled={disabled} onClick={() => onReplace()} aria-label="批次替換" className={css.batchReplace}>
          <Icon name="squares" />批次替換
        </button>
      </div>
      <div className={css.timelineOrder}>
        <strong>素材順序</strong>
        <div className={css.timelineOrderScroll}>
          {photos.map((photo, index) => (
            <div key={photo.id} className={css.timelineOrderItem}
              onDragOver={event => event.preventDefault()}
              onDrop={event => { event.preventDefault(); const from = event.dataTransfer.getData('text/plain') || dragged.current; if (from && from !== photo.id) onReorder(from, photo.id); dragged.current = null; }}>
              <button type="button" className={css.timelineOrderReplace} data-omitted={!included.has(index) || undefined} draggable={!disabled} disabled={disabled} onClick={() => onReplace(index)}
                onDragStart={event => { dragged.current = photo.id; event.dataTransfer.setData('text/plain', photo.id); event.dataTransfer.effectAllowed = 'move'; }}
                aria-label={'替換第 ' + (index + 1) + ' 張照片'}>
                {/* oxlint-disable-next-line nextjs/no-img-element -- the shell owns these local blob thumbnails. */}
                <img draggable={false} src={photo.thumb} alt="" /><span>{index + 1}{!included.has(index) && ' 未排入'}</span>
              </button>
              {index >= minimum && <button type="button" disabled={disabled} className={css.slotDelete} aria-label={`刪除第 ${index + 1} 個素材`} title="刪除此素材" onClick={() => onRemove(photo.id)}><Icon name="cross" className="size-4" /></button>}
              <MovePhotoButtons photos={photos} index={index} disabled={disabled} onReorder={onReorder} />
            </div>
          ))}
          {addTile}
        </div>
      </div>
      <div className={css.actualTimeline}>
        <strong>實際剪輯時間軸</strong>
        <div className={css.timelineScroll} onScroll={() => setHover(undefined)}>
          <div className={css.actualTimelineContent} style={{ width: timelineWidth }}>
            <div className={css.timelineRuler} aria-hidden="true">
              {Array.from({ length: 9 }, (_, index) => <span key={index}>{frameTimecode(Math.round(safeTotal * index / 8))}</span>)}
            </div>
            <div className={css.timelineLanes} style={{ height: laneCount * laneHeight, '--second-width': pixelPerSecond + 'px' } as CSSProperties} data-testid="rendered-timeline">
              {spans.map(span => {
                const entry = photoById.get(span.id);
                const label = entry ? String(entry.index + 1) : '素材';
                return <span key={span.id + ':' + span.start} className={css.timelineSegment}
                  data-photo-index={entry?.index}
                  data-start-frame={span.start}
                  data-end-frame={span.end}
                  style={{ left: (span.start / safeTotal * 100) + '%', width: ((span.end - span.start) / safeTotal * 100) + '%', top: span.lane * laneHeight }}>
                  {entry && (span.end - span.start) * timelineWidth / safeTotal >= 21 && label}
                </span>;
              })}
              <div ref={node => setPlaybackElement('marker', node)} className={css.timelinePlayhead} style={{ left: progress + '%' }} aria-hidden="true" />
              <input type="range" aria-label="時間軸定位" disabled={disabled} min={0} max={safeTotal - 1}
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
  appended,
  samplePreview,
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
  appended: boolean;
  samplePreview: boolean;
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
  onFramePhoto: (id: string, framing: { x: number; y: number }) => void;
  onOpenPhotos: () => void;
  onOpenPairs: () => void;
  onEditTitle: () => void;
  creditsEditor?: ReactNode;
  onSetText: (title: string, subtitle: string) => void;
  onSetCinemaCopy: (value: CinemaCopy) => void;
  onSelectCinemaYear: (year: string) => void;
  onTemplate: (id: TemplateId) => void;
  onClose: (button: HTMLElement) => void;
  onMake: (quality: ExportQuality) => void;
  onCancel: () => void;
}) {
  const exporting = percent !== null;
  const qualityPicker = (
    <label className={css.quality}>
      畫質
      <select aria-label="匯出畫質" value={quality} disabled={exporting}
        onChange={event => onQualityChange(event.target.value === '2160' ? 2160 : event.target.value === '1080' ? 1080 : 720)}>
        <option value="720">720p</option>
        <option value="1080">1080p</option>
        <option value="2160">4K</option>
      </select>
    </label>
  );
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
  const textFields = editableCopy[id];
  const showTitleTool = textFields === undefined ? id !== 'timeline' : Object.keys(textFields).length > 0;
  const inspectorFields = creditsEditor
    ? { title: t.creditsYear, ...(id === 'year-finale' ? { subtitle: t.subtitleLabel } : {}) }
    : textFields ?? { title: t.titleLabel, subtitle: t.subtitleLabel };
  const empty = id === 'pairs' ? scene.pairGroups?.findIndex(group => !group.length) ?? -1 : -1;
  const [panel, setPanel] = useState<Panel | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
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
    ? preview.localAudio?.name ?? fixedTrackLabel(id, active, !!tpl.soundtrack)
    : undefined;
  const photoLimit = mediaCapacity(id, value);
  const maxSeconds = id === 'year-dump' ? templates[id].durationFor(photoLimit) : 60;
  const minimum = minimumMedia(id, value?.cameraPace, value?.variant);
  const addTile = photos.length < photoLimit
    ? <AddMediaTile minimum={minimum} count={photos.length} appended={appended} onAdd={onAdd} disabled={exporting} />
    : null;
  const spans = useMemo(() => missing ? [] : renderedTimeline(tpl, preview), [missing, tpl, preview]);
  const { used, reused, repeats, indices } = useMemo(() => mediaUsage(tpl, preview, spans), [tpl, preview, spans]);
  const included = useMemo(() => new Set(indices), [indices]);
  const omitted = photos.length - used;
  const usageNotice = [
    omitted > 0 && `有 ${omitted} 個素材未排入，已保留，可拖曳調整順序`,
    reused > 0 && `${reused} 個素材重複使用${repeats > reused ? `（共多用 ${repeats} 次）` : ''}`,
  ].filter(Boolean).join(' · ');
  const required = useMemo(() => requiredMedia(preview, samplePreview), [preview, samplePreview]);
  const shortfall = Math.max(0, required - photos.length);
  const addLabel = `＋ 補 ${shortfall} 個素材`;
  const outputRequirement = locale === 'en' ? `At least ${required} items to export. Add ${shortfall} more.`
    : locale === 'ja' ? `書き出しには素材が最低${required}点必要です。あと${shortfall}点追加してください。`
      : locale === 'zh-Hans' ? `至少需要 ${required} 个素材，还差 ${shortfall} 个。`
        : `製作至少需要 ${required} 個素材，還差 ${shortfall} 個。`;

  const count = fill(photos.some(p => p.motion) ? t.mediaCount : t.photoCount, photos.length);
  const unavailableLabel = locale === 'en'
    ? 'Music is not included in this build. The preview and export will be silent.'
    : locale === 'ja'
      ? 'このビルドには音源が含まれていません。プレビューと書き出しは無音になります。'
      : locale === 'zh-Hans'
        ? '此版本未附配乐，预览和导出将不会有音乐。'
        : '此版本未附配樂，預覽與匯出將不含音樂。';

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
    if (panel || exporting) return;
    const index = offered.findIndex(item => item.id === id);
    onTemplate(offered[(index + step + offered.length) % offered.length]!.id);
  }
  const seconds = Math.round(tpl.durationFor(Math.max(photos.length, MIN_PHOTOS)));
  const [framingId, setFramingId] = useState<string | null>(null);
  const framingPhoto = framingId ? photos.find(photo => photo.id === framingId) : undefined;
  const obscured = covered || !!framingPhoto;
  const hold: Hold = exporting ? 'frozen' : obscured ? 'covered' : 'none';
  const totalFrames = tpl.frames(photos.length);
  const landscape = tpl.stage && tpl.stage.width > tpl.stage.height;
  const outputSize = exportDimensions(stageFor(tpl), quality);
  const videoCount = indices.filter(index => photos[index]?.motion).length;
  const playheadFrame = useRef(0);
  const playbackUI = useRef<TimelinePlaybackUI>({ time: null, marker: null, scrubber: null });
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
    playheadFrame.current = Math.min(playheadFrame.current, totalFrames - 1);
  }, [totalFrames]);

  function syncTimelineFrame(frame: number, total: number) {
    const safeTotal = Math.max(total, 1);
    const safeFrame = Math.min(Math.max(frame, 0), safeTotal - 1);
    const progress = Math.max(0, Math.min(100, safeFrame / Math.max(1, safeTotal - 1) * 100));
    const ui = playbackUI.current;
    if (ui.time) ui.time.textContent = frameTimecode(safeFrame);
    if (ui.marker) ui.marker.style.left = progress + '%';
    if (ui.scrubber) {
      ui.scrubber.max = String(safeTotal - 1);
      ui.scrubber.value = String(safeFrame);
      ui.scrubber.style.setProperty('--played', progress + '%');
    }
  }

  useEffect(() => {
    if (obscured || exporting) return;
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
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.key === 'ArrowRight') swipe(1);
      if (event.key === 'ArrowLeft') swipe(-1);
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
        <p className="mt-1 text-[13px] text-white/80">{id === 'timeline' ? t.timelineRange : minimumHint(id, locale) ?? t.range}</p>
        {shortfall > 0 && <p className="mt-1 max-w-[90%] text-xs text-white/65">{outputRequirement}</p>}
        <button
          type="button"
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
    <FramePhoto.Provider value={setFramingId}>
    <div inert={obscured} aria-hidden={obscured || undefined} className={css.editor}>
      <div className={css.frame} data-panel={panel?.mode} data-original={original || undefined}>
        <div className={css.stage}>
          <div className={css.movie} data-landscape={tpl.stage && tpl.stage.width > tpl.stage.height || undefined}>
            {missing > 0 ? tooFew : (
              <PreviewCanvas t={t} scene={preview} tpl={tpl} photos={photos} hold={hold}
                onCinemaYear={id === 'cinema' ? onSelectCinemaYear : undefined}
                profileSeek={profileSeek}
                onFrameChange={(frame, total) => {
                  playheadFrame.current = frame;
                  syncTimelineFrame(frame, total);
                }}
                onPlayingChange={handlePlayingChange}
                seekRequest={seekRequest}
                toggleRequest={toggleRequest}
                onCompare={compare} onSwipe={swipe} />
            )}
            {exporting && <ExportOverlay t={t} percent={percent} />}
            {original && <span className={css.stamp}>{t.original}</span>}
            {!!notice && !original && <output className={css.stamp}>{t.shuffleDone}</output>}
          </div>
          {!exporting && !panel && (
            <div className={css.header}>
              <Tool label={t.closeEditor} onClick={onClose}><Icon name="cross" /></Tool>
              <button className={css.meta} type="button" onClick={onOpenPhotos} aria-label={count}>
                <strong>{templateName(locale, t, id)}</strong>
                <span>{count}</span>
              </button>
              {showTitleTool && <Tool label={t.titleTool} onClick={onEditTitle}><span className="text-xl">Aa</span></Tool>}
              <Tool label={t.photos} onClick={onOpenPhotos}><Icon name="squares" className="size-5" /></Tool>
              {photos.length < photoLimit && (
                <Tool label={t.addPhotos} onClick={onAdd}><Icon name="plus" /></Tool>
              )}
            </div>
          )}
        </div>
        <aside className={css.desktopInspector}>
          {id === 'keep-smiling' ? (
            <section className={css.textInspector}><h2>逐張字幕</h2>{creditsEditor}</section>
          ) : showTitleTool && (
            <TextInspector key={id} cinema={id === 'cinema'} cinemaCopy={scene.cinemaCopy} creditsEditor={creditsEditor} t={t} fields={inspectorFields} title={scene.title} subtitle={scene.subtitle}
              disabled={exporting} onSetText={onSetText} onSetCinemaCopy={onSetCinemaCopy} />
          )}
        <div className={css.dock} hidden={!!panel}>
          <div className={css.mobileTabs}>
            <button type="button" aria-pressed={!settingsOpen} onClick={() => setSettingsOpen(false)}>素材排序</button>
            <button type="button" aria-pressed={settingsOpen} onClick={() => setSettingsOpen(true)}>模板與配樂</button>
          </div>
          <div className={css.durationChoice} data-short={shortfall > 0 || !!usageNotice}>
            <div aria-live="polite">
              <strong data-testid="cut-length" data-frames={totalFrames}>{(totalFrames / FPS).toFixed(2)} 秒 · {samplePreview ? '範例試編 · ' + photos.length + ' 個素材' : `純照片 ${minimum}–${photoLimit} 張`}</strong>
              {shortfall > 0 && <span>{outputRequirement}</span>}
              {usageNotice && <span data-testid="usage-notice">已排入 {used}／{photos.length} · {usageNotice}</span>}
              {!shortfall && !usageNotice && <span>{photos.length >= photoLimit ? '已達此模板張數上限，可替換或調整順序' : totalFrames >= FPS * maxSeconds ? `已達 ${maxSeconds} 秒上限` : `增加素材，依節奏延長至最多 ${maxSeconds} 秒`}</span>}
            </div>
          </div>
          <div className={css.dockContent} data-settings={settingsOpen}>
          <MobileReplaceStrip t={t} addTile={addTile} photos={photos} used={used} included={included} minimum={deletionMinimum} disabled={exporting} onReplace={onReplace} onReorder={onReorder} onRemove={onRemove} />
          <div className={css.mobileSettings}>
          <TemplatePicker adjustments={adjustments} locale={locale} t={t} scene={scene} photos={photos} disabled={exporting} onSelect={onTemplate} />
          {id === 'year-finale' && (
            <fieldset className={css.tools} aria-label="片頭樣式">
              <button type="button" disabled={exporting || !!missing}
                aria-label="片尾字幕版本" aria-pressed={(value?.variant ?? 0) === 0}
                onClick={() => onAdjust({ ...(adjustment ?? preset(id)), variant: 0 })}>
                片尾字幕
              </button>
              <button type="button" disabled={exporting || !!missing}
                aria-label="跨年趨勢版本" aria-pressed={(value?.variant ?? 0) === 1}
                onClick={() => onAdjust({ ...(adjustment ?? preset(id)), variant: 1 })}>
                跨年趨勢
              </button>
            </fieldset>
          )}
          {id === 'cinema' && (
            <fieldset className={css.cinemaYears}>
              <legend>回顧年份</legend>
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
          {id !== 'timeline' && <LengthMusic id={id} count={photos.length} duration={tpl.durationFor(photos.length)} capacity={photoLimit} maxSeconds={maxSeconds} paced={tpl.paced ? { ...tpl.paced, used } : undefined} value={preview.adjustment}
            soundtrackIsAvailable={soundtrackIsAvailable} unavailableLabel={unavailableLabel}
            musicDisabled={musicDisabled} onMusicDisabled={onMusicDisabled}
            disabled={exporting || !!missing} t={t} hasTrack={!!tpl.soundtrack} onAdjust={onAdjust} />}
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
          <section className={css.exportSummary} aria-label="影片資訊">
            <h2>影片資訊</h2>
            <dl>
              <div><dt>片長</dt><dd>{(totalFrames / FPS).toFixed(2)} 秒</dd></div>
              <div><dt>已排入</dt><dd>{used - videoCount} 張照片{videoCount > 0 && ` · ${videoCount} 段影片`}</dd></div>
              <div><dt>畫面</dt><dd>{landscape ? '橫式 16:9' : '直式 9:16'} · {outputSize.width} × {outputSize.height}</dd></div>
              <div><dt>格式</dt><dd>MP4 · {FPS} fps</dd></div>
            </dl>
          </section>
          </div>
          </div>
          <div className={css.bottom}>
            {exporting ? <ExportBar t={t} percent={percent} onCancel={onCancel} /> : (
              <>
                {!missing && empty < 0 && qualityPicker}
                <span className={missing ? css.minimum : 'sr-only'} data-testid="duration">
                  {missing ? minimumHint(id, locale) ?? t.atLeast : fill(t.length, seconds)}
                </span>
                {!missing && empty >= 0 ? (
                  <button type="button" className={css.make} onClick={onOpenPairs}>
                    {pairLabel(t.monthNames.split(' '), empty)} · {t.addPhotos}
                  </button>
                ) : (
                  <button type="button" className={css.make} data-return="make" disabled={loadingAudio} onClick={() => shortfall ? onAdd() : onMake(quality)}>
                    {shortfall ? addLabel : t.make}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        </aside>
        <DesktopTimeline
          addTile={addTile}
          used={used}
          included={included}
          photos={photos}
          spans={spans}
          minimum={deletionMinimum}
          total={totalFrames}
          frame={Math.min(playheadFrame.current, totalFrames - 1)}
          playing={playing}
          disabled={exporting}
          track={timelineTrack}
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
        <header className={css.desktopTopbar}>
          {!exporting && <Tool label={t.closeEditor} onClick={onClose}><Icon name="cross" /></Tool>}
          <div className={css.desktopProjectName}>
            <strong>{templateName(locale, t, id)}</strong>
            <span>{count}</span>
          </div>
          <button type="button" className={css.desktopPhotoButton} disabled={exporting} onClick={onOpenPhotos} aria-label={t.photos}>
            <Icon name="squares" />
            <span>{photos.length} 個素材</span>
          </button>
              {photos.length < photoLimit && (
            <button type="button" className={css.desktopAddButton} disabled={exporting} onClick={onAdd} aria-label={t.addPhotos}>
              <Icon name="plus" />
            </button>
          )}
          <div className={css.desktopTopbarSpacer} />
          {!exporting && empty < 0 && qualityPicker}
          {exporting ? <ExportBar t={t} percent={percent} onCancel={onCancel} /> : empty >= 0 ? (
            <button type="button" className={css.desktopExport} onClick={onOpenPairs}>
              {pairLabel(t.monthNames.split(' '), empty)} · {t.addPhotos}
            </button>
          ) : (
            <button type="button" className={css.desktopExport} disabled={loadingAudio} onClick={() => shortfall ? onAdd() : onMake(quality)}>
              {shortfall ? addLabel : t.make}
            </button>
          )}
        </header>
        {panel && <AdjustmentSheet hasCues={scene.localAudio?.cues} ref={sheet} t={t} locale={locale} panel={panel} id={id} seconds={tpl.durationFor(photos.length)}
          onChange={value => setPanel({ ...panel, value })} onClose={close} />}
      </div>
    </div>
    {removedId && !covered && <RemovalOffer key={removedId} t={t} onUndo={onUndoRemoval} onExpire={onRemovalExpire} />}
    {framingPhoto && <FramingDialog photo={framingPhoto} stage={stageFor(tpl)}
      onClose={() => setFramingId(null)}
      onSet={framing => { onFramePhoto(framingPhoto.id, framing); setFramingId(null); }} />}
    </FramePhoto.Provider>
  );
}
