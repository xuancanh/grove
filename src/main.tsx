import './lib/polyfills';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import './styles/review.css';
import { StoreProvider } from './lib/store';
import App from './App';
import { startAnalytics } from './lib/analytics';

startAnalytics();

// A screen's code is loaded on demand. If the app was opened from an older cached copy and that version's files are
// gone after a deploy, loading fails: reload once to pick up the current version instead of leaving a dead control.
window.addEventListener('vite:preloadError', (e) => {
  try {
    const last = Number(sessionStorage.getItem('grove:chunk-reload') ?? 0);
    if (Date.now() - last < 30_000) return;
    sessionStorage.setItem('grove:chunk-reload', String(Date.now()));
  } catch { /* storage blocked: still reload once per load */ }
  e.preventDefault();
  window.location.reload();
});

// The app's files loaded: public/recover.js can start counting afresh.
try { sessionStorage.removeItem('grove:recover'); } catch { /* storage blocked */ }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <StoreProvider>
        <App />
      </StoreProvider>
    </BrowserRouter>
  </StrictMode>,
);
