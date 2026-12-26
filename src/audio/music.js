// Recorded music (CC0, src/assets/CREDITS.md): rap in the menus, marching band hits in a game. The band is quiet once the
// ball is live. Plain <audio> elements; a volume of 0 pauses them, so the player's own music can play instead.

const urls = import.meta.glob('../assets/music/*.mp3', { query: '?url', import: 'default', eager: true });
const url = (name) => urls[`../assets/music/${name}.mp3`];
const RAP_TRACKS = 8;
// Which band clips fit which moment.
const CUES = { touchdown: [1, 7], score: [8], stop: [4], third: [5, 6], between: [2, 3], intro: [1] };

let vols = { menu: 0.56, band: 0.56 };
// No recorded music on phones at all (the owner, Dec 26): nothing is played, so no mp3 is ever fetched.
const NONE = () => typeof Audio === 'undefined' || !!globalThis.g27Phone;
let rap = null, band = null;
let track = -1, retry = 0, wasLive = false, fading = false, queued = null;

export function setMusicVolumes(p = {}) {
  const master = p.volume ?? 0.8;
  vols = { menu: master * (p.menuMusic ?? 0.7), band: master * (p.bandMusic ?? 0.7) };
  if (rap) rap.volume = vols.menu;
  if (band) band.volume = vols.band;
}

const play = (el) => el.play().catch(() => { retry = 1; }); // the browser waits for a first key, click or button

function nextRap() {
  track = track < 0 ? Math.floor(Math.random() * RAP_TRACKS) : (track + 1) % RAP_TRACKS;
  rap.src = url(`rap${track + 1}`);
}

/** A band moment (a key of CUES). A tune already playing is left to finish unless `cut`. False = the band is off. */
export function bandCue(kind, cut = true) {
  if (!vols.band || NONE()) return false;
  if (wasLive) { queued = kind; return true; } // a pick or a score: the band waits for the whistle
  band ??= new Audio();
  if (!cut && !band.paused && !band.ended) return true;
  const list = CUES[kind];
  band.src = url(`band${list[Math.floor(Math.random() * list.length)]}`);
  band.volume = vols.band; fading = false;
  play(band);
  return true;
}

/** Every frame. `menus`: out of a game. `live`: the ball is in play. `paused`: the game is paused. */
export function updateMusic(dt, { menus, live, paused }) {
  if (NONE()) return;
  retry = Math.max(0, retry - dt);
  const wantRap = menus && vols.menu > 0 && !document.hidden;
  if (wantRap) {
    if (!rap) { rap = new Audio(); rap.volume = vols.menu; rap.addEventListener('ended', () => { nextRap(); play(rap); }); nextRap(); }
    if (rap.paused && !retry) play(rap);
  } else if (rap && !rap.paused) { rap.pause(); nextRap(); } // back in the menus: a new song
  const snapped = live && !wasLive;
  wasLive = live;
  if (menus) queued = null;
  else if (queued && !live) { const k = queued; queued = null; bandCue(k); }
  if (!band) return;
  if (snapped) fading = true;
  if (menus || !vols.band) { band.pause(); band.currentTime = 0; fading = false; return; }
  if (fading) {
    band.volume = Math.max(0, band.volume - dt * 1.5);
    if (!band.volume) { band.pause(); band.currentTime = 0; fading = false; }
  }
  if (paused || document.hidden) { if (!band.paused) { band.pause(); band.held = true; } }
  else if (band.held) { band.held = false; if (band.currentTime) play(band); }
}

// A hidden tab stops the frame loop, not the sound.
globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) { rap?.pause(); if (band && !band.paused) { band.pause(); band.held = true; } } });
