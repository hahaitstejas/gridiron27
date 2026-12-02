// Automatic bug reports (UPDATE 6.0): uncaught errors and rejected promises in a built game (web, itch, Mac app) go to the
// Supabase `error_reports` table, so the game tests itself on every player's computer. Never from the dev server or tests,
// each distinct message once per session, at most 10 per session; nothing personal (the signed-in user id is attached by
// the database only if there is one). `contextFn()` adds a small snapshot (screen, game state).
import { sendErrorReport } from './backend.js';

export const GAME_VERSION = '6.0';
const MAX = 10;
const sent = new Set();

export function installBugReports(contextFn = () => ({})) {
  if (typeof window === 'undefined' || !import.meta.env?.PROD) return;
  const build = import.meta.env.MODE || 'web';
  const report = (message, stack) => {
    message = String(message || 'unknown error').slice(0, 1000);
    if (sent.size >= MAX || sent.has(message)) return;
    if (/ResizeObserver loop|Script error\.?$/.test(message)) return; // browser noise, not ours
    sent.add(message);
    let context = {};
    try { context = contextFn() || {}; } catch { /* the snapshot itself failed: send without it */ }
    sendErrorReport({ message, stack: String(stack || '').slice(0, 6000), version: GAME_VERSION, build, screen: String(context.screen || '').slice(0, 60),
      context, agent: navigator.userAgent.slice(0, 300) }).catch(() => {});
  };
  window.addEventListener('error', (e) => report(e.message, e.error?.stack));
  window.addEventListener('unhandledrejection', (e) => report(e.reason?.message || String(e.reason), e.reason?.stack));
}
