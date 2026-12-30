import type { Metadata } from 'next';
import { BRAND } from '../../../src/config/brand';
import { dictionaries } from '../../../src/i18n';
import LicensesScreen from '../../../src/ui/screens/LicensesScreen';

export const metadata: Metadata = { title: `${dictionaries['zh-Hant'].licensesTitle} · ${BRAND}` };

export default function Page() {
  return <LicensesScreen locale="zh-Hant" />;
}
