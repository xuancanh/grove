/**
 * How text looks in every reader (books, papers as text, library articles): one set of choices, kept on the device,
 * so a font or theme picked in one place holds in the others.
 */
import type { CSSProperties } from 'react';

export type ReadingFont = 'literata' | 'newsreader' | 'sourceserif' | 'lora' | 'spectral' | 'atkinson' | 'hanken';
export type ReadingTheme = 'app' | 'white' | 'paper' | 'sepia' | 'sage' | 'dusk' | 'night' | 'black';

export interface ReadingPrefs {
  font: ReadingFont;
  /** Multiplier of the reader's base size. */
  size: number;
  lineHeight: number;
  /** Line length on wide screens, side margins on phones. */
  width: 'narrow' | 'medium' | 'wide';
  theme: ReadingTheme;
  justify: boolean;
  paragraphs: 'spaced' | 'indented';
  /** Scrolling, a page at a time, or (wide screens, books) a two-page spread. */
  layout: 'scroll' | 'page' | 'spread';
  /** Books: dim all but the paragraph being read. */
  dim: boolean;
  /** Books on wide screens: contents sidebar open. */
  sidebar: boolean;
}

/** charEm: average width of a character of English prose in ems, used until the real font is measured. */
export const FONTS: Record<ReadingFont, { label: string; family: string; charEm: number; note: string }> = {
  literata: { label: 'Literata', family: "'Literata', Georgia, serif", charEm: 0.44, note: 'Made for reading on screens' },
  newsreader: { label: 'Newsreader', family: "'Newsreader', Georgia, serif", charEm: 0.395, note: 'Light and compact' },
  sourceserif: { label: 'Source Serif', family: "'Source Serif 4', Georgia, serif", charEm: 0.42, note: 'Plain and even' },
  lora: { label: 'Lora', family: "'Lora', Georgia, serif", charEm: 0.44, note: 'Warm, brushed curves' },
  spectral: { label: 'Spectral', family: "'Spectral', Georgia, serif", charEm: 0.41, note: 'Fine and elegant' },
  atkinson: { label: 'Atkinson', family: "'Atkinson Hyperlegible Next', system-ui, sans-serif", charEm: 0.45, note: 'Letters hard to confuse' },
  hanken: { label: 'Hanken', family: "'Hanken Grotesk', system-ui, sans-serif", charEm: 0.45, note: 'Clean sans serif' },
};

interface Palette { label: string; dark: boolean; page: string; ink: string; ink2: string; ink3: string; surface: string; surface2: string; line: string; line2: string }
/** Page colours. Text is at least 7:1 on its page and the quietest label 4.5:1 (tests/reading-prefs.test.ts). */
export const PALETTES: Record<Exclude<ReadingTheme, 'app'>, Palette> = {
  white: { label: 'White', dark: false, page: '#FFFFFF', ink: '#1C1C1A', ink2: '#55534E', ink3: '#6C6963', surface: '#FAFAF8', surface2: '#EFEEEB', line: '#E4E2DD', line2: '#CFCCC5' },
  paper: { label: 'Paper', dark: false, page: '#FBF7EE', ink: '#2B2722', ink2: '#5C544A', ink3: '#6F6658', surface: '#F8F4EA', surface2: '#EDE6D6', line: '#E0D8C6', line2: '#CFC5AF' },
  sepia: { label: 'Sepia', dark: false, page: '#F1E5CC', ink: '#43321F', ink2: '#66523A', ink3: '#6F5A40', surface: '#F7EEDB', surface2: '#E6D7B8', line: '#DCCBA8', line2: '#C7B28A' },
  sage: { label: 'Sage', dark: false, page: '#E3EBDD', ink: '#263025', ink2: '#4B5948', ink3: '#566452', surface: '#EDF2E8', surface2: '#D4DECC', line: '#CBD6C2', line2: '#B3C2A8' },
  dusk: { label: 'Dusk', dark: true, page: '#2B2D31', ink: '#DAD7D0', ink2: '#B6B3AC', ink3: '#A8A59E', surface: '#34373C', surface2: '#40444A', line: '#43474D', line2: '#5B6068' },
  night: { label: 'Night', dark: true, page: '#15171B', ink: '#DAD5CA', ink2: '#B0AA9E', ink3: '#98938A', surface: '#1D2025', surface2: '#292D34', line: '#2C3138', line2: '#434A54' },
  black: { label: 'Black', dark: true, page: '#000000', ink: '#C9C5BC', ink2: '#A5A199', ink3: '#908C84', surface: '#121314', surface2: '#1F2123', line: '#26282A', line2: '#3E4144' },
};
export const THEMES = ['app', ...Object.keys(PALETTES)] as ReadingTheme[];
export const themeLabel = (t: ReadingTheme) => (t === 'app' ? 'Auto' : PALETTES[t].label);
export const isDarkTheme = (t: ReadingTheme, appTheme: string) => (t === 'app' ? appTheme === 'night' : PALETTES[t].dark);

/** The reading theme as Grove's own colour variables, set on a reader's root so its bars, sheets and cards follow the page. */
export function themeVars(t: ReadingTheme): CSSProperties {
  if (t === 'app') return {};
  const p = PALETTES[t];
  return {
    '--page': p.page, '--bg': p.page, '--ink': p.ink, '--ink-2': p.ink2, '--ink-3': p.ink3, '--surface': p.surface, '--surface-2': p.surface2,
    '--line': p.line, '--line-2': p.line2,
    // The chosen accent, lifted on dark pages the way the Night app theme does.
    '--accent': p.dark ? 'color-mix(in srgb, var(--accent-raw, #B5552F) 65%, #f4e4d4)' : 'var(--accent-raw, #B5552F)',
    '--accent-ink': p.dark ? '#14171B' : '#FFFFFF',
    '--hl': p.dark ? 'rgba(224,150,92,0.28)' : 'rgba(201,118,74,0.2)',
    colorScheme: p.dark ? 'dark' : 'light', color: p.ink,
  } as CSSProperties;
}

export const DEFAULT_PREFS: ReadingPrefs = {
  font: 'literata', size: 1, lineHeight: 1.6, width: 'medium', theme: 'app', justify: false, paragraphs: 'spaced',
  layout: 'scroll', dim: false, sidebar: true,
};
export const SIZE = { min: 0.75, max: 2, step: 0.05 };
export const LINE = { min: 1.3, max: 2.1, step: 0.05 };
export const clampSize = (n: number) => Math.min(SIZE.max, Math.max(SIZE.min, +n.toFixed(2)));
/** Column widths for papers and articles, in ems of their text: about 65, 78 and 95 characters. */
const TEXT_EMS: Record<ReadingPrefs['width'], number> = { narrow: 28, medium: 34, wide: 42 };
export const TEXT_BASE = 18;
export const textWidth = (p: ReadingPrefs) => Math.round(TEXT_EMS[p.width] * TEXT_BASE * p.size);
/** Side margins on phones, where the screen sets the line length. */
export const PHONE_MARGIN: Record<ReadingPrefs['width'], number> = { narrow: 34, medium: 22, wide: 14 };

const KEY = 'grove:reading';
const OLD_BOOK = 'grove:read-prefs';
const OLD_TEXT = 'grove.papers.textPrefs';

const pick = <T extends string>(v: unknown, ok: readonly T[]): T | undefined => (ok.includes(v as T) ? (v as T) : undefined);
const FONT_KEYS = Object.keys(FONTS) as ReadingFont[];

/** Saved values that still make sense; anything else falls back to the default. */
function clean(raw: Record<string, unknown>): Partial<ReadingPrefs> {
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : undefined);
  const out: Partial<ReadingPrefs> = {
    font: raw.font === 'sans' ? 'hanken' : pick(raw.font, FONT_KEYS),
    // Early profiles stored a pixel size (19) here.
    size: typeof raw.size === 'number' && raw.size > 3 ? clampSize(raw.size / 19) : num(raw.size, SIZE.min, SIZE.max),
    lineHeight: num(raw.lineHeight, LINE.min, LINE.max),
    width: pick(raw.width, ['narrow', 'medium', 'wide']),
    theme: pick(raw.theme, THEMES),
    paragraphs: pick(raw.paragraphs, ['spaced', 'indented']),
    layout: pick(raw.layout, ['scroll', 'page', 'spread']),
    justify: typeof raw.justify === 'boolean' ? raw.justify : undefined,
    dim: typeof raw.dim === 'boolean' ? raw.dim : undefined,
    sidebar: typeof raw.sidebar === 'boolean' ? raw.sidebar : undefined,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

/** Books and papers used to keep separate choices: the book's win where both exist (its "serif" named no font). */
export function resolvePrefs(saved: unknown, oldBook: unknown, oldText: unknown): ReadingPrefs {
  const obj = (v: unknown) => (v && typeof v === 'object' ? v as Record<string, unknown> : null);
  const now = obj(saved);
  if (now) return { ...DEFAULT_PREFS, ...clean(now) };
  return { ...DEFAULT_PREFS, ...clean(obj(oldText) ?? {}), ...clean(obj(oldBook) ?? {}) };
}

const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };
export const loadPrefs = (): ReadingPrefs => resolvePrefs(read(KEY), read(OLD_BOOK), read(OLD_TEXT));
export function savePrefs(p: ReadingPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked */ }
}
