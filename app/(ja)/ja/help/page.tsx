import type { Metadata } from 'next';
import HelpFeedbackPage from '../../../../src/ui/HelpFeedbackPage';

export const metadata: Metadata = {
  title: '使い方ガイド · ReelsOnBeat',
  description: '使い方ガイド · 日本語',
};

export default function Page() {
  return <HelpFeedbackPage locale="ja" page="help" />;
}
