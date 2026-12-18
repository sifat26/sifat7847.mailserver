/**
 * Markdown Studio Module
 * Live Split Editor, Synchronized Scroll, GFM Parsing, Syntax Highlighting & Math
 */

const MarkdownStudio = (() => {
  let cmEditor = null;
  let previewEl = null;
  let isScrollingFromEditor = false;
  let isScrollingFromPreview = false;
  let scrollTimeout = null;
  let previewTimer = null;
  let draftSaveFailed = false;

  const DEFAULT_MARKDOWN = `# 🚀 Welcome to MailMark Studio

A unified email dispatch and technical markdown workspace with architectural diagrams, KaTeX mathematical equations, Microsoft Word & PDF publishing, and one-click HTML email sending.

---

## ⚡ Features at a Glance

- **Live Split-Pane Preview**: Synchronized two-way scrolling.
- **GitHub Flavored Markdown (GFM)**: Tables, checklists, strikethrough, autolinks.
- **Syntax Highlighting**: Pre-styled for code blocks with one-click copy.
- **KaTeX Math Formulae**: Inline $E = mc^2$ and block math equations.
- **Multi-Format Export**: Export to **Word (.docx)**, **PDF**, **Markdown (.md)**, or HTML.
- **Snapshot Sharing**: Share this version with anyone using the complete link. Create a new link after editing.
- **Email Bridge**: Convert your formatted markdown document into an email and dispatch it immediately!

---

## 📊 Formatted Tables

| Feature | Supported | Format / Output |
| :--- | :---: | :--- |
| Live Preview | ✅ | Split-pane or Full |
| PDF Export | ✅ | High-res Paginated |
| Word Document | ✅ | Microsoft Word (.docx) |
| Share Links | ✅ | Self-contained document snapshot |

---

## 💻 Code Highlighting with Copy Button

\`\`\`javascript
// Quick Example: Dispatching an email via our API
async function sendMail(to, subject, content) {
  const res = await fetch('/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to, subject, html: content })
  });
  return await res.json();
}
\`\`\`

---

## 🧮 KaTeX Mathematical Formulae

Inline formula: $f(x) = \\int_{-\\infty}^\\infty \\hat f(\\xi)\\,e^{2 \\pi i \\xi x}\\,d\\xi$

Block equation:
$$
\\sigma = \\sqrt{\\frac{1}{N}\\sum_{i=1}^N (x_i - \\mu)^2}
$$

---

## 📊 Visual System Diagrams (Mermaid)

\`\`\`mermaid
flowchart LR
    A[📝 Markdown Studio] -->|Live Parse| B(🎨 GFM + KaTeX + Mermaid)
    B --> C{Export & Share}
    C -->|One-Click| D[📄 Paginated PDF]
    C -->|Clean MathML| E[📝 Microsoft Word]
    C -->|Instant Link| F[📖 Reader Viewer]
    C -->|SMTP Bridge| G[✉️ HTML Email]

    classDef studio fill:#eff6ff,stroke:#3b82f6,stroke-width:1.5px,color:#1e40af;
    classDef outputs fill:#ecfdf5,stroke:#10b981,stroke-width:1.5px,color:#065f46;
    class A,B studio;
    class D,E,F,G outputs;
\`\`\`

---

## 📋 Interactive Task Checklist

- [x] Create project architecture
- [x] Design modern responsive UI
- [ ] Write rich Markdown notes
- [ ] Export as Word or PDF
- [ ] Share link with colleagues or clients!

> [!TIP]
> Click any checkbox above to toggle it directly inside the editor!

> [!NOTE]
> Switch to the **Reader Viewer** tab to experience distraction-free reading with collapsible Table of Contents, width adjustments, and fullscreen reading mode.
`;

  let markedConfigured = false;

  function configureMarked() {
    if (!window.marked || markedConfigured) return;
    markedConfigured = true;

    const renderer = new window.marked.Renderer();
    const originalCodeRenderer = renderer.code.bind(renderer);

    renderer.code = function (arg1, arg2, arg3) {
      let codeStr = '';
      let langStr = '';
      if (typeof arg1 === 'object' && arg1 !== null) {
        codeStr = arg1.text || '';
        langStr = (arg1.lang || '').trim().toLowerCase();
      } else {
        codeStr = arg1 || '';
        langStr = (arg2 || '').trim().toLowerCase();
      }

      if (langStr === 'mermaid' || langStr === 'language-mermaid') {
        return `<div class="mermaid-diagram-wrap"><div class="mermaid" data-raw-code="${encodeURIComponent(codeStr)}" data-processed="false"><div class="mermaid-loading-state"><i class="fa-solid fa-circle-notch fa-spin"></i> <span>Compiling architecture diagram...</span></div></div></div>`;
      }
      return originalCodeRenderer.call(this, arg1, arg2, arg3);
    };

    window.marked.setOptions({
      renderer: renderer,
      gfm: true,
      breaks: true,
      headerIds: true,
      mangle: false,
    });
  }

  function init() {
    const editorTextarea = document.getElementById('markdown-editor-textarea');
    previewEl = document.getElementById('markdown-preview-pane');

    if (!editorTextarea || !previewEl) return;

    // Configure marked with custom code renderers (Mermaid support)
    configureMarked();

    // Initialize CodeMirror for Markdown
    const savedDraft = App.readPreference('md_studio_draft');
    cmEditor = CodeMirror.fromTextArea(editorTextarea, {
      mode: 'markdown',
      theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'dracula' : 'default',
      lineNumbers: true,
      lineWrapping: true,
      matchBrackets: true,
      autoCloseBrackets: true,
      tabSize: 2,
      indentUnit: 2,
      extraKeys: {
        'Ctrl-B': () => wrapSelection('**', '**', 'bold text'),
        'Cmd-B': () => wrapSelection('**', '**', 'bold text'),
        'Ctrl-I': () => wrapSelection('*', '*', 'italic text'),
        'Cmd-I': () => wrapSelection('*', '*', 'italic text'),
        Enter: 'newlineAndIndentContinueMarkdownList',
      },
    });

    cmEditor.setValue(savedDraft === null ? DEFAULT_MARKDOWN : savedDraft);

    // Event listeners
    cmEditor.on('change', () => {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(renderMarkdown, 160);
      updateStats();
      saveDraft();
    });

    setupSyncScroll();
    setupToolbar();
    setupResizer();
    setupDragAndDrop();

    // Initial render
    renderMarkdown();
    updateStats();
    saveDraft();
    cmEditor.getInputField().setAttribute('aria-label', 'Markdown source');
  }

  // ==========================================
  // Math & Markdown Parsing Engine
  // ==========================================
  function preprocessMath(text) {
    if (!text) return { processed: '', mathItems: [] };

    const codeBlocks = [];
    const mathItems = [];
    // 1. Protect code blocks and inline code from math extraction
    let str = text.replace(/(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)\1|(`+)([^\n]*?)\4/g, (match, fence, language, body) => {
      if (fence && language.trim() === 'math') {
        const index = mathItems.length;
        mathItems.push({ math: body.trim(), isBlock: true });
        return `\n\n%%KATEX_BLOCK_${index}%%\n\n`;
      }
      const idx = codeBlocks.length;
      codeBlocks.push(match);
      return `@@@MD_CODE_${idx}@@@`;
    });

    // 3. Protect display block math ($$ ... $$)
    str = str.replace(/\$\$([\s\S]*?)\$\$/g, (match, math) => {
      const idx = mathItems.length;
      mathItems.push({ math: math.trim(), isBlock: true });
      return `\n\n%%KATEX_BLOCK_${idx}%%\n\n`;
    });

    // 4. Protect inline math ($ ... $)
    // Matches $...$ not preceded by \ (escaped dollar), not followed by space, and closed by $
    str = str.replace(/(?<!\\)\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$/g, (match, math) => {
      const idx = mathItems.length;
      mathItems.push({ math: math.trim(), isBlock: false });
      return `%%KATEX_INLINE_${idx}%%`;
    });

    // 5. Restore code blocks
    str = str.replace(/@@@MD_CODE_(\d+)@@@/g, (match, idx) => {
      return codeBlocks[parseInt(idx, 10)];
    });

    return { processed: str, mathItems };
  }

  function postprocessMath(html, mathItems) {
    if (!html || !mathItems || mathItems.length === 0) return html;

    // Remove any wrapping <p> tag around display math placeholders
    html = html.replace(/<p>\s*(%%KATEX_BLOCK_\d+%%)\s*<\/p>/g, '$1');

    // Render display math blocks
    html = html.replace(/%%KATEX_BLOCK_(\d+)%%/g, (match, idx) => {
      const item = mathItems[parseInt(idx, 10)];
      if (!item) return '';
      if (window.katex) {
        try {
          return window.katex.renderToString(item.math, {
            displayMode: true,
            throwOnError: false,
          });
        } catch (err) {
          return `<div class="katex-error">[KaTeX parse error: ${escapeHtml(err.message)}]</div>`;
        }
      }
      return `<div class="katex-display">$$ ${escapeHtml(item.math)} $$</div>`;
    });

    // Render inline math
    html = html.replace(/%%KATEX_INLINE_(\d+)%%/g, (match, idx) => {
      const item = mathItems[parseInt(idx, 10)];
      if (!item) return '';
      if (window.katex) {
        try {
          return window.katex.renderToString(item.math, {
            displayMode: false,
            throwOnError: false,
          });
        } catch (err) {
          return `<span class="katex-error">[KaTeX error: ${escapeHtml(err.message)}]</span>`;
        }
      }
      return `$${escapeHtml(item.math)}$`;
    });

    return html;
  }

  function parseAlerts(html) {
    if (!html) return '';
    const alertIcons = {
      note: 'fa-circle-info',
      tip: 'fa-lightbulb',
      important: 'fa-circle-exclamation',
      warning: 'fa-triangle-exclamation',
      caution: 'fa-ban',
    };

    return html.replace(
      /<blockquote>\s*<p>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*<br\s*\/?>)?\s*([\s\S]*?)<\/blockquote>/gi,
      (match, type, inner) => {
        const lower = type.toLowerCase();
        const icon = alertIcons[lower] || 'fa-circle-info';
        const title = type.charAt(0) + lower.slice(1);
        let body = inner.trim();
        if (!body.startsWith('<p>')) {
          body = `<p>${body}`;
        }
        return `<div class="markdown-alert markdown-alert-${lower}">
  <div class="markdown-alert-title"><i class="fa-solid ${icon}"></i> ${title}</div>
  <div class="markdown-alert-body">${body}</div>
</div>`;
      }
    );
  }

  function parseToHtml(rawMarkdown) {
    if (!rawMarkdown) return '';
    if (!window.marked || !window.DOMPurify) return `<pre>${escapeHtml(rawMarkdown)}</pre>`;

    // Ensure marked is configured with Mermaid support
    configureMarked();

    // 1. Preprocess math to protect equations from markdown tag mangling
    const { processed, mathItems } = preprocessMath(rawMarkdown);

    // 2. Parse Markdown
    let rawHtml = '';
    if (window.marked) {
      rawHtml = window.marked.parse(processed);
    } else {
      rawHtml = `<pre>${escapeHtml(processed)}</pre>`;
    }

    // 3. Sanitize with DOMPurify
    let cleanHtml = window.DOMPurify ? window.DOMPurify.sanitize(rawHtml) : rawHtml;

    // 4. Render GitHub-style Alert Callouts (> [!NOTE], etc.)
    cleanHtml = parseAlerts(cleanHtml);

    // 5. Render KaTeX math into sanitized HTML
    return postprocessMath(cleanHtml, mathItems);
  }

  function renderMarkdown() {
    if (!previewEl || !cmEditor) return;
    const rawMarkdown = cmEditor.getValue();

    // Render markdown and all math formulas reliably
    const finalHtml = parseToHtml(rawMarkdown);
    previewEl.innerHTML = finalHtml;

    // Syntax highlight code blocks (skip Mermaid diagram blocks)
    if (window.hljs) {
      previewEl.querySelectorAll('pre code').forEach((block) => {
        if (block.classList.contains('language-mermaid') || block.classList.contains('mermaid')) {
          return;
        }
        window.hljs.highlightElement(block);
        wrapCodeBlockWithCopy(block);
      });
    }

    // Render Mermaid diagrams
    renderMermaidDiagrams(previewEl);

    // Make checklist checkboxes clickable to edit markdown directly
    setupChecklistToggles();
  }

  function wrapCodeBlockWithCopy(codeBlock) {
    const pre = codeBlock.parentElement;
    if (!pre || pre.dataset.copyInitialized) return;
    pre.dataset.copyInitialized = 'true';

    const wrapper = document.createElement('div');
    wrapper.className = 'code-block-wrapper';
    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.appendChild(pre);

    const btn = document.createElement('button');
    btn.className = 'copy-code-btn';
    btn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
    btn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(codeBlock.innerText);
        btn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
        setTimeout(() => {
          btn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
        }, 2000);
      } catch (err) {
        App.showToast('Failed to copy code', 'error');
      }
    };
    wrapper.appendChild(btn);
  }

  function setupChecklistToggles() {
    const checkboxes = previewEl.querySelectorAll('input[type="checkbox"]');
    checkboxes.forEach((cb, idx) => {
      cb.disabled = false;
      cb.style.cursor = 'pointer';
      cb.onclick = () => toggleTaskItem(idx);
    });
  }

  function toggleTaskItem(targetIdx) {
    const text = cmEditor.getValue();
    let currentTask = 0;
    let fence = null;
    const newText = text.split('\n').map((line) => {
      const marker = line.match(/^\s*(`{3,}|~{3,})/);
      if (marker) {
        if (!fence) fence = marker[1];
        else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
        return line;
      }
      if (fence) return line;
      return line.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+.*)$/, (match, prefix, check, suffix) => {
        if (currentTask++ !== targetIdx) return match;
        return `${prefix}${check === ' ' ? 'x' : ' '}${suffix}`;
      });
    }).join('\n');

    cmEditor.setValue(newText);
  }

  function setupSyncScroll() {
    const editorScroller = cmEditor.getScrollerElement();

    editorScroller.addEventListener('scroll', () => {
      if (isScrollingFromPreview) return;
      isScrollingFromEditor = true;

      const editorHeight = editorScroller.scrollHeight - editorScroller.clientHeight;
      const previewHeight = previewEl.scrollHeight - previewEl.clientHeight;

      if (editorHeight > 0) {
        const scrollRatio = editorScroller.scrollTop / editorHeight;
        previewEl.scrollTop = scrollRatio * previewHeight;
      }

      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        isScrollingFromEditor = false;
      }, 100);
    });

    previewEl.addEventListener('scroll', () => {
      if (isScrollingFromEditor) return;
      isScrollingFromPreview = true;

      const editorHeight = editorScroller.scrollHeight - editorScroller.clientHeight;
      const previewHeight = previewEl.scrollHeight - previewEl.clientHeight;

      if (previewHeight > 0) {
        const scrollRatio = previewEl.scrollTop / previewHeight;
        editorScroller.scrollTop = scrollRatio * editorHeight;
      }

      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        isScrollingFromPreview = false;
      }, 100);
    });
  }

  function setupResizer() {
    const resizer = document.getElementById('studio-resizer');
    const editorPane = document.getElementById('pane-editor');
    const container = document.getElementById('studio-split-layout');

    if (!resizer || !editorPane || !container) return;

    let isDragging = false;

    resizer.addEventListener('mousedown', (e) => {
      isDragging = true;
      resizer.classList.add('dragging');
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const rect = container.getBoundingClientRect();
      const offset = e.clientX - rect.left;
      const percentage = Math.min(Math.max((offset / rect.width) * 100, 20), 80);
      editorPane.style.flex = `0 0 ${percentage}%`;
    });

    window.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        resizer.classList.remove('dragging');
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        if (cmEditor) cmEditor.refresh();
      }
    });
  }

  function setupToolbar() {
    const actions = {
      bold: () => wrapSelection('**', '**', 'bold text'),
      italic: () => wrapSelection('*', '*', 'italic text'),
      strikethrough: () => wrapSelection('~~', '~~', 'strikethrough text'),
      h1: () => insertPrefix('# '),
      h2: () => insertPrefix('## '),
      h3: () => insertPrefix('### '),
      quote: () => insertPrefix('> '),
      code: () => wrapSelection('`', '`', 'code'),
      codeblock: () => wrapSelection('```javascript\n', '\n```', '// Code here'),
      ul: () => insertPrefix('- '),
      ol: () => insertPrefix('1. '),
      checklist: () => insertPrefix('- [ ] '),
      link: () => wrapSelection('[', '](https://example.com)', 'link text'),
      image: () => wrapSelection('![', '](https://via.placeholder.com/600x300)', 'alt text'),
      table: () => insertTable(),
      math: () => wrapSelection('$$\n', '\n$$', 'E = mc^2'),
      hr: () => insertAtCursor('\n\n---\n\n'),
      clear: () => {
        if (confirm('Clear entire markdown editor?')) {
          cmEditor.setValue('');
        }
      },
      openFile: () => {
        const fileInput = document.getElementById('md-file-input');
        if (fileInput) fileInput.click();
      },
    };

    document.querySelectorAll('[data-md-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-md-action');
        if (actions[action]) {
          actions[action]();
          cmEditor.focus();
        }
      });
    });

    let desktopLayout = 'split';
    // View layout switches: Split, Editor Only, Preview Only
    document.querySelectorAll('[data-md-layout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const layout = btn.getAttribute('data-md-layout');
        desktopLayout = layout;
        const editorPane = document.getElementById('pane-editor');
        const previewPane = document.getElementById('pane-preview');
        const resizer = document.getElementById('studio-resizer');

        document.querySelectorAll('[data-md-layout]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');

        if (layout === 'split') {
          editorPane.style.display = 'flex';
          editorPane.style.flex = '1';
          previewPane.style.display = 'flex';
          previewPane.style.flex = '1';
          resizer.style.display = 'block';
        } else if (layout === 'editor') {
          editorPane.style.display = 'flex';
          editorPane.style.flex = '1';
          previewPane.style.display = 'none';
          resizer.style.display = 'none';
        } else if (layout === 'preview') {
          editorPane.style.display = 'none';
          previewPane.style.display = 'flex';
          previewPane.style.flex = '1';
          resizer.style.display = 'none';
        }
        if (cmEditor) cmEditor.refresh();
      });
    });

    // Mobile Editor / Preview Switcher
    function setMobileLayout(mode) {
      const splitLayout = document.getElementById('studio-split-layout');
      const btnEd = document.getElementById('btn-mobile-editor');
      const btnPrev = document.getElementById('btn-mobile-preview');
      const editorPane = document.getElementById('pane-editor');
      const previewPane = document.getElementById('pane-preview');
      const resizer = document.getElementById('studio-resizer');

      if (resizer) resizer.style.display = 'none';

      if (mode === 'preview') {
        if (splitLayout) {
          splitLayout.classList.remove('mobile-mode-editor');
          splitLayout.classList.add('mobile-mode-preview');
        }
        if (editorPane) editorPane.style.display = 'none';
        if (previewPane) {
          previewPane.style.display = 'flex';
          previewPane.style.flex = '1';
        }
        if (btnEd) btnEd.classList.remove('active');
        if (btnPrev) btnPrev.classList.add('active');
      } else {
        if (splitLayout) {
          splitLayout.classList.remove('mobile-mode-preview');
          splitLayout.classList.add('mobile-mode-editor');
        }
        if (editorPane) {
          editorPane.style.display = 'flex';
          editorPane.style.flex = '1';
        }
        if (previewPane) previewPane.style.display = 'none';
        if (btnEd) btnEd.classList.add('active');
        if (btnPrev) btnPrev.classList.remove('active');
        if (cmEditor) {
          setTimeout(() => cmEditor.refresh(), 50);
        }
      }
    }

    const btnMobileEd = document.getElementById('btn-mobile-editor');
    const btnMobilePrev = document.getElementById('btn-mobile-preview');
    if (btnMobileEd) btnMobileEd.addEventListener('click', () => setMobileLayout('editor'));
    if (btnMobilePrev) btnMobilePrev.addEventListener('click', () => setMobileLayout('preview'));

    if (window.innerWidth <= 768) {
      setMobileLayout('editor');
    }

    window.addEventListener('resize', () => {
      if (window.innerWidth <= 768) {
        const splitLayout = document.getElementById('studio-split-layout');
        if (splitLayout && !splitLayout.classList.contains('mobile-mode-preview')) {
          setMobileLayout('editor');
        }
      } else {
        document.getElementById('studio-split-layout').classList.remove('mobile-mode-editor', 'mobile-mode-preview');
        const editorPane = document.getElementById('pane-editor');
        const previewPane = document.getElementById('pane-preview');
        const resizer = document.getElementById('studio-resizer');
        if (editorPane && previewPane && resizer) {
          editorPane.style.display = desktopLayout === 'preview' ? 'none' : 'flex';
          previewPane.style.display = desktopLayout === 'editor' ? 'none' : 'flex';
          resizer.style.display = desktopLayout === 'split' ? 'block' : 'none';
        }
      }
    });

    // File input handler
    const fileInput = document.getElementById('md-file-input');
    if (fileInput) {
      fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
          cmEditor.setValue(evt.target.result);
          App.showToast(`Loaded "${file.name}"`, 'success');
          fileInput.value = '';
        };
        reader.onerror = () => App.showToast('The file could not be read.', 'error');
        reader.readAsText(file);
      });
    }
  }

  function wrapSelection(prefix, suffix, defaultText) {
    const text = cmEditor.getSelection() || defaultText;
    const start = cmEditor.indexFromPos(cmEditor.getCursor('from'));
    cmEditor.replaceSelection(`${prefix}${text}${suffix}`);
    cmEditor.setSelection(
      cmEditor.posFromIndex(start + prefix.length),
      cmEditor.posFromIndex(start + prefix.length + text.length)
    );
  }

  function insertPrefix(prefix) {
    const cursor = cmEditor.getCursor();
    const lineContent = cmEditor.getLine(cursor.line);
    cmEditor.replaceRange(prefix, { line: cursor.line, ch: 0 });
  }

  function insertAtCursor(text) {
    cmEditor.replaceSelection(text);
  }

  function insertTable() {
    const tableTemplate =
      '\n| Header 1 | Header 2 | Header 3 |\n| :--- | :---: | ---: |\n| Cell 1 | Cell 2 | Cell 3 |\n| Cell 4 | Cell 5 | Cell 6 |\n\n';
    insertAtCursor(tableTemplate);
  }

  function setupDragAndDrop() {
    const pane = document.getElementById('pane-editor');
    if (!pane) return;

    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach((eventName) => {
      pane.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    });

    pane.addEventListener('drop', (e) => {
      const files = e.dataTransfer.files;
      if (files.length > 0) {
        const file = files[0];
        if (/\.(md|markdown|txt)$/i.test(file.name)) {
          const reader = new FileReader();
          reader.onload = (evt) => {
            cmEditor.setValue(evt.target.result);
            App.showToast(`Imported ${file.name}`, 'success');
          };
          reader.onerror = () => App.showToast('The file could not be read.', 'error');
          reader.readAsText(file);
        } else {
          App.showToast('Please drop a .md, .markdown, or .txt file', 'warning');
        }
      }
    });
  }

  function updateStats() {
    if (!cmEditor) return;
    const text = cmEditor.getValue();
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const chars = text.length;
    const lines = cmEditor.lineCount();
    const readTimeMinutes = Math.max(1, Math.ceil(words / 200));

    const wordEl = document.getElementById('stat-words');
    const charEl = document.getElementById('stat-chars');
    const lineEl = document.getElementById('stat-lines');
    const timeEl = document.getElementById('stat-reading-time');

    if (wordEl) wordEl.textContent = `${words} words`;
    if (charEl) {
      charEl.textContent = `${chars.toLocaleString()} / 100,000 chars`;
      charEl.classList.toggle('over-limit', chars > DocumentLinks.MAX_CHARACTERS);
    }
    if (lineEl) lineEl.textContent = `${lines} lines`;
    if (timeEl) timeEl.textContent = `~${readTimeMinutes} min read`;
  }

  function saveDraft() {
    if (!cmEditor) return;
    const status = document.getElementById('draft-save-status');
    try {
      localStorage.setItem('md_studio_draft', cmEditor.getValue());
      if (status) status.textContent = 'Saved on this device';
      draftSaveFailed = false;
    } catch (error) {
      console.error('Unable to save Markdown draft:', error);
      if (status) status.textContent = 'Draft not saved';
      if (!draftSaveFailed) App.showToast('Your browser could not save this draft. Download Markdown to keep a copy.', 'warning', 6000);
      draftSaveFailed = true;
    }
  }

  function sanitizeMermaidCode(raw) {
    if (!raw) return '';
    let str = raw.trim();

    // 1. Flowchart missing 'class ' prefix fix
    if (str.startsWith('flowchart') || str.startsWith('graph')) {
      const classNames = new Set();
      const classDefRegex = /classDef\s+([A-Za-z0-9_-]+)/g;
      let cdMatch;
      while ((cdMatch = classDefRegex.exec(str)) !== null) {
        classNames.add(cdMatch[1]);
      }

      if (classNames.size > 0) {
        const lines = str.split('\n');
        const fixedLines = lines.map((line) => {
          const trimmed = line.trim();
          if (
            !trimmed ||
            trimmed.startsWith('class ') ||
            trimmed.startsWith('classDef ') ||
            trimmed.includes('-->') ||
            trimmed.includes('---')
          ) {
            return line;
          }
          for (const cls of classNames) {
            const regex = new RegExp(`^([A-Za-z0-9_\\s,]+)\\s+${cls};?$`);
            if (regex.test(trimmed)) {
              const indent = line.match(/^\s*/)[0];
              return `${indent}class ${trimmed}`;
            }
          }
          return line;
        });
        str = fixedLines.join('\n');
      }
    }

    // 2. Mindmap shape fix: lines with `[TAG] Text` or unquoted &
    if (str.startsWith('mindmap')) {
      const lines = str.split('\n');
      const fixedLines = lines.map((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('mindmap') || trimmed.startsWith('root(')) {
          return line;
        }
        const indent = line.match(/^\s*/)[0];
        if (!trimmed.startsWith('["') && !trimmed.startsWith('(') && !trimmed.startsWith('((')) {
          if (/^\[[^\]]+\]\s+.+/.test(trimmed) || trimmed.includes('&')) {
            const safeText = trimmed.replace(/"/g, "'");
            return `${indent}["${safeText}"]`;
          }
        }
        return line;
      });
      str = fixedLines.join('\n');
    }

    return str;
  }

  let mermaidRenderQueue = Promise.resolve();

  async function renderMermaidDiagrams(container, options = {}) {
    if (!container) return;

    if (!container.querySelector('.mermaid:not([data-processed="true"])')) return;

    if (!window.mermaid) {
      const deadline = Date.now() + 6000;
      while (!window.mermaid && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      if (!window.mermaid) {
        console.error('The diagram renderer could not load.');
        container.querySelectorAll('.mermaid').forEach((node) => {
          node.classList.add('mermaid-error');
          node.textContent = 'Diagram renderer unavailable. Check your connection and try again.';
        });
        return;
      }
    }

    // Concurrency sequence per container so rapid updates don't collide
    container._mermaidSeq = (container._mermaidSeq || 0) + 1;
    const currentSeq = container._mermaidSeq;

    const theme = options.theme || (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'default');

    const nodes = container.querySelectorAll('.mermaid:not([data-processed="true"])');
    if (!nodes || nodes.length === 0) return;

    for (let i = 0; i < nodes.length; i++) {
      if (container._mermaidSeq !== currentSeq) return;

      const node = nodes[i];
      let rawCode = node.getAttribute('data-raw-code');
      if (rawCode) {
        try {
          rawCode = decodeURIComponent(rawCode);
        } catch (e) {
          rawCode = node.textContent.trim();
        }
      } else {
        rawCode = node.textContent.trim();
      }

      if (!rawCode) continue;

      const cleanCode = sanitizeMermaidCode(rawCode);
      const uniqueId = `mermaid-svg-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 7)}`;

      try {
        const renderPromise = mermaidRenderQueue.then(async () => {
          if (container._mermaidSeq !== currentSeq) return null;
          window.mermaid.initialize({
            startOnLoad: false, theme, securityLevel: 'strict', suppressErrorRendering: true,
            flowchart: { htmlLabels: options.htmlLabels !== false },
            fontFamily: "'Inter', 'Segoe UI', sans-serif",
          });
          let timer;
          try {
            return await Promise.race([
              window.mermaid.render(uniqueId, cleanCode),
              new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Mermaid render timeout (8s)')), 8000); }),
            ]);
          } finally {
            clearTimeout(timer);
          }
        });
        mermaidRenderQueue = renderPromise.catch((err) => {
          console.warn('Diagram queue caught error:', err);
        });

        const renderResult = await renderPromise;
        if (container._mermaidSeq !== currentSeq || !renderResult) return;

        const svgCode = typeof renderResult === 'string' ? renderResult : (renderResult.svg || '');
        node.innerHTML = svgCode;
        node.setAttribute('data-processed', 'true');
        node.classList.remove('mermaid-error');

        // Add action toolbar to wrapper (Copy Image & Expand)
        attachDiagramActions(node);

        // Clean up any stray temp element Mermaid might leave
        const stray = document.getElementById(uniqueId) || document.getElementById(`d${uniqueId}`);
        if (stray && stray.parentElement && stray.parentElement !== node) {
          stray.remove();
        }

        if (renderResult && typeof renderResult.bindFunctions === 'function') {
          try {
            renderResult.bindFunctions(node);
          } catch (bindErr) {
            // Non-critical
          }
        }
      } catch (err) {
        if (container._mermaidSeq !== currentSeq) return;

        console.warn('Mermaid diagram compile error:', err);
        node.setAttribute('data-processed', 'true');
        node.classList.add('mermaid-error');

        const stray = document.getElementById(uniqueId) || document.getElementById(`d${uniqueId}`);
        if (stray && stray.parentElement && stray.parentElement !== node) {
          stray.remove();
        }

        const cleanErrMsg = err && err.message ? err.message : String(err || 'Syntax error in Mermaid diagram');

        node.innerHTML = `
          <div class="mermaid-error-box">
            <div class="mermaid-error-header">
              <i class="fa-solid fa-triangle-exclamation"></i>
              <span>Mermaid Diagram Syntax Error</span>
            </div>
            <div class="mermaid-error-message">${escapeHtml(cleanErrMsg)}</div>
            <details class="mermaid-error-details">
              <summary>View raw diagram definition</summary>
              <pre class="mermaid-raw-code"><code>${escapeHtml(rawCode)}</code></pre>
            </details>
          </div>
        `;
      }
    }
  }

  function attachDiagramActions(node) {
    const wrap = node.closest('.mermaid-diagram-wrap');
    if (!wrap || wrap.querySelector('.diagram-action-bar')) return;

    const bar = document.createElement('div');
    bar.className = 'diagram-action-bar';

    const copyBtn = document.createElement('button');
    copyBtn.className = 'diagram-action-btn';
    copyBtn.title = 'Copy diagram as PNG image';
    copyBtn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy PNG';
    copyBtn.onclick = async () => {
      const svg = node.querySelector('svg');
      if (!svg) return;
      try {
        copyBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Rasterizing...';
        if (window.ExportShare && window.ExportShare.copyDiagramAsPng) {
          await window.ExportShare.copyDiagramAsPng(svg);
          copyBtn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
        } else {
          copyBtn.innerHTML = '<i class="fa-solid fa-check"></i> Ready';
        }
        setTimeout(() => {
          copyBtn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy PNG';
        }, 2200);
      } catch (err) {
        copyBtn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy PNG';
        App.showToast('Could not copy diagram image', 'error');
      }
    };

    bar.appendChild(copyBtn);
    wrap.style.position = 'relative';
    wrap.appendChild(bar);
  }

  function refreshMermaidTheme() {
    const preview = document.getElementById('markdown-preview-pane');
    const viewer = document.getElementById('reader-markdown-content');
    [preview, viewer].forEach((c) => {
      if (c) {
        c.querySelectorAll('.mermaid').forEach((el) => {
          el.removeAttribute('data-processed');
        });
        renderMermaidDiagrams(c);
      }
    });
  }

  function escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function getMarkdown() {
    return cmEditor ? cmEditor.getValue() : '';
  }

  function setMarkdown(val) {
    if (cmEditor) {
      cmEditor.setValue(val);
    }
  }

  function getRenderedHTML() {
    return previewEl ? previewEl.innerHTML : '';
  }

  function getEditorInstance() {
    return cmEditor;
  }

  const MarkdownStudioApi = {
    init,
    getMarkdown,
    setMarkdown,
    getRenderedHTML,
    getEditorInstance,
    parseToHtml,
    renderMermaidDiagrams,
    refreshMermaidTheme,
    wrapCodeBlockWithCopy,
    saveDraft,
  };

  if (typeof window !== 'undefined') {
    window.MarkdownStudio = MarkdownStudioApi;
  }

  return MarkdownStudioApi;
})();
