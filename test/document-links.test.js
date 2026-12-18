const test = require('node:test');
const assert = require('node:assert/strict');
const LZString = require('lz-string');
globalThis.LZString = LZString;
const links = require('../public/js/document-links');

test('snapshots round trip Unicode and ignore the sender route', () => {
  const markdown = '# বাংলা document 🌍\n\nA & B, `code`, $x^2$\n\n'.repeat(30);
  const url = links.create(markdown, 'https://example.test/share/old?id=stale');
  assert.match(url, /^https:\/\/example.test\/\?view=reader#doc=v1\./);
  assert.equal(links.decode(links.getSource(url)).markdown, markdown);
});

test('old compressed and raw links retain their original encoding', () => {
  const markdown = '# Original\n\n100% complete + বাংলা';
  for (const hash of [`doc=${LZString.compressToEncodedURIComponent(markdown)}`, `raw=${encodeURIComponent(markdown)}`]) {
    assert.equal(links.decode(links.getSource(`https://example.test/#${hash}`)).markdown, markdown);
  }
});

test('query IDs, path IDs, and malformed shared sources stay reader requests', () => {
  for (const path of ['/?id=abc', '/share/abc', '/viewer/abc']) {
    const source = links.getSource(`https://example.test${path}`);
    assert.equal(source.id, 'abc');
    assert.equal(source.shared, true);
    assert.equal(source.reader, true);
  }
  for (const path of ['/?id=', '/#doc', '/#doc=', '/#raw=', '/share/%broken']) {
    assert.equal(links.getSource(`https://example.test${path}`).shared, true);
  }
  assert.equal(links.getSource('https://example.test/').shared, false);
});

test('invalid, truncated, empty, and oversized documents fail explicitly', () => {
  const url = links.create('# Valid\nContent', 'https://example.test');
  for (const hash of ['#doc=v1.invalid', '#raw=%broken', '#doc=', new URL(url).hash.slice(0, -8)]) {
    assert.throws(() => links.decode(links.getSource(`https://example.test/${hash}`)));
  }
  assert.throws(() => links.create(' ', 'https://example.test'));
  assert.throws(() => links.create('x'.repeat(100001), 'https://example.test'));
  assert.equal(links.decode(links.getSource(links.create('x'.repeat(100000), 'https://example.test'))).markdown.length, 100000);
});

test('raw fallback works when compression is unavailable', () => {
  delete globalThis.LZString;
  try {
    const markdown = '# Raw\nবাংলা 100%';
    const url = links.create(markdown, 'https://example.test');
    assert.match(url, /#raw=/);
    assert.equal(links.decode(links.getSource(url)).markdown, markdown);
  } finally {
    globalThis.LZString = LZString;
  }
});
