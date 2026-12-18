// Device document links use IDs; titles and folder names can change safely.
export function documentLinkIds(markdown: string): string[] {
  const withoutCode = markdown.replace(/^\s*([\x60]{3,}|~{3,})[^\n]*\n[\s\S]*?^\s*\1\s*$/gm, '').replace(/[\x60][^\x60\n]+[\x60]/g, '');
  return [...new Set([...withoutCode.matchAll(/\]\(\/?\?doc=([a-zA-Z0-9-]+)\)/g)].map(match => match[1]))];
}

export function internalDocumentLink(id: string, title: string): string {
  return '[' + title.replace(/[\\[\]]/g, '\\$&') + '](/?doc=' + encodeURIComponent(id) + ')';
}
