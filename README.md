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

A second shelf for **systems papers**: the 392 papers critiqued in the
interview library's papers section (GFS and Dynamo to vLLM and Mooncake),
grouped by its 30 topics.

- **Discover** (`/papers`): search by title, author, venue or year; filter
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
node scripts/build-papers-catalog.mjs --library <interview_prep_react>/private/domain/papers \
  --links papers-sources/links.json --alternates papers-sources/alternates.json \
  --abstracts papers-sources/abstracts.json --meta papers-sources/semantic-scholar.json
```

`papers-sources/` keeps the inputs: the PDF links found per paper (each
checked to serve `%PDF-`), extra copies for hosts that refuse Cloudflare,
arXiv abstracts, and Semantic Scholar matches.

It holds public facts only (titles, authors, venues, years, abstracts,
links). PDFs are served same-origin by `GET /api/papers/:id/pdf`
(`worker/index.ts`, Vite middleware in dev), which fetches only the
catalog's source for that id and caches it at the edge.

### Deploy (Cloudflare Workers)

```bash
VITE_GROVE_HOME=papers npm run build   # opens on /papers; books stay in the nav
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

- **Library** — continue-reading hero, weekly rhythm chart with daily goal
  ring, resurfaced highlights, shelf grid.
- **Browse** — organizer with status / collection / topic filters and
  user-defined collections.
- **Discover** — shared public-domain catalog anyone can add from, plus
  plain-text/markdown upload with automatic chapter, paragraph, and sentence
  splitting (uploads are private to the uploader).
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
