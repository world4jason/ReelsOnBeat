import { editorTemplate } from '../../templates/editor-template';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AGENT_GUIDE_PATH, BRAND } from '../../config/brand';
import { dictionaries, fill, type Dictionary, type Locale } from '../../i18n';
import { ProjectError, zipTemplateIds } from '../../projects/format';
import type { Draft } from '../../projects/import';
import { editorScene } from '../editor-scene';
import { templates } from '../../templates/registry';
import { buildScene, importedAdjustment } from '../editor-state';
import Icon from '../Icon';
import InAppBanner from '../InAppBanner';
import { templateName } from '../template-names';
import PreviewCanvas from './PreviewCanvas';
import css from './editor.module.css';

const primary = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-kit-blue px-4 font-semibold text-white hover:bg-kit-blue-hi';

function Prompts({ t }: { t: Dictionary }) {
  const [copied, setCopied] = useState('');
  const [manual, setManual] = useState<{ name: string; prompt: string } | null>(null);
  const manualField = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!manual) return;
    manualField.current?.focus();
    manualField.current?.select();
  }, [manual]);
  async function copy(name: string, prompt: string) {
    setCopied('');
    setManual(null);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(name);
    } catch {
      setManual({ name, prompt });
    }
  }
  return (
    <>
      <p className="mb-5 text-kit-text-2">{fill(t.aiIntro, zipTemplateIds.length)}</p>
      <div className="divide-y divide-kit-line rounded-2xl bg-kit-surface-2 px-4">
        {[
          { name: 'ChatGPT', source: t.attachedFiles, prompt: t.filesPrompt },
          { name: 'Claude', source: t.attachedFiles, prompt: t.filesPrompt },
          { name: 'Gemini', source: t.attachedFiles, prompt: t.filesPrompt },
          { name: 'Codex', source: t.localFolder, prompt: t.folderPrompt },
          { name: 'Grok Bot', source: 'X', prompt: t.grokPrompt },
          { name: 'Muse', source: 'Instagram · Threads', prompt: t.musePrompt },
          { name: t.otherAssistants, source: t.attachedFiles, prompt: t.filesPrompt },
        ].map(({ name, source, prompt }) => (
          <button key={name} type="button" className="flex w-full items-center justify-between gap-2 py-4 text-left"
            onClick={() => copy(name, prompt)}>
            <span><strong className="block text-base">{name}</strong><span className="text-sm text-kit-text-2">{source}</span></span>
            <span aria-live="polite" className="flex items-center gap-2 rounded-lg bg-kit-surface px-3 py-2 text-sm font-semibold">
              <Icon name={copied === name ? 'check' : 'copy'} className="size-4" />
              {copied === name ? t.copied : t.copyPrompt}
            </span>
          </button>
        ))}
      </div>
      {manual && (
        <label className="mt-4 block text-sm">{manual.name} · {t.manualCopy}
          <textarea ref={manualField} readOnly value={manual.prompt} rows={7} onFocus={e => e.target.select()}
            className="mt-2 block w-full select-text rounded-xl bg-kit-surface p-3" />
        </label>
      )}
      <p className="mt-4 text-sm text-kit-text-2">{t.aiAccess}</p>
      <a href={AGENT_GUIDE_PATH} className="mt-2 inline-flex min-h-10 items-center text-sm font-semibold underline underline-offset-4">{t.agentGuide}</a>
    </>
  );
}

type Props = { locale: Locale; onDone: (draft: Draft) => void; onCancel: () => void };

function Review({ locale, draft, onDone, onCancel }: Props & { draft: Draft }) {
  const t = dictionaries[locale];
  const adjustment = useMemo(() => importedAdjustment(draft.templateId, draft.adjustment), [draft]);
  const scene = useMemo(() => editorScene(buildScene(draft, locale), adjustment), [draft, locale, adjustment]);
  const tpl = useMemo(() => editorTemplate(templates[draft.templateId], scene), [draft.templateId, scene]);
  return (
    <div className={css.editor}>
      <div className={css.frame}>
        <h1 className="py-3 text-center text-base font-semibold">{t.projectPreview}</h1>
        <div className={css.stage}>
          <div className={css.movie} data-landscape={tpl.stage && tpl.stage.width > tpl.stage.height || undefined}>
            <PreviewCanvas t={t} scene={scene} tpl={tpl} photos={draft.photos} hold="none" />
          </div>
        </div>
        <p className="truncate px-4 py-4 text-center text-sm">
          <span className="capitalize">{draft.style || templateName(locale, t, draft.templateId)}</span> · {fill(t.memories, draft.photos.length)}
        </p>
        <div className="grid grid-cols-2 gap-3 px-4 pb-4">
          <button className="rounded-xl bg-kit-surface font-semibold" onClick={onCancel}>{t.cancel}</button>
          <button className={primary} onClick={() => onDone(draft)}>{t.sheetDone}</button>
        </div>
      </div>
    </div>
  );
}

export default function ProjectScreen({ locale, onDone, onCancel, importing }: Props & { importing: boolean }) {
  const t = dictionaries[locale];
  const picker = useRef<HTMLInputElement>(null);
  const reading = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => () => reading.current?.abort(), []);
  function cancel() {
    reading.current?.abort();
    reading.current = null;
    setProgress(null);
    setDraft(null);
  }
  async function read(file: File) {
    if (reading.current) return;
    const controller = new AbortController();
    reading.current = controller;
    setProgress({ done: 0, total: 0 });
    setError('');
    try {
      const { readProject } = await import('../../projects/import');
      const result = await readProject(file, controller.signal, (done, total) => {
        if (!controller.signal.aborted) setProgress({ done, total });
      });
      if (!controller.signal.aborted) setDraft(result);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof ProjectError ? t[err.key] : t.loadFailedTitle);
    } finally {
      if (reading.current === controller) {
        reading.current = null;
        setProgress(null);
      }
    }
  }

  if (draft) return <Review locale={locale} draft={draft} onDone={onDone} onCancel={cancel} />;
  return (
    <div className="min-h-dvh bg-black font-sans text-[15px] leading-relaxed text-kit-text">
      <div className="mx-auto max-w-md px-5 pb-12">
        <InAppBanner t={t} />
        <header className="relative flex h-14 items-center justify-center">
          <button type="button" onClick={onCancel} aria-label={t.backHome.replace('{brand}', BRAND)}
            className="absolute -left-3 grid size-11 place-items-center"><Icon name="chevronLeft" /></button>
          <span className="font-serif text-[27px] italic">{BRAND}</span>
        </header>
        {progress ? (
          <div className="mt-[25dvh] text-center">
            <output className="font-semibold">{t.openingProject} {progress.total > 0 && `${progress.done} / ${progress.total}`}</output>
            <progress className="my-5 h-1 w-full accent-kit-blue" max={progress.total || 1} value={progress.total ? progress.done : undefined} />
            <button className="block min-h-11 w-full font-semibold" onClick={cancel}>{t.cancel}</button>
          </div>
        ) : (
          <>
            <h1 className="mb-2 mt-7 flex items-center gap-2 text-2xl font-bold">
              <Icon name={importing ? 'folder' : 'sparkle'} />{importing ? t.openProject : t.createAI}
            </h1>
            {!importing && <Prompts t={t} />}
            {!importing && <h2 className="mb-2 mt-8 border-t border-kit-line pt-6 text-lg font-semibold">{t.openProject}</h2>}
            <p className="mb-5 text-kit-text-2">{t.importHint}</p>
            <input type="file" className="sr-only" tabIndex={-1} aria-hidden="true" ref={picker}
              accept=".zip,application/zip,application/x-zip-compressed" onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void read(file);
              }} />
            <button className={primary} onClick={() => picker.current?.click()}>
              <Icon name="folder" className="size-5" />{t.chooseZip}
            </button>
            {error && <p role="alert" className="mt-4 rounded-xl bg-kit-surface p-3">{error}</p>}
            {importing && (
              <>
                <p className="mt-3 flex items-center justify-center gap-2 text-sm text-kit-text-2">
                  <Icon name="lock" className="size-4" />{t.preparingPrivacy}
                </p>
                <a className="mt-8 block border-t border-kit-line py-5 text-center font-semibold" href="#ai">{t.createAI}</a>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
