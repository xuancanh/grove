/** App shell: routing, sidebar / bottom tabs, theming, AI companion overlay. */
import { useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useStore } from './lib/store';
import { serverMode } from './lib/data';
import { Glyph, Logo } from './components/icons';
import { AICompanion, type AiInit } from './components/AICompanion';
import Login from './pages/Login';
import Library from './pages/Library';
import Browse from './pages/Browse';
import Discover from './pages/Discover';
import BookPage from './pages/BookPage';
import Reader from './pages/Reader';
import Study from './pages/Study';
import SearchPage from './pages/SearchPage';
import SettingsPage from './pages/SettingsPage';
import CollectionRoute from './pages/Collection';
import { AppStatus, InstallButton, InstallCard } from './components/AppStatus';
import Glossary from './pages/Glossary';
import { lazy, Suspense } from 'react';
// pdf.js is large: load the paper reader only when a paper is opened.
const PaperReader = lazy(() => import('./pages/PaperReader'));
const PapersGraph = lazy(() => import('./pages/PapersGraph'));

// A build focused on papers (VITE_GROVE_HOME=papers) opens on the papers catalog; books stay one tab away.
const papersHome = import.meta.env.VITE_GROVE_HOME === 'papers';

// Papers and books live in Discover's collections; the papers build opens there.
const NAV: [string, string, string][] = [
  ...(papersHome ? [['/discover', 'Discover', 'compass'] as [string, string, string]] : []),
  [papersHome ? '/library' : '/', 'Library', 'library'],
  ...(papersHome ? [] : [['/discover', 'Discover', 'compass'] as [string, string, string]]),
  ['/browse', 'Browse', 'browse'],
  ['/glossary', 'Glossary', 'tag'],
  ['/study', 'Study', 'layers'],
  // AI search over highlights is an account feature (backend only).
  ...(serverMode ? [['/search', 'Search', 'search'] as [string, string, string]] : []),
  ['/settings', 'Settings', 'settings'],
];

export default function App() {
  const { signedIn, authReady, settings } = useStore();
  const location = useLocation();
  const [ai, setAi] = useState<{ open: boolean; init: AiInit | null }>({ open: false, init: null });

  const openAI = (init?: AiInit) => setAi({ open: true, init: init ?? null });

  const density = settings.density;
  const denseScale = density === 'compact' ? 0.94 : density === 'comfy' ? 1.06 : 1.0;
  const inReader = location.pathname.startsWith('/read/') || location.pathname.startsWith('/paper/') || location.pathname === '/papers/graph';

  if (!authReady) return null;

  if (!signedIn) {
    return (
      <div className="grove-root grove-scroll" data-theme={settings.theme} data-readfont={settings.readFont} data-uifont={settings.uiFont}>
        <Login />
      </div>
    );
  }

  return (
    <div
      className="grove-root grove-scroll"
      data-theme={settings.theme}
      data-readfont={settings.readFont}
      data-uifont={settings.uiFont}
      // Older offline profiles stored an accent name ('ember'), which is not a colour: keep the theme's accent then.
      style={{ ...(/^#[0-9a-f]{3,8}$/i.test(settings.accent) ? { ['--accent' as string]: settings.accent } : {}), fontSize: `${denseScale * 16}px` }}
    >
      {inReader ? (
        <Routes>
          <Route path="/read/:bookId/:chapterNo?" element={<Reader openAI={openAI} />} />
          <Route path="/paper/:id" element={<Suspense fallback={null}><PaperRoute /></Suspense>} />
          <Route path="/papers/graph" element={<Suspense fallback={null}><PapersGraph /></Suspense>} />
        </Routes>
      ) : (
        <div style={{ display: 'flex', minHeight: '100vh' }}>
          <Sidebar />
          <main style={{ flex: 1, minWidth: 0, position: 'relative' }}>
            <Routes>
              <Route path="/" element={papersHome ? <Navigate to="/discover" replace /> : <Library />} />
              <Route path="/library" element={<Library />} />
              <Route path="/papers" element={<OldPapersLink />} />
              <Route path="/c/:id" element={<CollectionRoute />} />
              <Route path="/glossary" element={<Glossary />} />
              <Route path="/browse" element={<Browse />} />
              <Route path="/discover" element={<Discover />} />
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
  const { id } = useParams();
  return <PaperReader key={id} />;
}

function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { library } = useStore();
  const reading = library.books.filter((b) => b.status === 'reading').length;

  return (
    <aside
      className="grove-sidebar"
      style={{
        width: 232, flex: 'none', borderRight: '1px solid var(--line)', padding: '30px 18px',
        position: 'sticky', top: 0, height: '100vh', display: 'flex', flexDirection: 'column',
        background: 'color-mix(in srgb, var(--surface) 50%, var(--bg))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '0 10px', marginBottom: 38 }}>
        <Logo />
        <span style={{ fontFamily: 'var(--read)', fontSize: 22, fontWeight: 500, letterSpacing: '-0.01em' }}>Grove</span>
      </div>
      <nav style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {NAV.map(([path, label, icon]) => {
          const on = location.pathname === path;
          return (
            <button
              key={path}
              onClick={() => navigate(path)}
              style={{
                display: 'flex', alignItems: 'center', gap: 13, padding: '11px 14px', borderRadius: 11,
                border: 'none', background: on ? 'var(--surface)' : 'transparent',
                color: on ? 'var(--ink)' : 'var(--ink-2)', fontSize: 14.5, fontWeight: on ? 600 : 500,
                boxShadow: on ? '0 1px 0 rgba(0,0,0,0.03), inset 0 0 0 1px var(--line)' : 'none',
                position: 'relative', transition: 'background 0.15s',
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
      <InstallButton style={{ marginTop: 'auto', marginBottom: 10 }} />
      <div style={{ marginTop: 'auto', padding: '16px 14px', borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--line)' }}>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Today</div>
        <div style={{ fontFamily: 'var(--read)', fontSize: 15, lineHeight: 1.35 }}>
          {library.books.length} in library · {reading} reading
        </div>
      </div>
    </aside>
  );
}

function BottomTabs() {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <nav
      className="grove-bottom"
      style={{
        position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 45,
        display: 'none', gridTemplateColumns: `repeat(${NAV.length}, 1fr)`,
        background: 'color-mix(in srgb, var(--surface) 88%, transparent)', backdropFilter: 'blur(16px)',
        borderTop: '1px solid var(--line)', paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {NAV.map(([path, label, icon]) => {
        const on = location.pathname === path;
        return (
          <button
            key={path}
            onClick={() => navigate(path)}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '10px 0 9px',
              border: 'none', background: 'transparent', color: on ? 'var(--accent)' : 'var(--ink-3)',
            }}
          >
            <Glyph name={icon} size={21} /> <span style={{ fontSize: 10.5, fontWeight: on ? 600 : 500 }}>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** /papers was the papers list before collections: send old links to the collection they meant. */
function OldPapersLink() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const list = params.get('list');
  params.delete('list');
  const rest = params.toString();
  return <Navigate to={`/c/${list === 'swp' ? 'software-papers' : 'systems-papers'}${rest ? `?${rest}` : ''}`} replace />;
}
