// Saves the game on this device so it plays with no internet (play/sw.js), and says when that is done.
(() => {
  if (!navigator.serviceWorker) return;
  const note = document.createElement('div');
  note.style.cssText = `position:fixed;right:8px;top:8px;z-index:50;padding:6px 12px;border-radius:6px;background:#000c;color:#fff;font:600 ${window.g27Phone ? 28 : 16}px "Saira Condensed",sans-serif;pointer-events:none`;
  let timer, done = false; // a progress message can arrive after the worker is already active
  const say = (text, ms) => { note.textContent = text; document.body.append(note); clearTimeout(timer); if (ms) timer = setTimeout(() => note.remove(), ms); };
  const first = !navigator.serviceWorker.controller; // a later update downloads quietly
  navigator.serviceWorker.addEventListener('message', (e) => { if (first && !done && e.data?.offline < 100) say(`Saving for offline play: ${e.data.offline}%`); });
  navigator.serviceWorker.startMessages();
  navigator.serviceWorker.register('/play/sw.js').then((reg) => {
    const ready = () => { done = true; say('Ready to play offline', 6000); };
    if (reg.active) return ready();
    const sw = reg.installing || reg.waiting;
    sw?.addEventListener('statechange', () => {
      if (sw.state === 'activated') ready();
      else if (sw.state === 'redundant') say("Couldn't save for offline play. Check free space, then reload.", 10000);
    });
  }).catch(() => { });
  navigator.storage?.persist?.().catch(() => { });
})();
