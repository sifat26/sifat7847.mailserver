import type { Metadata } from 'next';
import SharedWorkspace from '@/components/shared-workspace';

export const metadata: Metadata = {
  title: 'Shared document | MailMark Studio',
  description: 'Read a shared MailMark document.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function SharedPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SharedWorkspace key={id} id={id} />;
}
