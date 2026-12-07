/**
 * "Your papers": the PDFs the reader uploaded, kept on this device, each with its reading state and whether Claude
 * has written a guide for it. Open, collect or delete one.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { I } from '../icons';
import { primaryBtn, secondaryBtn } from '../ui';
import { Badge, IconButton, KitStyle, ResultList, Row, Sheet, rowPrimary } from '../CollectionKit';
import { allMine, allOwnGuideIds, deleteMine, onPapersChange, type MinePaper } from '../../lib/papers/store';

export function useMinePapers() {
  const [state, setState] = useState<{ papers: MinePaper[]; guides: Set<string> } | null>(null);
  useEffect(() => {
    let live = true;
    const read = async () => { const [papers, guides] = await Promise.all([allMine(), allOwnGuideIds()]); if (live) setState({ papers, guides }); };
    read();
    const off = onPapersChange(read);
    return () => { live = false; off(); };
  }, []);
  return state;
}

export function MyPapers({ title = 'Your papers', onUpload, headingStyle }: { title?: string; onUpload: () => void; headingStyle?: CSSProperties }) {
  const navigate = useNavigate();
  const mine = useMinePapers();
  const [deleting, setDeleting] = useState<MinePaper | null>(null);
  if (!mine?.papers.length) return null;
  return (
    <section aria-labelledby="my-papers" style={{ marginBottom: 28 }}>
      <KitStyle />
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '2px 10px', marginBottom: 10, flexWrap: 'wrap' }}>
        <h2 id="my-papers" style={{ fontFamily: 'var(--read)', fontWeight: 400, fontSize: 21, margin: 0, ...headingStyle }}>{title}</h2>
        <span className="grove-hide-phone" style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>PDFs you uploaded. They stay on this device.</span>
        <button type="button" className="press" onClick={onUpload} style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, height: 32, border: 'none', background: 'none', color: 'var(--accent)', fontSize: 13, fontWeight: 600, padding: 0 }}>
          <I.upload size={15} /> Upload a paper
        </button>
      </div>
      <div className="gk-ui">
        <ResultList label={title}>
          {mine.papers.map((p) => {
            const open = () => navigate(`/paper/${p.id}`);
            const meta = [p.authors, p.year, `${p.pages} ${p.pages === 1 ? 'page' : 'pages'}`].filter(Boolean).join(' · ');
            return (
              <Row key={p.id}
                title={p.title}
                meta={meta}
                badges={mine.guides.has(p.id) ? <Badge tone="accent" title="Claude wrote a reading guide for this paper">Guide</Badge> : undefined}
                onOpen={open}
                collect={{ ref: `paper:${p.id}`, title: p.title, by: p.authors }}
                sheet={[
                  { actions: [{ label: 'Read', icon: <I.book size={18} />, onSelect: open }] },
                  { actions: [{ label: 'Delete from this device', icon: <I.trash size={18} />, tone: 'danger', onSelect: () => setDeleting(p) }] },
                ]}
                actions={<IconButton label={`Delete ${p.title}`} onClick={() => setDeleting(p)} style={{ width: 34, height: 34, color: 'var(--ink-3)' }}><I.trash size={16} /></IconButton>}
                primary={<button type="button" onClick={open} className="press gk-keep gk-primary" style={{ ...rowPrimary, minWidth: 84 }}><I.book size={14} /> Read</button>}
              />
            );
          })}
        </ResultList>
      </div>
      <Sheet open={!!deleting} onClose={() => setDeleting(null)} title="Delete this paper?">
        {deleting && (
          <div style={{ padding: '0 12px 12px' }}>
            <p style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--ink-2)', margin: '0 0 14px' }}>
              <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{deleting.title}</strong> will be removed from this device with its
              highlights, notes and reading guide, and from your collections. This cannot be undone.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" style={{ ...secondaryBtn, padding: '10px 16px' }} onClick={() => setDeleting(null)}>Keep it</button>
              <button type="button" style={{ ...primaryBtn, padding: '10px 16px', background: 'var(--tag-beautiful)' }}
                onClick={async () => { const id = deleting.id; setDeleting(null); await deleteMine(id); }}>
                <I.trash size={15} /> Delete
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </section>
  );
}
