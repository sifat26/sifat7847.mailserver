const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('missing rendering libraries preserve exact escaped source instead of partial markup', () => {
  const source = '# Shared source\n<script>example()</script>\n\n$$x^2$$ & text';
  for (const window of [{}, { marked: { parse() { throw new Error('Unsafe parser must not run without the sanitizer'); } } }]) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/markdown-studio.js'), 'utf8'), { window });
    const html = window.MarkdownStudio.parseToHtml(source);
    assert.equal(html, '<pre># Shared source\n&lt;script&gt;example()&lt;/script&gt;\n\n$$x^2$$ &amp; text</pre>');
  }
});
