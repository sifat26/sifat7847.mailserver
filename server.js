const express = require('express');
const nodemailer = require('nodemailer');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { pathToFileURL } = require('url');
const docx = require('docx');
const { createDocxFromMarkdown } = require('./docx-generator');

dotenv.config();

const app = express();
const runFile = promisify(execFile);
const projectDirectory = process.cwd();
const publicDirectory = path.join(projectDirectory, 'public');
const documentCss = fs.readFileSync(path.join(publicDirectory, 'css', 'document.css'), 'utf8');
const katexCssPath = require.resolve(/* turbopackIgnore: true */ 'katex/dist/katex.min.css');
const katexCss = fs.readFileSync(katexCssPath, 'utf8').replace(/src:([^;}]+)/g, (source, formats) => {
  const woff2 = formats.match(/url\(([^)]+\.woff2)\)/);
  if (!woff2) throw new Error('KaTeX font styles do not contain a WOFF2 source.');
  const font = fs.readFileSync(path.join(path.dirname(katexCssPath), woff2[1]));
  return `src:url(data:font/woff2;base64,${font.toString('base64')}) format("woff2")`;
});
const exportCss = `${documentCss}\n${katexCss}`;
const MAX_MARKDOWN_LENGTH = 100000;

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getChromePath() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  if (process.platform === 'win32') {
    for (const root of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
      if (!root) continue;
      for (const browser of [['Google', 'Chrome', 'Application', 'chrome.exe'], ['Microsoft', 'Edge', 'Application', 'msedge.exe']]) {
        const executable = path.join(root, ...browser);
        if (fs.existsSync(executable)) return executable;
      }
    }
    return null;
  } else if (process.platform === 'darwin') {
    return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  } else {
    const candidates = [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }
}

// Increase payload limits for documents
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Host Redirect: Automatically redirect legacy domain sifat-mail.vercel.app to mailmark-studio.vercel.app
app.use((req, res, next) => {
  const host = (req.get('host') || '').toLowerCase();
  if (host.includes('sifat-mail.vercel.app')) {
    const targetUrl = `https://mailmark-studio.vercel.app${req.originalUrl || '/'}`;
    return res.redirect(301, targetUrl);
  }
  next();
});

app.use(express.static(publicDirectory));
app.get('/vendor/lz-string.js', (req, res) => res.sendFile(require.resolve('lz-string/libs/lz-string.min.js')));
app.get('/vendor/qrcode.js', (req, res) => res.sendFile(require.resolve('qrcodejs/qrcode.min.js')));

// In-memory document storage with disk persistence fallback
const sharedDocs = new Map();
const DATA_DIR = process.env.SHARES_DIR || path.join(projectDirectory, 'data');
const SHARES_FILE = path.join(DATA_DIR, 'shares.json');

// Ensure data directory exists and load persisted shares
try {
  if (!fs.existsSync(/* turbopackIgnore: true */ DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(SHARES_FILE)) {
    const data = JSON.parse(fs.readFileSync(SHARES_FILE, 'utf8'));
    for (const [id, doc] of Object.entries(data)) {
      sharedDocs.set(id, doc);
    }
    console.log(`Loaded ${sharedDocs.size} shared documents from disk.`);
  }
} catch (err) {
  console.warn('Persistence warning (shares will be stored in-memory):', err.message);
}

function persistShares() {
  const temporaryFile = `${SHARES_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(temporaryFile, JSON.stringify(Object.fromEntries(sharedDocs), null, 2), 'utf8');
    fs.renameSync(temporaryFile, SHARES_FILE);
  } finally {
    if (fs.existsSync(temporaryFile)) fs.unlinkSync(temporaryFile);
  }
}

// Routes for web views
app.get('/', (req, res) => {
  res.sendFile(path.join(publicDirectory, 'index.html'));
});

app.get(['/viewer', '/viewer/:id', '/share/:id'], (req, res) => {
  res.sendFile(path.join(publicDirectory, 'index.html'));
});

// Health check API
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Mail & Markdown Studio Server',
    timestamp: new Date().toISOString(),
    mailConfigured: Boolean(process.env.MAIL_USER && process.env.MAIL_PASS),
    sharedDocsCount: sharedDocs.size,
  });
});

app.get('/api/export/styles', (req, res) => {
  res.type('text/css').send(exportCss);
});

// Share Document API
app.post('/api/share', (req, res) => {
  if (process.env.VERCEL) {
    return res.status(503).json({ error: 'Persistent sharing is unavailable on this host. Use Share link in the editor to create a self-contained snapshot.' });
  }
  let id;
  try {
    const { title, markdown, html } = req.body;
    if ((title !== undefined && typeof title !== 'string') ||
        (markdown !== undefined && typeof markdown !== 'string') ||
        (html !== undefined && typeof html !== 'string')) {
      return res.status(400).json({ error: 'Title, Markdown, and HTML must be text.' });
    }
    if (!(markdown || '').trim() && !(html || '').trim()) {
      return res.status(400).json({ error: 'Content is required to share a document' });
    }
    if ((markdown || '').length > MAX_MARKDOWN_LENGTH) return res.status(413).json({ error: 'Markdown exceeds 100,000 characters.' });

    id = crypto.randomBytes(12).toString('hex');
    const doc = {
      id,
      title: (title || 'Untitled Document').trim().slice(0, 150),
      markdown: markdown || '',
      html: html || '',
      createdAt: new Date().toISOString(),
    };

    sharedDocs.set(id, doc);
    persistShares();

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.json({
      success: true,
      id,
      url: `${baseUrl}/?view=reader&id=${id}`,
      shareUrl: `${baseUrl}/?view=reader&id=${id}`,
      title: doc.title,
    });
  } catch (err) {
    if (id) sharedDocs.delete(id);
    console.error('Error sharing document:', err);
    res.status(503).json({ error: 'The document could not be saved permanently. Use Share link in the editor to create a snapshot.' });
  }
});

// Fetch Shared Document API
app.get('/api/share/:id', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { id } = req.params;
  const doc = sharedDocs.get(id);

  if (!doc) {
    return res.status(404).json({ error: 'Shared document not found or expired' });
  }

  res.json({
    success: true,
    document: doc,
  });
});

async function rasterizeSvgWithChrome(svgString, width = 800, height = 600) {
  const chromePath = getChromePath();
  if (!chromePath || !fs.existsSync(/* turbopackIgnore: true */ chromePath)) throw new Error('Diagram rendering requires Chrome or Edge. Use client-rendered PNG images.');
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mailmark-diagram-'));
  const input = path.join(temporaryDirectory, 'diagram.html');
  const output = path.join(temporaryDirectory, 'diagram.png');
  try {
    fs.writeFileSync(input, `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:white}svg{display:block}</style>${svgString}`);
    await runFile(chromePath, [
      '--headless=new', '--disable-gpu', '--disable-javascript', '--no-first-run',
      `--user-data-dir=${path.join(temporaryDirectory, 'profile')}`,
      `--screenshot=${output}`,
      `--window-size=${Math.max(400, Math.min(Math.round(width || 800), 2400))},${Math.max(200, Math.min(Math.round(height || 600), 2400))}`,
      pathToFileURL(input).href,
    ], { timeout: 45000, windowsHide: true });
    return fs.readFileSync(output);
  } finally {
    await fs.promises.rm(temporaryDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

// Native Microsoft Word (.docx) Export API with Embedded Diagrams
app.post('/api/export/docx', async (req, res) => {
  try {
    const { title, markdown, diagramImages, diagramSvgs } = req.body;
    if (typeof markdown !== 'string' || !markdown.trim() || (title !== undefined && typeof title !== 'string')) {
      return res.status(400).json({ error: 'A Markdown document and text title are required.' });
    }
    if (markdown.length > MAX_MARKDOWN_LENGTH) return res.status(413).json({ error: 'Markdown exceeds 100,000 characters.' });
    if ((diagramImages !== undefined && !Array.isArray(diagramImages)) || (diagramSvgs !== undefined && !Array.isArray(diagramSvgs))) {
      return res.status(400).json({ error: 'Diagram images must be an array.' });
    }
    if (diagramImages && diagramImages.some((item) => !item || !Number.isInteger(item.index) || item.index < 0 ||
      typeof item.dataUrl !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(item.dataUrl) ||
      !Number.isFinite(item.width) || item.width <= 0 || !Number.isFinite(item.height) || item.height <= 0)) {
      return res.status(400).json({ error: 'Each diagram needs a valid index, PNG image, width, and height.' });
    }
    if (diagramSvgs && diagramSvgs.some((item) => !item || typeof item.svg !== 'string')) {
      return res.status(400).json({ error: 'Diagram SVG content must be text.' });
    }
    let finalDiagramImages = [];

    // Prioritize client-rendered raster images (guaranteed to work everywhere including Vercel)
    if (diagramImages && Array.isArray(diagramImages) && diagramImages.length > 0) {
      finalDiagramImages = diagramImages;
    } else if (diagramSvgs && Array.isArray(diagramSvgs) && diagramSvgs.length > 0) {
      // Server-side fallback via Chrome headless if available
      finalDiagramImages = await Promise.all(
        diagramSvgs.map(async (item, idx) => {
          const buf = await rasterizeSvgWithChrome(item.svg, item.width, item.height);
          return {
            index: item.index !== undefined ? item.index : idx,
            buffer: buf,
            width: item.width || 800,
            height: item.height || 600,
          };
        })
      );
    }

    const doc = await createDocxFromMarkdown({
      title: title || 'Document',
      markdown: markdown || '',
      diagramImages: finalDiagramImages,
    });

    const buffer = await docx.Packer.toBuffer(doc);
    const safeTitle = (title || 'document').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 100) || 'document';

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="document.docx"; filename*=UTF-8''${encodeURIComponent(safeTitle)}.docx`
    );
    res.send(buffer);
  } catch (err) {
    console.error('Error generating docx:', err);
    res.status(500).json({ error: 'Failed to generate Word document', details: err.message });
  }
});

// Pristine Vector PDF Export API (Headless Chrome with Zero Slicing)
app.post('/api/export/pdf', async (req, res) => {
  const { title, html } = req.body;
  if (typeof html !== 'string' || !html.trim() || (title !== undefined && typeof title !== 'string')) {
    return res.status(400).json({ error: 'Rendered HTML and a text title are required.' });
  }
  const chromePath = getChromePath();
  if (!chromePath || !fs.existsSync(/* turbopackIgnore: true */ chromePath)) {
    return res.status(501).json({ error: 'Headless Chrome not available on server' });
  }

  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mailmark-print-'));
  const tmpHtml = path.join(temporaryDirectory, 'document.html');
  const tmpPdf = path.join(temporaryDirectory, 'document.pdf');

  try {
    const safeTitle = (title || 'document').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 100) || 'document';

    const fullHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escapeXml(title || 'Document')}</title>
  <style>
    ${exportCss}
  </style>
</head>
<body>
  <main class="export-document">${html}</main>
</body>
</html>`;

    fs.writeFileSync(tmpHtml, fullHtml, 'utf8');

    await runFile(
      chromePath,
      [
        '--headless=new',
        '--disable-gpu',
        '--disable-javascript',
        '--no-first-run',
        `--user-data-dir=${path.join(temporaryDirectory, 'profile')}`,
        '--run-all-compositor-stages-before-draw',
        '--virtual-time-budget=5000',
        `--print-to-pdf=${tmpPdf}`,
        '--no-pdf-header-footer',
        pathToFileURL(tmpHtml).href,
      ],
      { timeout: 45000, windowsHide: true }
    );
    const pdfBuffer = fs.readFileSync(tmpPdf);
    if (pdfBuffer.subarray(0, 5).toString() !== '%PDF-') throw new Error('Browser did not produce a valid PDF.');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(safeTitle)}.pdf`);
    res.send(pdfBuffer);
  } catch (err) {
    console.error('Error in /api/export/pdf:', err);
    res.status(500).json({ error: 'PDF export failed. Try the browser PDF fallback or Print.' });
  } finally {
    try {
      await fs.promises.rm(temporaryDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch (error) {
      console.warn('Unable to clean temporary PDF files:', error.message);
    }
  }
});

// Send Email API
app.post(['/send', '/api/send'], async (req, res) => {
  if (!res.locals.mailAuthorized) return res.status(403).json({ error: 'Sending requires an authorized account through MailMark Studio.' });
  const { to, subject, html, cc, bcc, replyTo } = req.body || {};
  const addressList = value => typeof value === 'string' && !/[\r\n]/.test(value) && value.split(',').every(address => /^[^\s<>@,]+@[^\s<>@,]+\.[^\s<>@,]+$/.test(address.trim()));
  if (!addressList(to) || (cc && !addressList(cc)) || (bcc && !addressList(bcc)) || (replyTo && !addressList(replyTo)) ||
    typeof subject !== 'string' || !subject.trim() || subject.length > 200 || /[\r\n]/.test(subject) ||
    typeof html !== 'string' || !html.trim() || html.length > 1000000 ||
    [to, cc, bcc].filter(Boolean).join(',').split(',').length > 20) {
    return res.status(400).json({ error: 'Use valid comma-separated email addresses (20 recipients maximum), a subject up to 200 characters, and HTML up to 1 MB.' });
  }

  if (!process.env.MAIL_USER || !process.env.MAIL_PASS) {
    return res.status(503).json({ error: 'Email sending is not configured. You can still compose and copy email HTML.' });
  }

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.MAIL_USER,
        pass: process.env.MAIL_PASS.replace(/\s+/g, ''), // Strip spaces in 16-char app password if present
      },
    });

    const mailOptions = {
      from: `"Mail Studio" <${process.env.MAIL_USER}>`,
      to,
      subject,
      html,
    };

    if (cc) mailOptions.cc = cc;
    if (bcc) mailOptions.bcc = bcc;
    if (replyTo) mailOptions.replyTo = replyTo;

    const info = await transporter.sendMail(mailOptions);
    res.json({
      message: '✅ Email sent successfully!',
      messageId: info.messageId,
      accepted: info.accepted,
    });
  } catch (err) {
    console.error('❌ Error sending mail:', err);
    res.status(500).json({
      error: 'Email delivery failed. Check the recipient and try again later.',
    });
  }
});

// Only listen locally — Vercel exports the app
if (process.env.NODE_ENV !== 'production' && require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`✅ Mail & Markdown Studio running at http://localhost:${PORT}`);
  });
}

module.exports = app;
