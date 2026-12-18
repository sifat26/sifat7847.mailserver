import juice from 'juice';

const BASE_STYLES: Record<string, string> = {
  body: 'margin:0;padding:0;background-color:#f4f5f7;',
  table: 'border-collapse:collapse;',
  img: 'display:block;border:0;outline:none;text-decoration:none;max-width:100%;height:auto;',
  a: 'color:#059669;text-decoration:underline;',
  h1: 'margin:0 0 16px;font-family:Helvetica,Arial,sans-serif;font-size:26px;line-height:1.3;font-weight:700;color:#18181b;',
  h2: 'margin:0 0 14px;font-family:Helvetica,Arial,sans-serif;font-size:21px;line-height:1.35;font-weight:700;color:#18181b;',
  h3: 'margin:0 0 12px;font-family:Helvetica,Arial,sans-serif;font-size:17px;line-height:1.4;font-weight:600;color:#18181b;',
  p: 'margin:0 0 16px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#3f3f46;',
  ul: 'margin:0 0 16px;padding-left:22px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#3f3f46;',
  ol: 'margin:0 0 16px;padding-left:22px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#3f3f46;',
  li: 'margin:0 0 6px;',
  hr: 'border:0;border-top:1px solid #e4e4e7;margin:24px 0;',
  strong: 'font-weight:700;color:#18181b;',
  blockquote: 'margin:0 0 16px;padding:12px 16px;border-left:3px solid #059669;background-color:#f0fdf9;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#3f3f46;',
};

const OUTLOOK_FIXES = `<!--[if mso]><style type="text/css">body,table,td,a{font-family:Arial,Helvetica,sans-serif !important;}</style><![endif]-->`;

/** Inlines authored CSS locally, retaining responsive rules and Outlook overrides. */
export function compileEmailHtml(source: string, preheader = ''): string {
  if (typeof DOMParser === 'undefined') throw new Error('Email HTML compilation requires a browser.');
  const parsed = new DOMParser().parseFromString(source, 'text/html');
  const body = parsed.body;
  for (const element of body.querySelectorAll('img:not([alt])')) element.setAttribute('alt', '');
  for (const element of body.querySelectorAll('[data-mailmark-preheader]')) element.remove();

  const previewText = preheader.trim() || preheaderText(source);
  if (previewText) {
    const hidden = parsed.createElement('div');
    hidden.setAttribute('data-mailmark-preheader', '');
    hidden.setAttribute('style', 'display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;max-height:0;max-width:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;');
    hidden.textContent = previewText;
    body.prepend(hidden);
  }

  const base = parsed.createElement('style');
  base.textContent = Object.entries(BASE_STYLES).map(([selector, style]) => `${selector}{${style}}`).join('\n');
  parsed.head.prepend(base);
  if (!parsed.head.querySelector('meta[charset]')) {
    const meta = parsed.createElement('meta');
    meta.setAttribute('charset', 'utf-8');
    parsed.head.prepend(meta);
  }
  if (!parsed.head.querySelector('meta[name="viewport"]')) {
    const viewport = parsed.createElement('meta');
    viewport.setAttribute('name', 'viewport');
    viewport.setAttribute('content', 'width=device-width,initial-scale=1');
    parsed.head.append(viewport);
  }
  parsed.title ||= 'Email';
  parsed.documentElement.lang ||= 'en';

  const compiled = juice(`<!DOCTYPE html>\n${parsed.documentElement.outerHTML}`, {
    preserveMediaQueries: true, preserveFontFaces: true, preserveImportant: true,
    applyWidthAttributes: true, applyAttributesTableElements: true,
  });
  return compiled.replace('</head>', `${OUTLOOK_FIXES}\n</head>`);
}

/**
 * A short plain-text preheader is what most inboxes show next to the subject.
 * The first substantial paragraph reads far better than the raw body text, which
 * would otherwise glue eyebrow labels and headings together.
 */
export function preheaderText(html: string, fallback = ''): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') return fallback;
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  for (const node of parsed.querySelectorAll('style, script, [data-mailmark-preheader]')) node.remove();
  const paragraphs = Array.from(parsed.body?.querySelectorAll('p, li') ?? [])
    .map((node) => (node.textContent || '').replace(/\s+/g, ' ').trim())
    .filter((text) => text.length >= 40);
  const text = paragraphs[0] || (parsed.body?.textContent || '').replace(/\s+/g, ' ').trim();
  return text.slice(0, 140) || fallback;
}
