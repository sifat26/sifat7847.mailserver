import type { Metadata } from 'next';
import { LegalPage, PrivacyContent } from '@/components/legal-page';

export const metadata: Metadata = {
  title: 'Privacy Policy | MailMark Studio',
  description: 'How MailMark Studio stores browser-local documents and handles snapshots, exports, email, Google sign-in, and Drive access.',
  alternates: { canonical: 'https://mailmark-studio.vercel.app/privacy' },
};

export default function PrivacyPolicy() {
  return <LegalPage kind="privacy" title="Privacy Policy" intro="Where your writing lives, what happens when you share it, and how optional Google features handle your data."><PrivacyContent /></LegalPage>;
}
