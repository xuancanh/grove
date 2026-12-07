/** Study hub: Notes (thought layer), Cards (deck), Review (FSRS session — UX from Knowledge Loom). */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, serverMode } from '../lib/data';
import { loomConnected, syncCardsToLoom } from '../lib/loom';
import { useReviewSession } from '../hooks/useReviewSession';
import { ReviewSessionView } from '../components/review/ReviewSession';
import { ReviewDone } from '../components/review/ReviewDone';
import type { Card, Highlight } from '../lib/types';
import { CARD_STATUS, Glyph, I, TagDot, TAGS } from '../components/icons';
import { Empty, ScreenHead, SkeletonRows, Toast, card as cardStyle, chip, linkBtn, wrap } from '../components/ui';

const STUDY_TABS: [string, string, string][] = [
  ['notes', 'Notes', 'notes'],
  ['cards', 'Cards', 'cards'],
  ['review', 'Review', 'refresh'],
];

export default function Study() {
  const [tab, setTab] = useState('notes');
  // Cards & Review (the learning system) run on the backend: hosted app only.
  const tabs = serverMode ? STUDY_TABS : STUDY_TABS.filter(([k]) => k === 'notes');
  const head = tab === 'cards'
    ? { title: 'Recall cards', sub: 'Cards made from your highlights. Review them to keep what you read.' }
    : tab === 'review'
      ? { title: 'Review', sub: 'The cards that are due today, one at a time.' }
      : { title: 'Your highlights', sub: "Every passage you've marked, across all your books." };
  return (
    <div className="grove-enter grove-page" style={{ ...wrap, paddingBottom: 0 }}>
      <ScreenHead bar eyebrow="Study" title={head.title} sub={head.sub} />
      {tabs.length > 1 && (
        <div role="tablist" aria-label="Study" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 12, background: 'var(--surface-2)', border: '1px solid var(--line)', marginBottom: 22, maxWidth: 420 }}>
          {tabs.map(([k, l, ic]) => {
            const on = tab === k;
            return (
              <button
                key={k}
                role="tab"
                aria-selected={on}
                onClick={() => setTab(k)}
                style={{
                  flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 38, padding: '0 14px', borderRadius: 9, border: 'none',
                  fontSize: 14, fontWeight: on ? 600 : 500, background: on ? 'var(--surface)' : 'transparent',
                  color: on ? 'var(--ink)' : 'var(--ink-2)', boxShadow: on ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}
              >
                <Glyph name={ic} size={17} style={{ color: on ? 'var(--accent)' : 'var(--ink-3)' }} /> {l}
              </button>
            );
          })}
        </div>
      )}
      {tab === 'notes' && <Notes />}
      {serverMode && tab === 'cards' && <Cards />}
      {serverMode && tab === 'review' && <Review />}
    </div>
  );
}

/** Each tab's body sits inside Study's page frame; this keeps the bottom room every page has. */
const tabBody = { paddingBottom: 120 } as const;

// ── Notes ──────────────────────────────────────────────────────────────────
function Notes() {
  const navigate = useNavigate();
  const [notes, setNotes] = useState<Highlight[]>([]);
  const [tagFilter, setTagFilter] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api.fetchHighlights().then((n) => { setNotes(n); setLoaded(true); }).catch(() => setLoaded(true));
  }, []);

  const filtered = tagFilter ? notes.filter((n) => n.tag === tagFilter) : notes;

  return (
    <div className="grove-enter" style={tabBody}>
      <div className="grove-chiprow" style={{ display: loaded && notes.length === 0 ? 'none' : 'flex', gap: 8, marginBottom: 22, flexWrap: 'wrap' }}>
        <button style={chip(!tagFilter)} aria-pressed={!tagFilter} onClick={() => setTagFilter('')}>All · {notes.length}</button>
        {Object.keys(TAGS).map((t) => (
          <button key={t} style={{ ...chip(tagFilter === t), display: 'inline-flex', alignItems: 'center', gap: 7 }} aria-pressed={tagFilter === t} onClick={() => setTagFilter(tagFilter === t ? '' : t)}>
            <TagDot tag={t} size={8} /> {t[0].toUpperCase() + t.slice(1)} · {notes.filter((n) => n.tag === t).length}
          </button>
        ))}
      </div>
      {!loaded ? (
        <SkeletonRows count={4} cover={false} rowHeight={96} />
      ) : filtered.length === 0 ? (
        tagFilter && notes.length > 0
          ? <Empty icon={<I.notes size={30} />} title="No highlights with this tag" sub="Pick another tag, or All." action={<button style={{ ...linkBtn, minHeight: 40 }} onClick={() => setTagFilter('')}>Show all</button>} />
          : <Empty icon={<I.notes size={30} />} title="No highlights yet" sub="Tap a sentence while reading to highlight it. Your highlights and margin notes collect here." />
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          {filtered.map((n) => (
            <div key={n.id} style={{ display: 'flex', gap: 14, padding: '16px 14px 10px 16px', borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--line)' }}>
              <div style={{ width: 3, borderRadius: 3, background: `var(--tag-${n.tag})`, flex: 'none' }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--read)', fontSize: 17, lineHeight: 1.45 }}>“{n.text}”</div>
                {n.note && <div style={{ fontSize: 13.5, color: 'var(--ink-2)', marginTop: 10, paddingLeft: 12, borderLeft: '2px solid var(--line-2)', lineHeight: 1.5 }}>{n.note}</div>}
                <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12, color: 'var(--ink-3)', flexWrap: 'wrap' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><TagDot tag={n.tag} size={7} /> {n.tag[0].toUpperCase() + n.tag.slice(1)}</span>
                  · <span style={{ minWidth: 0 }}>{n.bookTitle} · {n.chapterTitle}</span>
                  <span style={{ flex: 1 }} />
                  <button onClick={() => navigate(`/read/${n.bookId}/${n.chapterNo}`)} style={{ ...linkBtn, fontSize: 12.5, minHeight: 36 }}>
                    Open <I.arrowRight size={13} />
                  </button>
                  <button
                    onClick={() => {
                      // Optimistic: the row goes at once; it comes back if the delete fails.
                      setNotes((prev) => prev.filter((x) => x.id !== n.id));
                      api.deleteHighlight(n.id).catch(() => setNotes((prev) => [n, ...prev]));
                    }}
                    style={{ border: 'none', background: 'none', color: 'var(--ink-3)', width: 36, height: 36, borderRadius: 9, display: 'grid', placeItems: 'center', padding: 0 }}
                    title="Delete highlight"
                    aria-label="Delete highlight"
                  >
                    <I.trash size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Cards ──────────────────────────────────────────────────────────────────
function Cards() {
  const [cards, setCards] = useState<Card[]>([]);
  const [open, setOpen] = useState<Card | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loomOn, setLoomOn] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    api.fetchCards().then((c) => { setCards(c); setLoaded(true); }).catch(() => setLoaded(true));
    loomConnected().then(setLoomOn);
  }, []);

  const due = cards.filter((c) => c.status === 'due' || c.status === 'new').length;

  const syncToLoom = async () => {
    setSyncing(true);
    try {
      const sent = await syncCardsToLoom(cards);
      setToast(`${sent} card${sent === 1 ? '' : 's'} synced to Loom`);
    } catch (err) {
      setToast((err as Error).message);
    } finally {
      setSyncing(false);
      setTimeout(() => setToast(''), 2200);
    }
  };

  return (
    <div className="grove-enter" style={tabBody}>
      {(loomOn && cards.length > 0) || due > 0 ? (
          <span style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
            {loomOn && cards.length > 0 && (
              <button onClick={syncToLoom} disabled={syncing} style={{ ...linkBtn, fontWeight: 600, opacity: syncing ? 0.6 : 1 }}>
                {syncing ? 'Syncing…' : 'Sync to Loom'}
              </button>
            )}
            {due > 0 && <span style={{ fontSize: 13.5, color: 'var(--accent)', fontWeight: 600 }}>{due} ready to review</span>}
          </span>
      ) : null}
      {!loaded ? (
        <SkeletonRows count={4} cover={false} />
      ) : cards.length === 0 ? (
        <Empty icon={<I.cards size={30} />} title="No cards yet" sub="Make cards from passages in the reader, or generate them from your highlights on a book's page." />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
          {cards.map((c) => {
            const st = CARD_STATUS[c.status];
            return (
              <button
                key={c.id}
                className="hover-lift"
                onClick={() => { setOpen(c); setRevealed(false); }}
                style={{ ...cardStyle, textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: `color-mix(in srgb, ${st.color} 14%, transparent)`, color: st.color }}>
                    <span style={{ width: 6, height: 6, borderRadius: 4, background: st.color }} /> {st.label}
                  </span>
                  <span style={{ flex: 1 }} />
                  <span style={{ fontSize: 11, color: 'var(--ink-3)', fontFamily: 'var(--mono)' }}>
                    {c.intervalDays > 0 ? `every ${c.intervalDays} ${c.intervalDays === 1 ? 'day' : 'days'}` : '—'}
                  </span>
                </div>
                <div style={{ fontFamily: 'var(--read)', fontSize: 16.5, lineHeight: 1.4, fontWeight: 500 }}>{c.front}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 'auto' }}>{c.bookTitle}{c.chapterTitle ? ` · ${c.chapterTitle}` : ''}</div>
              </button>
            );
          })}
        </div>
      )}

      {open && (
        <div onClick={() => setOpen(null)} className="grove-overlay" style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,0.36)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: 16, animation: 'groveFadeIn 0.22s both' }}>
          <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Recall card" className="grove-overlay-panel" style={{ marginTop: 'min(11vh, 86px)', width: 'min(540px, 100%)', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 20, boxShadow: '0 30px 80px -30px rgba(0,0,0,0.55)', animation: 'groveScaleIn 0.26s both', padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <span style={{ width: 30, height: 30, borderRadius: 9, background: 'color-mix(in srgb, var(--accent) 14%, transparent)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><I.cards size={18} /></span>
              <div style={{ flex: 1 }}>
                <div className="eyebrow">Recall card</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 3 }}>{open.bookTitle}{open.chapterTitle ? ` · ${open.chapterTitle}` : ''}</div>
              </div>
              <button
                onClick={() => { api.deleteCard(open.id).then(() => { setCards((prev) => prev.filter((x) => x.id !== open.id)); setOpen(null); }); }}
                style={{ width: 34, height: 34, borderRadius: 9, border: 'none', background: 'var(--surface-2)', color: 'var(--ink-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                title="Delete card"
                aria-label="Delete card"
              >
                <I.trash size={16} />
              </button>
              <button onClick={() => setOpen(null)} aria-label="Close" style={{ width: 34, height: 34, borderRadius: 9, border: 'none', background: 'var(--surface-2)', color: 'var(--ink-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <I.close size={19} />
              </button>
            </div>
            <div style={{ padding: 22, borderRadius: 14, background: 'var(--page)', border: '1px solid var(--line)' }}>
              <div className="eyebrow" style={{ marginBottom: 10 }}>Prompt</div>
              <div style={{ fontFamily: 'var(--read)', fontSize: 20, lineHeight: 1.4, fontWeight: 500 }}>{open.front}</div>
            </div>
            {revealed ? (
              <div className="grove-enter" style={{ marginTop: 12, padding: 22, borderRadius: 14, background: 'color-mix(in srgb, var(--accent) 7%, var(--surface))', border: '1px solid color-mix(in srgb, var(--accent) 22%, var(--line))' }}>
                <div className="eyebrow" style={{ marginBottom: 10 }}>Answer</div>
                <div style={{ fontFamily: 'var(--read)', fontSize: 18, lineHeight: 1.55 }}>{open.back}</div>
              </div>
            ) : (
              <button onClick={() => setRevealed(true)} style={{ width: '100%', marginTop: 12, padding: 18, borderRadius: 14, border: '1px dashed var(--line-2)', background: 'transparent', color: 'var(--ink-2)', fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <I.spark size={16} style={{ color: 'var(--accent)' }} /> Reveal answer
              </button>
            )}
          </div>
        </div>
      )}
      {toast && <Toast message={toast} />}
    </div>
  );
}

// ── Review session — FSRS-4.5, UX replicated from Knowledge Loom ──────────
function Review() {
  const session = useReviewSession();

  if (session.loaded && session.queue.length === 0) {
    return (
      <div className="grove-enter rv-wrap" style={tabBody}>
        <Empty icon={<I.check size={30} />} title="Nothing due" sub="Cards you create will queue here when it's time to review them." />
      </div>
    );
  }

  return (
    <div className="grove-enter rv-wrap" style={tabBody}>
      {session.finished ? (
        <ReviewDone total={session.queue.length} counts={session.counts} onRestart={session.restart} />
      ) : (
        <ReviewSessionView session={session} />
      )}
    </div>
  );
}
