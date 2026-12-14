/** Public download pages work outside the app, including in shared lists and exports. */
export const sePage = (slug: string) => `https://standardebooks.org/ebooks/${slug}`;
export const gutenbergPage = (pg: number) => `https://www.gutenberg.org/ebooks/${pg}`;

export function freeBookPage(ref: string) {
  if (ref.startsWith('se:')) return sePage(ref.slice(3));
  if (/^pg:\d+$/.test(ref)) return gutenbergPage(Number(ref.slice(3)));
}
