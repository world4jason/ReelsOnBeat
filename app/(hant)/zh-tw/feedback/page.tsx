import type { Metadata } from 'next';
import HelpFeedbackPage from '../../../../src/ui/HelpFeedbackPage';

export const metadata: Metadata = {
  title: '回報問題 · ReelsOnBeat',
  description: '回報問題 · 繁體中文',
};

export default function Page() {
  return <HelpFeedbackPage locale="zh-Hant" page="feedback" />;
}
