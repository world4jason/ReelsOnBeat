import { useRef, useState } from 'react';
import { type Dictionary, fill, type Locale, videoStrings } from '../../i18n';
import type { ListedProject, Project } from '../../storage/history';
import AlertDialog, { ALERT_ROW } from '../AlertDialog';
import Icon from '../Icon';
import { templateName } from '../template-names';
import HistoryList from './HistoryList';
import css from './studio-tabs.module.css';

const copy = {
  'zh-Hant': {
    back: '回到模板庫',
    eyebrow: '本機儲存',
    title: '草稿夾',
    lead: '未完成的編輯草稿與匯出過的歷史作品都集中在這裡，只保存在這台裝置的這個瀏覽器。',
    activeDraft: '進行中的草稿',
    resumeDraft: '繼續編輯',
    deleteDraft: '刪除草稿',
    deleteDraftConfirm: '要刪除這份未完成草稿嗎？',
    draftSaved: '已自動儲存於本機',
    draftError: '草稿儲存失敗，請確認裝置有足夠空間。',
    draftDeleteError: '無法刪除草稿，請稍後再試。',
    emptyTitle: '草稿夾目前是空的',
    emptyBody: '開始剪輯後，進度會自動存成草稿；匯出完成的短片也會保留在這裡，隨時可以回來微調。',
    browseTemplates: '去挑模板',
    openMedia: '先整理素材',
  },
  'zh-Hans': {
    back: '返回模板库',
    eyebrow: '本地保存',
    title: '草稿箱',
    lead: '未完成的编辑草稿和导出过的历史作品都集中在这里，只保存在这台设备的这个浏览器。',
    activeDraft: '进行中的草稿',
    resumeDraft: '继续编辑',
    deleteDraft: '删除草稿',
    deleteDraftConfirm: '要删除这份未完成草稿吗？',
    draftSaved: '已自动保存于本地',
    draftError: '草稿保存失败，请确认设备有足够空间。',
    draftDeleteError: '无法删除草稿，请稍后再试。',
    emptyTitle: '草稿箱目前是空的',
    emptyBody: '开始剪辑后，进度会自动存成草稿；导出完成的短片也会保留在这里，随时可以回来微调。',
    browseTemplates: '去挑模板',
    openMedia: '先整理素材',
  },
  en: {
    back: 'Back to templates',
    eyebrow: 'Saved on this device',
    title: 'Drafts',
    lead: 'Unfinished drafts and exported projects live here, stored only in this browser on your device.',
    activeDraft: 'In-progress draft',
    resumeDraft: 'Resume editing',
    deleteDraft: 'Delete draft',
    deleteDraftConfirm: 'Delete this unfinished draft?',
    draftSaved: 'Autosaved locally',
    draftError: 'Could not save the draft. Check available storage.',
    draftDeleteError: 'Could not delete the draft. Please try again.',
    emptyTitle: 'No drafts or projects yet',
    emptyBody: 'Your work autosaves as a draft while editing, and exported videos stay here so you can remix them anytime.',
    browseTemplates: 'Browse templates',
    openMedia: 'Organize media',
  },
  ja: {
    back: 'テンプレート一覧へ',
    eyebrow: 'この端末に保存',
    title: '下書き',
    lead: '編集途中の下書きと書き出した作品がここにまとまります。この端末のブラウザーにのみ保存されます。',
    activeDraft: '編集中の下書き',
    resumeDraft: '編集を再開',
    deleteDraft: '下書きを削除',
    deleteDraftConfirm: 'この下書きを削除しますか？',
    draftSaved: '自動保存済み',
    draftError: '下書きを保存できませんでした。空き容量を確認してください。',
    draftDeleteError: '下書きを削除できませんでした。もう一度お試しください。',
    emptyTitle: '下書きや作品はまだありません',
    emptyBody: '編集を始めると自動で下書き保存され、書き出した作品も後からやり直せるようにここへ残ります。',
    browseTemplates: 'テンプレートを見る',
    openMedia: '素材を整理する',
  },
} as const;

export default function DraftsTab({
  locale,
  t,
  ready,
  draft,
  draftSaving,
  draftFailed,
  draftDiscarding,
  draftDiscardFailed,
  projects,
  notice,
  onResumeDraft,
  onDeleteDraft,
  onOpenProject,
  onDeleteProject,
  onBrowseTemplates,
  onOpenMedia,
}: {
  locale: Locale;
  t: Dictionary;
  ready: boolean;
  draft: Project | null;
  draftSaving: boolean;
  draftFailed: boolean;
  draftDiscarding: boolean;
  draftDiscardFailed: boolean;
  projects: readonly ListedProject[];
  notice: string | null;
  onResumeDraft: () => void;
  onDeleteDraft: () => void;
  onOpenProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onBrowseTemplates: () => void;
  onOpenMedia: () => void;
}) {
  const c = copy[locale];
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isEmpty = !draft && projects.length === 0;
  const draftDate = draft ? new Date(draft.updatedAt) : null;
  const formattedDraftDate = draftDate
    ? new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(draftDate)
    : '';
  const draftQuality = draft?.exportQuality === undefined
    ? ''
    : ` · ${t.exportQuality} ${draft.exportQuality === 2160 ? '4K' : `${draft.exportQuality}p`}`;

  return (
    <section className={css.section} aria-labelledby="drafts-tab-heading">
      <button type="button" className={`focus-inset ${css.backLink}`} onClick={onBrowseTemplates}>
        <Icon name="chevronLeft" className="size-4" />
        {c.back}
      </button>

      <div className={css.head}>
        <div>
          <p className={css.eyebrow}>
            <span />
            {c.eyebrow}
          </p>
          <h1 id="drafts-tab-heading" className={css.title}>
            {c.title}
          </h1>
          <p className={css.lead}>{c.lead}</p>
        </div>
      </div>

      {notice && (
        <p role="alert" data-testid="history-notice" className={css.notice}>
          <span>{notice}</span>
        </p>
      )}
      {draftFailed && (
        <p role="alert" className={css.notice}>
          <span>{c.draftError}</span>
        </p>
      )}
      {draftDiscardFailed && (
        <p role="alert" className={css.notice}>
          <span>{c.draftDeleteError}</span>
        </p>
      )}

      {draft && (
        <section aria-label={c.activeDraft} className={css.draftCard} data-testid="active-draft-card">
          <div className="min-w-0 flex-1">
            <div className={css.draftStatus}>
              <span />
              {c.activeDraft}
            </div>
            <h2 className={css.draftTitle}>{draft.title || videoStrings(draft.locale).title}</h2>
            <p className={css.draftMeta}>
              {formattedDraftDate ? `${formattedDraftDate} · ` : ''}
              {templateName(locale, t, draft.templateId)} · {fill(t.photosCount, draft.photos.length)} · {c.draftSaved}
              {draftQuality}
              {draftSaving ? ' · …' : ''}
            </p>
          </div>

          <div className={css.actions}>
            <button
              type="button"
              disabled={!ready || draftSaving || draftDiscarding}
              onClick={onResumeDraft}
              className="kit-button kit-primary"
            >
              {c.resumeDraft}
            </button>
            <button
              ref={deleteTrigger}
              type="button"
              disabled={!ready || draftSaving || draftDiscarding}
              aria-label={c.deleteDraft}
              onClick={() => setConfirmDelete(true)}
              className={`${css.ghostButton} ${css.dangerButton}`}
            >
              <Icon name="bin" className="size-4" />
            </button>
          </div>
        </section>
      )}

      {projects.length > 0 && (
        <div className={css.historyWrap}>
          <HistoryList t={t} locale={locale} projects={projects} onOpen={onOpenProject} onDelete={onDeleteProject} />
        </div>
      )}

      {isEmpty && (
        <div className={css.emptyCard} data-testid="drafts-empty">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl border border-white/10 bg-[#1a1c22] text-kit-text">
            <Icon name="folder" className="size-6" />
          </span>
          <h2>{c.emptyTitle}</h2>
          <p>{c.emptyBody}</p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button type="button" data-return="pick" onClick={onBrowseTemplates} className="kit-button kit-primary">
              {c.browseTemplates}
            </button>
            <button type="button" onClick={onOpenMedia} className={css.ghostButton}>
              <Icon name="squares" className="size-4" />
              {c.openMedia}
            </button>
          </div>
        </div>
      )}

      {confirmDelete && (
        <AlertDialog
          title={c.deleteDraftConfirm}
          home={() => deleteTrigger.current}
          onCancel={() => setConfirmDelete(false)}
        >
          <div className="grid">
            <button type="button" onClick={() => setConfirmDelete(false)} className={ALERT_ROW}>
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                onDeleteDraft();
              }}
              className={`${ALERT_ROW} font-bold text-danger`}
            >
              {t.delete}
            </button>
          </div>
        </AlertDialog>
      )}
    </section>
  );
}
