import type { NavigateFunction } from 'react-router-dom';

/** Back within the app when there is somewhere to go back to; otherwise to `fallback` (e.g. a shared link). */
export function goBack(navigate: NavigateFunction, fallback: string) {
  const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  if (idx > 0) navigate(-1);
  else navigate(fallback);
}
