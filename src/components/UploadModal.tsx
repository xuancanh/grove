/**
 * Upload a book or a paper. A PDF is a paper: it stays on this device and opens in the paper reader (title, authors
 * and year are guessed from the file and can be edited). An EPUB, plain text or markdown is a book: title, author
 * and chapters come from the file and it joins the library.
 */
import { useState } from 'react';
import { api } from '../lib/data';
import type { EpubBook } from '../lib/books/epub';
import { addMine } from '../lib/papers/store';
import { langCode } from '../lib/dictionaries';
import type { PdfGuess } from '../lib/papers/mine';
import { I } from './icons';
import { Overlay, fieldStyle, primaryBtn, secondaryBtn } from './ui';

const isPdf = (f: File) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';

export function UploadModal({ onClose, onDone, onPaper, start = 'any', edition }: {
  onClose: () => void;
  /** A book was imported. */
  onDone: (bookId: string) => void | Promise<void>;
  /** A paper (PDF) was added. */
  onPaper: (paperId: string) => void;
  /** Opened from a papers list: the copy leads with papers. */
  start?: 'any' | 'paper';
  /** A file downloaded from a specific archive listing. */
  edition?: { title: string; author: string; year?: number };
}) {
  const [title, setTitle] = useState(edition?.title ?? '');
  const [author, setAuthor] = useState(edition?.author ?? '');
  const [genre, setGenre] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A parsed EPUB waiting for "Import": shown as a summary instead of a wall of text.
  const [epub, setEpub] = useState<(EpubBook & { file: string }) | null>(null);
  // A PDF waiting for "Add paper": the file and what was guessed about it.
  const [pdf, setPdf] = useState<{ file: File; guess: PdfGuess } | null>(null);
  const [year, setYear] = useState('');
  const [reading, setReading] = useState<'' | 'epub' | 'pdf' | 'text'>('');

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (edition) setText('');
    if (isPdf(file)) {
      setReading('pdf');
      setEpub(null);
      try {
        const { readPdfMeta } = await import('../lib/papers/mine');
        const guess = await readPdfMeta(file);
        setPdf({ file, guess });
        setTitle(edition?.title ?? guess.title);
        setAuthor(edition?.author ?? guess.authors);
        setYear(String(edition?.year ?? guess.year ?? ''));
      } catch (err) {
        setPdf(null);
        setError(/password/i.test((err as Error).message) ? 'This PDF is protected by a password, so Grove cannot open it.' : 'This file could not be read as a PDF.');
      } finally {
        setReading('');
      }
      return;
    }
    setPdf(null);
    if (/\.epub$/i.test(file.name) || file.type === 'application/epub+zip') {
      setReading('epub');
      try {
        // Loaded on demand: the parser is only needed when someone actually uploads an EPUB.
        const { epubToBook } = await import('../lib/books/epub');
        const book = await epubToBook(await file.arrayBuffer());
        setEpub({ ...book, file: file.name });
        setTitle(edition?.title ?? book.title);
        setAuthor(edition?.author ?? book.author);
        setText(book.text);
      } catch (err) {
        setEpub(null);
        setError((err as Error).message || 'This EPUB could not be read.');
      } finally {
        setReading('');
      }
      return;
    }
    setEpub(null);
    if (edition) {
      setReading('text');
      try {
        if (!/\.(txt|md|html?)$/i.test(file.name)) throw Error('Choose an EPUB, PDF, HTML or text file.');
        const { archiveText } = await import('../lib/books/epub');
        setText(archiveText(new Uint8Array(await file.arrayBuffer()), /\.html?$/i.test(file.name)));
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setReading('');
      }
      return;
    }
    setText(await file.text());
    if (!title) setTitle(file.name.replace(/\.(txt|md)$/i, ''));
  };

  const clearFile = () => { setEpub(null); setPdf(null); setText(''); setTitle(edition?.title ?? ''); setAuthor(edition?.author ?? ''); setYear(''); };

  const submit = async () => {
    if (pdf) {
      if (!title.trim()) { setError('A title is required.'); return; }
      setBusy(true);
      setError('');
      try {
        const y = /^\d{4}$/.test(year.trim()) ? +year.trim() : null;
        const id = await addMine({ title: title.trim(), authors: author.trim(), year: y, venue: '', abstract: pdf.guess.abstract, pages: pdf.guess.pages }, pdf.file);
        onPaper(id);
      } catch (err) {
        setError(/quota/i.test((err as Error).message) ? 'There is no room left on this device for the PDF.' : (err as Error).message);
        setBusy(false);
      }
      return;
    }
    if (!title.trim() || !text.trim()) {
      setError('A title and some text are required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const book = await api.importBook({
        title: title.trim(), author: author.trim(), genre: genre.trim() || 'Uploaded', text,
        year: epub?.year ?? edition?.year ?? null,
        ...(epub ? { summary: epub.summary ?? `Imported from ${epub.file}.`, language: langCode(epub.language) } : {}),
      });
      await onDone(book.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const totalWords = epub ? epub.chapters.reduce((n, c) => n + c.words, 0) : 0;
  const hours = totalWords / 230 / 60;
  const mb = pdf ? pdf.file.size / 1024 / 1024 : 0;
  const accept = start === 'paper' ? '.pdf,application/pdf'
    : '.pdf,.epub,.txt,.md,application/pdf,application/epub+zip,text/plain,text/markdown' + (edition ? ',.html,.htm,text/html' : '');
  const submitLabel = pdf ? (edition ? 'Import PDF' : 'Add paper')
    : epub ? `Import ${epub.chapters.length} ${epub.chapters.length === 1 ? 'chapter' : 'chapters'}` : 'Import book';

  return (
    <Overlay onClose={onClose} width={620} label={edition ? 'Import your copy' : start === 'paper' ? 'Upload a paper' : 'Upload a book or paper'}>
      <div style={{ padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 18 }}>
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Upload</div>
            <div style={{ fontFamily: 'var(--read)', fontSize: 24 }}>{edition ? 'Import your copy' : pdf ? 'Add your paper' : start === 'paper' ? 'Upload a paper' : 'Upload a paper or book'}</div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ marginLeft: 'auto', width: 34, height: 34, borderRadius: 9, border: 'none', background: 'var(--surface-2)', color: 'var(--ink-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <I.close size={19} />
          </button>
        </div>
        <div style={{ display: 'grid', gap: 12 }}>
          {pdf ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
              <input style={fieldStyle} aria-label="Title" placeholder="Title *" value={title} onChange={(e) => setTitle(e.target.value)} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 10 }}>
                <input style={fieldStyle} aria-label="Authors" placeholder="Authors" value={author} onChange={(e) => setAuthor(e.target.value)} />
                <input style={fieldStyle} aria-label="Year" placeholder="Year" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))} />
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }} className="grove-cols">
              <input style={fieldStyle} aria-label="Title" placeholder="Title *" value={title} onChange={(e) => setTitle(e.target.value)} />
              <input style={fieldStyle} aria-label="Author" placeholder="Author" value={author} onChange={(e) => setAuthor(e.target.value)} />
              <input style={fieldStyle} aria-label="Genre" placeholder="Genre" value={genre} onChange={(e) => setGenre(e.target.value)} />
            </div>
          )}
          <label
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 14, borderRadius: 12, border: '1px dashed var(--line-2)', color: 'var(--ink-2)', fontSize: 13.5, cursor: 'pointer', textAlign: 'center' }}
          >
            <I.upload size={16} style={{ flex: 'none' }} />
            {reading === 'epub' ? 'Reading the EPUB…' : reading === 'pdf' ? 'Reading the PDF…' : reading ? 'Reading the file…' : epub || pdf ? 'Choose a different file'
              : edition ? 'Choose a downloaded EPUB, PDF, HTML or text file' : start === 'paper' ? 'Choose a paper (PDF)' : 'Choose a paper (PDF), an EPUB, .txt or .md file, or paste below'}
            <input type="file" aria-label="Choose a file" disabled={busy || !!reading} accept={accept} style={{ display: 'none' }}
              onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {pdf ? (
            <div data-testid="pdf-summary" style={{ border: '1px solid var(--line)', borderRadius: 12, background: 'var(--surface-2)', padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}><I.doc size={15} />{pdf.file.name}</span>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{pdf.guess.pages} {pdf.guess.pages === 1 ? 'page' : 'pages'} · {mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(mb * 1024))} KB`}</span>
                <button onClick={clearFile} style={{ marginLeft: 'auto', border: 'none', background: 'none', color: 'var(--accent)', fontSize: 12.5, fontWeight: 600, padding: 0 }}>Remove</button>
              </div>
              <p style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5, margin: '8px 0 0' }}>
                Check the title, authors and year. The PDF is saved on this device only.
              </p>
            </div>
          ) : epub ? (
            <div data-testid="epub-summary" style={{ border: '1px solid var(--line)', borderRadius: 12, background: 'var(--surface-2)', padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--read)', fontSize: 17 }}>{epub.title}</span>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{[epub.author, epub.language, epub.year].filter(Boolean).join(' · ')}</span>
                <button onClick={clearFile} style={{ marginLeft: 'auto', border: 'none', background: 'none', color: 'var(--accent)', fontSize: 12.5, fontWeight: 600, padding: 0 }}>Remove</button>
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-2)', margin: '6px 0 10px' }}>
                {epub.chapters.length} {epub.chapters.length === 1 ? 'chapter' : 'chapters'} found · {totalWords.toLocaleString('en-GB')} words · about {hours >= 1 ? `${Math.round(hours)}\u00a0h` : `${Math.max(1, Math.round(hours * 60))}\u00a0min`} of reading
              </div>
              <ol className="grove-scroll" style={{ margin: 0, padding: '0 0 0 2px', listStyle: 'none', maxHeight: 168, overflowY: 'auto', display: 'grid', gap: 2 }}>
                {epub.chapters.map((c, i) => (
                  <li key={i} style={{ display: 'flex', gap: 10, fontSize: 12.5, lineHeight: 1.5 }}>
                    <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-3)', width: 24, flex: 'none' }}>{String(i + 1).padStart(2, '0')}</span>
                    <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.title}</span>
                    <span style={{ color: 'var(--ink-3)', flex: 'none' }}>{c.words.toLocaleString('en-GB')} w</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : start === 'paper' ? null : (
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'Paste the text. Start each chapter with a line such as "Chapter 1".'}
              style={{ ...fieldStyle, minHeight: 180, resize: 'vertical', fontFamily: 'var(--read)', lineHeight: 1.5 }}
            />
          )}
          {error && <div role="alert" style={{ fontSize: 13, color: 'var(--tag-beautiful)' }}>{error}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button onClick={onClose} style={secondaryBtn}>Cancel</button>
            {(pdf || start !== 'paper') && (
              <button onClick={submit} disabled={busy || !!reading} style={{ ...primaryBtn, opacity: busy || reading ? 0.6 : 1 }}>
                {busy ? (pdf ? 'Adding…' : 'Importing…') : submitLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  );
}
