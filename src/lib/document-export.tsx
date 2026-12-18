'use client';

import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import MarkdownView from '@/components/markdown-view';
import type { StudioDocument } from './documents';

export type DocumentAction = 'pdf' | 'docx' | 'markdown' | 'html' | 'copy' | 'print' | 'email';
type Notice = (message: string, error?: boolean) => void;

const filename = (title: string) => title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 100) || 'document';
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  setTimeout(() => { anchor.remove(); URL.revokeObjectURL(url); }, 1000);
}

async function bounded<T>(promise: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([promise, new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error(message)), milliseconds); })]); }
  finally { clearTimeout(timeout); }
}

async function prepareDocument(doc: StudioDocument) {
  if (!doc.markdown.trim() && !doc.html.trim()) throw new Error('Add content before exporting.');
  const stage = document.createElement('div');
  stage.className = 'export-stage';
  stage.dataset.theme = 'light';
  stage.setAttribute('aria-hidden', 'true');
  stage.inert = true;
  const element = document.createElement('article');
  element.className = 'export-document';
  stage.append(element);
  document.body.append(stage);
  let root: Root | undefined;
  const dispose = () => { root?.unmount(); stage.remove(); };
  try {
    root = createRoot(element, { identifierPrefix: 'export-' });
    flushSync(() => root!.render(<MarkdownView document={doc} theme="light" exportMode />));
    await bounded(document.fonts.ready, 15000, 'Document fonts took too long to load.');
    const started = Date.now();
    while (element.querySelector('[data-diagram-state="loading"]')) {
      if (Date.now() - started > 35000) throw new Error('A diagram took too long to render. Try exporting again.');
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    if (element.querySelector('[data-render-error], [data-diagram-state="error"]')) throw new Error('Part of this document could not render. Fix the preview before exporting.');
    await Promise.all(Array.from(element.querySelectorAll('img')).map(async (image) => {
      try { await bounded(image.decode(), 15000, 'Image loading timed out.'); }
      catch (error) { console.error('Export image failed:', error); throw new Error(`An image could not load: ${image.alt || image.getAttribute('src')}`); }
    }));
    return { element, dispose };
  } catch (error) { dispose(); throw error; }
}

async function rasterize(svg: SVGSVGElement) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll('foreignObject').forEach((object) => {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', String(Number(object.getAttribute('x') || 0) + Number(object.getAttribute('width') || 0) / 2));
    text.setAttribute('y', String(Number(object.getAttribute('y') || 0) + Number(object.getAttribute('height') || 0) / 2));
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'central');
    text.setAttribute('font-family', 'Arial, sans-serif');
    text.setAttribute('font-size', '14');
    text.setAttribute('fill', '#334155');
    text.textContent = object.textContent;
    object.replaceWith(text);
  });
  const width = Math.ceil(svg.viewBox.baseVal.width || svg.getBoundingClientRect().width || 800);
  const height = Math.ceil(svg.viewBox.baseVal.height || svg.getBoundingClientRect().height || 600);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await bounded(image.decode(), 15000, 'A diagram image took too long to load.');
    const canvas = document.createElement('canvas');
    const scale = Math.min(2.5, 8000 / Math.max(width, height));
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot create diagram images.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/png'), width, height };
  } finally { URL.revokeObjectURL(url); }
}

async function rasterizeDiagrams(element: HTMLElement) {
  const diagrams = Array.from(element.querySelectorAll<SVGSVGElement>('.mermaid svg'));
  const images = [];
  for (const [index, svg] of diagrams.entries()) images.push({ index, ...await rasterize(svg) });
  return images;
}

async function standaloneHtml(element: HTMLElement, title: string) {
  const response = await fetch('/api/export/styles', { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Export styles could not load. Please try again.');
  const css = await response.text();
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(title)}</title><style>${css}</style></head><body><main class="export-document">${element.innerHTML}</main></body></html>`;
}

async function printDocument(element: HTMLElement, title: string) {
  const html = await standaloneHtml(element, title);
  const frame = document.createElement('iframe');
  frame.className = 'print-frame';
  frame.title = 'Printable document';
  document.body.append(frame);
  let cleanup: ReturnType<typeof setTimeout> | undefined;
  try {
    await bounded(new Promise<void>((resolve) => { frame.onload = () => resolve(); frame.srcdoc = html; }), 15000, 'The print preview took too long to load.');
    if (!frame.contentWindow || !frame.contentDocument) throw new Error('The print preview is unavailable in this browser.');
    await bounded(frame.contentDocument.fonts.ready, 15000, 'Print fonts took too long to load.');
    await Promise.all(Array.from(frame.contentDocument.images).map((image) => bounded(image.decode(), 15000, 'A print image could not load.')));
    frame.contentWindow.addEventListener('afterprint', () => { clearTimeout(cleanup); frame.remove(); }, { once: true });
    cleanup = setTimeout(() => frame.remove(), 60000);
    frame.contentWindow.focus();
    frame.contentWindow.print();
  } catch (error) { clearTimeout(cleanup); frame.remove(); throw error; }
}

function inlineStyles(element: HTMLElement) {
  const clone = element.cloneNode(true) as HTMLElement;
  const originals = [element, ...element.querySelectorAll<HTMLElement | SVGElement>('*')];
  const copies = [clone, ...clone.querySelectorAll<HTMLElement | SVGElement>('*')];
  const properties = ['font-family', 'font-size', 'font-weight', 'font-style', 'color', 'background-color', 'text-align', 'text-decoration', 'white-space', 'padding', 'margin', 'border', 'line-height'];
  originals.forEach((original, index) => {
    const computed = getComputedStyle(original);
    properties.forEach((property) => copies[index].style.setProperty(property, computed.getPropertyValue(property)));
  });
  return clone;
}

export async function performDocumentAction(doc: StudioDocument, action: DocumentAction, notify: Notice): Promise<string | undefined> {
  if (action === 'markdown') {
    if (!doc.markdown.trim()) throw new Error('This document has no Markdown source to download.');
    download(new Blob([doc.markdown], { type: 'text/markdown;charset=utf-8' }), `${filename(doc.title)}.md`);
    notify('Markdown downloaded.');
    return;
  }
  notify(`Preparing ${action === 'docx' ? 'Word document' : action === 'pdf' ? 'PDF' : 'document'}...`);
  const prepared = await prepareDocument(doc);
  try {
    if (action === 'html') {
      download(new Blob([await standaloneHtml(prepared.element, doc.title)], { type: 'text/html;charset=utf-8' }), `${filename(doc.title)}.html`);
      notify('HTML downloaded.');
    } else if (action === 'print') {
      await printDocument(prepared.element, doc.title);
      notify('Print dialog opened. Choose Save as PDF for a PDF copy.');
    } else if (action === 'copy' || action === 'email') {
      const images = await rasterizeDiagrams(prepared.element);
      prepared.element.querySelectorAll('.mermaid').forEach((diagram, index) => { const image = new Image(); image.src = images[index].dataUrl; image.alt = 'Document diagram'; diagram.replaceChildren(image); });
      const styled = inlineStyles(prepared.element);
      if (action === 'email') return standaloneHtml(styled, doc.title);
      if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error('Formatted copying is unavailable. Download HTML or Markdown instead.');
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([prepared.element.innerText], { type: 'text/plain' }), 'text/html': new Blob([styled.outerHTML], { type: 'text/html' }) })]);
      notify('Formatted text copied.');
    } else {
      const diagramImages = action === 'docx' ? await rasterizeDiagrams(prepared.element) : undefined;
      let response: Response | undefined;
      let failure: unknown;
      try {
        response = await fetch(`/api/export/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: doc.title, markdown: doc.markdown, html: prepared.element.innerHTML, diagramImages }), signal: AbortSignal.timeout(60000) });
        if (!response.ok) { const result = await response.json(); throw new Error(result.error || `Export failed (${response.status}).`); }
      } catch (error) { failure = error; }
      if (response?.ok) {
        const blob = await response.blob();
        const expectedType = action === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        if (!blob.size || !blob.type.includes(expectedType)) throw new Error('The server returned an invalid export.');
        download(blob, `${filename(doc.title)}.${action}`);
        notify(`${action === 'docx' ? 'Word document' : 'PDF'} downloaded.`);
      } else {
        if (action !== 'pdf') throw failure || new Error('Word export is unavailable.');
        console.warn('Server PDF unavailable; trying browser export:', failure);
        if (prepared.element.scrollHeight <= 14000) {
          try {
            const { default: html2pdf } = await import('html2pdf.js');
            const diagrams = Array.from(prepared.element.querySelectorAll<SVGSVGElement>('.mermaid svg'));
            for (const svg of diagrams) {
              const rendered = await rasterize(svg);
              const image = new Image();
              image.src = rendered.dataUrl;
              image.alt = 'Document diagram';
              image.width = rendered.width;
              await bounded(image.decode(), 15000, 'A diagram image took too long to load.');
              svg.replaceWith(image);
            }
            const worker = html2pdf();
            const options: Parameters<typeof worker.set>[0] & { pagebreak: { mode: string[]; avoid: string[] } } = {
              margin: 12, filename: `${filename(doc.title)}.pdf`, image: { type: 'jpeg', quality: .98 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }, pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', 'img', '.diagram-block', '.katex-display'] },
            };
            await worker.set(options).from(prepared.element).save();
            notify('PDF downloaded using browser export.');
            return;
          } catch (error) { console.error('Browser PDF failed; opening print:', error); }
        }
        notify('PDF download is unavailable. Choose Save as PDF in the print dialog.', true);
        await printDocument(prepared.element, doc.title);
      }
    }
  } finally { prepared.dispose(); }
}
