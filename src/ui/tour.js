// First-time guided tour of the home menu: a spotlight on each part and a card that says what's in it.
// Runs as a dialog (dialog.js), so the menu underneath gets no input; it drives the menu by focusing the rail.
import { open, buttons } from './dialog.js';
import { el } from './nav.js';

// [rail index on the home menu, title, text]
export const STOPS = [
  [0, 'Quick Play', 'Play one game with any two teams. How to Play is in here too, with four short lessons.'],
  [1, 'Franchise', 'Run a team for years with trades, the draft and playoffs. You can also play a career as one player.'],
  [2, 'Edit League', 'Change rosters, teams, uniforms and playbooks. Your saves are here.'],
  [3, 'Online', 'Leaderboards, friends and cloud saves. Online play is still being tested, and you don’t need an account.'],
  [4, 'Settings', 'Camera, difficulty, quarter length and controls. Set graphics to Low on a Chromebook.'],
];

/** Resolves 'lessons' when the player picks them at the end, else null (done or skipped). `show(i)` moves the menu. */
export function runTour(show) {
  return open((box, d, close) => {
    const hole = el('div.tour-hole');
    d.root.classList.add('tour');
    d.root.prepend(hole);
    let raf = 0;
    const end = (v) => { cancelAnimationFrame(raf); show(0); close(v); };
    // follow the menu every frame: it slides in when it changes, and the window can be resized
    const follow = (target) => {
      cancelAnimationFrame(raf);
      const tick = () => {
        const r = target && document.querySelector(target)?.getBoundingClientRect();
        hole.style.cssText = r ? `left:${r.left - 12}px;top:${r.top - 12}px;width:${r.width + 24}px;height:${r.height + 24}px` : 'left:50%;top:50%;width:0;height:0';
        raf = requestAnimationFrame(tick);
      };
      tick();
    };
    const page = (step, title, text, btns, { target = null, onBack }) => {
      const row = buttons(btns);
      box.replaceChildren(...[step ? el('div.tour-step', { text: step }) : null, el('div.dlg-title', { text: title }), el('div.dlg-text', { text }), row].filter(Boolean));
      d.root.classList.toggle('mid', !target);
      follow(target);
      d.nav.set([...row.children], { columns: btns.length, onBack, exact: true });
    };
    const stop = (k) => {
      if (k >= STOPS.length) return done();
      const [i, title, text] = STOPS[k];
      show(i);
      const back = () => (k ? stop(k - 1) : ask());
      page(`${k + 1} of ${STOPS.length}`, title, text, [['Next', () => stop(k + 1)], ['Back', back], ['Skip tour', () => end(null)]], { target: '.mm2-body', onBack: back });
    };
    const done = () => page(null, 'That’s the tour', 'New to the game? The lessons take about a minute each. In a game, pause to see every control.',
      [['Start lessons', () => end('lessons')], ['Done', () => end(null)]], { onBack: () => stop(STOPS.length - 1) });
    const ask = () => { show(0); page(null, 'New here?', 'Take a quick tour of the menus. It takes less than a minute.', [['Show me', () => stop(0)], ['Skip', () => end(null)]], { onBack: () => end(null) }); };
    d.start = ask;
  });
}
