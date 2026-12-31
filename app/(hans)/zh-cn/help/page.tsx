import type { Metadata } from 'next';
import HelpFeedbackPage from '../../../../src/ui/HelpFeedbackPage';

export const metadata: Metadata = {
  title: '使用说明 · ReelsOnBeat',
  description: '使用说明 · 简体中文',
};

export default function Page() {
  return <HelpFeedbackPage locale="zh-Hans" page="help" />;
}
