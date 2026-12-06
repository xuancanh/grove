/**
 * The papers graph: every paper as a node, sized by how often the rest of the catalog cites it and coloured by
 * topic, with edges for citations found in the PDFs and for the connections the reading guides draw.
 *
 * Hover a paper to light up its neighbours, click it for details, or focus it to see only its neighbourhood.
 * Layout is computed once per filter with d3-force; pan and zoom move one SVG group without re-rendering.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import { select } from 'd3-selection';
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { I } from '../components/icons';
import { chip, fieldStyle, primaryBtn, secondaryBtn } from '../components/ui';
import { COLLECTIONS, citedByOf, citeLine, paperById, papers, topicLabel, topics, type Collection, type Paper } from '../lib/papers/catalog';
import { loadGuide, type Guide } from '../lib/papers/guide';
import { goBack } from '../lib/nav';

type EdgeKind = 'cites' | 'related';
interface Node extends SimulationNodeDatum { id: string; p: Paper; r: number; color: string }
interface Edge { source: string; target: string; kind: EdgeKind }
interface Placed { nodes: Node[]; top: Set<string>; clusters: { id: string; x: number; y: number; size: number }[]; edges: { a: Node; b: Node; kind: EdgeKind }[] }

const topicColor = new Map(topics.map((t, i) => [t.id, `hsl(${Math.round((i * 137.508) % 360)} ${t.collection === 'library' ? 58 : 42}% ${t.collection === 'library' ? 50 : 46}%)`]));
const W = 1600, H = 1100;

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

  // ── layout: topics pull their papers towards points on a ring, links pull neighbours together ──
  const placed = useMemo<Placed>(() => {
    const topicIds = [...new Set(graph.pool.map((p) => p.topicId))];
    const anchor = new Map(topicIds.map((t, i) => {
      const a = (i / Math.max(1, topicIds.length)) * Math.PI * 2;
      const ring = topicIds.length > 1 ? Math.min(W, H) * 0.36 : 0;
      return [t, { x: W / 2 + Math.cos(a) * ring, y: H / 2 + Math.sin(a) * ring }];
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
    // Topic names sit above each cluster's centre.
    const clusters = topicIds.map((t) => {
      const ns = nodes.filter((n) => n.p.topicId === t);
      return { id: t, x: ns.reduce((a, n) => a + n.x!, 0) / ns.length, y: Math.min(...ns.map((n) => n.y!)) - 12, size: ns.length };
    });
    const top = new Set([...nodes].sort((a, b) => b.r - a.r).slice(0, 24).map((n) => n.id));
    return { nodes, top, clusters, edges: graph.edges.map((e) => ({ a: byId.get(e.source)!, b: byId.get(e.target)!, kind: e.kind })) };
  }, [graph, focus]);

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
  useEffect(fit, [placed]);

  const centreOn = (id: string) => {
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

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderBottom: '1px solid var(--line)', background: 'var(--surface)', flexWrap: 'wrap' }}>
        <button aria-label="Back" onClick={() => goBack(navigate, '/discover')} style={iconBtn}><I.back size={18} /></button>
        <div style={{ fontFamily: 'var(--read)', fontSize: 18, marginRight: 6 }}>Papers graph</div>
        <div style={{ position: 'relative' }}>
          <input aria-label="Find a paper" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a paper…"
            style={{ ...fieldStyle, width: 190, padding: '6px 10px', fontSize: 13 }} />
          {matches.length > 0 && (
            <div style={{ position: 'absolute', top: '100%', left: 0, zIndex: 5, width: 280, marginTop: 4, background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 10, boxShadow: '0 12px 30px -12px rgba(0,0,0,0.4)', padding: 4 }}>
              {matches.map((n) => (
                <button key={n.id} className="row-hover" onClick={() => { setSelected(n.id); centreOn(n.id); setQuery(''); }}
                  style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'transparent', padding: '6px 8px', borderRadius: 7, fontSize: 13, color: 'var(--ink)' }}>
                  {n.p.short} <span style={{ color: 'var(--ink-3)', fontSize: 12 }}>{n.p.year}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <select aria-label="Reading list" value={collection} onChange={(e) => { setCollection(e.target.value as Collection | ''); setTopic(''); }} style={selectStyle}>
          <option value="">All lists</option>
          {(Object.keys(COLLECTIONS) as Collection[]).map((c) => <option key={c} value={c}>{COLLECTIONS[c].label}</option>)}
        </select>
        <select aria-label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)} style={{ ...selectStyle, maxWidth: 200 }}>
          <option value="">All topics</option>
          {topicOptions.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <button style={{ ...chip(kinds.cites), padding: '5px 10px', fontSize: 12.5 }} aria-pressed={kinds.cites} onClick={() => setKinds((k) => ({ ...k, cites: !k.cites }))}>Citations</button>
        <button style={{ ...chip(kinds.related), padding: '5px 10px', fontSize: 12.5 }} aria-pressed={kinds.related} onClick={() => setKinds((k) => ({ ...k, related: !k.related }))}>Guide links</button>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, color: 'var(--ink-2)' }}>
          <input type="checkbox" checked={connectedOnly} onChange={(e) => setConnectedOnly(e.target.checked)} />Linked papers only
        </label>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--ink-3)' }}>{placed.nodes.length} papers · {placed.edges.length} links</span>
        <button style={{ ...secondaryBtn, padding: '5px 10px', fontSize: 12.5 }} onClick={fit}>Fit</button>
      </header>

      <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        {focus && (
          <div style={{ position: 'absolute', top: 10, left: 12, zIndex: 3, fontSize: 12.5, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 9, padding: '6px 10px', display: 'flex', gap: 8, alignItems: 'center' }}>
            Showing the neighbourhood of <b>{paperById(focus)?.short}</b>
            <button style={{ ...chip(false), padding: '3px 8px', fontSize: 12 }} onClick={() => setFocus(null)}>Show all</button>
          </div>
        )}
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Graph of papers and their links"
          style={{ width: '100%', height: '100%', display: 'block', cursor: 'grab', background: 'var(--surface-2)' }}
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
                  onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)}
                  onClick={(e) => { e.stopPropagation(); setSelected(n.id); }}>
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
            <div style={{ position: 'absolute', bottom: 12, left: 12, maxWidth: 380, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 11px', fontSize: 12.5, pointerEvents: 'none' }}>
              <b>{p.title}</b>
              <div style={{ color: 'var(--ink-3)', marginTop: 2 }}>{topicLabel(p.topicId)} · cited by {citedByOf(p.id).length} in the catalog</div>
            </div>
          );
        })()}

        {sel && <PaperCard p={sel} focused={focus === sel.id} onFocus={() => setFocus(sel.id)} onClose={() => setSelected(focus || null)} />}
      </div>
    </div>
  );
}

function PaperCard({ p, focused, onFocus, onClose }: { p: Paper; focused: boolean; onFocus: () => void; onClose: () => void }) {
  const [guide, setGuide] = useState<Guide | null>(null);
  useEffect(() => {
    let live = true;
    if (p.guide) loadGuide(p.id).then((g) => { if (live) setGuide(g); });
    return () => { live = false; };
  }, [p]);
  const shown = guide?.id === p.id ? guide : null;
  return (
    <div className="graph-card" style={{ position: 'absolute', top: 12, right: 12, width: 340, maxHeight: 'calc(100% - 24px)', overflow: 'auto', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, boxShadow: '0 16px 40px -18px rgba(0,0,0,0.45)', padding: 14 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <div className="eyebrow" style={{ fontSize: 10, marginBottom: 4, color: topicColor.get(p.topicId) }}>{topicLabel(p.topicId)}</div>
          <div style={{ fontFamily: 'var(--read)', fontSize: 17, lineHeight: 1.3 }}>{p.title}</div>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 3 }}>{citeLine(p)}</div>
        </div>
        <button aria-label="Close" onClick={onClose} style={iconBtn}><I.close size={15} /></button>
      </div>
      {shown && <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)', margin: '10px 0 0' }}>{shown.tldr}</p>}
      <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 8 }}>
        Cites {p.cites?.length ?? 0} · cited by {citedByOf(p.id).length} in the catalog{p.guide ? ' · has a reading guide' : ''}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
        <Link to={`/paper/${p.id}`} style={{ ...primaryBtn, textDecoration: 'none', padding: '7px 12px', fontSize: 13 }}>Read</Link>
        {!focused && <button style={{ ...secondaryBtn, padding: '7px 12px', fontSize: 13 }} onClick={onFocus}>Show its neighbourhood</button>}
      </div>
      {shown && shown.related.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 4 }}>Related</div>
          {shown.related.slice(0, 6).map((r) => {
            const q = paperById(r.id);
            return q ? (
              <div key={r.id} style={{ fontSize: 12.5, lineHeight: 1.45, marginBottom: 6 }}>
                <Link to={`/paper/${r.id}`} style={{ color: 'var(--ink)', fontWeight: 600 }}>{q.short}</Link>
                <span style={{ color: 'var(--ink-2)' }}>: {r.why}</span>
              </div>
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}

const iconBtn: CSSProperties = { width: 32, height: 32, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', padding: 0, flex: 'none' };
const selectStyle: CSSProperties = { ...fieldStyle, width: 'auto', padding: '6px 8px', fontSize: 13, minWidth: 0 };
