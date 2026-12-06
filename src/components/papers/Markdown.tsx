/**
 * A small Markdown renderer for model answers: paragraphs, bullet and numbered lists, **bold**, *italic* and
 * `code`. It builds React elements only (no HTML strings), so nothing in an answer can inject markup.
 */
import type { ReactNode } from 'react';

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) out.push(<strong key={m.index}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={m.index} style={{ fontFamily: 'var(--mono)', fontSize: '0.92em', background: 'var(--surface-2)', padding: '0 4px', borderRadius: 4 }}>{t.slice(1, -1)}</code>);
    else out.push(<em key={m.index}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r/g, '').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const bullet = /^\s*[-*•]\s+/;
    const numbered = /^\s*\d+[.)]\s+/;
    if (bullet.test(line) || numbered.test(line)) {
      const ordered = numbered.test(line);
      const items: string[] = [];
      while (i < lines.length && (ordered ? numbered : bullet).test(lines[i])) {
        items.push(lines[i].replace(ordered ? numbered : bullet, ''));
        i++;
        while (i < lines.length && lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && !bullet.test(lines[i]) && !numbered.test(lines[i])) items[items.length - 1] += ' ' + lines[i++].trim();
      }
      const List = ordered ? 'ol' : 'ul';
      blocks.push(<List key={i} style={{ margin: '0 0 10px', paddingLeft: 20 }}>{items.map((t, k) => <li key={k} style={{ marginBottom: 4 }}>{inline(t)}</li>)}</List>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !bullet.test(lines[i]) && !numbered.test(lines[i])) para.push(lines[i++].replace(/^#+\s*/, ''));
    blocks.push(<p key={i} style={{ margin: '0 0 10px' }}>{inline(para.join(' '))}</p>);
  }
  return <>{blocks}</>;
}
