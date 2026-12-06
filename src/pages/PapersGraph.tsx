/**
 * The papers graph: every paper as a node, sized by how often the rest of the catalog cites it and coloured by
 * topic, with edges for citations found in the PDFs and for the connections the reading guides draw.
 *
 * Hover a paper to light up its neighbours, click it for details, or focus it to see only its neighbourhood.
 * Layout is computed once per filter with d3-force; pan and zoom move one SVG group without re-rendering.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import { select } from 'd3-selection';
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { I } from '../components/icons';
import { primaryBtn, secondaryBtn } from '../components/ui';
import { Chip, FilterIcon, IconButton, KitStyle, OptionGroup, Sheet } from '../components/CollectionKit';
import { COLLECTIONS, citedByOf, citeLine, paperById, papers, topicLabel, topics, type Collection, type Paper } from '../lib/papers/catalog';
import { loadGuide, type Guide } from '../lib/papers/guide';
import { goBack } from '../lib/nav';

type EdgeKind = 'cites' | 'related';
interface Node extends SimulationNodeDatum { id: string; p: Paper; r: number; color: string }
interface Edge { source: string; target: string; kind: EdgeKind }
interface Placed { nodes: Node[]; top: Set<string>; clusters: { id: string; x: number; y: number; size: number }[]; edges: { a: Node; b: Node; kind: EdgeKind }[] }

const topicColor = new Map(topics.map((t, i) => [t.id, `hsl(${Math.round((i * 137.508) % 360)} ${t.collection === 'library' ? 58 : 42}% ${t.collection === 'library' ? 50 : 46}%)`]));
/** Layout space: landscape on wide screens, portrait on phones, so the graph fills the screen either way. */
const LANDSCAPE = { W: 1600, H: 1100 }, PORTRAIT = { W: 1000, H: 1500 };

export default function PapersGraph() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const focus = params.get('focus') ?? '';
  const [collection, setCollection] = useState<Collection | ''>((params.get('list') as Collection) || '');
  const [topic, setTopic] = useState(params.get('topic') ?? '');
  const [kinds, setKinds] = useState<Record<EdgeKind, boolean>>({ cites: true, related: true });
  const [connectedOnly, setConnectedOnly] = useState(true);
  const [hover, setHover] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(focus || null);
  const [query, setQuery] = useState('');
  const [labelsAll, setLabelsAll] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [portrait, setPortrait] = useState(() => typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.15);
  const { W, H } = portrait ? PORTRAIT : LANDSCAPE;
  const stage = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const layer = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  // ── which papers and edges are in view ──
  const graph = useMemo(() => {
    const inScope = (p: Paper) => (!collection || p.collections.includes(collection)) && (!topic || p.topicId === topic);
    let pool = papers.filter(inScope);
    const ids = new Set(pool.map((p) => p.id));
    const edges: Edge[] = [];
    const seen = new Set<string>();
    for (const p of pool) {
      if (kinds.cites) for (const c of p.cites ?? []) if (ids.has(c)) { edges.push({ source: p.id, target: c, kind: 'cites' }); seen.add([p.id, c].sort().join('|')); }
    }
    for (const p of pool) {
      if (kinds.related) for (const c of p.related ?? []) {
        const k = [p.id, c].sort().join('|');
        if (ids.has(c) && !seen.has(k)) { edges.push({ source: p.id, target: c, kind: 'related' }); seen.add(k); }
      }
    }
    if (focus && paperById(focus)) {
      const near = new Set([focus]);
      for (const e of edges) { if (e.source === focus) near.add(e.target); if (e.target === focus) near.add(e.source); }
      pool = pool.filter((p) => near.has(p.id));
      const keep = new Set(pool.map((p) => p.id));
      return { pool, edges: edges.filter((e) => keep.has(e.source) && keep.has(e.target)) };
    }
    if (connectedOnly) {
      const linked = new Set(edges.flatMap((e) => [e.source, e.target]));
      pool = pool.filter((p) => linked.has(p.id));
    }
    return { pool, edges };
  }, [collection, topic, kinds, connectedOnly, focus]);

  useEffect(() => {
    const el = stage.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => { const { width, height } = e.contentRect; if (width && height) setPortrait(height > width * 1.15); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ── layout: topics pull their papers towards points on a ring, links pull neighbours together ──
  const placed = useMemo<Placed>(() => {
    const topicIds = [...new Set(graph.pool.map((p) => p.topicId))];
    const anchor = new Map(topicIds.map((t, i) => {
      const a = (i / Math.max(1, topicIds.length)) * Math.PI * 2;
      const many = topicIds.length > 1;
      return [t, { x: W / 2 + Math.cos(a) * (many ? W * 0.36 : 0), y: H / 2 + Math.sin(a) * (many ? H * 0.36 : 0) }];
    }));
    const nodes: Node[] = graph.pool.map((p, i) => {
      const at = anchor.get(p.topicId)!;
      return { id: p.id, p, r: 3.2 + Math.sqrt(citedByOf(p.id).length) * 1.9, color: topicColor.get(p.topicId) ?? 'var(--ink-3)', x: at.x + ((i * 37) % 60) - 30, y: at.y + ((i * 53) % 60) - 30 };
    });
    const links = graph.edges.map((e) => ({ ...e }));
    const sim = forceSimulation(nodes)
      // Links inside a topic hold its cluster together; links across topics only nudge, so clusters stay apart.
      .force('link', forceLink<Node, Edge & SimulationNodeDatum>(links as never).id((d) => d.id).distance(focus ? 120 : 34)
        .strength((l) => (focus ? 0.25 : (l.source as unknown as Node).p.topicId === (l.target as unknown as Node).p.topicId ? 0.3 : 0.012)))
      .force('charge', forceManyBody().strength(focus ? -260 : -26).distanceMax(220))
      .force('collide', forceCollide<Node>().radius((d) => d.r + 3))
      .force('x', forceX<Node>((d) => anchor.get(d.p.topicId)!.x).strength(focus ? 0.02 : 0.16))
      .force('y', forceY<Node>((d) => anchor.get(d.p.topicId)!.y).strength(focus ? 0.02 : 0.16))
      .stop();
    for (let i = 0; i < 320; i++) sim.tick();
    const byId = new Map(nodes.map((n) => [n.id, n]));
    // Topic names sit above each cluster's centre; when two would overlap, the bigger cluster keeps its name.
    const placedBoxes: [number, number, number, number][] = [];
    const clusters = topicIds.map((t) => {
      const ns = nodes.filter((n) => n.p.topicId === t);
      return { id: t, x: ns.reduce((a, n) => a + n.x!, 0) / ns.length, y: Math.min(...ns.map((n) => n.y!)) - 12, size: ns.length };
    }).sort((a, b) => b.size - a.size).filter((c) => {
      const w = topicLabel(c.id).length * 6.6 + 8;
      const box: [number, number, number, number] = [c.x - w / 2, c.y - 13, c.x + w / 2, c.y + 3];
      if (placedBoxes.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) return false;
      placedBoxes.push(box);
      return true;
    });
    const top = new Set([...nodes].sort((a, b) => b.r - a.r).slice(0, 24).map((n) => n.id));
    return { nodes, top, clusters, edges: graph.edges.map((e) => ({ a: byId.get(e.source)!, b: byId.get(e.target)!, kind: e.kind })) };
  }, [graph, focus, W, H]);

  // ── pan and zoom ──
  useEffect(() => {
    const el = svg.current;
    if (!el || !layer.current) return;
    const z = d3zoom<SVGSVGElement, unknown>().scaleExtent([0.3, 8]).on('zoom', (ev) => {
      layer.current?.setAttribute('transform', ev.transform.toString());
      setLabelsAll(ev.transform.k > 1.9);
    });
    zoomRef.current = z;
    select(el).call(z).on('dblclick.zoom', null);
    return () => { select(el).on('.zoom', null); };
  }, []);

  const fit = () => {
    if (!svg.current || !zoomRef.current || !placed.nodes.length) return;
    const xs = placed.nodes.map((n) => n.x!), ys = placed.nodes.map((n) => n.y!);
    const [x0, x1, y0, y1] = [Math.min(...xs) - 40, Math.max(...xs) + 40, Math.min(...ys) - 40, Math.max(...ys) + 40];
    const k = Math.min(4, Math.min(W / (x1 - x0), H / (y1 - y0)));
    select(svg.current).call(zoomRef.current.transform, zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2));
  };
  // A new layout (filters, or the screen turning between portrait and landscape) is fitted once; W and H change with it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(fit, [placed]);

  const centreOn = (id: string) => {
    setSearchOpen(false);
    const n = placed.nodes.find((x) => x.id === id);
    if (!n || !svg.current || !zoomRef.current) return;
    select(svg.current).call(zoomRef.current.transform, zoomIdentity.translate(W / 2, H / 2).scale(2.2).translate(-n.x!, -n.y!));
  };

  // ── highlight: the hovered (or selected) paper and its neighbours ──
  const lit = hover ?? selected;
  const neighbours = useMemo(() => {
    if (!lit) return null;
    const s = new Set([lit]);
    for (const e of placed.edges) { if (e.a.id === lit) s.add(e.b.id); if (e.b.id === lit) s.add(e.a.id); }
    return s;
  }, [lit, placed]);

  const matches = query.trim().length > 1
    ? placed.nodes.filter((n) => `${n.p.short} ${n.p.title} ${n.p.authors}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8)
    : [];
  const topicOptions = topics.filter((t) => !collection || t.collection === collection);
  const setFocus = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('focus', id); else next.delete('focus');
    setParams(next, { replace: true });
    setSelected(id);
  };
  const sel = selected ? paperById(selected) : undefined;

  const listLabel = collection ? COLLECTIONS[collection].label : 'Every collection';
  const filterCount = (collection ? 1 : 0) + (topic ? 1 : 0) + (!kinds.cites || !kinds.related ? 1 : 0) + (connectedOnly ? 0 : 1);
  const findBox = (
    <div style={{ position: 'relative', flex: '1 1 180px', maxWidth: 260 }} className="pg-find">
      <input aria-label="Find a paper" type="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a paper…"
        onKeyDown={(e) => { if (e.key === 'Enter' && matches[0]) { setSelected(matches[0].id); centreOn(matches[0].id); setQuery(''); } if (e.key === 'Escape') { setQuery(''); setSearchOpen(false); } }}
        className="gk-select" style={{ width: '100%', backgroundImage: 'none', padding: '0 12px', height: 36 }} />
      {matches.length > 0 && (
        <div role="listbox" aria-label="Matching papers" style={{ position: 'absolute', top: '100%', left: 0, zIndex: 5, width: 'max(100%, 280px)', maxWidth: 'calc(100vw - 24px)', marginTop: 4, background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 12, boxShadow: '0 12px 30px -12px rgba(0,0,0,0.4)', padding: 4 }}>
          {matches.map((n) => (
            <button key={n.id} role="option" aria-selected={false} type="button" className="gk-sheet-item" onClick={() => { setSelected(n.id); centreOn(n.id); setQuery(''); }}
              style={{ minHeight: 40, fontSize: 13.5 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.p.short}</span>
              <span style={{ color: 'var(--ink-3)', fontSize: 12 }}>{n.p.year}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="gk-ui" style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--bg)', overscrollBehavior: 'none' }}>
      <KitStyle />
      <style>{GRAPH_CSS}</style>
      <header className="pg-bar" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 'calc(6px + env(safe-area-inset-top)) 12px 6px 6px', borderBottom: '1px solid var(--line)', background: 'var(--surface)' }}>
        <IconButton label="Back" onClick={() => goBack(navigate, '/discover')}><I.back size={20} /></IconButton>
        <h1 style={{ fontFamily: 'var(--read)', fontWeight: 400, fontSize: 18, margin: '0 6px 0 0', whiteSpace: 'nowrap' }} className="pg-title">Papers graph</h1>
        <span className="gk-desk" style={{ display: 'contents' }}>
          {findBox}
          <select aria-label="Collection" className="gk-select" value={collection} onChange={(e) => { setCollection(e.target.value as Collection | ''); setTopic(''); }} style={{ height: 36 }}>
            <option value="">Every collection</option>
            {(Object.keys(COLLECTIONS) as Collection[]).filter((c) => c !== 'open').map((c) => <option key={c} value={c}>{COLLECTIONS[c].label}</option>)}
          </select>
          <select aria-label="Topic" className="gk-select" value={topic} onChange={(e) => setTopic(e.target.value)} style={{ height: 36, maxWidth: 220 }}>
            <option value="">All topics</option>
            {topicOptions.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <Chip on={kinds.cites} onClick={() => setKinds((k) => ({ ...k, cites: !k.cites }))}>Citations</Chip>
          <Chip on={kinds.related} onClick={() => setKinds((k) => ({ ...k, related: !k.related }))}>Reading guide links</Chip>
          <Chip on={connectedOnly} onClick={() => setConnectedOnly((v) => !v)}>Linked papers only</Chip>
          <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>{placed.nodes.length} papers · {placed.edges.length} links</span>
          <button type="button" className="press" style={{ ...secondaryBtn, height: 36, padding: '0 12px', fontSize: 13 }} onClick={fit}>Fit</button>
        </span>
        <span className="gk-phone" style={{ marginLeft: 'auto', display: 'flex', gap: 2 }}>
          <IconButton label="Find a paper" onClick={() => setSearchOpen((o) => !o)} style={{ color: searchOpen ? 'var(--accent)' : 'var(--ink-2)' }}><I.search size={19} /></IconButton>
          <IconButton label={`Filters${filterCount ? `, ${filterCount} set` : ''}`} onClick={() => setFiltersOpen(true)} style={{ color: filterCount ? 'var(--accent)' : 'var(--ink-2)' }}><FilterIcon size={19} /></IconButton>
          <IconButton label="Fit the graph to the screen" onClick={fit}><I.focus size={19} /></IconButton>
        </span>
      </header>
      {searchOpen && <div className="gk-phone" style={{ padding: '8px 12px', borderBottom: '1px solid var(--line)', background: 'var(--surface)' }}>{findBox}</div>}

      <div ref={stage} style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        <div className="gk-phone" style={{ position: 'absolute', top: 8, left: 10, right: 10, zIndex: 2, fontSize: 11.5, color: 'var(--ink-3)', pointerEvents: 'none', textAlign: 'center' }}>
          {listLabel}{topic ? ` · ${topicLabel(topic)}` : ''} · {placed.nodes.length} papers · tap a dot
        </div>
        {focus && (
          <div className="pg-focus" style={{ position: 'absolute', top: 10, left: 12, zIndex: 3, fontSize: 12.5, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, padding: '4px 4px 4px 12px', display: 'flex', gap: 8, alignItems: 'center', maxWidth: 'calc(100% - 24px)' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Neighbourhood of <b>{paperById(focus)?.short}</b></span>
            <button type="button" className="press" style={{ ...secondaryBtn, height: 32, padding: '0 10px', fontSize: 12.5, flex: 'none' }} onClick={() => setFocus(null)}>Show all</button>
          </div>
        )}
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Graph of papers and their links"
          style={{ width: '100%', height: '100%', display: 'block', cursor: 'grab', background: 'var(--surface-2)', touchAction: 'none' }}
          onClick={(e) => { if (e.target === svg.current) setSelected(focus || null); }}>
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M0 0L10 5L0 10z" fill="var(--ink-3)" />
            </marker>
          </defs>
          <g ref={layer}>
            {!focus && placed.clusters.length > 1 && placed.clusters.filter((c) => c.size >= 3).map((c) => (
              <text key={c.id} x={c.x} y={c.y} textAnchor="middle" fontSize={labelsAll ? 7 : 12} fontWeight={700} fill={topicColor.get(c.id)}
                opacity={neighbours ? 0.25 : 0.9} stroke="var(--surface-2)" strokeWidth={3} paintOrder="stroke" style={{ pointerEvents: 'none', letterSpacing: '0.02em' }}>
                {topicLabel(c.id)}
              </text>
            ))}
            {placed.edges.map((e, i) => {
              const on = neighbours ? neighbours.has(e.a.id) && neighbours.has(e.b.id) && (e.a.id === lit || e.b.id === lit) : false;
              const dx = e.b.x! - e.a.x!, dy = e.b.y! - e.a.y!, d = Math.hypot(dx, dy) || 1;
              return (
                <line key={i} x1={e.a.x} y1={e.a.y} x2={e.b.x! - (dx / d) * (e.b.r + 1.5)} y2={e.b.y! - (dy / d) * (e.b.r + 1.5)}
                  stroke={on ? 'var(--accent)' : 'var(--ink-3)'} strokeWidth={on ? 1.4 : 0.6}
                  strokeDasharray={e.kind === 'related' ? '3 3' : undefined}
                  markerEnd={e.kind === 'cites' && on ? 'url(#arrow)' : undefined}
                  opacity={neighbours ? (on ? 0.9 : 0.05) : 0.22} />
              );
            })}
            {placed.nodes.map((n) => {
              const dim = neighbours && !neighbours.has(n.id);
              const label = labelsAll || (!neighbours && placed.top.has(n.id)) || (neighbours?.has(n.id) ?? false) || n.id === selected || placed.nodes.length < 40;
              return (
                <g key={n.id} transform={`translate(${n.x},${n.y})`} style={{ cursor: 'pointer' }} opacity={dim ? 0.15 : 1}
                  onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(n.id); }} onPointerLeave={() => setHover(null)}
                  onClick={(e) => { e.stopPropagation(); setHover(null); setSelected(n.id); }}>
                  {/* A larger invisible target so small dots are easy to tap. */}
                  <circle r={Math.max(n.r, 9)} fill="transparent" />
                  <circle r={n.r} fill={n.color} stroke={n.id === selected ? 'var(--ink)' : 'var(--surface)'} strokeWidth={n.id === selected ? 2 : 1} />
                  {n.p.guide && <circle r={1.4} fill="var(--surface)" />}
                  {label && (
                    <text x={n.r + 3} y={3.5} fontSize={labelsAll ? 6 : 10.5} fill="var(--ink)" stroke="var(--surface-2)" strokeWidth={labelsAll ? 1.6 : 3} paintOrder="stroke"
                      style={{ pointerEvents: 'none', fontWeight: n.id === lit ? 700 : 500 }}>{n.p.short}</text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {hover && hover !== selected && (() => {
          const p = paperById(hover)!;
          return (
            <div className="gk-desk" style={{ position: 'absolute', bottom: 12, left: 12, maxWidth: 380, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 11px', fontSize: 12.5, pointerEvents: 'none' }}>
              <b>{p.title}</b>
              <div style={{ color: 'var(--ink-3)', marginTop: 2 }}>{topicLabel(p.topicId)} · cited by {citedByOf(p.id).length} in the catalog</div>
            </div>
          );
        })()}

        {sel && <PaperCard p={sel} focused={focus === sel.id} onFocus={() => setFocus(sel.id)} onClose={() => setSelected(focus || null)} />}
      </div>

      <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Show in the graph">
        <OptionGroup title="Collection" value={collection} onChange={(v) => { setCollection(v as Collection | ''); setTopic(''); }}
          options={[['', 'Every collection'], ...(Object.keys(COLLECTIONS) as Collection[]).filter((c) => c !== 'open').map((c) => [c, COLLECTIONS[c].label] as [string, string])]} />
        <div style={{ borderTop: '1px solid var(--line)', margin: '6px 0', paddingTop: 6 }}>
          <div className="eyebrow" style={{ fontSize: 10, padding: '6px 12px 8px' }}>Links</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '0 12px 8px' }}>
            <Chip on={kinds.cites} onClick={() => setKinds((k) => ({ ...k, cites: !k.cites }))}>Citations</Chip>
            <Chip on={kinds.related} onClick={() => setKinds((k) => ({ ...k, related: !k.related }))}>Reading guide links</Chip>
            <Chip on={connectedOnly} onClick={() => setConnectedOnly((v) => !v)}>Linked papers only</Chip>
          </div>
        </div>
        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 6 }}>
          <OptionGroup title="Topic" value={topic} onChange={(v) => { setTopic(v); setFiltersOpen(false); }}
            options={[['', 'All topics'], ...topicOptions.map((t) => [t.id, t.label] as [string, string])]} />
        </div>
      </Sheet>
    </div>
  );
}

/** Phones: the paper card becomes a sheet along the bottom edge instead of a panel over the graph. */
const GRAPH_CSS = `
@media (max-width: 640px) {
  .graph-card { left: 0 !important; right: 0 !important; top: auto !important; bottom: 0 !important; width: auto !important;
    max-height: 58% !important; border-radius: 18px 18px 0 0 !important; padding-bottom: calc(14px + env(safe-area-inset-bottom)) !important;
    animation: groveSheetUp .24s cubic-bezier(.2,.7,.2,1) both; }
  .pg-focus { top: 30px !important; }
}
@media (prefers-reduced-motion: reduce) { .graph-card { animation: none !important; } }
`;

function PaperCard({ p, focused, onFocus, onClose }: { p: Paper; focused: boolean; onFocus: () => void; onClose: () => void }) {
  const [guide, setGuide] = useState<Guide | null>(null);
  useEffect(() => {
    let live = true;
    if (p.guide) loadGuide(p.id).then((g) => { if (live) setGuide(g); });
    return () => { live = false; };
  }, [p]);
  const shown = guide?.id === p.id ? guide : null;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="graph-card" role="dialog" aria-label={p.short} style={{ zIndex: 4, position: 'absolute', top: 12, right: 12, width: 340, maxHeight: 'calc(100% - 24px)', overflow: 'auto', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, boxShadow: '0 16px 40px -18px rgba(0,0,0,0.45)', padding: 14 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <div className="eyebrow" style={{ fontSize: 10, marginBottom: 4, color: topicColor.get(p.topicId) }}>{topicLabel(p.topicId)}</div>
          <div style={{ fontFamily: 'var(--read)', fontSize: 17, lineHeight: 1.3 }}>{p.title}</div>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 3 }}>{citeLine(p)}</div>
        </div>
        <IconButton label="Close" onClick={onClose} style={{ width: 36, height: 36 }}><I.close size={16} /></IconButton>
      </div>
      {shown && <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)', margin: '10px 0 0' }}>{shown.tldr}</p>}
      <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 8 }}>
        Cites {p.cites?.length ?? 0} · cited by {citedByOf(p.id).length} in the catalog{p.guide ? ' · has a reading guide' : ''}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
        <Link to={`/paper/${p.id}`} className="press" style={{ ...primaryBtn, textDecoration: 'none', height: 38, padding: '0 16px', fontSize: 13.5 }}><I.book size={15} />Read</Link>
        {!focused && <button type="button" className="press" style={{ ...secondaryBtn, height: 38, padding: '0 14px', fontSize: 13.5 }} onClick={onFocus}>Show its neighbourhood</button>}
      </div>
      {shown && shown.related.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 4 }}>Related</div>
          {shown.related.slice(0, 6).map((r) => {
            const q = paperById(r.id);
            return q ? (
              <div key={r.id} style={{ fontSize: 12.5, lineHeight: 1.45, marginBottom: 6 }}>
                <Link to={`/paper/${r.id}`} style={{ color: 'var(--ink)', fontWeight: 600, textDecoration: 'none' }}>{q.short}</Link>
                <span style={{ color: 'var(--ink-2)' }}>: {r.why}</span>
              </div>
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}

