/** Downloading a file from a link the reader pasted, through Grove's server (worker/import.ts). */

/** The first link in what was pasted, with https:// added when it was left out. */
export function linkFrom(text: string): string | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return /https?:\/\/\S+/i.exec(t)?.[0] ?? null;
  const url = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : null;
  } catch { return null; }
}

/** `onProgress` gets the bytes so far and the total, when the host says what it is. */
export async function downloadLink(url: string, onProgress: (loaded: number, total: number | null) => void, signal: AbortSignal): Promise<File> {
  let res: Response;
  try {
    res = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }), signal });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new Error('Grove could not be reached. Check your connection and try again.', { cause: err });
  }
  const name = res.headers.get('x-grove-file');
  if (!res.ok || !name || !res.body) {
    const message = (res.headers.get('content-type') ?? '').startsWith('text/plain') ? await res.text() : '';
    throw new Error(message || 'Downloading from a link is not available here. Download the file, then choose it below.');
  }
  const total = Number(res.headers.get('x-grove-size')) || null;
  const chunks: BlobPart[] = [];
  let loaded = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.length;
      onProgress(loaded, total);
    }
  } catch (err) {
    if (signal.aborted) throw err;
    throw new Error('The download stopped before it finished. The file may be too large (80 MB at most).', { cause: err });
  }
  if (total && loaded < total) throw new Error('The download stopped before it finished. Try again.');
  return new File(chunks, decodeURIComponent(name));
}
