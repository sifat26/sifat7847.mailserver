const docx = require('docx');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  ImageRun,
  AlignmentType,
  ShadingType,
  ImportedXmlComponent,
  ExternalHyperlink,
} = docx;
const { latexToOMML } = require('latex-to-omml');

/**
 * Creates a native Microsoft Word (.docx) document from Markdown text,
 * embedding high-resolution architecture diagrams and native Word math equations.
 */
async function createDocxFromMarkdown({ title, markdown, diagramImages = [] }) {
  const children = [];
  const lines = (markdown || '').split('\n');
  const firstContent = lines.find((line) => line.trim()) || '';

  if (!/^#\s+/.test(firstContent.trim())) {
    children.push(
      new Paragraph({
        text: title || 'Document',
        heading: HeadingLevel.TITLE,
        spacing: { after: 240 },
      })
    );
  }

  let i = 0;
  let diagramIndex = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Empty line
    if (!trimmed) {
      i++;
      continue;
    }

    // Code blocks / Mermaid diagrams
    const fence = trimmed.match(/^(`{3,}|~{3,})(.*)$/);
    if (fence) {
      const lang = fence[2].trim().toLowerCase();
      const codeLines = [];
      i++;
      while (i < lines.length && !new RegExp(`^${fence[1][0]}{${fence[1].length},}\\s*$`).test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```

      if (lang === 'mermaid') {
        const imgItem = diagramImages.find((item, index) => (item.index === undefined ? index : item.index) === diagramIndex);
        diagramIndex++;

        if (imgItem && (imgItem.buffer || imgItem.dataUrl)) {
          try {
            const imgBuffer = imgItem.buffer
              ? imgItem.buffer
              : Buffer.from(
                  imgItem.dataUrl.replace(/^data:image\/[a-zA-Z+]+;base64,/, '').replace(/\s/g, ''),
                  'base64'
                );

            if (imgBuffer && imgBuffer.length > 0) {
              const width = Number.isFinite(Number(imgItem.width)) && Number(imgItem.width) > 0 ? Number(imgItem.width) : 600;
              const height = Number.isFinite(Number(imgItem.height)) && Number(imgItem.height) > 0 ? Number(imgItem.height) : 400;
              const scale = Math.min(1, 540 / width, 700 / height);

              children.push(
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new ImageRun({
                      type: 'png',
                      data: imgBuffer,
                      transformation: {
                        width: Math.max(1, Math.round(width * scale)),
                        height: Math.max(1, Math.round(height * scale)),
                      },
                    }),
                  ],
                  spacing: { before: 180, after: 180 },
                })
              );
              continue;
            }
          } catch (e) {
            console.warn('Error adding diagram image to docx:', e.message);
          }
        }

        // Keep the definition available when a legacy API client omitted its image.
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: `[Diagram ${diagramIndex}: image unavailable]\n${codeLines.join('\n')}`,
                italics: true,
                color: '64748b',
              }),
            ],
            spacing: { before: 120, after: 120 },
          })
        );
        continue;
      }

      if (lang === 'math') {
        const omml = await latexToOMML(codeLines.join('\n'));
        children.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [ImportedXmlComponent.fromXmlString(omml)],
          spacing: { before: 180, after: 180 },
        }));
        continue;
      }
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { type: ShadingType.SOLID, color: 'F8FAFC' },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                    bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                    left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                    right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                  },
                  margins: { top: 120, bottom: 120, left: 160, right: 160 },
                  children: (codeLines.length ? codeLines : ['']).map((codeLine) =>
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: codeLine,
                          font: 'Consolas',
                          size: 19, // 9.5pt
                          color: '0F172A',
                        }),
                      ],
                    })
                  ),
                }),
              ],
            }),
          ],
        })
      );
      children.push(new Paragraph({ spacing: { after: 120 } }));
      continue;
    }

    // Block Math ($$...$$)
    if (trimmed.startsWith('$$')) {
      const mathLines = [];
      if (trimmed === '$$') {
        i++;
        while (i < lines.length && lines[i].trim() !== '$$') {
          mathLines.push(lines[i]);
          i++;
        }
        i++; // skip closing $$
      } else if (trimmed.endsWith('$$') && trimmed.length > 2) {
        mathLines.push(trimmed.slice(2, -2).trim());
        i++;
      } else {
        mathLines.push(trimmed.slice(2));
        i++;
        while (i < lines.length && !lines[i].trim().endsWith('$$')) {
          mathLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          const lastLine = lines[i].trim();
          mathLines.push(lastLine.slice(0, -2));
          i++;
        }
      }

      const formula = mathLines.join('\n').trim();
      if (formula) {
        try {
          const omml = await latexToOMML(formula);
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [ImportedXmlComponent.fromXmlString(omml)],
              spacing: { before: 180, after: 180 },
            })
          );
        } catch (mathErr) {
          console.warn('latexToOMML error for block equation:', mathErr.message);
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: formula,
                  italics: true,
                  font: 'Cambria Math',
                  size: 22,
                  color: '1E3A8A',
                }),
              ],
              spacing: { before: 140, after: 140 },
            })
          );
        }
      }
      continue;
    }

    // Headings
    const heading = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      children.push(new Paragraph({
        children: await parseInlineRuns(heading[2], { size: [32, 28, 25, 23, 22, 21][heading[1].length - 1], bold: true }),
        heading: HeadingLevel[`HEADING_${heading[1].length}`],
        spacing: { before: 240, after: 120 },
      }));
      i++;
      continue;
    }

    // Markdown Table
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }

      if (tableLines.length >= 2) {
        const rows = [];
        const isSeparator = (str) => /^\|(\s*:?-+:?\s*\|)+$/.test(str);

        for (let rIdx = 0; rIdx < tableLines.length; rIdx++) {
          const tLine = tableLines[rIdx];
          if (isSeparator(tLine)) continue; // skip |---|---| divider

          const rawCells = tLine
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim());
          const isHeader = rIdx === 0;

          const cells = [];
          for (const cText of rawCells) {
            const inlineRuns = await parseInlineRuns(cText, { bold: isHeader });
            cells.push(
              new TableCell({
                shading: isHeader
                  ? { type: ShadingType.SOLID, color: 'E2E8F0' }
                  : { type: ShadingType.SOLID, color: 'FFFFFF' },
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                  bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                  left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                  right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                },
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [
                  new Paragraph({
                    children: inlineRuns,
                  }),
                ],
              })
            );
          }

          rows.push(new TableRow({ children: cells, tableHeader: isHeader }));
        }

        if (rows.length > 0) {
          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows,
            })
          );
          children.push(new Paragraph({ spacing: { after: 120 } }));
        }
        continue;
      }
    }

    // Blockquote / Alert callouts (> [!NOTE], etc.)
    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const quoteText = quoteLines.join(' ');
      const alertMatch = quoteText.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)/i);

      let alertType = 'Note';
      let alertContent = quoteText;
      let barColor = '3B82F6';
      let bgColor = 'EFF6FF';

      if (alertMatch) {
        alertType = alertMatch[1].toUpperCase();
        alertContent = alertMatch[2];
        if (alertType === 'WARNING') {
          barColor = 'F59E0B';
          bgColor = 'FFFBEB';
        } else if (alertType === 'CAUTION') {
          barColor = 'EF4444';
          bgColor = 'FEF2F2';
        } else if (alertType === 'TIP') {
          barColor = '10B981';
          bgColor = 'ECFDF5';
        }
      }

      const contentRuns = await parseInlineRuns(alertContent);
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { type: ShadingType.SOLID, color: bgColor },
                  borders: {
                    left: { style: BorderStyle.SINGLE, size: 24, color: barColor }, // thick left bar
                    top: { style: BorderStyle.NONE },
                    bottom: { style: BorderStyle.NONE },
                    right: { style: BorderStyle.NONE },
                  },
                  margins: { top: 100, bottom: 100, left: 160, right: 140 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `${alertType}: `,
                          bold: true,
                          color: '1E293B',
                          size: 21,
                        }),
                        ...contentRuns,
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
      children.push(new Paragraph({ spacing: { after: 100 } }));
      continue;
    }

    // Checklists (- [x] or - [ ])
    const checklistMatch = trimmed.match(/^[-*+]\s+\[([ xX])\]\s+(.*)/);
    if (checklistMatch) {
      const isChecked = checklistMatch[1].toLowerCase() === 'x';
      const text = checklistMatch[2];
      const inlineRuns = await parseInlineRuns(text);
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: isChecked ? '☑  ' : '☐  ',
              bold: true,
              size: 22,
              color: isChecked ? '2563EB' : '64748B',
            }),
            ...inlineRuns,
          ],
          indent: { left: 360 },
          spacing: { after: 60 },
        })
      );
      i++;
      continue;
    }

    // Regular List item (- or * or 1.)
    if (/^[-*+]\s+/.test(trimmed)) {
      const itemRuns = await parseInlineRuns(trimmed.replace(/^[-*+]\s+/, ''));
      children.push(
        new Paragraph({
          children: itemRuns,
          bullet: { level: 0 },
          spacing: { after: 60 },
        })
      );
      i++;
      continue;
    }

    // Numbered List item (1. 2. etc.)
    const numListMatch = trimmed.match(/^(\d+)\.\s+(.*)/);
    if (numListMatch) {
      const itemRuns = await parseInlineRuns(numListMatch[2]);
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `${numListMatch[1]}.  `,
              bold: true,
              size: 21,
              color: '475569',
            }),
            ...itemRuns,
          ],
          indent: { left: 360 },
          spacing: { after: 60 },
        })
      );
      i++;
      continue;
    }

    // Horizontal rule (---)
    if (/^[-*_]{3,}$/.test(trimmed)) {
      children.push(
        new Paragraph({
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E2E8F0' } },
          spacing: { before: 120, after: 120 },
        })
      );
      i++;
      continue;
    }

    // Normal Paragraph
    const paraRuns = await parseInlineRuns(trimmed);
    children.push(
      new Paragraph({
        children: paraRuns,
        spacing: { after: 120 },
      })
    );
    i++;
  }

  return new Document({
    styles: { default: { document: { run: { font: 'Calibri', size: 21, color: '1E293B' } } } },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1440, // 1 inch = 1440 twips
              right: 1440,
              bottom: 1440,
              left: 1440,
            },
          },
        },
        children,
      },
    ],
  });
}

/**
 * Parses inline Markdown formatting:
 * **bold**, *italic*, `code`, and native $LaTeX$ equations
 */
async function parseInlineRuns(text, formatting = {}) {
  if (!text) return [];

  const runs = [];
  // Tokenize by bold, italic, code, or math $...$
  const tokenRegex = /(!?\[[^\]]+\]\([^\s)]+\)|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|~~[^~]+~~|`[^`]+`|\$[^$]+\$)/g;
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push(
        new TextRun({
          text: text.substring(lastIndex, match.index),
          size: 21,
          color: '1E293B',
          ...formatting,
        })
      );
    }

    const token = match[0];
    const link = token.match(/^(!?)\[([^\]]+)\]\(([^\s)]+)\)$/);
    if (link) {
      if (link[1]) {
        runs.push(new TextRun({ text: `[Image: ${link[2]}] (${link[3]})`, ...formatting }));
      } else if (/^(https?:|mailto:)/i.test(link[3])) {
        runs.push(new ExternalHyperlink({
          link: link[3], children: [new TextRun({ text: link[2], style: 'Hyperlink', ...formatting })],
        }));
      } else {
        runs.push(new TextRun({ text: link[2], ...formatting }));
      }
    } else if (token.startsWith('~~')) {
      runs.push(new TextRun({ text: token.slice(2, -2), strike: true, ...formatting }));
    } else if (token.startsWith('**') || token.startsWith('__')) {
      runs.push(
        new TextRun({
          text: token.slice(2, -2),
          bold: true,
          size: 21,
          color: '0F172A',
          ...formatting,
          bold: true,
        })
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          italics: true,
          size: 21,
          color: '1E293B',
          ...formatting,
        })
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: 'Consolas',
          size: 19,
          color: 'BE185D',
          shading: { type: ShadingType.SOLID, color: 'F1F5F9' },
          ...formatting,
        })
      );
    } else if (token.startsWith('$') && token.endsWith('$') && token.length > 2) {
      const formula = token.slice(1, -1).trim();
      try {
        const omml = await latexToOMML(formula);
        runs.push(ImportedXmlComponent.fromXmlString(omml));
      } catch (mathErr) {
        console.warn('latexToOMML error for inline formula:', mathErr.message);
        runs.push(
          new TextRun({
            text: formula,
            italics: true,
            font: 'Cambria Math',
            size: 21,
            color: '1E3A8A',
          })
        );
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    runs.push(
      new TextRun({
        text: text.substring(lastIndex),
        size: 21,
        color: '1E293B',
        ...formatting,
      })
    );
  }

  return runs.length > 0 ? runs : [new TextRun({ text, size: 21, color: '1E293B' })];
}

module.exports = {
  createDocxFromMarkdown,
  parseInlineRuns,
};
