'use client';

import { Component, isValidElement, memo, useMemo, type ErrorInfo, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import type { PluggableList } from 'unified';
import { Copy } from 'lucide-react';
import Diagram from './diagram';
import type { StudioDocument } from '@/lib/documents';
import { markdownTree } from '@/lib/markdown';

class RenderBoundary extends Component<{ source: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Markdown preview failed:', error, info.componentStack); }
  componentDidUpdate(previous: Readonly<{ source: string }>) {
    if (previous.source !== this.props.source && this.state.failed) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? <div data-render-error><p role="alert">The preview could not render. Your original source is shown below.</p><pre>{this.props.source}</pre></div> : this.props.children;
  }
}

function MarkdownView({ document, theme, onToggleTask, onNotice, onOpenDocument, exportMode = false }: {
  document: StudioDocument;
  theme: 'light' | 'dark';
  onToggleTask?: (index: number) => void;
  onNotice?: (message: string, error?: boolean) => void;
  exportMode?: boolean;
  onOpenDocument?: (id: string) => void;
}) {
  const source = document.markdown || document.html;
  const plugins = useMemo<PluggableList>(() => [() => () => markdownTree(source)], [source]);
  return <div className="document-prose" data-markdown-ready>
    <RenderBoundary source={source}>
      <ReactMarkdown rehypePlugins={plugins} components={{
        code({ className, children, node: _node, ...props }) {
          if (/language-mermaid/.test(className || '')) return <Diagram code={String(children).replace(/\n$/, '')} theme={theme} />;
          return <code className={className} {...props}>{children}</code>;
        },
        pre({ children }) {
          const child = isValidElement<{ className?: string; children?: ReactNode }>(children) ? children : null;
          if (child && /language-mermaid/.test(child.props.className || '')) return children;
          const language = child?.props.className?.match(/language-([^ ]+)/)?.[1] || 'code';
          return <div className="code-block"><div className="code-caption"><span>{language}</span>{!exportMode && <button aria-label="Copy code" title="Copy code" onClick={async (event) => {
            try {
              const text = event.currentTarget.closest('.code-block')?.querySelector('pre')?.textContent || '';
              await navigator.clipboard.writeText(text);
              onNotice?.('Code copied.');
            } catch (error) {
              console.warn('Code clipboard unavailable:', error);
              onNotice?.('Clipboard access was denied. Select and copy the code manually.', true);
            }
          }}><Copy size={14} /></button>}</div><pre>{children}</pre></div>;
        },
        input({ node, checked }) {
          const index = Number(node?.properties['data-task-index']);
          return <input type="checkbox" checked={Boolean(checked)} disabled={!onToggleTask} aria-label={`Task ${index + 1}`} onChange={() => onToggleTask?.(index)} />;
        },
        a({ children, ...props }) {
          const internal = props.href?.match(/^\/?\?doc=([a-zA-Z0-9-]+)$/);
          if (internal && onOpenDocument && !exportMode) return <a {...props} onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onOpenDocument(internal[1]); } }}>{children}</a>;
          return <a {...props} target="_blank" rel="noopener noreferrer">{children}</a>; },
      }}>{source}</ReactMarkdown>
    </RenderBoundary>
  </div>;
}

export default memo(MarkdownView);
