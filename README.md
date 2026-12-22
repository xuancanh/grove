# Grove — Read as Thinking

The **Grove** reading app: a personal library of public-domain classics
(plus your own uploads), a distraction-free reader with sentence-anchored
highlights and margin notes, spaced-repetition recall cards, reading-rhythm
tracking, and an AI companion grounded in the book you are reading and the
passages you have marked.

Grove is a companion app to [Knowledge Loom](https://github.com/xuancanh/knowledgeloom)
— one account, one subscription, one backend.

Grove is **offline-first for reading**: with no login and no server you
get the full reading experience — the bundled public-domain catalog, your
own text uploads, highlights & margin notes, collections, and reading
rhythm, all in IndexedDB on the device. **AI and the learning system
(recall cards, reviews) are account features**: their logic lives only in
the backend, and those surfaces appear only in server mode. The same
codebase ships as web/PWA and as native iOS/Android apps via
**Capacitor**.

## Modes

| Mode | How | Auth | Data |
|---|---|---|---|
| **Offline (default)** | `npm run dev` / the Capacitor app | none | reading + notes only — IndexedDB (Dexie), `src/lib/data/local.ts` |
| Server | build with `VITE_GROVE_SERVER=1` | Supabase (shared with Knowledge Loom) | everything, incl. AI + cards — hosted `/api/grove` |

Pages talk only to the `DataProvider` in `src/lib/data/` — the local and
remote implementations mirror each other (see
`docs/OFFLINE_ARCHITECTURE.md`).

## Cards & learning

Recall cards use **FSRS-4.5** — the same scheduler, data model, and review
UX as Knowledge Loom's flashcards (grade Forgot / Tricky / Easy, flip-card
session with keyboard + swipe, session summary). The scheduler exists
exactly once, exported by `@knowledge-loom/server` and imported by
grove-server; it never ships to the client. Cards & review are
server-mode features.

## Knowledge Loom bridge

Grove is Loom-aware. In server mode you're connected by definition (one
account, one backend); the offline app can connect a Loom account from
**Settings → Knowledge Loom** (build with `VITE_LOOM_API` + the shared
Supabase vars). Once connected:

- **Send notes to Loom** (book page) — writes a per-book reading digest
  (highlights + margin notes, grouped by chapter) into your Loom vault.
- **Sync recall cards to Loom** (Study → Cards, or Settings) — copies cards
  into Loom's flashcards, anchored to a per-book "Grove cards" note.

Grove data never leaves the device except for what you explicitly push.

## Papers

One library of about 700 computer science papers, sorted into 14 subjects
(AI and machine learning, databases, distributed systems and so on) and the
topics inside them. It combines the papers critiqued in the interview library,
Facundo Olano's "papers every developer should read" list, and the ones Grove
adds for subjects those two leave thin.

- **Library** (`/c/papers`, `?subject=databases`): search by title, author, venue or year; filter
  by topic and by your own shelves (reading list, reading, read,
  annotated); continue-reading cards; abstracts and links to each paper's
  critique in the library (login there) and to the original.
- **Read** (`/paper/:id`): the PDF itself (pdf.js canvas and text layer,
  pages rendered only near the viewport), zoom, page jump, dark pages.
- **Annotate**: select text and tag it Key point, Question, Idea or Doubt;
  add a note, which shows as a margin marker. Highlights are stored as page
  fractions, so they stay put at any zoom. A side panel lists every
  highlight (filter by tag, click to jump), holds your notes on the paper,
  and exports both as Markdown.
- **No open copy?** About 2% of papers have no open PDF. Open your own copy
  from the device; it stays in IndexedDB beside the notes.

Everything personal (status, highlights, notes, your PDFs) is on the
device in its own IndexedDB database (`grove-papers`,
`src/lib/papers/store.ts`), in both offline and server builds.

The catalog (`src/assets/papers.json`) is generated from the library's
critique pages plus a checked list of open PDF links:

```bash
npm run papers:catalog
```

`papers-sources/` keeps the inputs: the PDF links found per paper (each
checked to serve `%PDF-`), extra copies for hosts that refuse Cloudflare,
arXiv abstracts, and Semantic Scholar matches. `corrections.json` fixes entries the
library rows describe wrongly (title, authors, venue, year), raises `pdfRev` when a
PDF is replaced by a different document (the app then asks for `?v=<rev>`, so
copies cached on devices are not reused), and lists `aliases` for merged entries:
an old id keeps working in links, the worker and on-device highlights, notes and
collections, which move to the new id at start-up.

`topics.json` holds the subjects and their topics, and says which topic each source's own
groups and single papers go to. `more-papers.json` holds the papers Grove adds: to add one, open
its PDF, check the title, and give it a topic and a one-sentence note.

It holds public facts only (titles, authors, venues, years, abstracts,
links). PDFs are served same-origin by `GET /api/papers/:id/pdf`
(`worker/index.ts`, Vite middleware in dev), which fetches only the
catalog's source for that id and caches it at the edge.

### Reading guides, AI and the graph

- **Reading guides** (`public/guides/<id>.json`): a view of their own beside Text and Page (`GuideView.tsx`, key G). In
  order (`guideParts` in `src/lib/papers/guide.ts`): in short, context, why it matters, contributions, key terms, chapter
  by chapter, evaluation, strengths, weaknesses, hindsight, a design for today, questions and what to read next. The
  guide and the paper each keep their place. Each note names its page and a short quote; the reader finds the quote in the page's text layer and
  highlights it, so no geometry is stored. Readers can keep any guide note as their own highlight.
- **Ask AI**: questions about the open paper, sent from the browser straight to Anthropic with the reader's own API
  key (kept in localStorage, never sent to Grove). The paper's text is a cached system block; scanned PDFs are sent
  as a document instead.
- **Graph** (`/papers/graph`): papers as nodes, edges from citations found in the PDFs
  (`scripts/build-paper-citations.mjs` → `papers-sources/citations.json`) and from the guides' related papers.
- **Sources**: the interview library's systems papers, `more-papers.json`, and Facundo Olano's
  [software-papers](https://github.com/facundoolano/software-papers) list (MIT licence), in
  `papers-sources/software-papers.json`.

Rebuild everything with `npm run papers:catalog` (needs the interview library checked out next to Grove).

### Your reading and Discover

**Your reading** (`/library`) is the home page: what to resume, the week's reading time, collections, and every book and
paper on the shelves. `?c=<id>` opens one collection of books. `/` goes there, except on a first visit to the papers
build, which opens on Discover because nothing has been saved yet. Collections and copies of reading lists stay on this
device in IndexedDB. Old `/collections`, `/browse` and `/papers` links still land in the right place.

**Libraries** (`/libraries`) lists the catalogs Grove can search: papers by subject, open books, open textbooks, Standard
Ebooks, Project Gutenberg, Faded Page and Project Gutenberg Australia. It is in the sidebar on desktop and opens from
the top of Discover on phones.

**Discover** (`/discover`) holds the curated reading lists, by topic. Paper lists have their own section, which
readers can hide (remembered on the device). See the [source index](docs/reading-lists.md) for
their coverage and for who chose each one: a list either follows something its source published, or is credited to
Grove. Readers can search by title, author or source, filter by topic and availability, and open a public list at
`/c/:id`. Sharing copies a link to the full public list. Grove’s own shelves are in
`src/lib/curated/shelves.ts`. They mix free editions with books to buy, whose store links are in `ebooks.ts`. Check a new
Gutenberg number against its catalogue title: a wrong one opens a different book.

### Reading

Books, papers read as text and library articles share one set of reading choices (`src/lib/reading-prefs.ts`), under
**Aa** in every reader and in Settings: seven fonts, eight page themes, size, spacing, margins and layout. Every theme
keeps text at 7:1 contrast or more, checked in `tests/reading-prefs.test.ts`.

The layout is scrolling or page by page. Pages turn by swipe, by tapping the sides, or with the arrow keys; the middle
of the page shows the menu, and a long press selects words. Books are laid out in CSS columns (`src/pages/Reader.tsx`);
papers and articles stay one long scroll that moves a screenful of whole lines at a time (`src/hooks/usePagedScroll.tsx`),
below 1100px only. A paper's printed pages always scroll. A book's place is saved as a sentence, so it survives a change
of font, size or layout.

### Adding a file or a link

**File or link** takes a PDF, EPUB, MOBI, AZW, AZW3, PRC, HTML, text or Markdown file, or the address of one. Pages from
arXiv, GitHub, Dropbox and Project Gutenberg are turned into the file's own address, and a page that names its PDF is
followed once. `POST /api/import` (`worker/import.ts`, Vite middleware in dev) fetches the file because most sites do
not allow a browser to. It accepts same-origin requests only, refuses private hosts at every redirect, stops at 80 MB,
allows 20 requests a minute for each reader, and stores nothing. MOBI and AZW files are converted in the browser with
foliate-js (`src/lib/books/mobi.ts`). DRM-protected files are refused.

### Faded Page and Project Gutenberg Australia

Open `/c/faded-page` or `/c/gutenberg-australia` to search by title, author or archive ID. The Canadian
catalog includes [Faded Page’s pen names](https://www.fadedpage.com/author-map.php). The Australian catalog
groups available formats by edition. The two searchable indexes ship separately and work offline after the
web app installs. New downloads require a connection to the source.

Faded Page offers a choice of files on each book page. Project Gutenberg Australia links directly to its
files. Use **Import** on a book, or **More actions** on a phone, to open a downloaded EPUB, PDF, HTML or
text file in Grove. PDFs open in the document reader. Other files become books on the device. Check the
[Canadian archive’s notice](https://www.fadedpage.com/) and [Australian licence](https://gutenberg.net.au/licence.html)
and the rules in your country before downloading.

Run `node scripts/build-archive-catalogs.mjs` to refresh `src/assets/archives` from the [Canadian book
catalog](https://www.fadedpage.com/allbooks.php), the [Australian posting log](https://gutenberg.net.au/gutindex_aus.txt)
and the [Australian author index](https://gutenberg.net.au/plusfifty.html). The generator fetches metadata only.
Pass `--cache DIR` to save and reuse source pages. Use a fresh directory for an updated snapshot. Review the
edition corrections and retired files in the generator, then run `npm test` to check counts and reading links.

### Books: the Project Gutenberg index

The worker answers `/api/books/search` from a D1 database (`grove-catalog`) holding Gutenberg's catalogue with a
full-text index, and serves each book's text and EPUB from R2 (`grove-files`), fetching from Gutenberg only the
first time. Rebuild the index from Gutenberg's published catalogue feed:

```bash
curl -sSLO https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz && gunzip pg_catalog.csv.gz
curl -sSL -o top.html https://www.gutenberg.org/browse/scores/top
node scripts/build-gutenberg-index.mjs --csv pg_catalog.csv --top top.html --out gutenberg.sql
npx wrangler d1 execute grove-catalog --remote --file gutenberg.sql
```

### More open books: Standard Ebooks, open textbooks, DOAB

`scripts/build-open-index.mjs` adds two more tables to the same D1 database: Standard Ebooks (built from their public
listing pages; books are read from each title's CC0 source repository on GitHub, because their robots.txt asks AI
agents not to fetch /text and /downloads, and downloads go to standardebooks.org) and open textbooks plus open-access
academic books (Open Textbook Library catalogue and the DOAB export). Many publishers (OAPEN, MDPI, JSTOR, MUSE)
refuse scripted requests, so a probe run decides which books Grove's server may fetch (`in_app`); the others open on
the publisher's site.

### Text view

`src/lib/papers/reflow.ts` reflows a PDF page into headings, paragraphs and captions (two-column aware, running
headers dropped, hyphenation undone). The reader's Text view (default on phones) shows it at any width; guide notes and
highlights are matched by quote, so a highlight made in either view shows in both.

### Look up and glossary

Select a word or short phrase in any reader and choose **Look up**: the reading guide's own definition for this paper,
how other papers' guides define it (`public/glossary.json`, built from every guide's key terms by
`npm run papers:catalog`), then the dictionaries the reader has turned on, in their order (Settings > Reading >
Dictionaries, or **Sources** in the card; kept in this browser). The choices: Open English WordNet (CC BY 4.0, served
from D1 by `/api/define`; rebuild with `scripts/build-dictionary.mjs`), Wiktionary in 21 editions and Wikipedia in the
same languages (both fetched from the browser through the MediaWiki APIs, CC BY-SA, linked back). English Wiktionary
explains words from any language in English; the other editions explain words in their own language. Defaults:
WordNet, English Wiktionary, English Wikipedia. When a book's language is known (EPUB `dc:language`, Gutenberg's
catalogue, or a guess from the text) its entries come first. `src/lib/wiktionary.ts` reads the entries as text.
`/glossary` starts empty and follows the reader: it lists the terms of papers on their reading list or in their
collections, and of guides written for their own uploads (`src/lib/my-glossary.ts`). In the text view, figures and
tables are cut from the page and shown with their captions.

### Deploy (Cloudflare Workers)

```bash
VITE_GROVE_HOME=papers npm run build   # first visits open on /discover
npx wrangler deploy                    # wrangler.jsonc: static assets + the PDF route
```

It serves at https://papers.xuancanh.dev (a Worker custom domain in `wrangler.jsonc`) and on workers.dev. The
edge cache for PDFs only works on the custom domain; workers.dev relies on the browser cache.

## Develop

```bash
npm install
npm run dev            # offline mode on :5175 — no backend needed
npm test               # LocalProvider end-to-end under fake-indexeddb

# Native shells (Capacitor)
npm run ios            # build web → cap sync → open Xcode
npm run android        # build web → cap sync → open Android Studio

# Server mode (hosted backend)
VITE_GROVE_SERVER=1 GROVE_API=http://localhost:8787 npm run dev
```

## What's inside

- **Your reading** — continue reading, weekly rhythm with a daily goal, collections,
  and books and papers on one shelf.
- **Libraries** — papers, open books and the free book archives to search.
- **Discover** — curated reading lists in 19 topics.
- **Add a file or link** — PDF, EPUB, MOBI/AZW, HTML, plain text and Markdown.
- **Reader** — tap a sentence to highlight (4 semantic tags), margin notes,
  recall-card creation, dictionary lookup, AI "ask about this passage",
  chapter map, five reading modes, typography controls, AI thread digest of
  the chapter, automatic progress + reading-time tracking.
- **Study** — Notes (the thought layer across all books), Cards, and a Review
  session driven by the SM-2 spaced-repetition algorithm.
- **Search** — ask a question of your own highlights; the AI synthesizes an
  answer with cited sources.
- **Settings** — five themes, accents, reading faces, density, AI surface,
  daily goal, per-user AI provider config, account management.

## API

All calls go to `/api/grove/*` on the shared backend (see
`src/lib/api.ts`): `catalog`, `books`, `library`, `collections`,
`highlights`, `cards` (+SM-2 `review`), `sessions` (+`rhythm`), `settings`,
`ai/{status,chat,thread,cards,search}` (chat streams SSE), `status`.
AI calls count against the Knowledge Loom plan quota (`ai.grove.*`).

Built from the design in [`./design`](./design) (Grove design system,
formerly "Lume").
