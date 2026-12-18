'use client';

import { useEffect, useId, useState } from 'react';
import { AlertCircle, LoaderCircle } from 'lucide-react';
import { errorMessage } from '@/lib/documents';

let renderQueue = Promise.resolve();

function renderDiagram(code: string, theme: 'light' | 'dark', id: string) {
  const rendering = renderQueue.then(async () => {
    const { default: mermaid } = await import('mermaid');
    mermaid.initialize({ startOnLoad: false, theme: theme === 'dark' ? 'dark' : 'default', securityLevel: 'strict', suppressErrorRendering: true, fontFamily: 'Inter, Arial, sans-serif', flowchart: { htmlLabels: false } });
    return (await mermaid.render(id, code)).svg;
  });
  // A failed diagram must not block later queued renders; the caller reports it.
  renderQueue = rendering.then(() => undefined, () => undefined);
  return rendering;
}

export default function Diagram({ code, theme }: { code: string; theme: 'light' | 'dark' }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [result, setResult] = useState({ svg: '', error: '', source: '' });
  useEffect(() => {
    let active = true;
    const source = `${theme}:${code}`;
    const timeout = setTimeout(() => { if (active) setResult({ svg: '', source, error: 'Diagram rendering timed out. Try simplifying the diagram.' }); active = false; }, 30000);
    renderDiagram(code, theme, `diagram${id}`).then((svg) => {
      if (active) setResult({ svg, error: '', source });
    }).catch((error: unknown) => {
      console.error('Diagram rendering failed:', error);
      if (active) setResult({ svg: '', source, error: errorMessage(error) });
    }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); };
  }, [code, theme, id]);
  const current = result.source === `${theme}:${code}`;
  const state = current && result.error ? 'error' : current && result.svg ? 'ready' : 'loading';
  return <div className="diagram-block" data-diagram-state={state}>
    {state === 'ready' ? <div className="mermaid" dangerouslySetInnerHTML={{ __html: result.svg }} />
      : state === 'error' ? <div className="diagram-error" role="alert"><AlertCircle size={18} /><div><strong>Diagram could not render</strong><p>{result.error}</p><pre>{code}</pre></div></div>
        : <div className="diagram-loading"><LoaderCircle size={18} className="spinning" /> Preparing diagram...</div>}
  </div>;
}
