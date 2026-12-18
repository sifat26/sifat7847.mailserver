'use client';

import { Copy, FileText } from 'lucide-react';
import { folderTrail, useStudioStore, type Draft } from '@/store/use-studio-store';
import { documentLinkIds, internalDocumentLink } from '@/lib/workspace-links';

export default function WorkspaceContext({ document, onSelect, onNotice }: {
  document: Draft;
  onSelect: (id: string) => void;
  onNotice: (message: string, error?: boolean) => void;
}) {
  const folders = useStudioStore(state => state.folders);
  const documents = useStudioStore(state => state.documents);
  const trail = folderTrail(folders, document.folderId);
  const backlinks = documents.filter(doc => !doc.deletedAt && doc.id !== document.id && documentLinkIds(doc.markdown).includes(document.id));
  return <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-surface px-3 py-1.5 text-xs text-muted-foreground">
    <nav aria-label="Document breadcrumb" className="min-w-0 flex-1"><ol className="flex min-w-0 flex-wrap items-center gap-1"><li>On this device</li>{trail.map(folder => <li key={folder.id} className="max-w-40 truncate"><span aria-hidden className="px-1 text-faint">/</span>{folder.name}</li>)}<li aria-current="page" className="max-w-48 truncate font-medium text-foreground"><span aria-hidden className="px-1 text-faint">/</span>{document.title}</li></ol></nav>
    <button type="button" className="inline-flex min-h-8 items-center gap-1 rounded px-2 hover:bg-elevated hover:text-foreground" onClick={async () => {
      try { await navigator.clipboard.writeText(internalDocumentLink(document.id, document.title)); onNotice('Internal Markdown link copied. Paste it in another local document.'); }
      catch { onNotice('Clipboard access failed. Allow clipboard access and retry.', true); }
    }}><Copy className="size-3" />Copy internal link</button>
    <details className="relative"><summary className="cursor-pointer rounded px-2 py-2 hover:bg-elevated">Backlinks · {backlinks.length}</summary><div className="absolute right-0 z-30 mt-1 max-h-60 w-64 overflow-auto rounded-lg border border-border bg-surface p-2 shadow-xl">{backlinks.length ? backlinks.map(doc => <button key={doc.id} type="button" onClick={() => onSelect(doc.id)} className="flex w-full items-center gap-2 rounded p-2 text-left hover:bg-elevated"><FileText className="size-3 shrink-0" /><span className="truncate">{doc.title}</span></button>) : <p className="p-2 text-xs leading-relaxed">No local documents link here yet. Copy an internal link and paste it into another document.</p>}</div></details>
  </div>;
}
