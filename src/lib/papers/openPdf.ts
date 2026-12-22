/** Opening a paper's PDF with pdf.js: the reader's own copy when there is one, else the catalogue's. */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import jbig2Wasm from 'pdfjs-dist/wasm/jbig2.wasm?url';
import openjpegWasm from 'pdfjs-dist/wasm/openjpeg.wasm?url';
import { pdfAddress, type Paper } from './catalog';
import { fileBytes, getFile } from './store';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Scanned papers keep their page images as CCITT fax, JBIG2 or JPEG 2000, which pdf.js decodes with WebAssembly it
 * asks for by file name. Without them those pages (and their figures in the text view) come out blank. The files are
 * bundled with hashed names, so they are handed over by name here rather than from a folder.
 */
const WASM: Record<string, string> = { 'jbig2.wasm': jbig2Wasm, 'openjpeg.wasm': openjpegWasm };
class BinaryData {
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = kind === 'wasmUrl' ? WASM[filename] : undefined;
    if (!url) throw new Error(`No ${kind} data for ${filename}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Unable to load ${url}`);
    return new Uint8Array(await res.arrayBuffer());
  }
}

/** The loading document and the name of the reader's own copy, or null when there is no PDF to open. */
export async function openPdf(paper: Paper) {
  const own = await getFile(paper.id);
  if (!own && !paper.pdfSource) return null;
  // fontExtraProperties keeps real font names (bold, italic) for the text view's reflow.
  const task = own
    ? pdfjs.getDocument({ data: await fileBytes(own), fontExtraProperties: true, BinaryDataFactory: BinaryData })
    : pdfjs.getDocument({ url: pdfAddress(paper), disableRange: true, disableStream: true, fontExtraProperties: true, BinaryDataFactory: BinaryData });
  return { task, own: own?.name ?? null };
}
