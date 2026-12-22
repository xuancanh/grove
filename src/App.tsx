/** App shell: routing, sidebar / bottom tabs, theming, AI companion overlay. */
import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useStore } from './lib/store';
import { api, serverMode } from './lib/data';
import { allLists, allMine, allStates } from './lib/papers/store';
import { useReadingPapers } from './lib/papers/reading';
import { recentProgress } from './lib/library/store';
import { aliases } from './lib/papers/catalog';
import { Glyph, Logo } from './components/icons';
import { AICompanion, type AiInit } from './components/AICompanion';
import Login from './pages/Login';
import Library from './pages/Library';
import { builtInById } from './lib/collections';
import Discover from './pages/Discover';
import LibrariesPage from './pages/Libraries';
import BookPage from './pages/BookPage';
import Reader from './pages/Reader';
import Study from './pages/Study';
import SearchPage from './pages/SearchPage';
import SettingsPage from './pages/SettingsPage';
import CollectionRoute from './pages/Collection';
import LibraryBook from './pages/LibraryBook';
import { Sheet } from './components/CollectionKit';
import { AppStatus, InstallButton, InstallCard, IosGuide, useInstall } from './components/AppStatus';
import Glossary from './pages/Glossary';
import { lazy, Suspense } from 'react';
// pdf.js is large: load the paper reader only when a paper is opened.
const PaperReader = lazy(() => import('./pages/PaperReader'));
const PapersGraph = lazy(() => import('./pages/PapersGraph'));
// Interview library articles: the markdown renderer and highlighter load with the reader only.
const LibraryReader = lazy(() => import('./pages/LibraryReader'));

// A build focused on papers (VITE_GROVE_HOME=papers) opens on the papers catalog; books stay one tab away.
const papersHome = import.meta.env.VITE_GROVE_HOME === 'papers';

const libraryPath = '/library';
const librariesPath = '/libraries';

// [path, label, icon]. The phone tab bar has room for five: the four main places, then More, which holds every other entry.
const NAV: [string, string, string][] = [
  ['/library', 'Your reading', 'library'],
  ['/discover', 'Discover', 'compass'],
  [librariesPath, 'Libraries', 'building'],
  ['/glossary', 'Glossary', 'tag'],
  ['/study', 'Study', 'layers'],
  // AI search over highlights is an account feature (backend only).
  ...(serverMode ? [['/search', 'Search', 'search'] as [string, string, string]] : []),
  ['/settings', 'Settings', 'settings'],
];
const TAB_PATHS = [libraryPath, '/discover', librariesPath, '/study'];
const TABS = NAV.filter(([path]) => TAB_PATHS.includes(path));
const MORE = NAV.filter(([path]) => !TAB_PATHS.includes(path));

/** The nav entry a route belongs to: books and the reader's lists sit under Your reading, curated lists under Discover, the built-in catalogs under Libraries. */
function navOwner(pathname: string): string {
  if (pathname.startsWith('/book/') || pathname === '/library' || pathname === '/') return libraryPath;
  if (pathname.startsWith('/c/list-')) return libraryPath;
  if (pathname === librariesPath || pathname.startsWith('/c/interview/') || (pathname.startsWith('/c/') && builtInById(pathname.slice(3)))) return librariesPath;
  if (pathname.startsWith('/c/')) return '/discover';
  return pathname;
}

// The theme paints before the saved settings load (IndexedDB is async), so remember the last one on this device:
// no flash of the default theme on every start, and no fade from light to night.
const THEME_KEY = 'grove:theme';
const cachedTheme = (() => { try { return localStorage.getItem(THEME_KEY); } catch { return null; } })();

/** The browser and OS chrome (status bar, task switcher) follow the app's background. */
function useThemeColor(theme: string, inReader: boolean, ownColour: boolean) {
  useEffect(() => {
    // The readers set their own (a page can be white or black whatever the app theme): see usePageColour.
    if (ownColour) return;
    const root = document.querySelector('.grove-root');
    if (!root) return;
    const cs = getComputedStyle(root);
    const color = (inReader ? cs.getPropertyValue('--page') : cs.getPropertyValue('--bg')).trim();
    if (!color) return;
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = document.createElement('meta'); meta.setAttribute('name', 'theme-color'); document.head.appendChild(meta); }
    meta.setAttribute('content', color);
    document.body.style.background = color;
  }, [theme, inReader, ownColour]);
}

export default function App() {
  const { signedIn, authReady, settings } = useStore();
  const location = useLocation();
  // Until the saved settings arrive, use the theme this device last showed.
  const [initialSettings] = useState(settings);
  const settingsLoaded = settings !== initialSettings;
  const theme = settingsLoaded || !cachedTheme ? settings.theme : cachedTheme;
  useEffect(() => {
    if (settingsLoaded) { try { localStorage.setItem(THEME_KEY, settings.theme); } catch { /* storage blocked */ } }
  }, [settingsLoaded, settings.theme]);
  // A night theme keeps the chosen accent but lifts it, so accent fills and text stay readable on dark surfaces.
  const accent = /^#[0-9a-f]{3,8}$/i.test(settings.accent) ? (theme === 'night' ? `color-mix(in srgb, ${settings.accent} 70%, #f4e4d4)` : settings.accent) : null;
  const [ai, setAi] = useState<{ open: boolean; init: AiInit | null }>({ open: false, init: null });

  const openAI = (init?: AiInit) => setAi({ open: true, init: init ?? null });

  const density = settings.density;
  const denseScale = density === 'compact' ? 0.94 : density === 'comfy' ? 1.06 : 1.0;
  const inReader = location.pathname.startsWith('/read/') || location.pathname.startsWith('/paper/') || location.pathname.startsWith('/lib/') || location.pathname === '/papers/graph';
  useThemeColor(theme, inReader, inReader && location.pathname !== '/papers/graph');

  if (!authReady) return null;

  if (!signedIn) {
    return (
      <div className="grove-root grove-scroll" data-theme={theme} data-readfont={settings.readFont} data-uifont={settings.uiFont}>
        <Login />
      </div>
    );
  }

  return (
    <div
      className="grove-root grove-scroll"
      data-theme={theme}
      data-readfont={settings.readFont}
      data-uifont={settings.uiFont}
      // Older offline profiles stored an accent name ('ember'), which is not a colour: keep the theme's accent then.
      style={{ ...(accent ? { ['--accent' as string]: accent, ['--accent-raw' as string]: settings.accent } : {}), fontSize: `${denseScale * 16}px` }}
    >
      {inReader ? (
        <Routes>
          <Route path="/read/:bookId/:chapterNo?" element={<Reader openAI={openAI} />} />
          <Route path="/paper/:id" element={<Suspense fallback={<ReaderShell />}><PaperRoute /></Suspense>} />
          <Route path="/papers/graph" element={<Suspense fallback={<ReaderShell />}><PapersGraph /></Suspense>} />
          <Route path="/lib/*" element={<Suspense fallback={<ReaderShell />}><LibraryReader /></Suspense>} />
        </Routes>
      ) : (
        <div style={{ display: 'flex', minHeight: '100dvh' }}>
          <Sidebar />
          <main style={{ flex: 1, minWidth: 0, position: 'relative' }}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/library" element={<Library />} />
              <Route path="/papers" element={<OldPapersLink />} />
              <Route path="/c/:id" element={<CollectionRoute />} />
              <Route path="/c/interview/:groupId" element={<LibraryBook />} />
              <Route path="/glossary" element={<Glossary />} />
              <Route path="/collections" element={<OldCollectionsLink />} />
              <Route path="/browse" element={<Navigate to="/library" replace />} />
              <Route path="/discover" element={<Discover />} />
              <Route path={librariesPath} element={<LibrariesPage />} />
              <Route path="/study" element={<Study />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/book/:bookId" element={<BookPage openAI={openAI} />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      )}

      {!inReader && <BottomTabs />}
      <AppStatus />
      <InstallCard />

      {serverMode && (
        <AICompanion
          open={ai.open}
          initial={ai.init}
          surface={settings.aiSurface}
          onClose={() => setAi((a) => ({ ...a, open: false }))}
        />
      )}
    </div>
  );
}

/** Remount the reader per paper so its document, scroll and selection state start fresh. */
function PaperRoute() {
  const { id = '' } = useParams();
  const location = useLocation();
  // A merged entry's old id: open the entry it now lives under.
  if (aliases[id]) return <Navigate to={{ pathname: `/paper/${aliases[id]}`, search: location.search, hash: location.hash }} replace />;
  return <PaperReader key={id} />;
}

function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const owner = navOwner(location.pathname);
  const { library } = useStore();
  const papers = useReadingPapers() ?? [];
  const reading = [...library.books, ...papers].filter((x) => x.status === 'reading').length;
  const counts = [
    library.books.length > 0 && `${library.books.length} ${library.books.length === 1 ? 'book' : 'books'}`,
    papers.length > 0 && `${papers.length} ${papers.length === 1 ? 'paper' : 'papers'}`,
  ].filter(Boolean).join(' · ');

  return (
    <aside
      className="grove-sidebar grove-scroll"
      style={{
        width: 232, flex: 'none', borderRight: '1px solid var(--line)', padding: '30px 18px 22px',
        position: 'sticky', top: 0, height: '100dvh', display: 'flex', flexDirection: 'column', overflowY: 'auto',
        background: 'color-mix(in srgb, var(--surface) 50%, var(--bg))',
      }}
    >
      <button onClick={() => navigate('/')} aria-label="Grove home" className="grove-chrome"
        style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '0 10px', marginBottom: 38, border: 'none', background: 'none', color: 'inherit' }}>
        <Logo />
        <span style={{ fontFamily: 'var(--read)', fontSize: 22, fontWeight: 500, letterSpacing: '-0.01em' }}>Grove</span>
      </button>
      <nav aria-label="Main" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {NAV.map(([path, label, icon]) => {
          const on = owner === path;
          return (
            <button
              key={path}
              onClick={() => navigate(path)}
              aria-current={on ? 'page' : undefined}
              className="row-hover"
              style={{
                display: 'flex', alignItems: 'center', gap: 13, padding: '11px 14px', borderRadius: 11,
                border: 'none', background: on ? 'var(--surface)' : 'transparent',
                color: on ? 'var(--ink)' : 'var(--ink-2)', fontSize: 14.5, fontWeight: on ? 600 : 500,
                boxShadow: on ? '0 1px 0 rgba(0,0,0,0.03), inset 0 0 0 1px var(--line)' : 'none',
                position: 'relative',
              }}
            >
              {on && (
                <span style={{ position: 'absolute', left: 0, top: '50%', transform: 'translateY(-50%)', width: 3, height: 18, borderRadius: 3, background: 'var(--accent)' }} />
              )}
              <Glyph name={icon} size={19} style={{ color: on ? 'var(--accent)' : 'var(--ink-3)' }} /> {label}
            </button>
          );
        })}
      </nav>
      <div style={{ marginTop: 'auto', paddingTop: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <InstallButton style={{ justifyContent: 'center' }} />
        {counts && (
          <button onClick={() => navigate(libraryPath)} className="row-hover"
            style={{ textAlign: 'left', padding: '14px 14px', borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--line)', color: 'inherit' }}>
            <span className="eyebrow" style={{ display: 'block', marginBottom: 6 }}>Your library</span>
            <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 15, lineHeight: 1.35 }}>{counts}</span>
            {reading > 0 && <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>{reading} reading now</span>}
          </button>
        )}
      </div>
    </aside>
  );
}

/** Phone navigation: four places and More, the active one marked by colour and a pill behind its icon, clear of the home bar. */
function BottomTabs() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const owner = navOwner(pathname);
  const { mode, install } = useInstall();
  const [guide, setGuide] = useState(false);
  // The sheet belongs to the page it was opened on, so going back also closes it.
  const [moreAt, setMoreAt] = useState<string | null>(null);
  const moreOpen = moreAt === pathname;
  const closeMore = () => setMoreAt(null);
  const go = (path: string) => {
    closeMore();
    // Choosing the current page again returns to its top, as native tab bars do.
    if (pathname === path) window.scrollTo({ top: 0, behavior: 'smooth' });
    else navigate(path);
  };
  return (
    <>
      <nav
        aria-label="Main"
        className="grove-bottom grove-chrome"
        style={{
          position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 45,
          display: 'none', gridTemplateColumns: `repeat(${TABS.length + 1}, 1fr)`,
          background: 'color-mix(in srgb, var(--surface) 90%, transparent)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
          borderTop: '1px solid var(--line)', paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)',
        }}
      >
        {TABS.map(([path, label, icon]) => (
          <Tab key={path} label={path === libraryPath ? 'Reading' : label} icon={icon} on={owner === path} onClick={() => go(path)} />
        ))}
        <Tab label="More" icon="more" on={MORE.some(([path]) => path === owner)} expanded={moreOpen} onClick={() => setMoreAt(pathname)} />
      </nav>
      <Sheet open={moreOpen} onClose={closeMore} title="More">
        {MORE.map(([path, label, icon]) => {
          const on = owner === path;
          return (
            <button key={path} type="button" className="gk-sheet-item" aria-current={on ? 'page' : undefined} onClick={() => go(path)}>
              <span style={sheetIcon}><Glyph name={icon} size={20} style={{ color: on ? 'var(--accent)' : 'var(--ink-2)' }} /></span>
              <span style={{ flex: 1, fontWeight: on ? 600 : 400 }}>{label}</span>
            </button>
          );
        })}
        {mode && (
          <button type="button" className="gk-sheet-item" onClick={() => { closeMore(); if (mode === 'prompt') install(); else setGuide(true); }}>
            <span style={sheetIcon}><Glyph name="upload" size={20} style={{ color: 'var(--ink-2)', transform: 'rotate(180deg)' }} /></span>
            <span style={{ flex: 1 }}>Install Grove</span>
          </button>
        )}
      </Sheet>
      {guide && <IosGuide onClose={() => setGuide(false)} />}
    </>
  );
}

const sheetIcon = { width: 24, display: 'grid', placeItems: 'center' } as const;

/** One tab of the phone bar. `expanded` marks a tab that opens a sheet instead of a page. */
function Tab({ label, icon, on, expanded, onClick }: { label: string; icon: string; on: boolean; expanded?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={on ? 'page' : undefined}
      aria-haspopup={expanded === undefined ? undefined : 'dialog'}
      aria-expanded={expanded}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, height: 58, padding: 0,
        border: 'none', background: 'transparent', color: on ? 'var(--accent)' : 'var(--ink-3)', minWidth: 0,
      }}
    >
      <span style={{ display: 'grid', placeItems: 'center', width: 52, height: 28, borderRadius: 14, background: on ? 'color-mix(in srgb, var(--accent) 14%, transparent)' : 'transparent', transition: 'background 0.2s' }}>
        <Glyph name={icon} size={21} />
      </span>
      <span style={{ fontSize: 11, fontWeight: on ? 600 : 500, color: on ? 'var(--ink)' : 'var(--ink-3)', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  );
}

/**
 * Home is "Your reading". On the papers build a first visit has nothing there yet, so it opens on Discover instead, and
 * goes home once the reader has started, saved or added something.
 */
function Home() {
  const [begun, setBegun] = useState(!papersHome);
  const [checked, setChecked] = useState(!papersHome);
  useEffect(() => {
    if (!papersHome) return;
    let live = true;
    Promise.all([api.fetchLibrary(), allStates(), allLists(), allMine(), recentProgress(1)])
      .then(([library, ...rest]) => { if (live) setBegun(library.books.length > 0 || library.collections.length > 0 || rest.some((rows) => rows.length > 0)); })
      .catch(() => undefined)
      .finally(() => { if (live) setChecked(true); });
    return () => { live = false; };
  }, []);
  return checked ? <Navigate to={begun ? '/library' : '/discover'} replace /> : null;
}

/** /collections became part of Your reading; ?c= still opens the same collection. */
const OldCollectionsLink = () => <Navigate to={{ pathname: '/library', search: useLocation().search }} replace />;

/** /papers was the papers list before collections: send old links to the collection they meant. */
function OldPapersLink() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const list = params.get('list');
  params.delete('list');
  const rest = params.toString();
  return <Navigate to={`/c/${list === 'swp' ? 'software-papers' : list === 'open' ? 'open-books' : 'papers'}${rest ? `?${rest}` : ''}`} replace />;
}

/** What a lazily loaded full-screen view (the paper reader, the graph) shows while its code arrives: its shape. */
function ReaderShell() {
  return (
    <div aria-busy="true" aria-label="Opening" style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--surface-2)' }}>
      <div style={{ height: 52, flex: 'none', borderBottom: '1px solid var(--line)', background: 'var(--surface)', paddingTop: 'env(safe-area-inset-top, 0px)', display: 'flex', alignItems: 'center', gap: 12, padding: '0 14px' }}>
        <div className="grove-skel" style={{ width: 28, height: 28, borderRadius: 8 }} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="grove-skel" style={{ width: '55%', height: 12, borderRadius: 6 }} />
          <div className="grove-skel" style={{ width: '30%', height: 9, borderRadius: 5 }} />
        </div>
      </div>
      <div style={{ flex: 1, display: 'flex', justifyContent: 'center', padding: '20px 16px' }}>
        <div style={{ width: 'min(720px, 100%)', aspectRatio: '0.77', background: 'var(--surface)', borderRadius: 4, padding: '8% 9%', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[70, 100, 100, 92, 100, 96, 60].map((w, i) => <div key={i} className="grove-skel" style={{ width: `${w}%`, height: 10, borderRadius: 5 }} />)}
        </div>
      </div>
    </div>
  );
}
