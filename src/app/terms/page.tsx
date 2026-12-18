import type { Metadata } from 'next';
import { LegalPage, TermsContent } from '@/components/legal-page';

export const metadata: Metadata = {
  title: 'Terms of Service | MailMark Studio',
  description: 'The terms for using MailMark Studio, including local documents, snapshots, exports, Google Drive, and email features.',
  alternates: { canonical: 'https://mailmark-studio.vercel.app/terms' },
};

export default function TermsOfService() {
  return <LegalPage kind="terms" title="Terms of Service" intro="What to expect from MailMark Studio, your responsibilities, and how sharing and connected services work."><TermsContent /></LegalPage>;
}
