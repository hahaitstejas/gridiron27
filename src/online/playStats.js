// Anonymous play counts, website only: one row per page load saying how far that visit got and how long it played, so the
// owner can see where people quit (supabase/playstats.sql). No account, name or id that outlives the page. A browser opened
// with ?me=1 (site/visits.js) and automated browsers send nothing, and a failed send is ignored.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const EVERY = 5;

/** The Settings switch: the same browser flag ?me=1 sets (site/visits.js). A home screen app keeps its own, so it needs the switch. */
export const counted = () => { try { return !localStorage.getItem('g27.notme'); } catch { return true; } };
export const setCounted = (on) => { try { if (on) localStorage.removeItem('g27.notme'); else localStorage.setItem('g27.notme', '1'); } catch { /* no storage */ } };

/** How far a visit got: 0 opened, 1 started a game, 2 ran a play, 3 finished a drive, 4 finished a game. */
export function stepOf(session) {
  if (!session || session.humanTeams?.length === 0) return 0; // no game, or only watching the computer
  if (session.state === 'over') return 4;
  if (session.match.drives?.length) return 3;
  return session.plays ? 2 : 1;
}

export function installPlayStats(look) {
  if (typeof window === 'undefined' || import.meta.env?.MODE !== 'web' || !import.meta.env.PROD || !SUPABASE_URL) return;
  if (navigator.webdriver) return;
  const id = crypto.randomUUID();
  let step = 0, seconds = 0, mode = 'menu', sent = '';
  let frames = 0;
  const frame = () => { frames++; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  const send = () => {
    if (!counted()) return;
    let from = null; // the bio link that brought them (site/visits.js)
    try { from = localStorage.getItem('g27.from'); } catch { /* no storage */ }
    const body = JSON.stringify({ p_id: id, p_device: window.g27Phone ? 'phone' : 'computer', p_mode: mode, p_step: step, p_seconds: seconds, p_from: from });
    const key = `${mode} ${step} ${Math.floor(seconds / 60)}`; // a new step, mode or full minute
    if (key === sent) return;
    sent = key;
    fetch(`${SUPABASE_URL}/rest/v1/rpc/play_ping`, { method: 'POST', keepalive: true, headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body }).catch(() => {});
  };
  // shortcut: a game left open and untouched still counts as playing; watch for input if the minutes look too high.
  const tick = (add) => {
    try {
      const now = look();
      step = Math.max(step, stepOf(now.session)); // the final screen counts too, though it adds no time
      // Before any game: which screen they left from. In a game: " slow" under about 24 frames a second.
      if (now.playing && add) { seconds += add; mode = now.mode + (frames < add * 24 ? ' slow' : ''); } else if (!step) mode = now.mode;
      frames = 0;
      send();
    } catch { /* counting must never touch the game */ }
  };
  setInterval(() => tick(document.hidden ? 0 : EVERY), EVERY * 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { sent = ''; tick(0); } });
  tick(0);
}
