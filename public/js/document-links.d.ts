interface DocumentSource {
  id: string | null;
  hashType: string | null;
  hashData: string | null;
  shared: boolean;
  reader: boolean;
}

interface LinkCompression {
  compressToEncodedURIComponent(input: string): string;
  decompressFromEncodedURIComponent(input: string): string | null;
}

declare const links: {
  MAX_CHARACTERS: number;
  titleFromMarkdown(markdown: string): string;
  getSource(href: string): DocumentSource;
  create(markdown: string, href: string, compression?: LinkCompression): string;
  decode(source: DocumentSource, compression?: LinkCompression): { title: string; markdown: string; html: string };
};

export = links;
