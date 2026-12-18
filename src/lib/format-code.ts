export function formatterParser(filename: string): string | null {
  const extension = filename.split('.').pop()?.toLowerCase();
  const parsers: Record<string, string> = { js: 'babel', jsx: 'babel', mjs: 'babel', cjs: 'babel', ts: 'typescript', tsx: 'typescript',
    json: 'json', jsonc: 'json', css: 'css', scss: 'scss', less: 'less', html: 'html', htm: 'html', md: 'markdown', markdown: 'markdown', yaml: 'yaml', yml: 'yaml', graphql: 'graphql', gql: 'graphql' };
  return extension ? parsers[extension] || null : null;
}

export async function formatCode(source: string, filename: string): Promise<string> {
  const parser = formatterParser(filename);
  if (!parser) throw new Error('Formatting is not supported for this file type.');
  if (source.length > 1000000) throw new Error('Formatting is limited to 1 MB of text.');
  const prettier = await import('prettier/standalone');
  const plugins = await Promise.all([
    import('prettier/plugins/babel'), import('prettier/plugins/estree'), import('prettier/plugins/typescript'),
    import('prettier/plugins/html'), import('prettier/plugins/postcss'), import('prettier/plugins/markdown'),
    import('prettier/plugins/yaml'), import('prettier/plugins/graphql'),
  ]);
  return prettier.format(source, { parser, plugins, tabWidth: 2, printWidth: 100, htmlWhitespaceSensitivity: 'strict' });
}
