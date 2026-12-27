// Cloudflare Web Analytics (no cookies; the token is public), loaded here so some visits can be left out: open any page once
// with ?me=1 and that browser stops counting (?me=0 counts it again). Automated browsers never count.
(() => {
  let mine = false;
  try {
    const me = new URLSearchParams(location.search).get('me');
    if (me === '1') localStorage.setItem('g27.notme', '1');
    if (me === '0') localStorage.removeItem('g27.notme');
    mine = !!localStorage.getItem('g27.notme');
  } catch { mine = /[?&]me=1\b/.test(location.search); }
  if (mine || navigator.webdriver) return;
  const s = document.createElement('script');
  s.type = 'module';
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  s.dataset.cfBeacon = '{"token": "eda00b4d160942df91f29cabfe13ad58"}';
  document.body.append(s);
})();
