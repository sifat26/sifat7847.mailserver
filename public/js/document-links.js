(function (root) {
  const MAX_CHARACTERS = 100000;

  function titleFromMarkdown(markdown) {
    const heading = markdown.match(/^#\s+(.+?)\s*#*\s*$/m);
    return heading ? heading[1].replace(/[*`_]/g, '').trim() : 'Untitled document';
  }

  function getSource(href) {
    const url = new URL(href);
    const path = url.pathname.match(/^\/(?:share|viewer)\/([^/]+)\/?$/);
    const hash = url.hash.match(/^#(doc|raw)(?:=(.*))?$/s);
    let id = path ? path[1] : url.searchParams.get('id');
    if (path) {
      try { id = decodeURIComponent(id); }
      catch (error) { id = path[1]; }
    }
    return {
      id,
      hashType: hash ? hash[1] : null,
      hashData: hash ? (hash[2] || '') : null,
      shared: Boolean(id) || Boolean(hash) || url.searchParams.has('id'),
      reader: Boolean(id) || Boolean(hash) || url.searchParams.has('id') ||
        url.searchParams.get('view') === 'reader' || /^\/(?:viewer|share)(?:\/|$)/.test(url.pathname),
    };
  }

  function create(markdown, href, compression = root.LZString) {
    if (typeof markdown !== 'string' || !markdown.trim()) {
      throw new Error('Add some Markdown before sharing.');
    }
    if (markdown.length > MAX_CHARACTERS) {
      throw new Error('Share links support up to 100,000 characters. Download Markdown to share a larger document.');
    }
    const url = new URL('/', href);
    url.searchParams.set('view', 'reader');
    const payload = JSON.stringify({ version: 1, markdown });
    url.hash = compression
      ? `doc=v1.${compression.compressToEncodedURIComponent(payload)}`
      : `raw=${encodeURIComponent(markdown)}`;
    return url.href;
  }

  function decode(source, compression = root.LZString) {
    let markdown;
    if (source.hashType === 'raw') {
      markdown = decodeURIComponent(source.hashData);
    } else {
      if (!compression) throw new Error('The link decoder could not load. Reload the page and try again.');
      const versioned = source.hashData.startsWith('v1.');
      const text = compression.decompressFromEncodedURIComponent(
        versioned ? source.hashData.slice(3) : source.hashData
      );
      if (versioned) {
        const payload = JSON.parse(text);
        if (!payload || payload.version !== 1) throw new Error('Unsupported document link.');
        markdown = payload.markdown;
      } else {
        markdown = text;
      }
    }
    if (typeof markdown !== 'string' || !markdown.trim() || markdown.length > MAX_CHARACTERS) {
      throw new Error('This document link is incomplete or invalid. Ask the sender to copy the entire link again.');
    }
    return { title: titleFromMarkdown(markdown), markdown, html: '' };
  }

  const api = { create, decode, getSource, titleFromMarkdown, MAX_CHARACTERS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DocumentLinks = api;
})(typeof window !== 'undefined' ? window : globalThis);
