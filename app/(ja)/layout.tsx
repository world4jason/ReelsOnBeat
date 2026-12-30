import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import RootDocument, { metadataFor } from '../../src/ui/RootDocument';

export { viewport } from '../../src/ui/RootDocument';

export const metadata: Metadata = { ...metadataFor('ja'), manifest: '/ja.webmanifest' };

export default function Layout({ children }: { children: ReactNode }) {
  return <RootDocument locale="ja">{children}</RootDocument>;
}
