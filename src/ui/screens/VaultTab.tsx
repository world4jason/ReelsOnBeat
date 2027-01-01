import type { ReactNode } from 'react';
import type { Locale } from '../../i18n';
import Icon from '../Icon';
import css from './studio-tabs.module.css';

const copy = {
  'zh-Hant': {
    back: '回到模板庫',
    switchLabel: '我的本機檔案分頁',
    media: '素材庫',
    drafts: '草稿與作品',
  },
  'zh-Hans': {
    back: '返回模板库',
    switchLabel: '我的本地文件分页',
    media: '素材库',
    drafts: '草稿与作品',
  },
  en: {
    back: 'Back to templates',
    switchLabel: 'Library sections',
    media: 'Media',
    drafts: 'Drafts & exports',
  },
  ja: {
    back: 'テンプレート一覧へ',
    switchLabel: 'ライブラリ切り替え',
    media: '素材',
    drafts: '下書き・作品',
  },
} as const;

export default function VaultTab({
  locale,
  section,
  mediaCount,
  draftsCount,
  onSection,
  onBrowseTemplates,
  children,
}: {
  locale: Locale;
  section: 'media' | 'drafts';
  mediaCount: number;
  draftsCount: number;
  onSection: (next: 'media' | 'drafts') => void;
  onBrowseTemplates: () => void;
  children: ReactNode;
}) {
  const c = copy[locale];
  return (
    <div className={css.vaultWrap}>
      <div className={css.vaultTop}>
        <button type="button" className={`focus-inset ${css.backLink}`} onClick={onBrowseTemplates}>
          <Icon name="chevronLeft" className="size-4" />
          {c.back}
        </button>

        <div role="tablist" aria-label={c.switchLabel} className={css.vaultSwitch} data-testid="vault-switcher">
          <button
            type="button"
            role="tab"
            aria-selected={section === 'media'}
            data-testid="vault-tab-media"
            onClick={() => onSection('media')}
            className={`focus-inset ${css.vaultSwitchTab}`}
          >
            <Icon name="squares" className="size-4" />
            <span>{c.media}</span>
            {mediaCount > 0 && <span className={css.vaultCount} data-testid="vault-badge-media">{mediaCount}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'drafts'}
            data-testid="vault-tab-drafts"
            onClick={() => onSection('drafts')}
            className={`focus-inset ${css.vaultSwitchTab}`}
          >
            <Icon name="folder" className="size-4" />
            <span>{c.drafts}</span>
            {draftsCount > 0 && <span className={css.vaultCount} data-testid="vault-badge-drafts">{draftsCount}</span>}
          </button>
        </div>
      </div>

      {children}
    </div>
  );
}
