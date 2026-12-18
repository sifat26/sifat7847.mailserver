/**
 * Global Application Orchestrator
 * Tab Switching, Routing, Theme Management, Toasts & Server Health Check
 */

const App = (() => {
  let currentTab = 'markdown';
  const modalTriggers = new WeakMap();

  function init() {
    initTheme();
    initRouting();
    initModals();
    initShortcuts();
    checkServerHealth();

    for (const [name, module] of [['Markdown editor', MarkdownStudio], ['Email editor', EmailStudio]]) {
      try {
        module.init();
      } catch (error) {
        console.error(`${name} could not start:`, error);
        showToast(`${name} could not load. Reload the page to try again.`, 'error', 8000);
      }
    }
    ReaderViewer.setupControls();

    if (!window.marked || !window.DOMPurify) {
      showToast('Formatted preview could not load. Showing document source; reload to try again.', 'warning', 8000);
    }

    // Check if URL specifies reader view
    handleUrlParams();
  }

  // ==========================================
  // Routing & View Switching
  // ==========================================
  function switchTab(tabName) {
    currentTab = tabName;

    // Update tab buttons
    document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-nav-tab') === tabName);
      btn.setAttribute('aria-current', btn.getAttribute('data-nav-tab') === tabName ? 'page' : 'false');
    });

    // Update view panels
    document.querySelectorAll('.view-panel').forEach((panel) => {
      panel.classList.remove('active');
    });

    const targetPanel = document.getElementById(`view-${tabName}`);
    if (targetPanel) {
      targetPanel.classList.add('active');
    }

    // Refresh CodeMirror instances after DOM layout recalculation
    setTimeout(() => {
      if (tabName === 'markdown') {
        const cm = MarkdownStudio.getEditorInstance();
        if (cm) cm.refresh();
      } else if (tabName === 'email') {
        const cm = EmailStudio.getEditorInstance();
        if (cm) cm.refresh();
      }
    }, 50);

    // Update URL query parameter cleanly without reloading
    const url = new URL(window.location);
    if (tabName === 'reader') {
      url.searchParams.set('view', 'reader');
    } else {
      url.searchParams.delete('view');
      url.searchParams.delete('id');
      if (/^\/(?:share|viewer)(?:\/|$)/.test(url.pathname)) url.pathname = '/';
      if (/^#(?:doc|raw)(?:=|$)/.test(url.hash)) url.hash = '';
    }
    window.history.replaceState({}, '', url);
    if (tabName === 'reader') ReaderViewer.loadDocument(DocumentLinks.getSource(url.href));
    else document.title = 'MailMark Studio | Markdown workspace';
  }

  function handleUrlParams() {
    const source = DocumentLinks.getSource(window.location.href);
    switchTab(source.reader ? 'reader' : 'markdown');
  }

  function initRouting() {
    document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-nav-tab');
        switchTab(tab);
      });
    });

    window.addEventListener('popstate', handleUrlParams);
    window.addEventListener('hashchange', handleUrlParams);
  }

  // ==========================================
  // Theme Management
  // ==========================================
  function initTheme() {
    const preference = readPreference('app_theme');
    const savedTheme = ['light', 'dark'].includes(preference) ? preference :
      (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    setTheme(savedTheme);

    const toggleBtn = document.getElementById('btn-toggle-theme');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'light';
        const nextTheme = current === 'dark' ? 'light' : 'dark';
        setTheme(nextTheme);
      });
    }
  }

  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
    writePreference('app_theme', theme);

    const toggleBtn = document.getElementById('btn-toggle-theme');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`);
      toggleBtn.title = `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`;
      toggleBtn.innerHTML =
        theme === 'dark'
          ? '<i class="fa-solid fa-sun" style="color: #f59e0b;"></i>'
          : '<i class="fa-solid fa-moon"></i>';
    }
    const highlightTheme = document.getElementById('highlight-theme');
    if (highlightTheme) {
      highlightTheme.href = `https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github${theme === 'dark' ? '-dark' : ''}.min.css`;
    }

    // Update CodeMirror themes
    const cmTheme = theme === 'dark' ? 'dracula' : 'default';
    const mdCM = MarkdownStudio.getEditorInstance();
    const emailCM = EmailStudio.getEditorInstance();
    if (mdCM) mdCM.setOption('theme', cmTheme);
    if (emailCM) emailCM.setOption('theme', cmTheme);

    // Refresh Mermaid diagrams with matching theme (dark / default)
    if (window.MarkdownStudio && typeof window.MarkdownStudio.refreshMermaidTheme === 'function') {
      window.MarkdownStudio.refreshMermaidTheme();
    }
  }

  // ==========================================
  // Modal Management
  // ==========================================
  function initModals() {
    // Close buttons
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modal = btn.closest('.modal-overlay');
        if (modal) closeModal(modal.id);
      });
    });

    // Close on backdrop click
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          closeModal(overlay.id);
        }
      });
    });
    document.querySelectorAll('button[title]').forEach((button) => {
      if (!button.hasAttribute('aria-label')) button.setAttribute('aria-label', button.title);
    });
    document.querySelectorAll('.action-menu-items button').forEach((button) => {
      button.addEventListener('click', () => button.closest('details').removeAttribute('open'));
    });
    document.addEventListener('click', (event) => {
      document.querySelectorAll('.action-menu[open]').forEach((menu) => {
        if (!menu.contains(event.target)) menu.removeAttribute('open');
      });
    });

    // Copy share link button
    const copyShareBtn = document.getElementById('btn-copy-share-url');
    if (copyShareBtn) {
      copyShareBtn.addEventListener('click', async () => {
        const input = document.getElementById('share-url-input');
        if (input && input.value && !copyShareBtn.disabled) {
          try {
            await navigator.clipboard.writeText(input.value);
            copyShareBtn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
            showToast('Share link copied to clipboard!', 'success');
            setTimeout(() => {
              copyShareBtn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
            }, 2000);
          } catch (e) {
            input.focus();
            input.select();
            showToast('Clipboard access is unavailable. The link is selected; copy it manually.', 'warning');
          }
        }
      });
    }
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('active')) {
      modalTriggers.set(el, document.activeElement);
      el.classList.add('active');
      const firstControl = el.querySelector('button:not([disabled]), input:not([disabled]), a[href]');
      if (firstControl) firstControl.focus();
    }
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el && el.classList.contains('active')) {
      el.classList.remove('active');
      const trigger = modalTriggers.get(el);
      if (trigger && trigger.isConnected) trigger.focus();
      modalTriggers.delete(el);
    }
  }

  // ==========================================
  // Toast Notifications
  // ==========================================
  function showToast(message, type = 'info', duration = 3500) {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    let icon = 'info-circle';
    if (type === 'success') icon = 'circle-check';
    if (type === 'error') icon = 'circle-xmark';
    if (type === 'warning') icon = 'triangle-exclamation';

    toast.innerHTML = `
      <i class="fa-solid fa-${icon}"></i>
      <span style="flex:1;">${escapeHtml(message)}</span>
    `;

    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(12px) scale(0.95)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 250);
    }, duration);
  }

  // ==========================================
  // Keyboard Shortcuts
  // ==========================================
  function initShortcuts() {
    window.addEventListener('keydown', (e) => {
      const modal = document.querySelector('.modal-overlay.active');
      if (modal) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeModal(modal.id);
        } else if (e.key === 'Tab') {
          const controls = Array.from(modal.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'))
            .filter((control) => control.getClientRects().length > 0);
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
        return;
      }
      if (e.key === 'Escape') {
        document.querySelectorAll('.action-menu[open]').forEach((menu) => menu.removeAttribute('open'));
      }

      // Ctrl/Cmd + S: Save draft or trigger export
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (currentTab === 'markdown') MarkdownStudio.saveDraft();
      }

      // Ctrl/Cmd + Enter: Send email when in Email tab
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (currentTab === 'email') {
          e.preventDefault();
          EmailStudio.sendEmail();
        }
      }
    });
  }

  // ==========================================
  // Server Health & Status
  // ==========================================
  async function checkServerHealth() {
    const statusText = document.getElementById('server-status-text');
    const statusDot = document.getElementById('server-status-dot');

    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = await res.json();
        if (statusText) statusText.textContent = data.mailConfigured ? 'Mail Ready' : 'Server Online';
        if (statusDot) statusDot.style.backgroundColor = '#10b981';
      } else {
        if (statusText) statusText.textContent = 'Server Degraded';
        if (statusDot) statusDot.style.backgroundColor = '#f59e0b';
      }
    } catch (err) {
      if (statusText) statusText.textContent = 'Offline';
      if (statusDot) statusDot.style.backgroundColor = '#ef4444';
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function readPreference(key) {
    try { return localStorage.getItem(key); }
    catch (error) {
      console.warn(`Device storage is unavailable for ${key}:`, error);
      return null;
    }
  }

  function writePreference(key, value) {
    try { localStorage.setItem(key, value); return true; }
    catch (error) {
      console.warn(`Device storage could not save ${key}:`, error);
      return false;
    }
  }

  const AppApi = {
    init,
    switchTab,
    openModal,
    closeModal,
    showToast,
    escapeHtml,
    readPreference,
    writePreference,
  };

  if (typeof window !== 'undefined') {
    window.App = AppApi;
  }

  return AppApi;
})();

// Bootstrap app on DOMContentLoaded
document.addEventListener('DOMContentLoaded', () => {
  if (window.App && typeof window.App.init === 'function') {
    window.App.init();
  }
});
