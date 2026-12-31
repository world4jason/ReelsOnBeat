import type { Metadata } from 'next';
import HelpFeedbackPage from '../../../../src/ui/HelpFeedbackPage';

export const metadata: Metadata = {
  title: '問題を報告 · ReelsOnBeat',
  description: '問題を報告 · 日本語',
};

export default function Page() {
  return <HelpFeedbackPage locale="ja" page="feedback" />;
}
