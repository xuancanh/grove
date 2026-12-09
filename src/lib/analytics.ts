/**
 * Google Analytics 4. papers.xuancanh.dev reports to its own web stream; any other host (localhost, previews, forks)
 * loads nothing unless the build sets VITE_GA_ID to its own measurement ID.
 *
 * The CSP allows no inline scripts, so the gtag queue is set up here rather than in a <script> block in index.html.
 * Page views: GA's enhanced measurement (on by default for a web stream) records a view on every client-side route
 * change, so the router needs no hook.
 */
type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

const PRODUCTION: Record<string, string> = { 'papers.xuancanh.dev': 'G-0XSSC81LWL' };

const GA_ID =
  (import.meta.env.VITE_GA_ID as string | undefined)?.trim() ||
  (typeof location !== 'undefined' ? PRODUCTION[location.hostname] : undefined);

export function startAnalytics(): void {
  if (!GA_ID || !/^G-[A-Z0-9]+$/.test(GA_ID) || typeof window === 'undefined' || window.gtag) return;
  window.dataLayer = window.dataLayer || [];
  // gtag.js reads the `arguments` object itself, not an array, so this must be a plain function.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_ID);
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
  document.head.appendChild(s);
}
