import AppShell from '../../../src/ui/AppShell';
import { homeMetadata } from '../../../src/ui/RootDocument';

export const metadata = homeMetadata('zh-Hant');

export default function Page() {
  return <AppShell locale="zh-Hant" />;
}
