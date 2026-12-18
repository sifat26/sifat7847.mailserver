import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/newsreader';
import 'katex/dist/katex.min.css';
import '../../public/css/document.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'MailMark Studio | Your document workspace',
  description: 'A thoughtful Markdown workspace. Write, preview, share reliable snapshots, and export polished Word and PDF documents.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><body>{children}</body></html>;
}
