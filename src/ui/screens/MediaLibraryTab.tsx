import { closestCenter, DndContext, type DragEndEvent, DragOverlay } from '@dnd-kit/core';
import { rectSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MAX_PHOTOS, FEWEST_ITEMS } from '../../core/timeline';
import type { MediaLibraryNotice } from '../../features/media-library/use-media-library';
import { confirmStorageCapacity } from '../../features/import/confirm-storage-capacity';
import { type Dictionary, fill, type Locale } from '../../i18n';
import type { StorageError } from '../../storage/history';
import AlertDialog, { ALERT_ROW } from '../AlertDialog';
import type { Photo } from '../editor-state';
import Icon from '../Icon';
import { templateLimits } from '../template-limits';
import PixelInspector from './PixelInspector';
import { usePhotoDrag } from './use-photo-drag';
import css from './studio-tabs.module.css';

const copy = {
  'zh-Hant': {
    back: '回到模板庫',
    eyebrow: '本機素材庫',
    title: '管理你的素材',
    lead: '先把照片和影片加進來排好順序，就能直接套用任何模板，不用重複從相簿挑選。',
    add: '加入照片或影片',
    addMore: '加入更多',
    clear: '清空',
    clearTitle: '清空所有素材？',
    clearBody: '只會清空瀏覽器裡的素材清單，不會影響你手機或電腦裡的原始檔案。',
    clearConfirm: '清空素材',
    chooseTemplate: '去選模板套用',
    startNow: '直接開剪',
    emptyTitle: '還沒加入任何素材',
    emptyBody: '點下方按鈕或直接把照片、影片拖進來。影片建議每支 5–10 秒，把精華放開頭。',
    draftHint: (count: number) => `未完成草稿另有 ${count} 個素材，與這個素材庫分開保存。`,
    resumeDraft: '繼續編輯草稿',
    privacy: '照片和影片在這台裝置的瀏覽器處理，ReelsOnBeat 不會把素材上傳到伺服器。',
    reorderHint: '拖曳卡片即可調整播放順序，左上角編號就是出現在影片裡的順序。',
    summary: (photos: number, videos: number, total: number) =>
      `${photos} 張照片 · ${videos} 支影片 · 共 ${total} 個素材`,
    compatReady: (count: number) => `目前可套用 ${count} 款模板`,
    compatShort: (shortfall: number) => `再加 ${shortfall} 個即可開始套用模板（最少 ${FEWEST_ITEMS} 個）`,
    importing: (done: number, total: number) => `正在讀取素材 ${done} / ${total}`,
    quotaError: '瀏覽器儲存空間不足，無法保存更多素材。請刪減部分檔案或清出空間後再試。',
    storageError: '無法寫入本機素材庫（可能是私密瀏覽模式），目前僅保留在這次分頁中。',
    removedMsg: '已從素材庫移除',
    tileLabel: (n: number, name: string) => `第 ${n} 個素材 ${name}，拖曳可調整順序`,
  },
  'zh-Hans': {
    back: '返回模板库',
    eyebrow: '本地素材库',
    title: '管理你的素材',
    lead: '先把照片和视频加进来排好顺序，就能直接套用任何模板，不用反复从相册挑选。',
    add: '加入照片或视频',
    addMore: '加入更多',
    clear: '清空',
    clearTitle: '清空所有素材？',
    clearBody: '只会清空浏览器里的素材列表，不会影响你手机或电脑里的原始文件。',
    clearConfirm: '清空素材',
    chooseTemplate: '去选模板套用',
    startNow: '直接开剪',
    emptyTitle: '还没加入任何素材',
    emptyBody: '点击下方按钮或直接把照片、视频拖进来。视频建议每支 5–10 秒，精华放开头。',
    draftHint: (count: number) => `未完成草稿另有 ${count} 个素材，与这个素材库分开保存。`,
    resumeDraft: '继续编辑草稿',
    privacy: '照片和视频在这台设备的浏览器中处理，ReelsOnBeat 不会把素材上传到服务器。',
    reorderHint: '拖动卡片即可调整播放顺序，左上角编号就是出现在视频里的顺序。',
    summary: (photos: number, videos: number, total: number) =>
      `${photos} 张照片 · ${videos} 支视频 · 共 ${total} 个素材`,
    compatReady: (count: number) => `当前可套用 ${count} 款模板`,
    compatShort: (shortfall: number) => `再加 ${shortfall} 个即可开始套用模板（最少 ${FEWEST_ITEMS} 个）`,
    importing: (done: number, total: number) => `正在读取素材 ${done} / ${total}`,
    quotaError: '浏览器存储空间不足，无法保存更多素材。请删减部分文件或清出空间后再试。',
    storageError: '无法写入本地素材库（可能是隐私浏览模式），目前仅保留在当前标签页中。',
    removedMsg: '已从素材库移除',
    tileLabel: (n: number, name: string) => `第 ${n} 个素材 ${name}，拖动可调整顺序`,
  },
  en: {
    back: 'Back to templates',
    eyebrow: 'Local media pool',
    title: 'Manage your media',
    lead: 'Add photos and clips once, arrange their order, and apply them to any template without re-picking.',
    add: 'Add photos or clips',
    addMore: 'Add more',
    clear: 'Clear all',
    clearTitle: 'Clear all media?',
    clearBody: 'This only removes items from this browser’s media pool. Original files on your device stay untouched.',
    clearConfirm: 'Clear media',
    chooseTemplate: 'Choose a template',
    startNow: 'Start editing',
    emptyTitle: 'No media added yet',
    emptyBody: 'Tap below or drop photos and clips here. Aim for 5–10 second clips with the best moment first.',
    draftHint: (count: number) => `Your unfinished draft has ${count} items. Draft media is kept separately from this library.`,
    resumeDraft: 'Resume draft',
    privacy: 'Photos and videos are processed in this browser on this device. ReelsOnBeat does not upload media to its servers.',
    reorderHint: 'Drag tiles to reorder. Numbers show the exact order used in your video.',
    summary: (photos: number, videos: number, total: number) =>
      `${photos} photos · ${videos} clips · ${total} total`,
    compatReady: (count: number) => `Fits ${count} templates`,
    compatShort: (shortfall: number) => `Add ${shortfall} more to unlock templates (min ${FEWEST_ITEMS})`,
    importing: (done: number, total: number) => `Reading media ${done} / ${total}`,
    quotaError: 'Browser storage is full. Remove a few items or free up space to save more media.',
    storageError: 'Could not save to local browser storage. Items stay available for this tab session.',
    removedMsg: 'Removed from media pool',
    tileLabel: (n: number, name: string) => `Item ${n}, ${name}, drag to reorder`,
  },
  ja: {
    back: 'テンプレート一覧へ',
    eyebrow: 'ローカル素材ライブラリ',
    title: '素材を管理',
    lead: '写真や動画をまとめて追加して並べ替えておくと、何度でも別のテンプレートで試せます。',
    add: '写真や動画を追加',
    addMore: '追加する',
    clear: 'すべて消去',
    clearTitle: '素材をすべて消去しますか？',
    clearBody: 'このブラウザーの素材リストから消えるだけで、端末内の元ファイルは削除されません。',
    clearConfirm: 'すべて消去',
    chooseTemplate: 'テンプレートを選ぶ',
    startNow: 'そのまま編集',
    emptyTitle: 'まだ素材がありません',
    emptyBody: '下のボタンまたはドラッグ＆ドロップで追加できます。動画は 5〜10 秒、見せ場を先頭にするのがおすすめです。',
    draftHint: (count: number) => `編集中の下書きには素材が ${count} 件あります。このライブラリとは別に保存されます。`,
    resumeDraft: '下書きの編集を再開',
    privacy: '写真と動画はこの端末のブラウザーで処理され、ReelsOnBeat のサーバーにはアップロードされません。',
    reorderHint: 'カードをドラッグして順番を並べ替えられます。左上の番号が再生順です。',
    summary: (photos: number, videos: number, total: number) =>
      `写真 ${photos} 枚 · 動画 ${videos} 本 · 合計 ${total} 件`,
    compatReady: (count: number) => `${count} 種類のテンプレートに対応`,
    compatShort: (shortfall: number) => `あと ${shortfall} 件でテンプレートが使えます（最少 ${FEWEST_ITEMS} 件）`,
    importing: (done: number, total: number) => `素材を読み込み中 ${done} / ${total}`,
    quotaError: 'ブラウザーの空き容量が不足しています。いくつか減らしてからお試しください。',
    storageError: 'ローカル保存に書き込めませんでした。このタブを閉じるまで一時保持されます。',
    removedMsg: '素材リストから削除しました',
    tileLabel: (n: number, name: string) => `${n} 番目 ${name}、ドラッグで並べ替え`,
  },
} as const;

function LibraryTile({
  photo,
  index,
  t,
  tileAriaLabel,
  inspectAriaLabel,
  onRemove,
  onInspect,
}: {
  photo: Photo;
  index: number;
  t: Dictionary;
  tileAriaLabel: string;
  inspectAriaLabel: string;
  onRemove: (id: string) => void;
  onInspect: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: photo.id });
  const isVideo = Boolean(photo.videoOriginal || photo.motion);
  return (
    <li
      ref={setNodeRef}
      className={css.tileItem}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        transition,
      }}
    >
      <div
        className={`${css.tile}${isDragging ? ` ${css.tileDragging}` : ''}`}
        data-testid="library-tile"
        data-photo-id={photo.id}
        data-name={photo.name}
        data-index={index}
      >
        <button
          type="button"
          className={`focus-inset ${css.tileDragSurface}`}
          {...attributes}
          {...listeners}
          onContextMenu={(event) => event.preventDefault()}
          aria-label={tileAriaLabel}
          title={photo.name}
        >
          {/* oxlint-disable-next-line nextjs/no-img-element -- local object URL thumbnail */}
          <img src={photo.thumb} alt="" draggable={false} className={css.tileImg} />
          <span className={css.tileTopLeft} aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
              <circle cx="3" cy="2" r="1" />
              <circle cx="9" cy="2" r="1" />
              <circle cx="3" cy="6" r="1" />
              <circle cx="9" cy="6" r="1" />
              <circle cx="3" cy="10" r="1" />
              <circle cx="9" cy="10" r="1" />
            </svg>
            {index + 1}
          </span>
          {isVideo && (
            <span className={css.tileVideoBadge} aria-hidden="true">
              <Icon name="play" filled className="size-2.5" />
              {photo.videoSeconds ? `${photo.videoSeconds.toFixed(1)}s` : ''}
            </span>
          )}
        </button>

        <button
          type="button"
          className={`focus-inset ${css.tileRemove}`}
          aria-label={fill(isVideo ? t.removeMediaItem : t.removePhoto, index + 1)}
          onClick={() => onRemove(photo.id)}
        >
          <span aria-hidden="true">
            <Icon name="cross" className="size-3.5" />
          </span>
        </button>

        <button
          type="button"
          className={`focus-inset ${css.tileInspect}`}
          aria-label={inspectAriaLabel}
          title={t.pixelInspect}
          onClick={() => onInspect(photo.id)}
        >
          <span aria-hidden="true"><Icon name="image" className="size-3.5" /></span>
        </button>
      </div>
    </li>
  );
}

export default function MediaLibraryTab({
  locale,
  t,
  items,
  importing,
  progress,
  error,
  notice,
  removedId,
  onAddFiles,
  onCancelImport,
  onReorder,
  onRemove,
  onUndoRemove,
  onExpireRemoval,
  onDismissNotice,
  onClearAll,
  onBrowseTemplates,
  onStartNow,
  draftMediaCount,
  onResumeDraft,
}: {
  locale: Locale;
  t: Dictionary;
  items: readonly Photo[];
  importing: boolean;
  progress: { done: number; total: number } | null;
  error: StorageError['reason'] | null;
  notice: MediaLibraryNotice | null;
  removedId: string | null;
  onAddFiles: (files: File[]) => void;
  onCancelImport: () => void;
  onReorder: (fromId: string, toId: string) => void;
  onRemove: (id: string) => void;
  onUndoRemove: () => void;
  onExpireRemoval: () => void;
  onDismissNotice: () => void;
  onClearAll: () => void;
  onBrowseTemplates: () => void;
  onStartNow: () => void;
  draftMediaCount: number;
  onResumeDraft: () => void;
}) {
  const c = copy[locale];
  const fileInput = useRef<HTMLInputElement>(null);
  const checkingStorage = useRef(false);
  const clearTrigger = useRef<HTMLButtonElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropOver, setDropOver] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const closeInspector = useCallback(() => setInspectId(null), []);

  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const { grid, sensors, accessibility } = usePhotoDrag<HTMLOListElement>(t, ids);
  const held = draggingId ? items.find((item) => item.id === draggingId) : undefined;

  const videoCount = useMemo(
    () => items.filter((item) => Boolean(item.videoOriginal || item.motion || (item.videoSeconds ?? 0) > 0)).length,
    [items],
  );
  const photoCount = items.length - videoCount;
  const compatibleTemplates = useMemo(
    () => templateLimits.filter((limit) => limit.min <= items.length).length,
    [items.length],
  );

  useEffect(() => {
    if (!removedId) return;
    const timer = window.setTimeout(onExpireRemoval, 6000);
    return () => window.clearTimeout(timer);
  }, [removedId, onExpireRemoval]);

  function openPicker() {
    fileInput.current?.click();
  }

  async function addFiles(files: File[]) {
    if (files.length === 0 || checkingStorage.current) return;
    checkingStorage.current = true;
    try {
      const remaining = Math.max(0, MAX_PHOTOS - items.length);
      if (await confirmStorageCapacity(files.slice(0, remaining), locale)) onAddFiles(files);
    } finally {
      checkingStorage.current = false;
    }
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setDraggingId(null);
    if (over && active.id !== over.id) onReorder(String(active.id), String(over.id));
  }

  function handleFileDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDropOver(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    void addFiles(files);
  }

  const noticeText = notice
    ? notice.kind === 'unreadable'
      ? fill(t.unreadable, notice.count)
      : fill(t.truncated, notice.count)
    : null;

  return (
    <section className={css.section} aria-labelledby="media-library-heading">
      <button type="button" className={`focus-inset ${css.backLink}`} onClick={onBrowseTemplates}>
        <Icon name="chevronLeft" className="size-4" />
        {c.back}
      </button>

      <input
        ref={fileInput}
        type="file"
        accept="image/*,video/*"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          void addFiles(files);
        }}
      />

      <div className={css.head}>
        <div>
          <p className={css.eyebrow}>
            <span />
            {c.eyebrow}
          </p>
          <h1 id="media-library-heading" className={css.title}>
            {c.title}
          </h1>
          <p className={css.lead}>{c.lead}</p>
        </div>

        {items.length > 0 && (
          <div className={css.actions}>
            <button type="button" disabled={importing} onClick={onBrowseTemplates} className="kit-button kit-primary">
              <Icon name="squares" className="size-4" />
              {c.chooseTemplate}
            </button>
            <button type="button" disabled={importing} onClick={onStartNow} className={css.ghostButton}>
              <Icon name="play" filled className="size-3.5" />
              {c.startNow}
            </button>
            {items.length < MAX_PHOTOS && (
              <button type="button" disabled={importing} onClick={openPicker} className={css.ghostButton}>
                <Icon name="plus" className="size-4" />
                {c.addMore}
              </button>
            )}
            <button
              ref={clearTrigger}
              type="button"
              disabled={importing}
              onClick={() => setConfirmClear(true)}
              className={`${css.ghostButton} ${css.dangerButton}`}
            >
              <Icon name="bin" className="size-4" />
              {c.clear}
            </button>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className={css.notice}>
          <span>{error === 'quota' ? c.quotaError : c.storageError}</span>
        </p>
      )}

      {noticeText && (
        <div role="status" className={css.notice}>
          <span>{noticeText}</span>
          <button type="button" onClick={onDismissNotice} aria-label={t.close} className="grid size-8 place-items-center rounded-lg hover:bg-white/10">
            <Icon name="cross" className="size-4" />
          </button>
        </div>
      )}

      {importing && progress && (
        <div role="status" className={css.progressCard} data-testid="library-import-progress">
          <strong>{c.importing(progress.done, progress.total)}</strong>
          <div
            className={css.progressTrack}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={progress.total || 1}
            aria-valuenow={progress.done}
          >
            <span style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
          </div>
          <button type="button" onClick={onCancelImport} className={css.ghostButton}>
            {t.cancel}
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <div
          className={css.dropzone}
          data-over={dropOver || undefined}
          onDragOver={(event) => {
            event.preventDefault();
            setDropOver(true);
          }}
          onDragLeave={() => setDropOver(false)}
          onDrop={handleFileDrop}
        >
          {draftMediaCount > 0 && (
            <output className={`${css.notice} mb-5 w-full max-w-xl text-left`}>
              <span>{c.draftHint(draftMediaCount)}</span>
              <button type="button" onClick={onResumeDraft} className="kit-button kit-primary shrink-0">
                {c.resumeDraft}
              </button>
            </output>
          )}
          <span className={css.dropIcon} aria-hidden="true">
            <Icon name="image" className="size-7" />
          </span>
          <h2 className={css.dropTitle}>{c.emptyTitle}</h2>
          <p className={css.dropBody}>{c.emptyBody}</p>
          <button
            type="button"
            disabled={importing}
            onClick={openPicker}
            className="kit-button kit-primary min-w-52"
            data-testid="library-add-empty"
          >
            <Icon name="plus" className="size-4.5" />
            {c.add}
          </button>
          <p className={css.dropMeta}>
            <Icon name="lock" className="size-3.5" />
            {c.privacy}
          </p>
        </div>
      ) : (
        <>
          <div className={css.statsBar} data-testid="library-summary">
            <span className={css.statsPrimary}>{c.summary(photoCount, videoCount, items.length)}</span>
            <span className={`${css.compatPill}${items.length < FEWEST_ITEMS ? ` ${css.compatPillShort}` : ''}`}>
              {items.length < FEWEST_ITEMS
                ? c.compatShort(FEWEST_ITEMS - items.length)
                : c.compatReady(compatibleTemplates)}
            </span>
          </div>

          <p className={css.reorderHint}>{c.reorderHint}</p>

          <div
            className={css.mediaGridWrap}
            data-over={dropOver || undefined}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes('Files')) {
                event.preventDefault();
                setDropOver(true);
              }
            }}
            onDragLeave={() => setDropOver(false)}
            onDrop={handleFileDrop}
          >
            <DndContext
              id="media-library"
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={({ active }) => setDraggingId(String(active.id))}
              onDragEnd={handleDragEnd}
              onDragCancel={() => setDraggingId(null)}
              accessibility={accessibility}
            >
              <ol ref={grid} className={css.mediaGrid} aria-label={c.title} data-testid="library-grid">
                <SortableContext items={ids} strategy={rectSortingStrategy}>
                  {items.map((photo, index) => (
                    <LibraryTile
                      key={photo.id}
                      photo={photo}
                      index={index}
                      t={t}
                      tileAriaLabel={c.tileLabel(index + 1, photo.name)}
                      inspectAriaLabel={`${t.pixelInspect} ${fill(t.photoTile, index + 1)} ${photo.name}`}
                      onRemove={onRemove}
                      onInspect={setInspectId}
                    />
                  ))}
                </SortableContext>

                {items.length < MAX_PHOTOS && (
                  <li className={css.tileItem}>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={openPicker}
                      className={`focus-inset ${css.addTile}`}
                      data-testid="library-add-tile"
                    >
                      <Icon name="plus" className="size-6" />
                      <span>{c.addMore}</span>
                    </button>
                  </li>
                )}
              </ol>

              <DragOverlay>
                {held && (
                  <div className={css.liftedTile} data-testid="library-lifted">
                    {/* oxlint-disable-next-line nextjs/no-img-element -- local object URL thumbnail */}
                    <img src={held.thumb} alt="" draggable={false} className={css.tileImg} />
                    <span className={css.tileTopLeft}>{items.indexOf(held) + 1}</span>
                  </div>
                )}
              </DragOverlay>
            </DndContext>
          </div>
        </>
      )}

      {removedId && (
        <div role="status" className={css.undoDock} data-testid="library-undo-bar">
          <span>{c.removedMsg}</span>
          <button type="button" onClick={onUndoRemove}>
            {t.undo}
          </button>
        </div>
      )}

      {confirmClear && (
        <AlertDialog
          title={c.clearTitle}
          body={c.clearBody}
          home={() => clearTrigger.current}
          onCancel={() => setConfirmClear(false)}
        >
          <div className="grid">
            <button type="button" className={ALERT_ROW} onClick={() => setConfirmClear(false)}>
              {t.cancel}
            </button>
            <button
              type="button"
              className={`${ALERT_ROW} font-bold text-danger`}
              onClick={() => {
                setConfirmClear(false);
                onClearAll();
              }}
            >
              {c.clearConfirm}
            </button>
          </div>
        </AlertDialog>
      )}

      {inspectId && items.length > 0 && (
        <PixelInspector
          photos={items}
          initialPhotoId={inspectId}
          copy={{
            title: t.pixelViewerTitle,
            fit: t.pixelViewerFit,
            sourceSize: t.pixelViewerSourceSize,
            zoom: t.zoom,
            previous: t.pixelViewerPrevious,
            next: t.pixelViewerNext,
            close: t.close,
            itemNumber: (current, total) => `${current} / ${total}`,
          }}
          onClose={closeInspector}
        />
      )}
    </section>
  );
}
