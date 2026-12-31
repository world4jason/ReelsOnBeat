import { type KeyboardEvent, type ReactNode } from 'react';
import { BRAND, SOURCE_URL } from '../config/brand';
import { type Dictionary, LOCALE_PATH, type Locale } from '../i18n';
import type { StudioTab } from '../features/navigation/use-project-navigation';
import Icon from './Icon';
import InAppBanner from './InAppBanner';
import LanguageSwitch from './LanguageSwitch';
import css from './studio-shell.module.css';

const navCopy = {
  'zh-Hant': {
    navLabel: '工作區分頁',
    home: '首頁',
    guide: '教學',
    media: '素材',
    ai: 'AI',
    drafts: '草稿夾',
    helpLink: '使用說明',
    feedbackLink: '回報問題',
    backHome: `回到 ${BRAND}`,
  },
  'zh-Hans': {
    navLabel: '工作区分页',
    home: '首页',
    guide: '教学',
    media: '素材',
    ai: 'AI',
    drafts: '草稿箱',
    helpLink: '使用说明',
    feedbackLink: '反馈问题',
    backHome: `返回 ${BRAND}`,
  },
  en: {
    navLabel: 'Studio sections',
    home: 'Home',
    guide: 'Guide',
    media: 'Media',
    ai: 'AI',
    drafts: 'Drafts',
    helpLink: 'User guide',
    feedbackLink: 'Report a problem',
    backHome: `Back to ${BRAND}`,
  },
  ja: {
    navLabel: 'スタジオメニュー',
    home: 'ホーム',
    guide: 'ガイド',
    media: '素材',
    ai: 'AI',
    drafts: '下書き',
    helpLink: '使い方ガイド',
    feedbackLink: '問題を報告',
    backHome: `${BRAND} に戻る`,
  },
} as const;

type TabSpec = {
  id: StudioTab;
  icon: 'home' | 'book' | 'squares' | 'sparkle' | 'folder';
  count?: number;
};

const DESKTOP_TABS: readonly StudioTab[] = ['guide', 'media', 'ai', 'drafts'];
const MOBILE_TABS: readonly StudioTab[] = ['home', 'guide', 'media', 'ai', 'drafts'];

export default function StudioShell({
  locale,
  t,
  ready,
  tab,
  onTab,
  mediaCount,
  draftsCount,
  inert = false,
  children,
}: {
  locale: Locale;
  t: Dictionary;
  ready: boolean;
  tab: StudioTab;
  onTab: (tab: StudioTab) => void;
  mediaCount: number;
  draftsCount: number;
  inert?: boolean;
  children: ReactNode;
}) {
  const copy = navCopy[locale];
  const specs: Record<StudioTab, TabSpec> = {
    home: { id: 'home', icon: 'home' },
    guide: { id: 'guide', icon: 'book' },
    media: { id: 'media', icon: 'squares', count: mediaCount },
    ai: { id: 'ai', icon: 'sparkle' },
    drafts: { id: 'drafts', icon: 'folder', count: draftsCount },
  };

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>, order: readonly StudioTab[]) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIndex < 0) return;
    event.preventDefault();
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? order.length - 1
          : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length;
    const nextTab = order[nextIndex];
    if (nextTab) onTab(nextTab);
    buttons[nextIndex]?.focus();
  }

  return (
    <div className={`enter-screen ${css.page}`} data-studio-tab={tab}>
      <div className={css.shell}>
        <div inert={inert}>
          <InAppBanner t={t} />
        </div>

        <header inert={inert} className={css.header}>
          <div className={css.headerStart}>
            <a
              href={LOCALE_PATH[locale]}
              aria-label={`${BRAND} home`}
              className={`focus-inset ${css.brand}`}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                onTab('home');
              }}
            >
              <span className={css.brandGlyph}>R</span>
              <span><b>{BRAND}</b></span>
            </a>

            <div
              role="tablist"
              tabIndex={-1}
              aria-label={copy.navLabel}
              className={css.desktopTabs}
              data-testid="desktop-nav"
              onKeyDown={(event) => handleTabKeyDown(event, DESKTOP_TABS)}
            >
              {DESKTOP_TABS.map((id) => {
                const spec = specs[id];
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`desktop-tab-${id}`}
                    className={`focus-inset ${css.desktopTab}`}
                    onClick={() => onTab(id)}
                  >
                    <Icon name={spec.icon} className="size-4" />
                    <span>{copy[id]}</span>
                    {spec.count !== undefined && spec.count > 0 && (
                      <span className={css.badge} data-testid={`desktop-tab-badge-${id}`}>
                        {spec.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={css.headerEnd}>
            <span className={css.localBadge}>
              <span />
              {t.localMedia}
            </span>
            <LanguageSwitch t={t} locale={locale} ready={ready} />
          </div>
        </header>

        <div className={css.content}>{children}</div>

        <footer inert={inert} className={css.footer}>
          <div>
            <b>{BRAND}</b>
            <span>Made on this device</span>
          </div>
          <nav aria-label={copy.helpLink}>
            <a href={`${LOCALE_PATH[locale]}/help`}>{copy.helpLink}</a>
            <a href={`${LOCALE_PATH[locale]}/feedback`}>{copy.feedbackLink}</a>
            <a href={`${LOCALE_PATH[locale]}/licenses`}>{t.licensesLink}</a>
            <a href={SOURCE_URL} target="_blank" rel="noopener">
              {t.sourceLink}
            </a>
          </nav>
        </footer>
      </div>

      {/* Mobile bottom tab bar: Home is shown ONLY on mobile (<= 800px). */}
      <div
        inert={inert}
        role="tablist"
        tabIndex={-1}
        aria-label={copy.navLabel}
        className={`mobile-tab-bar ${css.mobileBar}`}
        data-testid="mobile-nav"
        onKeyDown={(event) => handleTabKeyDown(event, MOBILE_TABS)}
      >
        {MOBILE_TABS.map((id) => {
          const spec = specs[id];
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`mobile-tab-${id}`}
              className={`focus-inset ${css.mobileTab}${id === 'media' ? ` ${css.mobileTabCenter}` : ''}`}
              onClick={() => onTab(id)}
            >
              <span className={css.mobileIconWrap}>
                <Icon name={spec.icon} className="size-5" />
                {spec.count !== undefined && spec.count > 0 && (
                  <span className={css.mobileBadge} data-testid={`mobile-tab-badge-${id}`}>
                    {spec.count}
                  </span>
                )}
              </span>
              <span>{copy[id]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
