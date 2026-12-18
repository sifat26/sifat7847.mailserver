import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema, type Options as SanitizeOptions } from 'rehype-sanitize';
import rehypeKatex from 'rehype-katex';
import rehypeSlug from 'rehype-slug';
import rehypeHighlight from 'rehype-highlight';
import { visit } from 'unist-util-visit';
import type { Element, Root } from 'hast';

declare module 'hast' {
  interface ElementData {
    outlineText?: string;
  }
}

export type OutlineItem = {
  id: string;
  text: string;
  level: 1 | 2 | 3;
};

const schema: SanitizeOptions = {
  ...defaultSchema,
  attributes: { ...defaultSchema.attributes, code: [...(defaultSchema.attributes?.code || []), ['className', /^language-./, 'math-inline', 'math-display']] },
};

function headingLevel(node: Element): 1 | 2 | 3 | undefined {
  return node.tagName === 'h1' ? 1 : node.tagName === 'h2' ? 2 : node.tagName === 'h3' ? 3 : undefined;
}

function headingText() {
  return (tree: Root) => {
    visit(tree, 'element', (node) => {
      if (!headingLevel(node)) return;
      let text = '';
      visit(node, 'text', (child) => { text += child.value; });
      node.data = { ...node.data, outlineText: text.trim() };
    });
  };
}

function taskIndexes() {
  return (tree: Root) => {
    let index = 0;
    visit(tree, 'element', (node) => {
      if (node.tagName === 'input' && node.properties.type === 'checkbox') node.properties['data-task-index'] = index++;
    });
  };
}

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath)
  .use(remarkRehype, { allowDangerousHtml: true }).use(rehypeRaw).use(rehypeSanitize, schema)
  .use(headingText).use(rehypeKatex).use(rehypeSlug)
  .use(rehypeHighlight, { detect: false, ignoreMissing: true }).use(taskIndexes);

let cachedSource: string | undefined;
let cachedTree: Root | undefined;

// The outline and preview reuse the same sanitized tree, including generated heading IDs.
export function markdownTree(source: string): Root {
  if (source === cachedSource && cachedTree) return cachedTree;
  const tree = parser.runSync(parser.parse(source));
  cachedSource = source;
  cachedTree = tree;
  return tree;
}

export function extractOutline(markdown: string): OutlineItem[] {
  const items: OutlineItem[] = [];
  visit(markdownTree(markdown), 'element', (node) => {
    const level = headingLevel(node);
    const text = node.data?.outlineText;
    if (level && typeof text === 'string' && text && typeof node.properties.id === 'string') {
      items.push({ id: node.properties.id, text, level });
    }
  });
  return items;
}

export type DocumentStats = {
  words: number;
  characters: number;
  readingMinutes: number;
};

export function documentStats(markdown: string): DocumentStats {
  const characters = markdown.length;
  const words = markdown.trim() ? markdown.trim().split(/\s+/).length : 0;
  return { words, characters, readingMinutes: Math.max(1, Math.ceil(words / 220)) };
}
