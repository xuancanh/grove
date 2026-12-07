/**
 * /c/interview: the interview library as a Grove collection. Shelves (chips), then groups, then articles, with
 * search over titles and summaries. Free articles open in Grove for everyone; the rest need a connected interview
 * account whose plan includes them (the reader page explains which). A card at the top connects or disconnects.
 *
 * The address keeps the view: ?shelf=, ?group=, ?q=, ?free=1. After connecting, the Worker sends the reader back
 * with ?connected=1 or ?connect_error=<why>.
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { I } from '../components/icons';
import { Toast, card, primaryBtn, secondaryBtn } from '../components/ui';
import {
  Badge, Chip, ChipRail, ErrorMessage, GroupHeader, ListCount, ListHeader, ListMessage, ListPage, LoadMore, ResultList, Row,
  SearchBar, Sheet, SheetActions, SkeletonRows, Toolbar, detailLink, rowPrimary, useSearchParam, type SheetGroup,
} from '../components/CollectionKit';
import { AddToList } from '../components/AddToList';
import { INTERVIEW_LIBRARY } from '../lib/collections';
import type { CatalogArticle, CatalogGroup, LibraryCatalog, LibraryStatus } from '../lib/library/contract';
import { DISCONNECT_HREF, LibraryError, articleUrl, connectHref, lectureUrl, lessonUrl, loadCatalog, loadStatus, planLabel, searchCatalog } from '../lib/library/client';
import { libRoute } from '../lib/library/routes';

const STEP = 60;
const HOME = '/c/interview';

type Load<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'error'; error: LibraryError };
type Status = LibraryStatus | 'loading' | 'unavailable' | 'error';

export function useLibraryStatus(): [Status, () => void] {
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadStatus()
      .then((s) => { if (live) setStatus(s); })
      .catch((e: LibraryError) => { if (live) setStatus(e.status === 503 ? 'unavailable' : 'error'); });
    return () => { live = false; };
  }, [attempt]);
  return [status, () => { setStatus('loading'); setAttempt((a) => a + 1); }];
}

const CONNECT_ERRORS: Record<string, string> = {
  denied: 'You cancelled on the interview site, so nothing was shared.',
  state: 'That connection was started in another tab or window. Start again from here.',
  expired: 'The connection took longer than ten minutes. Start again.',
  failed: 'The interview site could not connect your account. Try again in a moment.',
};

export default function LibraryCollection() {
  const [params, setParams] = useSearchParams();
  const [catalog, setCatalog] = useState<Load<LibraryCatalog>>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [status, recheck] = useLibraryStatus();
  const [limit, setLimit] = useState(STEP);
  const [toast, setToast] = useState('');
  const shelf = params.get('shelf') ?? '';
  const groupId = params.get('group') ?? '';
  const freeOnly = params.get('free') === '1';
  const connectError = params.get('connect_error');
  const justConnected = params.get('connected') === '1';

  const set = (changes: Record<string, string>, push = false) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    setParams(next, { replace: !push });
  };
  const search = useSearchParam(params.get('q') ?? '', (v) => set({ q: v }));
  const q = params.get('q') ?? '';

  useEffect(() => {
    let live = true;
    loadCatalog(attempt > 0)
      .then((data) => { if (live) setCatalog({ state: 'ready', data }); })
      .catch((error: LibraryError) => { if (live) setCatalog({ state: 'error', error }); });
    return () => { live = false; };
  }, [attempt]);

  // Back from the consent page: say so once, and take the flag out of the address.
  useEffect(() => {
    if (!justConnected || typeof status !== 'object') return;
    // Taking the flag out re-runs this effect, so the toast's timers are not tied to its clean-up.
    if (status.connected) window.setTimeout(() => setToast(`Connected as ${status.name ?? 'your account'}`), 0);
    window.setTimeout(() => setToast(''), 2600);
    const next = new URLSearchParams(params);
    next.delete('connected');
    setParams(next, { replace: true });
  }, [justConnected, status, params, setParams]);

  const viewKey = `${q}|${shelf}|${groupId}|${freeOnly}`;
  const [lastView, setLastView] = useState(viewKey);
  if (viewKey !== lastView) { setLastView(viewKey); setLimit(STEP); }

  const data = catalog.state === 'ready' ? catalog.data : null;
  const group = data && groupId ? data.groups.find((g) => g.id === groupId) : undefined;
  const total = useMemo(() => (data ? new Set(data.groups.flatMap((g) => g.articles.map((a) => a.path))).size : 0), [data]);
  const results = useMemo(() => {
    if (!data || !q) return [];
    const hits = searchCatalog(data, q, shelf || undefined);
    return freeOnly ? hits.filter((h) => h.article.access === 'free') : hits;
  }, [data, q, shelf, freeOnly]);
  const shelfTitle = data?.shelves.find((s) => s.id === shelf)?.title;

  const connectCard = (
    <ConnectCard status={status} onRetry={recheck} error={connectError ? CONNECT_ERRORS[connectError] ?? CONNECT_ERRORS.failed : ''}
      onDismissError={() => set({ connect_error: '' })} />
  );

  // ── one group: its articles, deep dives under their walkthrough ──
  if (group) {
    const shown = freeOnly ? group.articles.filter((a) => a.access === 'free') : group.articles;
    return (
      <ListPage>
        <ListHeader back={{ label: data?.shelves.find((s) => s.id === group.shelf)?.title ?? 'Interview library', to: `${HOME}?shelf=${encodeURIComponent(group.shelf)}` }}
          eyebrow={`Interview library · ${group.articles.length} ${group.articles.length === 1 ? 'article' : 'articles'}`}
          title={group.title} sub={group.blurb} source={INTERVIEW_LIBRARY.source} />
        {connectCard}
        <ChipRail label="Show">
          <Chip on={!freeOnly} onClick={() => set({ free: '' })} count={group.articles.length}>All</Chip>
          <Chip on={freeOnly} onClick={() => set({ free: '1' })} count={group.articles.filter((a) => a.access === 'free').length}>Free to read</Chip>
        </ChipRail>
        <ResultList label={group.title}>
          {shown.length === 0
            ? <ListMessage title="No free articles in this group" sub="Connect your interview account to read the others here." action={<button type="button" className="press" style={{ ...rowPrimary, height: 40, padding: '0 18px' }} onClick={() => set({ free: '' })}>Show all</button>} />
            : <GroupArticles group={group} articles={shown} />}
        </ResultList>
        {toast && <Toast message={toast} />}
      </ListPage>
    );
  }

  return (
    <ListPage>
      <ListHeader back={{ label: 'Discover', to: '/discover' }}
        eyebrow={`Collection · ${data ? `${total.toLocaleString('en-GB')} articles` : INTERVIEW_LIBRARY.count}`}
        title={INTERVIEW_LIBRARY.title} sub={INTERVIEW_LIBRARY.blurb} source={INTERVIEW_LIBRARY.source} />
      {connectCard}

      <Toolbar>
        <SearchBar label="Search the interview library" placeholder="Search titles and summaries…" value={search.text} onChange={search.onChange} onSubmit={search.onSubmit} />
      </Toolbar>
      {data && (
        <ChipRail label="Shelves">
          <Chip on={!shelf} onClick={() => set({ shelf: '' })}>All shelves</Chip>
          {data.shelves.map((s) => <Chip key={s.id} on={shelf === s.id} title={s.blurb} onClick={() => set({ shelf: s.id })}>{s.title}</Chip>)}
          <span aria-hidden style={{ width: 1, alignSelf: 'stretch', background: 'var(--line-2)', margin: '4px 2px' }} />
          <Chip on={freeOnly} onClick={() => set({ free: freeOnly ? '' : '1' })}>Free to read</Chip>
        </ChipRail>
      )}

      {catalog.state === 'loading' && (
        <>
          <ListCount>Loading the library…</ListCount>
          <ResultList label="Loading"><SkeletonRows count={7} thumb={false} /></ResultList>
        </>
      )}
      {catalog.state === 'error' && (
        <ResultList label="Interview library">
          {catalog.error.status === 503
            ? <ListMessage title="The interview library is not available right now" sub="Grove could not reach the interview library. Try again in a moment."
                action={<button type="button" className="press" style={{ ...rowPrimary, height: 40, padding: '0 18px' }} onClick={() => { setCatalog({ state: 'loading' }); setAttempt((a) => a + 1); }}><I.refresh size={15} /> Try again</button>} />
            : <ErrorMessage message={catalog.error.status === 0 ? 'Failed to fetch' : catalog.error.message} onRetry={() => { setCatalog({ state: 'loading' }); setAttempt((a) => a + 1); }} />}
        </ResultList>
      )}

      {data && q && (
        <>
          <ListCount>{results.length.toLocaleString('en-GB')} {results.length === 1 ? 'article' : 'articles'}{shelfTitle ? ` in ${shelfTitle}` : ''}</ListCount>
          <ResultList label="Search results">
            {results.length === 0
              ? <ListMessage title="Nothing matches" sub={shelf || freeOnly ? 'Try all shelves, or include articles for subscribers.' : 'Try fewer or different words.'}
                  action={shelf || freeOnly ? <button type="button" className="press" style={{ ...rowPrimary, height: 40, padding: '0 18px' }} onClick={() => set({ shelf: '', free: '' })}>Search everything</button> : undefined} />
              : results.slice(0, limit).map((h) => <ArticleRow key={h.article.path} article={h.article} group={h.group} showGroup />)}
          </ResultList>
          <LoadMore more={results.length > limit} loading={false} onMore={() => setLimit((l) => l + STEP)} label="Show more" />
        </>
      )}

      {data && !q && <ShelfGroups catalog={data} shelf={shelf} freeOnly={freeOnly} onOpen={(g) => set({ group: g.id }, true)} />}

      {toast && <Toast message={toast} />}
    </ListPage>
  );
}

/** Groups as rows, under a header per shelf when every shelf is shown. */
function ShelfGroups({ catalog, shelf, freeOnly, onOpen }: { catalog: LibraryCatalog; shelf: string; freeOnly: boolean; onOpen: (g: CatalogGroup) => void }) {
  const shelves = shelf ? catalog.shelves.filter((s) => s.id === shelf) : catalog.shelves;
  const sections = shelves.map((s) => ({ shelf: s, groups: catalog.groups.filter((g) => g.shelf === s.id && (!freeOnly || g.articles.some((a) => a.access === 'free'))) }))
    .filter((s) => s.groups.length);
  const count = sections.reduce((n, s) => n + s.groups.length, 0);
  if (!count) {
    return <ResultList label="Groups"><ListMessage title="Nothing here yet" sub="This shelf has no groups to show." /></ResultList>;
  }
  return (
    <>
      <ListCount>{count} {count === 1 ? 'group' : 'groups'}{shelf ? '' : ` on ${sections.length} shelves`}</ListCount>
      <ResultList label="Groups">
        {sections.map((sec, si) => (
          <div key={sec.shelf.id} role="presentation">
            {!shelf && <GroupHeader first={si === 0}>{sec.shelf.title}</GroupHeader>}
            {sec.groups.map((g, gi) => {
              const free = g.articles.filter((a) => a.access === 'free').length;
              return (
                <div key={g.id} role="listitem" className="gk-item" style={gi === 0 && !shelf && si > 0 ? { borderTop: 'none' } : undefined}>
                  <button type="button" className="gk-row-main" onClick={() => onOpen(g)} style={{ width: '100%', minHeight: 64, padding: '10px 14px 10px 16px' }}>
                    <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
                      <span className="gk-row-title">{g.title}</span>
                      <span className="gk-row-meta"><span className="gk-meta-text">
                        {g.articles.length} {g.articles.length === 1 ? 'article' : 'articles'}{free ? ` · ${free} free` : ''}{g.blurb ? ` · ${g.blurb}` : ''}
                      </span></span>
                    </span>
                    <I.chevron size={16} style={{ color: 'var(--ink-3)', flex: 'none' }} />
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </ResultList>
    </>
  );
}

/** A group's articles in order; each walkthrough's deep dives fold under it. */
function GroupArticles({ group, articles }: { group: CatalogGroup; articles: CatalogArticle[] }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const paths = new Set(articles.map((a) => a.path));
  const children = new Map<string, CatalogArticle[]>();
  for (const a of articles) if (a.parent && paths.has(a.parent)) children.set(a.parent, [...(children.get(a.parent) ?? []), a]);
  const top = articles.filter((a) => !a.parent || !paths.has(a.parent));
  return (
    <>
      <style>{'.lc-nested .gk-row-main { padding-left: 34px; } .lc-nested .gk-item { background: color-mix(in srgb, var(--surface-2) 30%, transparent); }'}</style>
      {top.map((a) => {
        const dives = children.get(a.path) ?? [];
        const shown = open.has(a.path);
        return (
          <div key={a.path} role="presentation">
            <ArticleRow article={a} group={group} />
            {dives.length > 0 && (
              <div className="gk-item" role="listitem">
                <button type="button" className="gk-row-main" aria-expanded={shown}
                  onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(a.path)) n.delete(a.path); else n.add(a.path); return n; })}
                  style={{ width: '100%', minHeight: 44, padding: '6px 16px 6px 34px', fontSize: 13, fontWeight: 600, color: 'var(--accent)' }}>
                  {shown ? <I.chevronDown size={13} style={{ flex: 'none' }} /> : <I.chevron size={13} style={{ flex: 'none' }} />}
                  {shown ? 'Hide' : 'Show'} {dives.length} {dives.length === 1 ? 'deep dive' : 'deep dives'}
                </button>
              </div>
            )}
            {shown && dives.map((d) => <div key={d.path} className="lc-nested" role="presentation"><ArticleRow article={d} group={group} nested /></div>)}
          </div>
        );
      })}
    </>
  );
}

const LockGlyph = () => (
  <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
    <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

export function AccessBadge({ access }: { access: 'free' | 'paid' }) {
  return access === 'free'
    ? <Badge tone="accent" title="Free: reads in Grove without an account">FREE</Badge>
    : <Badge title="For subscribers: connect an interview account whose plan includes it"><LockGlyph />Subscriber</Badge>;
}

function ArticleRow({ article: a, group, showGroup, nested }: { article: CatalogArticle; group: CatalogGroup; showGroup?: boolean; nested?: boolean }) {
  const navigate = useNavigate();
  const read = () => navigate(libRoute(a.path));
  const meta = [showGroup ? group.title : '', a.minutes ? `${a.minutes} min` : '', nested ? 'Deep dive' : '', a.summary ?? ''].filter(Boolean).join(' · ');
  const outside: SheetGroup = { actions: [
    { label: 'Open on the interview site', icon: <I.link size={18} />, href: articleUrl(a), external: true },
    ...(a.hasLecture ? [{ label: 'Lecture on the interview site', icon: <I.layers size={18} />, href: lectureUrl(a.path), external: true }] : []),
    ...(a.hasLesson ? [{ label: 'Lesson on the interview site', icon: <I.cards size={18} />, href: lessonUrl(a.path), external: true }] : []),
  ] };
  const item = { ref: `lib:${a.path}`, title: a.title, by: group.title };
  return (
    <Row
      title={a.title}
      badges={<AccessBadge access={a.access} />}
      meta={meta}
      onOpen={read}
      details={(a.summary || a.hasLecture || a.hasLesson) ? (
        <>
          {a.summary && <p style={{ margin: '0 0 8px' }}>{a.summary}</p>}
          <div style={{ display: 'flex', gap: '6px 16px', flexWrap: 'wrap', fontSize: 13 }}>
            <a href={articleUrl(a)} target="_blank" rel="noopener noreferrer" style={detailLink}>On the interview site ↗</a>
            {a.hasLecture && <a href={lectureUrl(a.path)} target="_blank" rel="noopener noreferrer" style={{ ...detailLink, color: 'var(--accent)' }}>Narrated lecture ↗</a>}
            {a.hasLesson && <a href={lessonUrl(a.path)} target="_blank" rel="noopener noreferrer" style={detailLink}>Interactive lesson ↗</a>}
          </div>
        </>
      ) : undefined}
      collect={item}
      sheet={[{ actions: [{ label: 'Read in Grove', icon: <I.book size={18} />, onSelect: read }] }, outside]}
      actions={<AddToList compact item={item} />}
      primary={<button type="button" onClick={read} className="press gk-keep gk-primary" style={rowPrimary}><I.book size={14} /> Read</button>}
    />
  );
}

/** Connect, connected, or not available here; plus the outcome of a connection that just failed. */
function ConnectCard({ status, error, onRetry, onDismissError }: { status: Status; error: string; onRetry: () => void; onDismissError: () => void }) {
  const [sheet, setSheet] = useState(false);
  const errorBox = error && (
    <div role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, lineHeight: 1.45, color: 'var(--ink)', padding: '10px 12px', borderRadius: 12, marginBottom: 10,
      background: 'color-mix(in srgb, var(--tag-beautiful) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--tag-beautiful) 40%, transparent)' }}>
      <span style={{ flex: 1 }}><b style={{ fontWeight: 600 }}>Not connected.</b> {error}</span>
      <button type="button" aria-label="Dismiss" className="press" onClick={onDismissError} style={{ border: 'none', background: 'none', color: 'var(--ink-2)', width: 32, height: 32, margin: '-6px -6px -6px 0', display: 'grid', placeItems: 'center', flex: 'none' }}><I.close size={15} /></button>
    </div>
  );
  let body: ReactNode;
  if (status === 'loading') {
    body = (
      <div aria-busy="true" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span className="grove-skel" style={{ width: 36, height: 36, borderRadius: 10, flex: 'none' }} />
        <span style={{ flex: 1, display: 'grid', gap: 7 }}><span className="grove-skel" style={{ height: 13, width: '40%' }} /><span className="grove-skel" style={{ height: 10, width: '65%' }} /></span>
      </div>
    );
  } else if (status === 'unavailable') {
    return error ? <>{errorBox}</> : null;
  } else if (status === 'error') {
    body = (
      <Line icon={<I.link size={18} />} title="Could not check your connection" sub="Free articles still open. Check your connection and try again."
        action={<button type="button" className="press" onClick={onRetry} style={smallSecondary}><I.refresh size={14} />Try again</button>} />
    );
  } else if (status.connected) {
    body = (
      <>
        <Line icon={<I.check size={18} />} tone="ok" title={`Connected as ${status.name ?? 'your account'}`}
          sub={planLabel(status.plan) ? `Articles your ${planLabel(status.plan)} includes open here. Read only.` : 'Library articles open here. Read only.'}
          action={<button type="button" className="press" onClick={() => setSheet(true)} style={smallSecondary}>Manage</button>} />
        <Sheet open={sheet} onClose={() => setSheet(false)} title="Interview account">
          <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.5, margin: '0 12px 12px' }}>
            Grove can read the library articles your interview plan includes, and nothing else: no records, billing or account details. Highlights and notes stay on this device.
          </p>
          <SheetActions onDone={() => setSheet(false)} groups={[{ actions: [
            { label: 'Manage on the interview site', icon: <I.settings size={18} />, href: 'https://interview.xuancanh.dev/settings', external: true },
            { label: 'Disconnect', icon: <I.logout size={18} />, tone: 'danger', href: DISCONNECT_HREF },
          ] }]} />
        </Sheet>
      </>
    );
  } else {
    body = (
      <Line icon={<I.link size={18} />} title="Connect your interview account"
        sub="Free articles open without it. Connect to read what your plan includes, here in Grove. Read only."
        action={<a href={connectHref(HOME)} className="press" style={{ ...primaryBtn, height: 38, padding: '0 16px', fontSize: 13.5, textDecoration: 'none' }}>Connect</a>} />
    );
  }
  return (
    <div className="grove-chrome" style={{ marginBottom: 14 }}>
      {errorBox}
      <div style={{ ...card, padding: '12px 14px' }}>{body}</div>
    </div>
  );
}

function Line({ icon, title, sub, action, tone }: { icon: ReactNode; title: string; sub: string; action: ReactNode; tone?: 'ok' }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <span aria-hidden style={{ width: 36, height: 36, borderRadius: 10, flex: 'none', display: 'grid', placeItems: 'center',
        background: `color-mix(in srgb, ${tone === 'ok' ? 'var(--tag-idea)' : 'var(--accent)'} 14%, transparent)`, color: tone === 'ok' ? 'var(--tag-idea)' : 'var(--accent)' }}>{icon}</span>
      <span style={{ flex: '1 1 220px', minWidth: 0 }}>
        <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 16.5, lineHeight: 1.3 }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, lineHeight: 1.45 }}>{sub}</span>
      </span>
      <span style={{ flex: 'none', marginLeft: 'auto' }}>{action}</span>
    </div>
  );
}

const smallSecondary: CSSProperties = { ...secondaryBtn, height: 38, padding: '0 14px', fontSize: 13.5 };
