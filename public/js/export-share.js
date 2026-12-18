/** Document snapshots, downloads, clipboard, and email conversion. */
const ExportShare = (() => {
  let exporting = false;

  function getDocument(sourceElement) {
    const reader = sourceElement
      ? sourceElement.id === 'reader-markdown-content'
      : document.getElementById('view-reader').classList.contains('active');
    if (reader) {
      const doc = ReaderViewer.getCurrentDoc();
      if (!doc) throw new Error('Open a document before exporting or sharing.');
      return { ...doc };
    }
    const markdown = MarkdownStudio.getMarkdown();
    return { title: DocumentLinks.titleFromMarkdown(markdown), markdown, html: '' };
  }

  function filename(title) {
    return (title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 100) || 'document');
  }

  async function prepareDocument(doc) {
    if (!doc.markdown.trim() && !doc.html.trim()) throw new Error('Add content before exporting.');
    const element = document.createElement('article');
    element.className = 'export-document';
    element.dataset.theme = 'light';
    element.innerHTML = doc.markdown
      ? MarkdownStudio.parseToHtml(doc.markdown)
      : DOMPurify.sanitize(doc.html);
    const stage = document.createElement('div');
    stage.className = 'export-stage';
    stage.append(element);
    document.body.append(stage);
    try {
      await document.fonts.ready;
      await MarkdownStudio.renderMermaidDiagrams(element, { theme: 'default', htmlLabels: false });
      if (element.querySelector('.mermaid-error, .mermaid-loading-state')) {
        throw new Error('A diagram could not render. Fix its Markdown before exporting.');
      }
      element.querySelectorAll('.copy-code-btn, .diagram-action-bar').forEach((item) => item.remove());
      await Promise.all(Array.from(element.querySelectorAll('img')).map(async (image) => {
        let timeout;
        try {
          await Promise.race([
            image.decode(),
            new Promise((resolve, reject) => {
              timeout = setTimeout(() => reject(new Error('Image loading timed out.')), 15000);
            }),
          ]);
        }
        catch (error) { throw new Error(`An image could not load: ${image.alt || image.getAttribute('src')}`); }
        finally { clearTimeout(timeout); }
      }));
      return { element, dispose: () => stage.remove() };
    } catch (error) {
      stage.remove();
      throw error;
    }
  }

  function cleanSvgForCanvas(svg) {
    svg.querySelectorAll('foreignObject').forEach((object) => {
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      const x = Number(object.getAttribute('x') || 0);
      const y = Number(object.getAttribute('y') || 0);
      const width = Number(object.getAttribute('width') || 0);
      const height = Number(object.getAttribute('height') || 0);
      text.setAttribute('x', x + width / 2);
      text.setAttribute('y', y + height / 2);
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'central');
      text.setAttribute('fill', '#334155');
      text.setAttribute('font-family', 'Arial, sans-serif');
      text.setAttribute('font-size', '14');
      text.textContent = object.textContent;
      object.replaceWith(text);
    });
  }

  async function rasterizeSvgToPng(svg) {
    if (!svg) throw new Error('The diagram has not finished rendering.');
    const clone = svg.cloneNode(true);
    cleanSvgForCanvas(clone);
    const box = svg.viewBox.baseVal;
    const width = Math.ceil(box.width || svg.getBoundingClientRect().width || 800);
    const height = Math.ceil(box.height || svg.getBoundingClientRect().height || 600);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', width);
    clone.setAttribute('height', height);
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], {
      type: 'image/svg+xml;charset=utf-8',
    }));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(2.5, 8000 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(width * scale);
      canvas.height = Math.ceil(height * scale);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('This browser cannot create diagram images.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { dataUrl: canvas.toDataURL('image/png'), width, height };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function copyDiagramAsPng(svg) {
    try {
      const result = await rasterizeSvgToPng(svg);
      const blob = await (await fetch(result.dataUrl)).blob();
      if (!navigator.clipboard || !window.ClipboardItem) {
        downloadBlob(blob, 'diagram.png');
        App.showToast('Image clipboard is unavailable. Diagram downloaded instead.', 'info');
        return;
      }
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        App.showToast('Diagram copied as PNG.', 'success');
      } catch (error) {
        console.warn('Image clipboard unavailable:', error);
        downloadBlob(blob, 'diagram.png');
        App.showToast('Clipboard access was denied. Diagram downloaded instead.', 'warning');
      }
    } catch (error) {
      App.showToast(error.message, 'error');
      throw error;
    }
  }

  async function exportDocument(format, sourceElement) {
    if (exporting) {
      App.showToast('An export is already in progress.', 'info');
      return;
    }
    exporting = true;
    let prepared;
    try {
      const doc = getDocument(sourceElement);
      App.showToast(`Preparing ${format === 'docx' ? 'Word' : 'PDF'} document...`, 'info');
      prepared = await prepareDocument(doc);
      const payload = { title: doc.title, markdown: doc.markdown, html: prepared.element.innerHTML };
      if (format === 'docx') {
        if (!doc.markdown) throw new Error('This older share contains only HTML. Download HTML or PDF instead.');
        payload.diagramImages = [];
        const diagrams = prepared.element.querySelectorAll('.mermaid svg');
        for (let index = 0; index < diagrams.length; index++) {
          payload.diagramImages.push({ index, ...await rasterizeSvgToPng(diagrams[index]) });
        }
      }
      let response;
      let serverError;
      try {
        response = await fetch(`/api/export/${format}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload), signal: AbortSignal.timeout(60000),
        });
        if (!response.ok) {
          const result = await response.json();
          serverError = new Error(result.error || `Export failed (${response.status}).`);
        }
      } catch (error) {
        serverError = error;
      }
      if (response && response.ok) {
        const blob = await response.blob();
        const expectedType = format === 'pdf' ? 'application/pdf' :
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        if (!blob.size || !blob.type.includes(expectedType)) throw new Error('The server returned an invalid export.');
        downloadBlob(blob, `${filename(doc.title)}.${format}`);
        App.showToast(`${format === 'docx' ? 'Word' : 'PDF'} downloaded.`, 'success');
        return;
      }
      if (format !== 'pdf') throw serverError || new Error('Word export is unavailable.');
      console.warn('Server PDF unavailable; using browser PDF:', serverError);
      if (!window.html2pdf || prepared.element.scrollHeight > 14000) {
        App.showToast('PDF download is unavailable for this document. Choose Save as PDF in the print dialog.', 'warning', 6000);
        await printDocument(prepared.element, doc.title);
        return;
      }
      App.showToast('Using browser PDF export...', 'info');
      await window.html2pdf().set({
        margin: 12, filename: `${filename(doc.title)}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', 'img', '.mermaid-diagram-wrap', '.katex-display'] },
      }).from(prepared.element).save();
      App.showToast('PDF downloaded.', 'success');
    } catch (error) {
      console.error('Document export failed:', error);
      App.showToast(error.message || 'The document could not be exported.', 'error', 6000);
    } finally {
      if (prepared) prepared.dispose();
      exporting = false;
    }
  }

  async function standaloneHtml(element, title) {
    const response = await fetch('/css/document.css');
    if (!response.ok) throw new Error('Document styles could not load. Please try again.');
    const css = await response.text();
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${App.escapeHtml(title)}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
<style>${css}</style></head><body><main class="export-document">${element.innerHTML}</main></body></html>`;
  }

  async function printDocument(element, title) {
    const html = await standaloneHtml(element, title);
    const frame = document.createElement('iframe');
    frame.className = 'print-frame';
    frame.title = 'Printable document';
    document.body.append(frame);
    try {
      await new Promise((resolve) => {
        frame.onload = resolve;
        frame.srcdoc = html;
      });
      await frame.contentDocument.fonts.ready;
      frame.contentWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
      frame.contentWindow.focus();
      frame.contentWindow.print();
      setTimeout(() => frame.remove(), 60000);
    } catch (error) {
      frame.remove();
      throw error;
    }
  }

  async function print() {
    let prepared;
    try {
      const doc = getDocument();
      prepared = await prepareDocument(doc);
      await printDocument(prepared.element, doc.title);
    } catch (error) {
      App.showToast(error.message, 'error');
    } finally {
      if (prepared) prepared.dispose();
    }
  }

  function exportAsMarkdown() {
    try {
      const doc = getDocument();
      if (!doc.markdown.trim()) throw new Error('This document has no Markdown source to download.');
      downloadBlob(new Blob([doc.markdown], { type: 'text/markdown;charset=utf-8' }), `${filename(doc.title)}.md`);
      App.showToast('Markdown downloaded.', 'success');
    } catch (error) {
      App.showToast(error.message, 'error');
    }
  }

  async function exportAsHTML() {
    let prepared;
    try {
      const doc = getDocument();
      prepared = await prepareDocument(doc);
      const html = await standaloneHtml(prepared.element, doc.title);
      downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${filename(doc.title)}.html`);
      App.showToast('HTML downloaded.', 'success');
    } catch (error) {
      App.showToast(error.message, 'error');
    } finally {
      if (prepared) prepared.dispose();
    }
  }

  async function copyRichText() {
    let prepared;
    try {
      const doc = getDocument();
      prepared = await prepareDocument(doc);
      if (!navigator.clipboard || !window.ClipboardItem) throw new Error('Rich text clipboard is unavailable in this browser.');
      const styled = prepared.element.cloneNode(true);
      const properties = ['font-family', 'font-size', 'font-weight', 'font-style', 'color', 'background-color',
        'text-align', 'text-decoration', 'white-space', 'padding', 'margin', 'border', 'line-height'];
      const originals = [prepared.element, ...prepared.element.querySelectorAll('*')];
      const copies = [styled, ...styled.querySelectorAll('*')];
      originals.forEach((original, index) => {
        const computed = getComputedStyle(original);
        properties.forEach((property) => copies[index].style.setProperty(property, computed.getPropertyValue(property)));
      });
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([prepared.element.innerText], { type: 'text/plain' }),
        'text/html': new Blob([styled.outerHTML], { type: 'text/html' }),
      })]);
      App.showToast('Formatted text copied.', 'success');
    } catch (error) {
      App.showToast(error.message || 'Clipboard access was denied.', 'error');
    } finally {
      if (prepared) prepared.dispose();
    }
  }

  function openShareModal() {
    const input = document.getElementById('share-url-input');
    const copy = document.getElementById('btn-copy-share-url');
    const open = document.getElementById('share-open-reader-btn');
    const qr = document.getElementById('share-qr-code');
    input.value = '';
    copy.disabled = true;
    open.removeAttribute('href');
    qr.replaceChildren();
    try {
      const doc = getDocument();
      const url = DocumentLinks.create(doc.markdown, window.location.href);
      input.value = url;
      copy.disabled = false;
      open.href = url;
      App.openModal('shareModal');
      document.getElementById('share-link-status').textContent = url.length > 8000
        ? 'This is a long snapshot link. Copy the entire link; some chat apps may shorten it.'
        : 'Snapshot ready. Anyone with the complete link can read this version of your document.';
      if (url.length <= 1800 && window.QRCode) {
        const canvas = document.createElement('div');
        canvas.className = 'share-qr-image';
        qr.append(canvas);
        new QRCode(canvas, { text: url, width: 168, height: 168, correctLevel: QRCode.CorrectLevel.M });
        const caption = document.createElement('p');
        caption.textContent = 'Scan to read on another device';
        qr.append(caption);
      } else {
        qr.textContent = url.length > 1800
          ? 'This document is too large for a QR code. Use Copy link or download Markdown.'
          : 'QR preview is unavailable. Copy the link to share.';
      }
    } catch (error) {
      App.showToast(error.message, 'error', 6000);
    }
  }

  async function sendMarkdownAsEmail() {
    let prepared;
    try {
      const doc = getDocument();
      prepared = await prepareDocument(doc);
      const html = await standaloneHtml(prepared.element, doc.title);
      EmailStudio.setSubject(doc.title);
      EmailStudio.setHtml(html);
      App.switchTab('email');
      App.showToast('Document loaded into the email composer.', 'success');
    } catch (error) {
      App.showToast(error.message, 'error');
    } finally {
      if (prepared) prepared.dispose();
    }
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    document.body.append(anchor);
    anchor.click();
    setTimeout(() => { anchor.remove(); URL.revokeObjectURL(url); }, 1000);
  }

  const api = {
    exportAsWord: (source) => exportDocument('docx', source),
    exportAsPDF: (source) => exportDocument('pdf', source),
    exportAsMarkdown, exportAsHTML, copyRichText, openShareModal, print,
    sendMarkdownAsEmail, rasterizeSvgToPng, copyDiagramAsPng,
  };
  window.ExportShare = api;
  return api;
})();
