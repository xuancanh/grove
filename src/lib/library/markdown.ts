/**
 * Interview library articles to safe HTML.
 *
 * The articles use the interview app's markdown dialect (its src/shared/lib/markdown.ts): GitHub-flavoured markdown
 * with tables, fenced code, ```svg diagrams (hand-written SVG that follows the theme through class names),
 * ```code-example fences (runnable examples in several languages) and ```viz fences (step-by-step visualisations).
 * Grove renders the prose, code, tables and diagrams; the two interactive kinds become a card that links to the
 * article on the interview site.
 *
 * Safety: raw HTML in the markdown is shown as text, links keep only http(s) and mailto (in-library links stay in
 * Grove at /lib/…), images are never loaded (they become links), and the result goes through DOMPurify. SVG goes
 * only through DOMPurify's SVG profile (no script, style, foreignObject or image), then the whole page is
 * sanitised once more.
 */
import { Marked, type Renderer, type Tokens } from 'marked';
import DOMPurify, { type Config } from 'dompurify';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import diff from 'highlight.js/lib/languages/diff';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { INTERVIEW_ORIGIN, isArticlePath } from './contract';
import { libRoute } from './routes';

const LANGS = { bash, c, cpp, diff, go, java, javascript, json, kotlin, python, rust, sql, swift, typescript, xml, yaml };
for (const [name, def] of Object.entries(LANGS)) if (!hljs.getLanguage(name)) hljs.registerLanguage(name, def);
hljs.registerAliases(['py', 'python3'], { languageName: 'python' });
hljs.registerAliases(['ts', 'tsx'], { languageName: 'typescript' });
hljs.registerAliases(['js', 'jsx', 'mjs'], { languageName: 'javascript' });
hljs.registerAliases(['sh', 'shell', 'zsh', 'console'], { languageName: 'bash' });
hljs.registerAliases(['html', 'svg-src'], { languageName: 'xml' });
hljs.registerAliases(['yml'], { languageName: 'yaml' });
hljs.registerAliases(['cuda'], { languageName: 'cpp' });

export interface TocEntry { id: string; text: string; depth: number }
export interface RenderedArticle {
  html: string;
  toc: TocEntry[];
  /** The first level-one heading, if the article has one. */
  title: string | null;
  /** How many interactive pieces (code examples, visualisations) link out to the interview site. */
  interactive: number;
}
/** A DOMPurify instance (the browser's default one, or one bound to a test DOM). */
type Purifier = Pick<typeof DOMPurify, 'sanitize'>;

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const decodeEntities = (s: string) => s
  .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/** Heading ids as the interview app makes them (so its #anchors still work), prefixed to keep clear of DOM names. */
export const slugify = (text: string) => text.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');
export const sectionId = (slug: string) => `sec-${slug}`;

export { libRoute, routePath } from './routes';

/** Drops HTML comments (authoring notes) outside code fences. */
function stripComments(md: string) {
  const out: string[] = [];
  let fence: string | null = null;
  let inComment = false;
  for (let line of md.split('\n')) {
    if (inComment) {
      const end = line.indexOf('-->');
      if (end < 0) { out.push(''); continue; }
      inComment = false;
      line = line.slice(end + 3);
    }
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (f && f[0] === fence[0] && f.length >= fence.length) fence = null;
      out.push(line);
      continue;
    }
    if (f) { fence = f; out.push(line); continue; }
    let visible = '';
    let at = 0;
    for (;;) {
      const start = line.indexOf('<!--', at);
      if (start < 0) { visible += line.slice(at); break; }
      visible += line.slice(at, start);
      const end = line.indexOf('-->', start + 4);
      if (end < 0) { inComment = true; break; }
      at = end + 3;
    }
    out.push(visible);
  }
  return out.join('\n');
}

/** Only web and mail links; browsers ignore control characters and spaces before a scheme, so this does too. */
export function isSafeUrl(href: string) {
  // eslint-disable-next-line no-control-regex
  const scheme = href.replace(/[\u0000- \u007f]/g, '').match(/^([a-z][a-z0-9+.-]*):/i)?.[1].toLowerCase();
  return scheme === undefined || scheme === 'http' || scheme === 'https' || scheme === 'mailto';
}

const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

type Resolved = { kind: 'lib'; href: string } | { kind: 'external'; href: string } | { kind: 'anchor'; href: string } | null;

/**
 * Where a link inside an article goes. Other library articles (relative or rooted `.md` paths, or the interview's
 * `/library/…` addresses) stay in Grove; practice problems and other interview pages open there; web links open
 * in a new tab; anything else keeps only its text.
 */
export function resolveLink(href: string, fromPath: string): Resolved {
  const raw = href.trim();
  if (!raw) return null;
  if (raw.startsWith('#')) return { kind: 'anchor', href: `#${sectionId(slugify(safeDecode(raw.slice(1))))}` };
  if (!isSafeUrl(raw)) return null;
  if (/^(mailto:|https?:)/i.test(raw)) {
    try {
      const u = new URL(raw);
      if (u.origin === INTERVIEW_ORIGIN && u.pathname.startsWith('/library/')) {
        const p = `${u.pathname.slice(9).replace(/\/+$/, '').replace(/\.md$/, '')}.md`;
        if (isArticlePath(p)) return { kind: 'lib', href: libRoute(p) + (u.hash ? `#${sectionId(slugify(safeDecode(u.hash.slice(1))))}` : '') };
      }
    } catch { return null; }
    return { kind: 'external', href: raw };
  }
  const [pathPart, hash] = raw.split('#');
  const section = hash ? `#${sectionId(slugify(safeDecode(hash)))}` : '';
  if (pathPart.startsWith('/library/')) {
    const p = `${pathPart.slice(9).replace(/\/+$/, '').replace(/\.md$/, '')}.md`;
    return isArticlePath(p) ? { kind: 'lib', href: libRoute(p) + section } : null;
  }
  if (!pathPart.endsWith('.md')) {
    // Another page of the interview app (a practice problem, a lesson): open it there.
    return pathPart.startsWith('/') && /^\/[A-Za-z0-9_\-/]*$/.test(pathPart) ? { kind: 'external', href: `${INTERVIEW_ORIGIN}${pathPart}${hash ? `#${hash}` : ''}` } : null;
  }
  const base = pathPart.replace(/^\/Users\/[^/]+\/workspace\/interview_prep(?:_react)?\/(?:public\/)?/, '');
  const segments = base.startsWith('/') ? base.slice(1).split('/')
    : /^(guides|leetcode|problems|domain|companies|product_design|ml_system_design|quant)\//.test(base) ? base.split('/')
      : [...fromPath.split('/').slice(0, -1), ...base.split('/')];
  const out: string[] = [];
  for (const s of segments) {
    if (s === '..') out.pop();
    else if (s && s !== '.') out.push(s);
  }
  const resolved = out.join('/');
  const problem = /^problems\/(\d+)\.md$/.exec(resolved);
  if (problem) return { kind: 'external', href: `${INTERVIEW_ORIGIN}/practice/${problem[1]}` };
  return isArticlePath(resolved) ? { kind: 'lib', href: libRoute(resolved) + section } : null;
}

function highlight(code: string, lang: string | undefined) {
  const name = lang?.trim().split(/\s+/)[0]?.toLowerCase();
  if (!name || !hljs.getLanguage(name)) return null;
  try { return { html: hljs.highlight(code, { language: name, ignoreIllegals: true }).value, language: hljs.getLanguage(name)!.name ?? name }; } catch { return null; }
}

const CODE_LANGS: Record<string, string> = { go: 'Go', java: 'Java', cpp: 'C++', javascript: 'JavaScript', typescript: 'TypeScript', rust: 'Rust', python: 'Python' };

/** A card for something Grove does not run: what it is, and a link to the interactive version. */
function interactiveCard(kind: 'code' | 'viz', title: string | undefined, detail: string, url: string) {
  const label = kind === 'code' ? 'Runnable code example' : 'Step-by-step visualisation';
  return `<aside class="lib-interactive" data-kind="${kind}"><div class="lib-interactive-kind">${label}</div>`
    + `${title ? `<div class="lib-interactive-title">${escapeHtml(title)}</div>` : ''}`
    + `${detail ? `<div class="lib-interactive-detail">${escapeHtml(detail)}</div>` : ''}`
    + `<a class="lib-interactive-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Open the interactive version</a></aside>\n`;
}

const SVG_CONFIG: Config = {
  USE_PROFILES: { svg: true, svgFilters: true },
  ADD_ATTR: ['marker-end', 'marker-start', 'marker-mid', 'text-anchor', 'dominant-baseline', 'role', 'aria-label', 'aria-labelledby'],
  FORBID_TAGS: ['foreignObject', 'script', 'style', 'image', 'iframe'],
};
const PAGE_CONFIG: Config = {
  USE_PROFILES: { html: true, svg: true, svgFilters: true },
  ADD_ATTR: ['target', 'marker-end', 'marker-start', 'marker-mid', 'text-anchor', 'dominant-baseline'],
  FORBID_TAGS: ['foreignObject', 'script', 'style', 'image', 'iframe', 'form', 'input', 'button', 'textarea', 'select', 'object', 'embed', 'img'],
};

export function sanitizeSvg(src: string, purify: Purifier = DOMPurify) {
  return String(purify.sanitize(src, SVG_CONFIG));
}

/**
 * Renders an article. `path` is the article's own path (for relative links), `url` its page on the interview site
 * (for the interactive pieces). `purify` defaults to the browser's DOMPurify.
 */
export function renderArticle(md: string, { path, url, purify = DOMPurify }: { path: string; url: string; purify?: Purifier }): RenderedArticle {
  const toc: TocEntry[] = [];
  const used = new Map<string, number>();
  const svgs: string[] = [];
  let title: string | null = null;
  let interactive = 0;

  const marked = new Marked({
    gfm: true,
    renderer: {
      heading(this: Renderer, { tokens, depth, text }: Tokens.Heading) {
        const inner = this.parser.parseInline(tokens);
        const plain = decodeEntities(inner.replace(/<[^>]+>/g, ''));
        const base = slugify(text) || 'section';
        const n = used.get(base) ?? 0;
        used.set(base, n + 1);
        const id = sectionId(n ? `${base}-${n}` : base);
        if (depth === 1 && title == null) title = plain;
        if (depth === 2 || depth === 3) toc.push({ id, text: plain, depth });
        return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
      },
      link(this: Renderer, { href, title: t, tokens }: Tokens.Link) {
        const inner = this.parser.parseInline(tokens);
        const to = resolveLink(href, path);
        if (!to) return inner;
        const titleAttr = t ? ` title="${escapeHtml(t)}"` : '';
        if (to.kind === 'external') return `<a href="${escapeHtml(to.href)}"${titleAttr} target="_blank" rel="noopener noreferrer">${inner}</a>`;
        return `<a href="${escapeHtml(to.href)}"${titleAttr} data-${to.kind}="">${inner}</a>`;
      },
      // Images are not loaded from other hosts (privacy, and the page's CSP): a safe one becomes a link to itself.
      image({ href, text }: Tokens.Image) {
        const alt = text ? escapeHtml(text) : 'Image';
        return /^https:\/\//i.test(href) && isSafeUrl(href)
          ? `<a class="lib-image-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${alt}</a>`
          : alt;
      },
      // Raw HTML is shown as text (articles mention `List<String>` and the like in prose); comments are dropped.
      html({ text }: Tokens.HTML | Tokens.Tag) {
        const visible = text.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
        return visible.trim() ? escapeHtml(visible) : '';
      },
      code({ text, lang }: Tokens.Code) {
        const kind = lang?.trim().split(/\s+/)[0]?.toLowerCase();
        if (kind === 'code-example' || kind === 'viz') {
          interactive++;
          let spec: { title?: unknown; files?: unknown } = {};
          try { spec = JSON.parse(text) ?? {}; } catch { /* still link out */ }
          const t = typeof spec.title === 'string' ? spec.title.slice(0, 200) : undefined;
          const langs = spec.files && typeof spec.files === 'object' ? Object.keys(spec.files).map((k) => CODE_LANGS[k]).filter(Boolean) : [];
          return kind === 'viz'
            ? interactiveCard('viz', t, 'Plays step by step on the interview site.', url)
            : interactiveCard('code', t, langs.length ? `In ${langs.join(', ')}. Run and edit it on the interview site.` : 'Run and edit it on the interview site.', url);
        }
        if (kind === 'svg') {
          svgs.push(text);
          return `<figure class="lib-svg" data-svg-slot="${svgs.length - 1}"></figure>\n`;
        }
        const hl = highlight(text, lang);
        const label = hl ? ` data-lang="${escapeHtml(hl.language)}"` : '';
        return `<pre class="lib-code"${label} tabindex="0"><code${hl ? ` class="hljs"` : ''}>${hl ? hl.html : escapeHtml(text)}</code></pre>\n`;
      },
      codespan({ text }: Tokens.Codespan) {
        const code = `<code>${escapeHtml(text)}</code>`;
        const to = /\.md(#.*)?$/.test(text) ? resolveLink(text, path) : null;
        return to?.kind === 'lib' ? `<a href="${escapeHtml(to.href)}" data-lib="">${code}</a>` : code;
      },
    },
  });

  const raw = (marked.parse(stripComments(md), { async: false }) as string)
    .replace(/<table>/g, '<div class="lib-table" tabindex="0"><table>').replace(/<\/table>/g, '</table></div>');
  let html = String(purify.sanitize(raw, PAGE_CONFIG));
  // Diagrams: each placeholder (made above; raw HTML in the markdown is escaped, so none can be forged) gets its
  // SVG, sanitised with the SVG profile. The viewBox width lets wide figures keep a legible size on phones.
  html = html.replace(/<figure class="lib-svg" data-svg-slot="(\d+)"><\/figure>/g, (_, n: string) => {
    const svg = sanitizeSvg(svgs[+n] ?? '', purify);
    if (!/^\s*<svg[\s>]/i.test(svg)) return '';
    const animated = /\banim-(flow|pulse|blink|steps)\b/.test(svg);
    const width = Number(/^\s*<svg\b[^>]*?\sviewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)/.exec(svg)?.[1]);
    const style = width > 0 ? ` style="--fig-w:${Math.round(width)}px"` : '';
    return `<figure class="lib-svg${animated ? ' animated' : ''}"${style}>${svg}</figure>`;
  });
  html = String(purify.sanitize(html, PAGE_CONFIG));
  return { html, toc, title, interactive };
}
