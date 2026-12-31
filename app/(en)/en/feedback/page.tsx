import type { Metadata } from 'next';
import HelpFeedbackPage from '../../../../src/ui/HelpFeedbackPage';

export const metadata: Metadata = {
  title: 'Report a problem · ReelsOnBeat',
  description: 'Report a problem · English',
};

export default function Page() {
  return <HelpFeedbackPage locale="en" page="feedback" />;
}
