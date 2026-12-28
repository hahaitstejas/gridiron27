// First-time guided tour: a spotlight on each part of the home menu, then into How to Play, with a card that says what's there.
// Runs as a dialog (dialog.js), so the menu underneath gets no input; it drives the menu by focusing the rail.
import { open, buttons } from './dialog.js';
import { el } from './nav.js';

// [rail index on the home menu, title, text]
export const STOPS = [
  [null, 'The goal', 'Get the ball into the other end zone. You get 4 tries, called downs, to gain 10 yards. Cross the yellow line and you get 4 more.'],
  [null, 'Calling a play', 'Before each snap you pick one of three cards. A run is steady, a short pass is quick, a long pass is a gamble. On 4th down, kick unless you only need a yard or so.'],
  [0, 'Quick Play', 'Play one game with any two teams. How to Play is in here too, with four short lessons.'],
  [1, 'Franchise', 'Run a team for years with trades, the draft and playoffs. You can also play a career as one player.'],
  [2, 'Edit League', 'Change rosters, teams, uniforms and playbooks. Your saves are here.'],
  [3, 'Online', 'Quick Match, leagues, friends, leaderboards and cloud saves. Online play is still being tested, and you don’t need an account.'],
  [4, 'Settings', 'Camera, difficulty, quarter length and controls. Set graphics to Low on a Chromebook.'],
];

/**
 * `show(i)` moves the home menu, `lessons()` opens How to Play, `menu()` goes back home. Resolves 'lesson' when the player
 * starts the first lesson at the end (How to Play is still on screen), else null.
 */
export function runTour({ show, lessons, menu }) {
  return open((box, d, close) => {
    const hole = el('div.tour-hole');
    d.root.classList.add('tour');
    d.root.prepend(hole);
    let raf = 0;
    let inLessons = false;
    const home = () => { if (inLessons) { inLessons = false; menu(); } };
    const end = (v) => { cancelAnimationFrame(raf); if (!v) { home(); show(0); } close(v); };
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
    const page = (step, title, text, btns, { target = null, low = false, onBack }) => {
      const row = buttons(btns);
      box.replaceChildren(...[step ? el('div.tour-step', { text: step }) : null, el('div.dlg-title', { text: title }), el('div.dlg-text', { text }), row].filter(Boolean));
      d.root.classList.toggle('mid', !target);
      d.root.classList.toggle('low', low);
      follow(target);
      d.nav.set([...row.children], { columns: btns.length, onBack, exact: true });
    };
    const stop = (k) => {
      if (k >= STOPS.length) return howTo();
      home();
      // no lessons = the phone version, where that tab is Career only
      const [i, title, text] = !lessons && STOPS[k][0] === 1 ? [1, 'Career', 'Make a rookie and play only as that player, game after game.'] : STOPS[k];
      show(i ?? 0);
      const back = () => (k ? stop(k - 1) : ask());
      page(`${k + 1} of ${STOPS.length}`, title, text, [['Next', () => stop(k + 1)], ['Back', back], ['Skip tour', () => end(null)]], { target: i === null ? null : '.mm2-body', onBack: back });
    };
    const howTo = () => {
      if (!lessons) return end(null); // the phone version has this one closed
      inLessons = true; lessons();
      const back = () => stop(STOPS.length - 1);
      page('Last stop', 'How to Play', 'New to the game? Start here. Each lesson takes about a minute. In a game, pause to see every control.',
        [['Start', () => end('lesson')], ['Done', () => end(null)], ['Back', back]], { target: '.drill-grid', low: true, onBack: back });
    };
    const ask = () => { show(0); page(null, 'New here?', 'Take a quick tour of the menus. It takes less than a minute.', [['Show me', () => stop(0)], ['Skip', () => end(null)]], { onBack: () => end(null) }); };
    d.start = ask;
  });
}
