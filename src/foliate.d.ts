/** The parts of foliate-js (MIT) Grove uses to read MOBI, AZW and AZW3 files. The package ships no types. */
declare module 'foliate-js/mobi.js' {
  interface TocItem { label?: string; href: string; subitems?: TocItem[] }
  interface MobiBook {
    parser: { parseFromString(text: string, type: string): Document };
    sections: { linear?: string; createDocument?: () => Promise<Document> }[];
    toc?: TocItem[];
    metadata: { title?: string; author?: string[]; language?: string | string[]; published?: string; description?: string };
    resolveHref(href: string): Promise<Target | undefined> | Target | undefined;
  }
  interface Target { index: number; anchor: (doc: Document) => Element | null }
  export class MOBI {
    constructor(options: { unzlib: (data: Uint8Array) => Uint8Array });
    open(file: Blob): Promise<MobiBook>;
  }
}
