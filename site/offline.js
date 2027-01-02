// Saves the game on this device so it plays with no internet (play/sw.js), and says when that is done.
(() => {
  if (!navigator.serviceWorker) return;
  const note = document.createElement('div');
  note.style.cssText = `position:fixed;right:8px;top:8px;z-index:50;padding:6px 12px;border-radius:6px;background:#000c;color:#fff;font:600 ${window.g27Phone ? 28 : 16}px "Saira Condensed",sans-serif;pointer-events:none`;
  let timer, state = 'Not saved yet'; // Settings → Play offline shows this
  const say = (text, ms) => { note.textContent = text; document.body.append(note); clearTimeout(timer); if (ms) timer = setTimeout(() => note.remove(), ms); };
  const first = !navigator.serviceWorker.controller; // a later update downloads quietly
  const ready = () => { state = 'Saved on this device'; say('Ready to play offline', 6000); };
  // The worker looks through the saved files and answers whether they are all there.
  const check = (reg) => { if (state !== 'Saved on this device') state = 'Checking'; reg.active.postMessage('check'); };
  const failed = () => { state = 'Not saved'; say("Couldn't save for offline play. Check free space, then try again in Settings.", 10000); };
  // (A progress message can arrive after the worker is already active.)
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.saved !== undefined) return e.data.saved ? ready() : failed();
    if (!first || state === 'Saved on this device' || !(e.data?.offline < 100)) return;
    state = `Saving ${e.data.offline}%`;
    say(`Saving for offline play: ${e.data.offline}%`, 10000);
  });
  navigator.serviceWorker.startMessages();
  const save = () => navigator.serviceWorker.register('/sw.js').then((reg) => {
    const done = async () => {
      check(reg);
      // The first version's worker only covered /play/: gone once this one has the files.
      for (const old of await navigator.serviceWorker.getRegistrations()) if (new URL(old.scope).pathname === '/play/') old.unregister();
    };
    if (reg.active) return done();
    const sw = reg.installing || reg.waiting;
    sw?.addEventListener('statechange', () => { if (sw.state === 'activated') done(); else if (sw.state === 'redundant') failed(); });
  }).catch(async () => { // offline, an older worker may hold the game already: ask it before saying the save failed
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg?.active) check(reg); else failed();
  });
  window.g27Offline = { state: () => state, save };
  save();
  navigator.storage?.persist?.().catch(() => { });
})();
