const test = require('node:test');
const assert = require('node:assert/strict');
const { unzipSync, strFromU8 } = require('fflate');
const { DOMParser } = require('@xmldom/xmldom');
const { Packer } = require('docx');
const { createDocxFromMarkdown } = require('../docx-generator');

test('Word preserves code lines, Unicode, formatted headers, links, math, and indexed diagram images', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const markdown = [
    '# **বাংলা** document', '', '| Name | Value |', '| --- | --- |', '| **Bold** | ~~Old~~ |', '',
    '[Documentation](https://example.test/docs)', '', '```js', 'firstLine();', 'secondLine();', '```', '',
    '$x^2$', '', '~~~math', 'E=mc^2', '~~~', '',
    '```mermaid', 'graph LR; A-->B', '```', '', '```mermaid', 'graph LR; B-->C', '```',
  ].join('\n');
  const doc = await createDocxFromMarkdown({
    title: 'Unicode বাংলা', markdown,
    diagramImages: [1, 0].map((index) => ({ index, dataUrl: `data:image/png;base64,${png}`, width: 20, height: 10 })),
  });
  const files = unzipSync(await Packer.toBuffer(doc));
  const xml = strFromU8(files['word/document.xml']);
  const errors = [];
  new DOMParser({ errorHandler: { warning: (message) => errors.push(message), error: (message) => errors.push(message), fatalError: (message) => errors.push(message) } }).parseFromString(xml, 'text/xml');
  assert.deepEqual(errors, []);
  assert.match(xml, /বাংলা/);
  assert.match(xml, /<w:tblHeader/);
  assert.match(xml, /<w:b\//);
  assert.match(xml, /<w:strike/);
  assert.match(xml, /firstLine\(\);<\/w:t>[\s\S]*?<\/w:p><w:p>[\s\S]*?secondLine\(\);/);
  assert.match(xml, /<m:oMath/);
  assert.equal((xml.match(/<w:drawing>/g) || []).length, 2);
  assert.doesNotMatch(xml, /image unavailable|\*\*বাংলা\*\*|\[Documentation\]/);
  assert.match(strFromU8(files['word/_rels/document.xml.rels']), /https:\/\/example.test\/docs/);
  assert.ok(Object.keys(files).some((name) => /^word\/media\/.+\.png$/.test(name)));
});

test('Word keeps a single source title and preserves small and wide diagram proportions', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const doc = await createDocxFromMarkdown({
    title: 'Unique title',
    markdown: '# Unique title\n\n```mermaid\ngraph LR; A-->B\n```\n\n```mermaid\ngraph LR; B-->C\n```',
    diagramImages: [{ width: 20, height: 10 }, { width: 6000, height: 60 }]
      .map((dimensions, index) => ({ index, ...dimensions, dataUrl: `data:image/png;base64,${png}` })),
  });
  const xml = strFromU8(unzipSync(await Packer.toBuffer(doc))['word/document.xml']);
  assert.equal((xml.match(/Unique title/g) || []).length, 1);
  assert.match(xml, /<wp:extent cx="190500" cy="95250"\/>/);
  assert.match(xml, /<wp:extent cx="5143500" cy="47625"\/>/);
});
