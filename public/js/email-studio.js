/**
 * Professional HTML Email Studio Module
 * Responsive Device Simulator, CodeMirror Editor, Pre-built Templates & Instant Dispatch
 */

const EmailStudio = (() => {
  let cmEditor = null;
  let previewIframe = null;
  let isSending = false;

  const TEMPLATES = {
    welcome: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome Aboard</title>
  <style>
    body { margin:0; padding:0; background-color:#f1f5f9; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; }
    .wrapper { width:100%; table-layout:fixed; background-color:#f1f5f9; padding:40px 0; }
    .card { max-width:600px; margin:0 auto; background:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 10px 25px rgba(0,0,0,0.05); }
    .hero { background:linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%); padding:48px 32px; text-align:center; color:#ffffff; }
    .hero h1 { margin:0 0 12px; font-size:30px; font-weight:700; letter-spacing:-0.5px; }
    .hero p { margin:0; font-size:16px; opacity:0.92; line-height:1.5; }
    .content { padding:36px 32px; color:#334155; line-height:1.65; font-size:15px; }
    .content h2 { color:#0f172a; margin-top:0; font-size:20px; font-weight:600; }
    .step-box { background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:16px; margin:20px 0; display:flex; align-items:center; }
    .btn-wrap { text-align:center; margin:32px 0 16px; }
    .btn { display:inline-block; background:#3b82f6; color:#ffffff !important; padding:14px 32px; text-decoration:none; border-radius:8px; font-weight:600; font-size:15px; }
    .footer { background:#f8fafc; border-top:1px solid #e2e8f0; padding:24px 32px; text-align:center; font-size:13px; color:#94a3b8; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="card">
      <div class="hero">
        <h1>Welcome to the Future</h1>
        <p>We are delighted to have you join our premier platform.</p>
      </div>
      <div class="content">
        <h2>Hi there,</h2>
        <p>Your workspace is ready. You now have access to high-performance tools designed to accelerate your day-to-day productivity.</p>
        <div class="btn-wrap">
          <a href="#" class="btn">Launch Your Dashboard &rarr;</a>
        </div>
        <p style="font-size:13px; color:#64748b;">Need help getting started? Reply directly to this email and our team will assist you within hours.</p>
      </div>
      <div class="footer">
        <p>&copy; 2026 Your Organization. All rights reserved.</p>
        <p>123 Innovation Drive, Suite 400</p>
      </div>
    </div>
  </div>
</body>
</html>`,

    newsletter: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Weekly Dispatch</title>
  <style>
    body { margin:0; padding:0; background-color:#f8fafc; font-family:'Segoe UI',sans-serif; color:#1e293b; }
    .container { max-width:640px; margin:30px auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; overflow:hidden; }
    .header { padding:24px 32px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; }
    .header .logo { font-size:20px; font-weight:bold; color:#0f172a; }
    .hero-img { width:100%; height:240px; object-fit:cover; background:#3b82f6; }
    .body-content { padding:32px; }
    .article { margin-bottom:28px; padding-bottom:24px; border-bottom:1px solid #f1f5f9; }
    .article h3 { margin:0 0 8px; font-size:18px; color:#0f172a; }
    .article p { margin:0 0 12px; color:#475569; line-height:1.6; }
    .read-more { color:#3b82f6; font-weight:600; text-decoration:none; font-size:14px; }
    .footer { background:#f8fafc; padding:24px; text-align:center; font-size:12px; color:#94a3b8; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="logo">⚡ TECH DISPATCH #42</div>
    </div>
    <div class="body-content">
      <div class="article">
        <h3>1. The Evolution of Markdown in Enterprise Workflows</h3>
        <p>How lightweight markup languages are bridging the gap between developers, technical writers, and business stakeholders.</p>
        <a href="#" class="read-more">Read Full Story &rarr;</a>
      </div>
      <div class="article">
        <h3>2. High-Performance Email Rendering Tricks</h3>
        <p>Essential techniques for achieving pixel-perfect rendering across modern mobile email clients and desktop Outlook versions.</p>
        <a href="#" class="read-more">Read Full Story &rarr;</a>
      </div>
    </div>
    <div class="footer">
      <p>You received this email because you subscribed to Tech Dispatch.</p>
      <p><a href="#" style="color:#94a3b8;">Manage preferences</a> or <a href="#" style="color:#94a3b8;">Unsubscribe</a></p>
    </div>
  </div>
</body>
</html>`,

    invoice: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Payment Receipt</title>
  <style>
    body { font-family:-apple-system,BlinkMacSystemFont,Roboto,sans-serif; background:#f4f6f8; margin:0; padding:40px 10px; color:#1e293b; }
    .card { max-width:600px; margin:0 auto; background:#ffffff; border-radius:10px; padding:36px; box-shadow:0 4px 12px rgba(0,0,0,0.05); }
    .header { border-bottom:2px solid #e2e8f0; padding-bottom:20px; display:flex; justify-content:space-between; align-items:center; }
    .amount-box { background:#f1f5f9; border-radius:8px; padding:20px; margin:24px 0; text-align:center; }
    .amount-box .total { font-size:32px; font-weight:bold; color:#0f172a; margin:4px 0; }
    table { width:100%; border-collapse:collapse; margin:20px 0; }
    th { text-align:left; padding:8px 0; color:#64748b; font-size:12px; text-transform:uppercase; border-bottom:1px solid #e2e8f0; }
    td { padding:14px 0; border-bottom:1px solid #f1f5f9; font-size:14px; }
    .footer { text-align:center; font-size:12px; color:#94a3b8; margin-top:24px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <h2 style="margin:0;">Invoice #INV-2026-089</h2>
    </div>
    <div class="amount-box">
      <div style="font-size:13px; color:#64748b;">Amount Paid</div>
      <div class="total">$129.00 USD</div>
      <span style="background:#dcfce7; color:#15803d; font-size:12px; font-weight:600; padding:3px 10px; border-radius:99px;">PAID IN FULL</span>
    </div>
    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th style="text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Professional Subscription (Annual)</td>
          <td style="text-align:right; font-weight:600;">$129.00</td>
        </tr>
      </tbody>
    </table>
    <div class="footer">
      <p>Thank you for your business. For billing queries, email billing@company.com</p>
    </div>
  </div>
</body>
</html>`,

    password_reset: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Security Verification</title>
  <style>
    body { font-family:sans-serif; background:#f8fafc; padding:40px 10px; margin:0; }
    .box { max-width:500px; margin:0 auto; background:#fff; border-radius:10px; padding:32px; border:1px solid #e2e8f0; }
    .code-badge { font-family:monospace; font-size:28px; font-weight:bold; letter-spacing:6px; background:#f1f5f9; padding:14px 20px; border-radius:8px; text-align:center; margin:24px 0; color:#0f172a; }
  </style>
</head>
<body>
  <div class="box">
    <h2 style="margin-top:0; color:#0f172a;">Password Reset Code</h2>
    <p style="color:#475569; line-height:1.6;">We received a request to reset your password. Use the single-use 6-digit verification code below to complete your authentication:</p>
    <div class="code-badge">749-301</div>
    <p style="font-size:13px; color:#64748b;">This verification code expires in 15 minutes. If you did not make this request, you can safely ignore this email.</p>
  </div>
</body>
</html>`,
  };

  const SNIPPETS = {
    button: `<div style="text-align:center; margin:24px 0;">
  <a href="#" style="background:#3b82f6; color:#ffffff; padding:12px 28px; text-decoration:none; border-radius:6px; font-weight:600; display:inline-block;">Call to Action &rarr;</a>
</div>`,
    divider: `<hr style="border:none; border-top:1px solid #e2e8f0; margin:24px 0;">`,
    two_columns: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;">
  <tr>
    <td width="48%" valign="top" style="background:#f8fafc; padding:16px; border-radius:8px; border:1px solid #e2e8f0;">
      <h4 style="margin:0 0 8px; color:#0f172a;">Column One</h4>
      <p style="margin:0; font-size:14px; color:#475569;">First column details go here.</p>
    </td>
    <td width="4%">&nbsp;</td>
    <td width="48%" valign="top" style="background:#f8fafc; padding:16px; border-radius:8px; border:1px solid #e2e8f0;">
      <h4 style="margin:0 0 8px; color:#0f172a;">Column Two</h4>
      <p style="margin:0; font-size:14px; color:#475569;">Second column details go here.</p>
    </td>
  </tr>
</table>`,
    social_footer: `<div style="text-align:center; padding:20px; font-size:13px; color:#94a3b8;">
  <p style="margin-bottom:8px;">Follow us: <a href="#" style="color:#3b82f6;">Twitter</a> &bull; <a href="#" style="color:#3b82f6;">GitHub</a> &bull; <a href="#" style="color:#3b82f6;">LinkedIn</a></p>
  <p style="margin:0;">&copy; 2026 Your Organization.</p>
</div>`,
  };

  function init() {
    const textarea = document.getElementById('email-html-textarea');
    previewIframe = document.getElementById('email-preview-iframe');

    if (!textarea || !previewIframe) return;

    // Load saved or default template
    const storedHtml = App.readPreference('email_studio_draft');
    const savedHtml = storedHtml === null ? TEMPLATES.welcome : storedHtml;
    const savedTo = App.readPreference('email_studio_to') || '';
    const savedSubject = App.readPreference('email_studio_subject') || 'Welcome to our platform!';

    const toInput = document.getElementById('email-to');
    const subjectInput = document.getElementById('email-subject');
    if (toInput && savedTo) toInput.value = savedTo;
    if (subjectInput && savedSubject) subjectInput.value = savedSubject;

    // Initialize CodeMirror for HTML
    cmEditor = CodeMirror.fromTextArea(textarea, {
      mode: 'htmlmixed',
      theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'dracula' : 'default',
      lineNumbers: true,
      lineWrapping: true,
      matchBrackets: true,
      autoCloseTags: true,
      autoCloseBrackets: true,
      tabSize: 2,
    });

    cmEditor.setValue(savedHtml);

    cmEditor.on('change', () => {
      updatePreview();
      saveDraft();
    });

    if (toInput) toInput.addEventListener('input', saveDraft);
    if (subjectInput) subjectInput.addEventListener('input', saveDraft);

    setupDeviceControls();
    setupEmailActions();
    setupTemplatesAndSnippets();

    updatePreview();
  }

  function updatePreview() {
    if (!previewIframe || !cmEditor) return;
    const html = cmEditor.getValue();
    const doc = previewIframe.contentDocument || previewIframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
  }

  function setupDeviceControls() {
    const frame = document.getElementById('email-device-frame');
    if (!frame) return;

    document.querySelectorAll('[data-device]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-device]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');

        const device = btn.getAttribute('data-device');
        frame.classList.remove('tablet', 'mobile');
        if (device === 'tablet') frame.classList.add('tablet');
        if (device === 'mobile') frame.classList.add('mobile');
      });
    });

    // Dark mode simulation inside preview
    const invertBtn = document.getElementById('btn-simulate-dark');
    if (invertBtn) {
      let isDarkSimulated = false;
      invertBtn.addEventListener('click', () => {
        isDarkSimulated = !isDarkSimulated;
        invertBtn.classList.toggle('active', isDarkSimulated);
        const doc = previewIframe.contentDocument || previewIframe.contentWindow.document;
        if (doc && doc.body) {
          doc.body.style.filter = isDarkSimulated ? 'invert(1) hue-rotate(180deg)' : 'none';
        }
      });
    }

    // New Tab Preview
    const popoutBtn = document.getElementById('btn-popout-preview');
    if (popoutBtn) {
      popoutBtn.addEventListener('click', () => {
        const win = window.open('', '_blank');
        win.document.write(cmEditor.getValue());
        win.document.close();
      });
    }

    // Toggle CC/BCC
    const toggleCcBccBtn = document.getElementById('btn-toggle-cc-bcc');
    const ccBccContainer = document.getElementById('cc-bcc-container');
    if (toggleCcBccBtn && ccBccContainer) {
      toggleCcBccBtn.addEventListener('click', () => {
        ccBccContainer.classList.toggle('open');
      });
    }
  }

  function setupTemplatesAndSnippets() {
    // Template chooser cards
    document.querySelectorAll('[data-insert-template]').forEach((card) => {
      card.addEventListener('click', () => {
        const key = card.getAttribute('data-insert-template');
        if (TEMPLATES[key]) {
          if (confirm('Load this template? Your current editor content will be replaced.')) {
            cmEditor.setValue(TEMPLATES[key]);
            App.closeModal('templateModal');
            App.showToast(`Loaded ${key} template`, 'success');
          }
        }
      });
    });

    // Snippets insert
    document.querySelectorAll('[data-insert-snippet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-insert-snippet');
        if (SNIPPETS[key]) {
          cmEditor.replaceSelection(`\n${SNIPPETS[key]}\n`);
          cmEditor.focus();
          App.showToast(`Inserted ${key}`, 'info');
        }
      });
    });
  }

  function setupEmailActions() {
    const sendBtn = document.getElementById('btn-send-email');
    const sendTestBtn = document.getElementById('btn-send-test-email');
    const formatBtn = document.getElementById('btn-format-html');
    const clearBtn = document.getElementById('btn-clear-email');

    if (sendBtn) {
      sendBtn.addEventListener('click', () => sendEmail(false));
    }
    if (sendTestBtn) {
      sendTestBtn.addEventListener('click', () => sendEmail(true));
    }
    if (formatBtn) {
      formatBtn.addEventListener('click', formatHTML);
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (confirm('Clear email fields and content?')) {
          cmEditor.setValue('');
          document.getElementById('email-to').value = '';
          document.getElementById('email-subject').value = '';
          App.showToast('Cleared email editor', 'info');
        }
      });
    }
  }

  async function sendEmail(isTest = false) {
    if (isSending) return;

    const toInput = document.getElementById('email-to');
    const subjectInput = document.getElementById('email-subject');
    const ccInput = document.getElementById('email-cc');
    const bccInput = document.getElementById('email-bcc');

    let to = toInput ? toInput.value.trim() : '';
    let subject = subjectInput ? subjectInput.value.trim() : '';
    const cc = ccInput ? ccInput.value.trim() : '';
    const bcc = bccInput ? bccInput.value.trim() : '';
    const html = cmEditor ? cmEditor.getValue() : '';

    if (isTest) {
      const testRecipient = prompt('Enter recipient email for this test dispatch:', to || 'test@example.com');
      if (!testRecipient) return;
      to = testRecipient.trim();
      subject = `[TEST] ${subject || 'Sample Preview'}`;
    }

    if (!to) {
      App.showToast('Please enter a recipient "To" email address', 'warning');
      if (toInput) toInput.focus();
      return;
    }

    if (!subject) {
      App.showToast('Please enter a subject line', 'warning');
      if (subjectInput) subjectInput.focus();
      return;
    }

    if (!html.trim()) {
      App.showToast('Email content cannot be empty', 'warning');
      return;
    }

    const sendBtn = document.getElementById('btn-send-email');
    const origHtml = sendBtn ? sendBtn.innerHTML : '';

    try {
      isSending = true;
      if (sendBtn) {
        sendBtn.disabled = true;
        sendBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Dispatching...';
      }

      App.showToast('Sending email via server...', 'info');

      const response = await fetch('/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, subject, html, cc, bcc }),
      });

      const result = await response.json();

      if (response.ok) {
        App.showToast('✅ Email dispatched successfully!', 'success');
        recordHistory(to, subject, 'Delivered');
      } else {
        const errorMsg = result.message || result.error || 'Server rejected email dispatch';
        App.showToast(`❌ ${errorMsg}`, 'error');
        console.error('Mail error details:', result);
      }
    } catch (err) {
      App.showToast(`❌ Connection failed: ${err.message}`, 'error');
    } finally {
      isSending = false;
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.innerHTML = origHtml;
      }
    }
  }

  function formatHTML() {
    if (!cmEditor) return;
    const totalLines = cmEditor.lineCount();
    cmEditor.operation(() => {
      for (let i = 0; i < totalLines; i++) {
        cmEditor.indentLine(i);
      }
    });
    App.showToast('Formatted HTML indentation', 'info');
  }

  function recordHistory(to, subject, status) {
    try {
      const history = JSON.parse(localStorage.getItem('mail_history') || '[]');
      history.unshift({
        to,
        subject,
        status,
        date: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' }),
      });
      localStorage.setItem('mail_history', JSON.stringify(history.slice(0, 30)));
    } catch (e) {}
  }

  function saveDraft() {
    if (!cmEditor) return;
    const saved = App.writePreference('email_studio_draft', cmEditor.getValue());
    const toInput = document.getElementById('email-to');
    const subjectInput = document.getElementById('email-subject');
    if (toInput) App.writePreference('email_studio_to', toInput.value);
    if (subjectInput) App.writePreference('email_studio_subject', subjectInput.value);
    if (!saved) App.showToast('Device storage is unavailable. Your email draft will not survive a reload.', 'warning');
  }

  function setSubject(subject) {
    const subjectInput = document.getElementById('email-subject');
    if (subjectInput) {
      subjectInput.value = subject;
      saveDraft();
    }
  }

  function setHtml(html) {
    if (cmEditor) {
      cmEditor.setValue(html);
      updatePreview();
      saveDraft();
    }
  }

  function getEditorInstance() {
    return cmEditor;
  }

  const EmailStudioApi = {
    init,
    setSubject,
    setHtml,
    sendEmail,
    getEditorInstance,
  };

  if (typeof window !== 'undefined') {
    window.EmailStudio = EmailStudioApi;
  }

  return EmailStudioApi;
})();
