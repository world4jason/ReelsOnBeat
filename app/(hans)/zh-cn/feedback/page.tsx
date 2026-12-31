import type { Metadata } from 'next';
import HelpFeedbackPage from '../../../../src/ui/HelpFeedbackPage';

export const metadata: Metadata = {
  title: '反馈问题 · ReelsOnBeat',
  description: '反馈问题 · 简体中文',
};

export default function Page() {
  return <HelpFeedbackPage locale="zh-Hans" page="feedback" />;
}
