import type { Locale } from '../../i18n';

const warning: Record<Locale, (selected: string, available: string) => string> = {
  'zh-Hant': (selected, available) => `所選素材約 ${selected}，目前可用的瀏覽器空間約 ${available}。匯入後可能無法暫存。仍要繼續嗎？`,
  'zh-Hans': (selected, available) => `所选素材约 ${selected}，目前可用的浏览器空间约 ${available}。导入后可能无法暂存。仍要继续吗？`,
  en: (selected, available) => `The selected media is about ${selected}, and the browser has about ${available} available. The import may not be saved. Continue?`,
  ja: (selected, available) => `選択した素材は約 ${selected} で、ブラウザーの空き容量は約 ${available} です。読み込み後に保存できない可能性があります。続けますか？`,
};

const formatBytes = (bytes: number, locale: Locale) => {
  const unit = bytes >= 1024 * 1024 ? 'MiB' : 'KiB';
  const divisor = unit === 'MiB' ? 1024 * 1024 : 1024;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / divisor)} ${unit}`;
};

/** Warn when the source files already exceed the browser's reported free quota. */
export async function confirmStorageCapacity(files: readonly File[], locale: Locale): Promise<boolean> {
  const selectedBytes = files.reduce((total, file) => total + file.size, 0);
  if (selectedBytes <= 0 || typeof navigator === 'undefined' || !navigator.storage?.estimate || typeof window === 'undefined') {
    return true;
  }

  try {
    const { quota, usage } = await navigator.storage.estimate();
    if (typeof quota !== 'number' || typeof usage !== 'number' || !Number.isFinite(quota) || !Number.isFinite(usage)) {
      return true;
    }
    const available = Math.max(0, quota - usage);
    if (selectedBytes <= available) return true;
    return window.confirm(warning[locale](formatBytes(selectedBytes, locale), formatBytes(available, locale)));
  } catch {
    // Storage estimates are optional and may be rejected by the browser.
    return true;
  }
}
