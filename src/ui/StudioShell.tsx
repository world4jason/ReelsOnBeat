import { type KeyboardEvent, type ReactNode } from 'react';
import { BRAND, INSTAGRAM, INSTAGRAM_URL, SOURCE_URL } from '../config/brand';
import { type Dictionary, LOCALE_PATH, type Locale } from '../i18n';
import type { StudioTab } from '../features/navigation/use-project-navigation';
import Icon from './Icon';
import InAppBanner from './InAppBanner';
import LanguageSwitch from './LanguageSwitch';
import css from './studio-shell.module.css';

const navCopy = {
  'zh-Hant': {
    navLabel: '工作區分頁',
    trust: '免費 · 免註冊',
    home: '首頁',
    guide: '教學',
    media: '素材',
    ai: 'AI',
    drafts: '草稿夾',
    create: '選照片或影片',
    helpLink: '使用說明',
    feedbackLink: '回報問題',
    backHome: `回到 ${BRAND}`,
  },
  'zh-Hans': {
    navLabel: '工作区分页',
    trust: '免费 · 免注册',
    home: '首页',
    guide: '教学',
    media: '素材',
    ai: 'AI',
    drafts: '草稿箱',
    create: '选照片或视频',
    helpLink: '使用说明',
    feedbackLink: '反馈问题',
    backHome: `返回 ${BRAND}`,
  },
  en: {
    navLabel: 'Studio sections',
    trust: 'Free · No sign-up',
    home: 'Home',
    guide: 'Guide',
    media: 'Media',
    ai: 'AI',
    drafts: 'Drafts',
    create: 'Add media',
    helpLink: 'User guide',
    feedbackLink: 'Report a problem',
    backHome: `Back to ${BRAND}`,
  },
  ja: {
    navLabel: 'スタジオメニュー',
    trust: '無料・登録不要',
    home: 'ホーム',
    guide: 'ガイド',
    media: '素材',
    ai: 'AI',
    drafts: '下書き',
    create: '写真・動画を選ぶ',
    helpLink: '使い方ガイド',
    feedbackLink: '問題を報告',
    backHome: `${BRAND} に戻る`,
  },
} as const;

type BarTab = 'home' | 'media' | 'ai' | 'drafts';

type TabSpec = {
  id: BarTab;
  icon: 'home' | 'squares' | 'sparkle' | 'folder';
  count?: number;
};

const DESKTOP_TABS: readonly BarTab[] = ['media', 'ai', 'drafts'];
const MOBILE_TABS: readonly BarTab[] = ['home', 'media', 'ai', 'drafts'];

const MOBILE_COL_CLASS: Record<BarTab, string> = {
  home: css.col1,
  media: css.col2,
  ai: css.col4,
  drafts: css.col5,
};

export default function StudioShell({
  locale,
  t,
  ready,
  pickReady = ready,
  tab,
  onTab,
  onPick,
  mediaCount,
  draftsCount,
  inert = false,
  children,
}: {
  locale: Locale;
  t: Dictionary;
  ready: boolean;
  pickReady?: boolean;
  tab: StudioTab;
  onTab: (tab: StudioTab) => void;
  onPick: () => void;
  mediaCount: number;
  draftsCount: number;
  inert?: boolean;
  children: ReactNode;
}) {
  const copy = navCopy[locale];

  const specs: Record<BarTab, TabSpec> = {
    home: { id: 'home', icon: 'home' },
    media: { id: 'media', icon: 'squares', count: mediaCount },
    ai: { id: 'ai', icon: 'sparkle' },
    drafts: { id: 'drafts', icon: 'folder', count: draftsCount },
  };

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>, order: readonly BarTab[]) {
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
              <span className={css.brandText}>
                <b>{BRAND}</b>
                <small className={css.brandSub}>
                  <i aria-hidden="true" />
                  {copy.trust}
                </small>
              </span>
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
            <button
              type="button"
              disabled={!pickReady}
              aria-label={t.pickFromAlbum}
              title={t.pickFromAlbum}
              data-return="pick"
              data-testid="desktop-create-btn"
              onClick={onPick}
              className={`focus-inset ${css.desktopCreate}`}
            >
              <Icon name="plus" className="size-4" />
              <span>{copy.create}</span>
            </button>
            <button
              type="button"
              aria-label={copy.guide}
              title={copy.guide}
              aria-pressed={tab === 'guide'}
              data-testid="header-guide-btn"
              onClick={() => onTab(tab === 'guide' ? 'home' : 'guide')}
              className={`focus-inset ${css.guideButton}`}
            >
              <Icon name="help" className="size-4.5" />
              <span>{copy.guide}</span>
            </button>
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener"
              aria-label={`Instagram @${INSTAGRAM}`}
              title={`Instagram @${INSTAGRAM}`}
              className={`focus-inset ${css.guideButton} ${css.instagram}`}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none" />
              </svg>
            </a>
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
              {t.footerSourceLink}
            </a>
            <a href={INSTAGRAM_URL} target="_blank" rel="noopener">
              Instagram @{INSTAGRAM}
            </a>
          </nav>
        </footer>
      </div>

      {/* Mobile bottom tab bar: Home, Media, centered + create action, AI, Drafts (<= 800px). */}
      <div
        inert={inert}
        className={`mobile-tab-bar ${css.mobileBar}`}
        data-testid="mobile-nav"
      >
        <div
          role="tablist"
          tabIndex={-1}
          aria-label={copy.navLabel}
          className={css.mobileTabList}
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
                className={`focus-inset ${css.mobileTab} ${MOBILE_COL_CLASS[id]}`}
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

        <button
          type="button"
          disabled={!pickReady}
          aria-label={t.pickFromAlbum}
          title={t.pickFromAlbum}
          data-return="pick"
          data-testid="mobile-create-btn"
          onClick={onPick}
          className={`focus-inset ${css.mobileCreate} ${css.col3}`}
        >
          <span className={css.mobileCreatePill} aria-hidden="true">
            <Icon name="plus" className="size-5" />
          </span>
        </button>
      </div>
    </div>
  );
}
