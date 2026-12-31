import type { Metadata } from 'next';
import HelpFeedbackPage from '../../../../src/ui/HelpFeedbackPage';

export const metadata: Metadata = {
  title: 'User guide · ReelsOnBeat',
  description: 'User guide · English',
};

export default function Page() {
  return <HelpFeedbackPage locale="en" page="help" />;
}
