import { useEffect, useRef, useState } from 'react';
import { type Dictionary, type Locale, fill, videoStrings } from '../../i18n';
import { isIosSafari, isStandalone } from '../../platform/env';
import { HISTORY_CAP, type ListedProject } from '../../storage/history';
import AlertDialog, { ALERT_ROW, returnTarget } from '../AlertDialog';
import { HomeScreenDialog } from '../HomeScreenSheet';
import Icon from '../Icon';
import { sizeLabel } from './ExportQualityEstimate';
import { formatDurationClock } from '../../core/duration';
import { templateName } from '../template-names';

const copy = {
  'zh-Hant': { open: '繼續編輯', duration: (value: string) => `片長 ${value}`, size: (value: string) => `大小 ${value}`, quality: (value: string) => `畫質 ${value}` },
  'zh-Hans': { open: '继续编辑', duration: (value: string) => `时长 ${value}`, size: (value: string) => `大小 ${value}`, quality: (value: string) => `画质 ${value}` },
  en: { open: 'Resume editing', duration: (value: string) => `Length ${value}`, size: (value: string) => `Size ${value}`, quality: (value: string) => `Quality ${value}` },
  ja: { open: '編集を再開', duration: (value: string) => `長さ ${value}`, size: (value: string) => `サイズ ${value}`, quality: (value: string) => `画質 ${value}` },
} as const;

/** The first photo, cut to the video's shape. */
function Cover({ photo }: { photo: Blob }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = URL.createObjectURL(photo);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo]);
  // oxlint-disable-next-line nextjs/no-img-element -- the photo is a local blob URL, which next/image cannot optimise
  return <img src={url} alt="" className="h-15.5 w-9.5 shrink-0 rounded bg-kit-surface-2 object-cover" />;
}

/** The videos made in this browser, newest first. Shown after the page has loaded, never prerendered. */
export default function HistoryList({
  t,
  locale,
  projects,
  onOpen,
  onDelete,
}: {
  t: Dictionary;
  locale: Locale;
  projects: readonly ListedProject[];
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [helpOpen, setHelpOpen] = useState(false);
  /** The record asked about, and the button that asked. */
  const [doomed, setDoomed] = useState<{ id: string; trigger: HTMLElement } | null>(null);
  const [canAdd] = useState(() => isIosSafari() && !isStandalone());
  const c = copy[locale];
  /** The record being deleted and its place: its row takes the focus with it when it goes. */
  const going = useRef<{ id: string; index: number }>(null);
  const rows = useRef<HTMLUListElement>(null);

  // The row that moved into its place takes the focus, or the one before it at the end of the list.
  useEffect(() => {
    const was = going.current;
    going.current = null;
    // Still listed: it could not be deleted, and the focus stayed on its bin.
    if (!was || projects.some((project) => project.id === was.id) || document.activeElement !== document.body) return;
    rows.current?.querySelectorAll('li')[Math.min(was.index, projects.length - 1)]?.querySelector('button')?.focus();
  }, [projects]);
  // The last record takes the whole list with it.
  useEffect(
    () => () => {
      if (going.current) returnTarget('pick')?.focus();
    },
    [],
  );

  return (
    <section aria-labelledby="history-heading" className="mt-6 tall:mt-5.5">
      <div className="flex items-baseline justify-between px-5">
        <h2 id="history-heading" className="font-sans text-base leading-5 font-semibold">
          {t.historyHeading}
        </h2>
        <span className="text-[13px] text-kit-text-2 tabular-nums">{fill(t.historyCap, HISTORY_CAP)}</span>
      </div>
      <div className="mt-2 flex gap-1.75 px-5 text-[13px] leading-4.5 text-kit-text-2">
        <Icon name="info" className="mt-0.5 size-3.75" />
        <p>
          {t.historyLimits}
          {canAdd && (
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="block min-h-11 text-left font-semibold text-kit-blue hover:underline"
            >
              {t.historyHowToAdd}
            </button>
          )}
        </p>
      </div>
      <ul ref={rows} className="mt-2.5 flex flex-col gap-2.5 px-5">
        {projects.map((project) => {
          const title = project.title || videoStrings(project.locale).title;
          const date = new Date(project.updatedAt);
          const savedAt = new Intl.DateTimeFormat(locale, {
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
          }).format(date);
          const details = [
            fill(t.photosCount, project.photos.length),
            project.outputSeconds === undefined ? '' : c.duration(t.durationLabel.replace('{n}', formatDurationClock(project.outputSeconds))),
            project.outputBytes === undefined ? '' : c.size(sizeLabel(project.outputBytes)),
            project.exportQuality === undefined ? '' : c.quality(project.exportQuality === 2160 ? '4K' : `${project.exportQuality}p`),
          ].filter(Boolean).join(' · ');
          return (
            <li
              key={project.id}
              data-testid="history-row"
              data-project-id={project.id}
              className="flex items-center gap-2 rounded-xl bg-kit-surface p-1 text-kit-text"
            >
              <button
                type="button"
                onClick={() => onOpen(project.id)}
                className="flex min-h-20 min-w-0 flex-1 items-center gap-3.25 rounded-xl px-2 py-2 text-left hover:bg-kit-line"
              >
                <Cover photo={project.cover} />
                <span className="min-w-0">
                  {/* Typed by the user, so in the system face: the hand face holds only the site's own words. */}
                  <span className="block truncate text-[17px] leading-6 font-medium">{title}</span>
                  <span className="block pt-0.5 text-[13px] leading-4.5 text-kit-text-2 tabular-nums">
                    {savedAt} · {templateName(locale, t, project.templateId)}
                  </span>
                  <span className="block text-[12px] leading-4 text-kit-text-2 tabular-nums">{details}</span>
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onOpen(project.id)}
                  data-testid="history-open-project"
                  className="kit-button kit-primary min-h-10 px-3 text-[13px]"
                >
                  {c.open}
                </button>
              <button
                type="button"
                aria-label={t.historyDelete.replace('{title}', () => title)}
                onClick={(event) => setDoomed({ id: project.id, trigger: event.currentTarget })}
                className="grid size-11 shrink-0 place-items-center rounded-full text-kit-text-2 hover:bg-kit-line"
              >
                <Icon name="bin" className="size-5" />
              </button>
              </div>
            </li>
          );
        })}
      </ul>
      {helpOpen && <HomeScreenDialog t={t} onDismiss={() => setHelpOpen(false)} />}
      {doomed && (
        <AlertDialog title={t.historyDeleteConfirm} home={() => doomed.trigger} onCancel={() => setDoomed(null)}>
          <div className="grid">
            <button type="button" onClick={() => setDoomed(null)} className={ALERT_ROW}>
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                setDoomed(null);
                going.current = { id: doomed.id, index: projects.findIndex((project) => project.id === doomed.id) };
                onDelete(doomed.id);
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
