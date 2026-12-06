/**
 * Provider selection.
 *
 *   default              → LocalProvider: fully offline, no login, no server.
 *                          This is the Capacitor app's (and plain `npm run
 *                          dev`'s) mode.
 *   VITE_GROVE_SERVER=1  → RemoteProvider: the hosted Knowledge Loom
 *                          enterprise backend at /api/grove, Supabase auth.
 */
import type { DataProvider } from './provider';
import { localProvider } from './local';
import { remoteProvider } from './remote';

export const serverMode = import.meta.env.VITE_GROVE_SERVER === '1';
export const api: DataProvider = serverMode ? remoteProvider : localProvider;
export type { Rating } from './provider';
