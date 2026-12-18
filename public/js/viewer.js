/**
 * Standalone Markdown Viewer Module
 * Inspired by markdownlivepreview.dev/viewer
 * Features: Auto Table of Contents (TOC), Reader Typography, Export, Print & Fork to Editor
 */

const ReaderViewer = (() => {
  let currentDoc = null;
  let loadSequence = 0;

  async function loadDocument(source = DocumentLinks.getSource(window.location.href)) {
    const sequence = ++loadSequence;
    currentDoc = null;
    const viewerBody = document.getElementById('reader-markdown-content');
    const viewerTitle = document.getElementById('reader-doc-title');
    const tocList = document.getElementById('reader-toc-list');

    if (!viewerBody) return;
    setDocumentControls(false);
    viewerBody.setAttribute('aria-busy', 'true');
    if (tocList) tocList.replaceChildren();
    if (viewerTitle) viewerTitle.textContent = 'Loading document...';
    const progress = document.getElementById('reader-progress-bar');
    if (progress) progress.style.width = '0%';
    const scroller = document.getElementById('reader-main-scroller');
    if (scroller) scroller.scrollTop = 0;

    viewerBody.innerHTML = `
      <div style="text-align: center; padding: 60px 20px; color: #64748b;">
        <i class="fa-solid fa-spinner fa-spin fa-2x"></i>
        <p style="margin-top: 16px; font-size: 1.1rem;">Retrieving document...</p>
      </div>
    `;

    let doc;
    try {
      if (source.hashType) {
        doc = DocumentLinks.decode(source);
      } else if (source.shared) {
        if (!source.id) throw new Error('The shared document ID is missing.');
        const response = await fetch(`/api/share/${encodeURIComponent(source.id)}`, {
          cache: 'no-store', signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) {
          throw new Error(response.status === 404
            ? 'This saved link is no longer available. Ask the sender to create a new snapshot link.'
            : 'The document server is unavailable. Please try this link again.');
        }
        const result = await response.json();
        doc = result.document;
        if (!doc || (typeof doc.markdown !== 'string' && typeof doc.html !== 'string')) {
          throw new Error('The document server returned an invalid document.');
        }
      } else {
        const markdown = MarkdownStudio.getMarkdown();
        doc = { title: DocumentLinks.titleFromMarkdown(markdown), markdown, html: '' };
      }
    } catch (error) {
      if (sequence !== loadSequence) return;
      console.error('Unable to open shared document:', error);
      viewerBody.replaceChildren();
      const state = document.createElement('div');
      state.className = 'reader-empty-state';
      state.setAttribute('role', 'alert');
      const heading = document.createElement('h2');
      heading.textContent = 'Document unavailable';
      const message = document.createElement('p');
      message.textContent = error.message;
      const retry = document.createElement('button');
      retry.className = 'btn btn-secondary';
      retry.textContent = 'Try again';
      retry.onclick = () => loadDocument(source);
      state.append(heading, message, retry);
      viewerBody.append(state);
      viewerBody.setAttribute('aria-busy', 'false');
      if (viewerTitle) viewerTitle.textContent = 'Document unavailable';
      if (tocList) tocList.innerHTML = '<li class="toc-empty">Document could not be loaded</li>';
      return;
    }
    if (sequence !== loadSequence) return;
    const markdown = doc.markdown || '';
    let html = doc.html || '';
    const docTitle = doc.title || DocumentLinks.titleFromMarkdown(markdown);
    viewerBody.setAttribute('aria-busy', 'false');

    // If still no markdown found
    if (!markdown && !html) {
      viewerBody.innerHTML = `
        <div style="text-align: center; padding: 60px 20px; color: #64748b;">
          <i class="fa-solid fa-book-open-reader fa-3x" style="color: var(--primary); margin-bottom: 16px;"></i>
          <h2 style="margin: 0 0 8px; color: var(--text-main);">No Document to Display</h2>
          <p style="color: var(--text-secondary); max-width: 450px; margin: 0 auto 24px;">
            Write or paste a markdown document in Markdown Studio to view it here, or open a shared link.
          </p>
          <button class="btn btn-primary" onclick="App.switchTab('markdown')">
            <i class="fa-solid fa-pen-nib"></i> Open Markdown Studio
          </button>
        </div>
      `;
      if (tocList) tocList.innerHTML = '<li style="font-size:0.8rem; color:#94a3b8;">No document loaded</li>';
      if (viewerTitle) viewerTitle.textContent = 'Document Viewer';
      return;
    }

    currentDoc = { title: docTitle, markdown, html };

    if (viewerTitle) viewerTitle.textContent = docTitle;

    // Render markdown using the unified parser
    const studio = window.MarkdownStudio || (typeof MarkdownStudio !== 'undefined' ? MarkdownStudio : null);
    if (markdown && studio && studio.parseToHtml) {
      html = studio.parseToHtml(markdown);
    } else if (markdown && window.marked) {
      html = window.marked.parse(markdown);
    }
    if (window.DOMPurify) html = window.DOMPurify.sanitize(html, { ADD_TAGS: ['annotation', 'semantics'] });
    else if (!markdown) html = `<pre>${html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>`;
    viewerBody.innerHTML = html;
    document.title = `${docTitle} | MailMark Studio`;
    setDocumentControls(true);
    if (!markdown) {
      ['btn-reader-word', 'btn-reader-edit', 'btn-reader-share', 'btn-reader-markdown'].forEach((id) => {
        const button = document.getElementById(id);
        if (button) button.disabled = true;
      });
    }

    // Apply syntax highlighting (skip Mermaid blocks)
    if (window.hljs) {
      viewerBody.querySelectorAll('pre code').forEach((block) => {
        if (block.classList.contains('language-mermaid') || block.classList.contains('mermaid')) {
          return;
        }
        window.hljs.highlightElement(block);
        if (studio) studio.wrapCodeBlockWithCopy(block);
      });
    }

    function setDocumentControls(enabled) {
      ['btn-reader-word', 'btn-reader-pdf', 'btn-reader-print', 'btn-reader-edit', 'btn-reader-share',
        'btn-reader-markdown', 'btn-reader-html'].forEach((id) => {
        const button = document.getElementById(id);
        if (button) button.disabled = !enabled;
      });
    }

    // Build Table of Contents
    buildTOC(viewerBody, tocList);

    // Render Mermaid diagrams in Reader View
    if (studio && typeof studio.renderMermaidDiagrams === 'function') {
      studio.renderMermaidDiagrams(viewerBody);
    }
  }

  function buildTOC(contentEl, tocList) {
    if (!tocList) return;
    tocList.innerHTML = '';

    const headings = contentEl.querySelectorAll('h1, h2, h3');
    if (headings.length === 0) {
      tocList.innerHTML = '<li style="font-size:0.8rem; color:#94a3b8;">No headings found</li>';
      return;
    }

    headings.forEach((heading, idx) => {
      const headingId = `heading-${idx}`;
      heading.id = headingId;

      const tag = heading.tagName.toLowerCase();
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.className = `toc-link ${tag}`;
      a.textContent = heading.innerText;
      a.href = `#${headingId}`;
      a.onclick = (e) => {
        e.preventDefault();
        heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const wrapper = document.getElementById('reader-wrapper');
        if (window.innerWidth <= 768 && wrapper) {
          wrapper.classList.remove('sidebar-open');
        }
      };

      li.appendChild(a);
      tocList.appendChild(li);
    });
  }

  function setupControls() {
    const container = document.getElementById('reader-container');
    const wrapper = document.getElementById('reader-wrapper');
    const scroller = document.getElementById('reader-main-scroller');
    const progressBar = document.getElementById('reader-progress-bar');

    // 1. Sidebar Hide / Unhide Toggle
    const toggleSidebarBtn = document.getElementById('btn-toggle-reader-sidebar');
    const collapseSidebarBtn = document.getElementById('btn-collapse-reader-sidebar');

    function toggleSidebar(forceState) {
      if (!wrapper) return;
      if (window.innerWidth <= 768) {
        const isOpen = forceState !== undefined 
          ? forceState 
          : !wrapper.classList.contains('sidebar-open');
        wrapper.classList.toggle('sidebar-open', isOpen);
        if (toggleSidebarBtn) {
          toggleSidebarBtn.classList.toggle('active', isOpen);
        }
      } else {
        const isCollapsed = forceState !== undefined 
          ? forceState 
          : !wrapper.classList.contains('sidebar-collapsed');
        
        wrapper.classList.toggle('sidebar-collapsed', isCollapsed);
        App.writePreference('reader_sidebar_collapsed', isCollapsed ? 'true' : 'false');

        if (toggleSidebarBtn) {
          toggleSidebarBtn.classList.toggle('active', isCollapsed);
          const icon = toggleSidebarBtn.querySelector('i');
          if (icon) {
            icon.className = isCollapsed ? 'fa-solid fa-list-ul' : 'fa-solid fa-bars-staggered';
          }
        }
      }
    }

    if (toggleSidebarBtn) {
      toggleSidebarBtn.addEventListener('click', () => toggleSidebar());
    }
    if (collapseSidebarBtn) {
      collapseSidebarBtn.addEventListener('click', () => toggleSidebar(window.innerWidth > 768));
    }
    const backdropEl = document.getElementById('reader-backdrop');
    if (backdropEl) {
      backdropEl.addEventListener('click', () => toggleSidebar(false));
    }

    // Restore saved sidebar collapsed preference
    if (window.innerWidth > 768 && App.readPreference('reader_sidebar_collapsed') === 'true') {
      toggleSidebar(true);
    }

    // 2. Fullscreen Reading Mode (Distraction-Free)
    const fullscreenBtn = document.getElementById('btn-reader-fullscreen');
    const floatingExitBtn = document.getElementById('btn-floating-exit-fullscreen');
    const fullscreenText = document.getElementById('reader-fullscreen-text');

    function toggleFullscreenMode(enable) {
      const isCurrentlyActive = document.body.classList.contains('reader-fullscreen-active');
      const targetState = enable !== undefined ? enable : !isCurrentlyActive;

      document.body.classList.toggle('reader-fullscreen-active', targetState);

      if (fullscreenBtn) {
        const icon = fullscreenBtn.querySelector('i');
        if (icon) icon.className = targetState ? 'fa-solid fa-compress' : 'fa-solid fa-expand';
        if (fullscreenText) fullscreenText.textContent = targetState ? 'Exit' : 'Fullscreen';
      }

      // Try browser fullscreen if available
      try {
        if (targetState) {
          if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            document.documentElement.requestFullscreen().catch(() => {});
          }
        } else {
          if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
          }
        }
      } catch (e) {}
    }

    if (fullscreenBtn) {
      fullscreenBtn.addEventListener('click', () => toggleFullscreenMode());
    }
    if (floatingExitBtn) {
      floatingExitBtn.addEventListener('click', () => toggleFullscreenMode(false));
    }

    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && document.body.classList.contains('reader-fullscreen-active')) {
        toggleFullscreenMode(false);
      }
    });

    // 3. Content Width Switcher (Standard, Wide, Full)
    const savedWidth = App.readPreference('reader_width') || 'standard';
    if (container) {
      container.classList.remove('width-standard', 'width-wide', 'width-full');
      container.classList.add(`width-${savedWidth}`);
    }
    document.querySelectorAll('[data-reader-width]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-reader-width') === savedWidth);
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-reader-width]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const width = btn.getAttribute('data-reader-width');
        if (container) {
          container.classList.remove('width-standard', 'width-wide', 'width-full');
          container.classList.add(`width-${width}`);
        }
        App.writePreference('reader_width', width);
      });
    });

    // 4. Font Sizing
    document.querySelectorAll('[data-font-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-font-size]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const size = btn.getAttribute('data-font-size');
        if (container) {
          container.className = container.className.replace(/font-(sm|md|lg|xl)/, `font-${size}`);
        }
      });
    });

    // 5. Reading Progress Indicator & Scrollspy for TOC
    if (scroller) {
      scroller.addEventListener('scroll', () => {
        const maxScroll = scroller.scrollHeight - scroller.clientHeight;
        if (maxScroll > 0 && progressBar) {
          const pct = Math.min(100, Math.max(0, (scroller.scrollTop / maxScroll) * 100));
          progressBar.style.width = `${pct}%`;
        }

        // Scrollspy: find active heading
        const headings = scroller.querySelectorAll('h1, h2, h3');
        let activeId = null;
        headings.forEach((h) => {
          const rect = h.getBoundingClientRect();
          if (rect.top <= 140) {
            activeId = h.id;
          }
        });

        if (activeId) {
          document.querySelectorAll('.toc-link').forEach((link) => {
            link.classList.toggle('active', link.getAttribute('href') === `#${activeId}`);
          });
        }
      });
    }

    // 6. Fork / Edit in Markdown Studio
    const editBtn = document.getElementById('btn-reader-edit');
    if (editBtn) {
      editBtn.addEventListener('click', () => {
        if (currentDoc && currentDoc.markdown) {
          MarkdownStudio.setMarkdown(currentDoc.markdown);
          App.switchTab('markdown');
          App.showToast('Document loaded into Markdown Studio for editing', 'success');
        } else {
          App.switchTab('markdown');
        }
      });
    }

    // 7. Print
    const printBtn = document.getElementById('btn-reader-print');
    if (printBtn) {
      printBtn.addEventListener('click', () => ExportShare.print());
    }

    // 8. Export PDF from Reader
    const pdfBtn = document.getElementById('btn-reader-pdf');
    if (pdfBtn) {
      pdfBtn.addEventListener('click', () => {
        const viewerContent = document.getElementById('reader-markdown-content');
        ExportShare.exportAsPDF(viewerContent);
      });
    }

    // 9. Export Word from Reader
    const wordBtn = document.getElementById('btn-reader-word');
    if (wordBtn) {
      wordBtn.addEventListener('click', () => {
        const viewerContent = document.getElementById('reader-markdown-content');
        ExportShare.exportAsWord(viewerContent);
      });
    }
    document.getElementById('btn-reader-share').addEventListener('click', () => ExportShare.openShareModal());
    document.getElementById('btn-reader-markdown').addEventListener('click', () => ExportShare.exportAsMarkdown());
    document.getElementById('btn-reader-html').addEventListener('click', () => ExportShare.exportAsHTML());

    // 9. Keyboard shortcuts for Reader view
    window.addEventListener('keydown', (e) => {
      const readerPanel = document.getElementById('view-reader');
      if (!readerPanel || !readerPanel.classList.contains('active')) return;

      // Esc exits fullscreen
      if (e.key === 'Escape' && document.body.classList.contains('reader-fullscreen-active')) {
        toggleFullscreenMode(false);
      }

      // Ctrl+\ or Alt+S toggles sidebar
      if ((e.ctrlKey && e.key === '\\') || (e.altKey && e.key.toLowerCase() === 's')) {
        e.preventDefault();
        toggleSidebar();
      }
    });
  }

  const ReaderViewerApi = {
    loadDocument,
    setupControls,
    getCurrentMarkdown: () => (currentDoc ? currentDoc.markdown : ''),
    getCurrentDoc: () => currentDoc,
  };

  if (typeof window !== 'undefined') {
    window.ReaderViewer = ReaderViewerApi;
  }

  return ReaderViewerApi;
})();
