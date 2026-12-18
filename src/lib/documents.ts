import LZString from 'lz-string';
import snapshotLinks from '../../public/js/document-links.js';

export interface StudioDocument {
  title: string;
  markdown: string;
  html: string;
}

export const MAX_CHARACTERS = snapshotLinks.MAX_CHARACTERS;
export const titleFromMarkdown = snapshotLinks.titleFromMarkdown;
export const getSource = snapshotLinks.getSource;
export const createSnapshot = (markdown: string, href: string) => snapshotLinks.create(markdown, href, LZString);

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The operation could not be completed. Please try again.';
}

export function documentFromMarkdown(markdown: string): StudioDocument {
  return { title: titleFromMarkdown(markdown), markdown, html: '' };
}

export async function loadDocument(href: string, draft: string, fetcher: typeof fetch = fetch, signal?: AbortSignal, password?: string): Promise<StudioDocument> {
  const source = getSource(href);
  if (source.hashType === 'doc' && source.hashData?.startsWith('v2.')) {
    if (!password) throw new Error('This snapshot requires a password.');
    const { decryptSnapshot } = await import('./encrypted-snapshots');
    return documentFromMarkdown(await decryptSnapshot(href, password));
  }
  if (source.hashType) return snapshotLinks.decode(source, LZString);
  if (!source.shared) return documentFromMarkdown(draft);
  if (!source.id) throw new Error('This document link is incomplete. Ask the sender to copy the entire link again.');

  const response = await fetcher(`/api/share/${encodeURIComponent(source.id)}`, { cache: 'no-store', signal });
  if (!response.ok) {
    throw new Error(response.status === 404
      ? 'This shared document could not be found. Ask the sender for a new snapshot link.'
      : `The document could not load (${response.status}). Please try again.`);
  }
  const result: unknown = await response.json();
  if (!result || typeof result !== 'object' || !('document' in result)) throw new Error('The server returned an invalid document.');
  const doc = result.document;
  if (!doc || typeof doc !== 'object') throw new Error('The server returned an invalid document.');
  const markdown = 'markdown' in doc && typeof doc.markdown === 'string' ? doc.markdown : '';
  const html = 'html' in doc && typeof doc.html === 'string' ? doc.html : '';
  if ((!markdown.trim() && !html.trim()) || markdown.length > MAX_CHARACTERS) throw new Error('The shared document is empty or invalid.');
  return {
    title: 'title' in doc && typeof doc.title === 'string' && doc.title.trim() ? doc.title : titleFromMarkdown(markdown),
    markdown,
    html,
  };
}

export function toggleTask(markdown: string, targetIndex: number): string {
  let index = 0;
  let fence: string | null = null;
  return markdown.split('\n').map((line) => {
    const marker = line.match(/^\s*(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      return line;
    }
    if (fence) return line;
    return line.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+.*)$/, (match, prefix: string, checked: string, suffix: string) =>
      index++ === targetIndex ? `${prefix}${checked === ' ' ? 'x' : ' '}${suffix}` : match);
  }).join('\n');
}

export const DEFAULT_MARKDOWN = `# A little space for big ideas

Turn a blank page into something worth sharing. Write in Markdown, see it take shape, and share a short cloud link or an offline snapshot.

## Made for your workflow

- **Write naturally.** Headings, lists, tables, and code, all in one place.
- **Share confidently.** Choose a view-only link, allow shared editing, or send a separate offline snapshot.
- **Take it with you.** Download an editable Word document or a polished PDF.

> Good ideas deserve a clear, thoughtful document.

## The details matter

| Feature | Ready when you are |
| --- | --- |
| Live preview | See every change as you write |
| Beautiful exports | Word, PDF, Markdown, and HTML |
| Your preferred view | Light, dark, and distraction-free reading |

### Your next steps

- [x] Find a better place to write
- [ ] Make this document your own
- [ ] Share your first document

### A simple connection

\`\`\`mermaid
flowchart LR
  Idea[An idea] --> Write[Make it clear]
  Write --> Share[Share it]
\`\`\`

And room for the occasional equation: $E = mc^2$.
`;
