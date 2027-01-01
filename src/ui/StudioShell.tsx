import { type KeyboardEvent, type ReactNode, useRef } from 'react';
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
    ai: 'AI',
    vault: '我的',
    create: '選照片或影片',
    helpLink: '使用說明',
    feedbackLink: '回報問題',
    backHome: `回到 ${BRAND}`,
  },
  'zh-Hans': {
    navLabel: '工作区分页',
    home: '首页',
    guide: '教学',
    ai: 'AI',
    vault: '我的',
    create: '选照片或视频',
    helpLink: '使用说明',
    feedbackLink: '反馈问题',
    backHome: `返回 ${BRAND}`,
  },
  en: {
    navLabel: 'Studio sections',
    home: 'Home',
    guide: 'Guide',
    ai: 'AI',
    vault: 'Library',
    create: 'Add media',
    helpLink: 'User guide',
    feedbackLink: 'Report a problem',
    backHome: `Back to ${BRAND}`,
  },
  ja: {
    navLabel: 'スタジオメニュー',
    home: 'ホーム',
    guide: 'ガイド',
    ai: 'AI',
    vault: 'マイ',
    create: '写真・動画を選ぶ',
    helpLink: '使い方ガイド',
    feedbackLink: '問題を報告',
    backHome: `${BRAND} に戻る`,
  },
} as const;

type NavSlot = 'home' | 'guide' | 'ai' | 'vault';

type SlotSpec = {
  id: NavSlot;
  icon: 'home' | 'book' | 'sparkle' | 'folder';
  count?: number;
};

const DESKTOP_SLOTS: readonly NavSlot[] = ['guide', 'ai', 'vault'];
const MOBILE_SLOTS: readonly NavSlot[] = ['home', 'guide', 'ai', 'vault'];

const MOBILE_COL_CLASS: Record<NavSlot, string> = {
  home: css.col1,
  guide: css.col2,
  ai: css.col4,
  vault: css.col5,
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
  const lastVaultTab = useRef<'media' | 'drafts' | null>(null);
  if (tab === 'media' || tab === 'drafts') lastVaultTab.current = tab;

  const vaultCount = mediaCount + draftsCount;
  const activeSlot: NavSlot = tab === 'media' || tab === 'drafts' ? 'vault' : tab;

  const specs: Record<NavSlot, SlotSpec> = {
    home: { id: 'home', icon: 'home' },
    guide: { id: 'guide', icon: 'book' },
    ai: { id: 'ai', icon: 'sparkle' },
    vault: { id: 'vault', icon: 'folder', count: vaultCount },
  };

  function activateSlot(slot: NavSlot) {
    if (slot === 'vault') {
      const target = lastVaultTab.current ?? (draftsCount > 0 && mediaCount === 0 ? 'drafts' : 'media');
      onTab(target);
      return;
    }
    onTab(slot);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>, order: readonly NavSlot[]) {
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
    const nextSlot = order[nextIndex];
    if (nextSlot) activateSlot(nextSlot);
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
              onKeyDown={(event) => handleTabKeyDown(event, DESKTOP_SLOTS)}
            >
              {DESKTOP_SLOTS.map((id) => {
                const spec = specs[id];
                const active = activeSlot === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`desktop-tab-${id}`}
                    className={`focus-inset ${css.desktopTab}`}
                    onClick={() => activateSlot(id)}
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

      {/* Mobile bottom tab bar: Home on left, center + create action, merged Library on right (<= 800px). */}
      <nav
        inert={inert}
        aria-label={copy.navLabel}
        className={`mobile-tab-bar ${css.mobileBar}`}
        data-testid="mobile-nav"
      >
        <div
          role="tablist"
          tabIndex={-1}
          aria-label={copy.navLabel}
          className={css.mobileTabList}
          onKeyDown={(event) => handleTabKeyDown(event, MOBILE_SLOTS)}
        >
          {MOBILE_SLOTS.map((id) => {
            const spec = specs[id];
            const active = activeSlot === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`mobile-tab-${id}`}
                className={`focus-inset ${css.mobileTab} ${MOBILE_COL_CLASS[id]}`}
                onClick={() => activateSlot(id)}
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
      </nav>
    </div>
  );
}
