import { useEffect, useRef, useState } from 'react';
import { AGENT_GUIDE_PATH, BRAND } from '../../config/brand';
import { dictionaries, fill, type Dictionary, type Locale } from '../../i18n';
import { offered } from '../../templates/registry';
import Icon from '../Icon';
import InAppBanner from '../InAppBanner';
import tabCss from './studio-tabs.module.css';

const primary = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-kit-blue px-4 font-semibold text-white hover:bg-kit-blue-hi';

function Prompts({ t }: { t: Dictionary }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const manualField = useRef<HTMLTextAreaElement>(null);
  function selectPrompt() {
    manualField.current?.focus();
    manualField.current?.select();
  }
  useEffect(() => {
    if (status === 'manual') selectPrompt();
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(t.filesPrompt);
      setStatus('copied');
    } catch {
      if (status === 'manual') selectPrompt();
      else setStatus('manual');
    }
  }

  return (
    <>
      <p className="mb-2 text-sm leading-relaxed text-kit-text-2">{fill(t.aiIntro, offered.length)}</p>
      <ol className={tabCss.aiSteps}>
        <li>{t.aiStepMedia}</li>
        <li>{t.aiStepPlan}</li>
        <li>{fill(t.aiStepExport, offered.length)}</li>
      </ol>
      <p className={tabCss.aiPrivacy}>{t.aiPrivacy}</p>
      <button type="button" className={primary} onClick={copy}>
        <Icon name={status === 'copied' ? 'check' : 'copy'} className="size-5" />
        <span aria-live="polite">{status === 'copied' ? t.copied : t.copyPrompt}</span>
      </button>
      {status === 'manual' && (
        <label className="mt-4 block text-sm">
          {t.manualCopy}
          <textarea
            ref={manualField}
            readOnly
            value={t.filesPrompt}
            rows={7}
            onFocus={(e) => e.target.select()}
            className="mt-2 block w-full select-text rounded-xl bg-kit-surface p-3"
          />
        </label>
      )}
      <p className="mt-4 text-sm text-kit-text-2">{t.aiAccess}</p>
      <p className="mt-2 text-sm text-kit-text-2">{t.aiFallback}</p>
      <a href={AGENT_GUIDE_PATH} className="mt-2 inline-flex min-h-10 items-center text-sm font-semibold text-[#8fd1ff] underline underline-offset-4">
        {t.agentGuide}
      </a>
    </>
  );
}

export default function ProjectScreen({
  locale,
  onCancel,
  embedded = false,
}: {
  locale: Locale;
  onCancel: () => void;
  embedded?: boolean;
}) {
  const t = dictionaries[locale];

  if (embedded) {
    return (
      <section className={tabCss.section} aria-labelledby="ai-tab-heading">
        <button
          type="button"
          onClick={onCancel}
          aria-label={t.backHome.replace('{brand}', BRAND)}
          className={`focus-inset ${tabCss.backLink}`}
        >
          <Icon name="chevronLeft" className="size-4" />
          {t.backHome.replace('{brand}', BRAND)}
        </button>

        <div className={tabCss.head}>
          <div>
            <p className={tabCss.eyebrow}>
              <span />
              AI STUDIO
            </p>
            <h1 id="ai-tab-heading" className={tabCss.title}>
              {t.createAI}
            </h1>
          </div>
        </div>

        <div className="max-w-xl">
          <section className={tabCss.aiCard}>
            <Prompts t={t} />
          </section>
        </div>
      </section>
    );
  }

  return (
    <div className="min-h-dvh bg-black font-sans text-[15px] leading-relaxed text-kit-text">
      <div className="mx-auto max-w-md px-5 pb-12">
        <InAppBanner t={t} />
        <header className="relative flex h-14 items-center justify-center">
          <button
            type="button"
            onClick={onCancel}
            aria-label={t.backHome.replace('{brand}', BRAND)}
            className="absolute -left-3 grid size-11 place-items-center"
          >
            <Icon name="chevronLeft" />
          </button>
          <span className="font-serif text-[27px] italic">{BRAND}</span>
        </header>
        <h1 className="mb-2 mt-7 flex items-center gap-2 text-2xl font-bold">
          <Icon name="sparkle" />
          {t.createAI}
        </h1>
        <Prompts t={t} />
      </div>
    </div>
  );
}
