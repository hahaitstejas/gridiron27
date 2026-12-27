import { uniformFor, UNIFORM_KINDS, UNIFORM_NAMES, UNIFORM_EXTRAS, EXTRA_NAMES } from '../data/uniforms.js';
import { el } from './nav.js';
import { logoCanvas, drawLogo, LOGO_SHAPES, LOGO_ICONS } from '../render/logo.js';
import { CONFERENCES, DIVISIONS } from '../data/teams.js';
import { pickFile, loadImage } from '../data/storage.js';
import { LEAGUE } from '../data/leagueInfo.js';
import { notice, ask } from './dialog.js';
import { teamRatings, setTeamOverall } from '../data/positions.js';
import { snapOnce, guardedBack, dropSnap } from './undoGuard.js';
import { ALT_LOGOS, ALT_LOGO_NAMES } from '../data/altLogos.js';

/** After an undo the snapshot's pictures are plain objects: drop them and load the logos' images again. */
async function reloadTeamImages(t) {
  const src = (l) => l?.dataUrl || (l?.image ? (/^(https?:|data:)/i.test(l.image) ? l.image : `/local/logos/${l.image}`) : null);
  for (const l of [t.logo, ...Object.keys(ALT_LOGOS).map((k) => t[k])]) {
    if (!l) continue;
    delete l._img;
    const s = src(l);
    if (s) l._img = await loadImage(s);
  }
}
const TEAM_KEYS = ['city', 'name', 'abbr', 'conference', 'division', 'colors', 'logo', 'helmetLogo', 'fieldLogo', 'uniforms', 'stadium'];

// Colors to cycle through with left/right (A types any hex color).
const PALETTE = ['#0b162a', '#1d2f5c', '#002244', '#003594', '#0076b6', '#4b92db', '#008e97', '#006778', '#125740', '#203731',
  '#4f2683', '#5a1414', '#97233f', '#a71930', '#c8102e', '#e31837', '#fb4f14', '#c83803', '#ffb612', '#ffc20e', '#d7a22a',
  '#b3995d', '#a5acaf', '#b0b7bc', '#ffffff', '#101820', '#000000', '#311d00', '#69be28', '#869397'];
const HEX = /^#?[0-9a-f]{6}$/i;

/**
 * League → Teams & Logos: city, name, abbreviation, colors, conference/division, play-as, and the logo
 * builder (shape, letters, colors, or an uploaded image) with a live preview.
 * ctx = { screens, teams, prefs, onBack, onChange, pickTeam }.
 */
const uniformKind = {}; // which uniform set the editor shows, per team

/** A menu row that runs fn on A (shared by the team and league editors). */
const action = (label, fn) => { const a = el('div.opt-row.action', {}, el('span.opt-label', { text: label })); a.activate = fn; return a; };

export function teamEditor(ctx, ti, focus = 0) {
  const { screens, teams, prefs } = ctx;
  const t = teams[ti];
  if (focus === 0) ORIGIN.delete(t); // a fresh visit: the team overall scales from the ratings as they are now
  screens.extraButtons = null;
  snapOnce(`team:${ti}`, t, TEAM_KEYS);
  const leave = () => guardedBack(`team:${ti}`, t, TEAM_KEYS, `the ${t.city} ${t.name}`, ctx.onBack, () => { ctx.onChange(); reloadTeamImages(t).then(() => ctx.onChange()); });
  const preview = document.createElement('canvas');
  preview.width = preview.height = 150;
  const title = el('h1');
  const bugPreview = el('div.te-bug');
  const altPreview = el('div.te-alts');
  const redraw = () => {
    const g = preview.getContext('2d');
    g.clearRect(0, 0, 150, 150);
    drawLogo(g, t.logo, 75, 75, 69);
    title.textContent = `${t.city} ${t.name}`;
    bugPreview.innerHTML = '';
    bugPreview.style.background = t.colors.primary;
    bugPreview.style.borderColor = t.colors.accent;
    bugPreview.append(logoCanvas(t.logo, 28), el('b', { text: t.abbr, style: { color: t.colors.secondary } }));
    // Alternate logos (helmet / midfield), shown only when the team has one.
    altPreview.innerHTML = '';
    for (const k of Object.keys(ALT_LOGOS)) if (t[k]?._img) altPreview.append(el('div.te-alt', {}, logoCanvas({ ...t.logo, _img: t[k]._img }, 48, false), el('small', { text: ALT_LOGO_NAMES[k].replace(' logo', '').toUpperCase() })));
  };
  const changed = () => { redraw(); ctx.onChange(); };

  const { row, textRow, colorRow, choice } = rowKit(changed);

  const rows = [
    textRow('City', t, 'city', 24),
    textRow('Team name', t, 'name', 24),
    row('Abbreviation', () => t.abbr, () => {}, async () => {
      const v = await ask('Abbreviation (2–4 letters):', t.abbr);
      if (!v || !/^[a-z0-9]{2,4}$/i.test(v.trim())) return false;
      const abbr = v.trim().toUpperCase();
      if (teams.some((o) => o !== t && o.abbr === abbr)) { notice(`${abbr} is already used by another team.`); return false; }
      if (t.logo.text === t.abbr) t.logo.text = abbr; // the default logo letters follow the abbreviation
      t.abbr = abbr;
      return true;
    }),
    choice('Conference', CONFERENCES, () => CONFERENCES[t.conference], (v) => { t.conference = CONFERENCES.indexOf(v); }),
    choice('Division', DIVISIONS, () => DIVISIONS[t.division], (v) => { t.division = DIVISIONS.indexOf(v); }),
    // Team overall (the owner's ask): every player moves the same number of points, each keeping his own strengths; repeated
    // changes in one visit scale from the ratings the team had when the editor opened, so rounding doesn't creep in.
    row('Team overall', () => { const r = teamRatings(t); return `${r.ovr} · OFF ${r.off} · DEF ${r.def}`; },
      (d) => setTeamOvr(t, teamRatings(t).ovr + d), async () => {
        const v = parseInt(await ask('Team overall (30-99):', teamRatings(t).ovr, { type: 'number', max: 2 }), 10);
        if (!(v >= 30 && v <= 99)) return false; setTeamOvr(t, v); return true; }),
    colorRow('Primary color', t.colors, 'primary'),
    colorRow('Secondary color', t.colors, 'secondary'),
    colorRow('Accent color', t.colors, 'accent'),
    el('div.dc-head', { text: 'Logo builder' }),
    choice('Logo shape', LOGO_SHAPES, () => t.logo.shape, (v) => { t.logo.shape = v; }),
    choice('Logo emblem', LOGO_ICONS, () => t.logo.icon || 'none', (v) => { t.logo.icon = v; }),
    textRow('Logo letters', t.logo, 'text', 4),
    colorRow('Logo background', t.logo, 'bg'),
    colorRow('Logo letters color', t.logo, 'fg'),
    colorRow('Logo border', t.logo, 'border'),
  ];
  // Uniforms: home, away and alternate ("rivalry") sets — jersey, pants, numbers, number outline, helmet.
  const kind = uniformKind[ti] || 'home';
  const uni = ((t.uniforms ||= {})[kind] ||= { ...uniformFor(t, kind) });
  rows.push(el('div.dc-head', { text: 'Uniforms' }),
    choice('Uniform set', UNIFORM_KINDS.map((k) => UNIFORM_NAMES[k]), () => UNIFORM_NAMES[kind], (v) => { uniformKind[ti] = UNIFORM_KINDS.find((k) => UNIFORM_NAMES[k] === v); setTimeout(() => teamEditor(ctx, ti, screens.nav.index), 0); }),
    colorRow('Jersey', uni, 'jersey'), colorRow('Pants', uni, 'pants'), colorRow('Numbers', uni, 'number'), colorRow('Number outline', uni, 'outline'), colorRow('Helmet', uni, 'helmet'),
    // Uniform creator: the details (unset ones follow the base colors).
    el('div.dc-head', { text: 'Uniform details' }),
    choice('Helmet stripe', ['Team default', 'None', 'Custom color'], () => (uni.stripe === 'none' ? 'None' : uni.stripe ? 'Custom color' : 'Team default'),
      (v) => { if (v === 'None') uni.stripe = 'none'; else if (v === 'Team default') delete uni.stripe; else if (!uni.stripe || uni.stripe === 'none') uni.stripe = t.colors.secondary; }),
    ...(uni.stripe && uni.stripe !== 'none' ? [colorRow('Helmet stripe color', uni, 'stripe')] : []),
    ...UNIFORM_EXTRAS.filter((k) => k !== 'stripe').map((k) => colorRow(EXTRA_NAMES[k], extrasView(t, uni), k)));
  // Stadium creator: name, city, capacity, roof (a dome or closed roof keeps the weather out), surface, turf shade,
  // end zone style, midfield logo, seat color. Saved in the league (team.stadium) and stadiums.csv.
  const sd = (t.stadium ||= { name: `${t.city} Stadium`, city: t.city });
  const seatsView = new Proxy(sd, { get: (o, k) => (k === 'seats' ? o.seats || t.colors.primary : o[k]) });
  const TURFS = { classic: 'Classic green', dark: 'Dark green', bright: 'Bright green', blue: 'Blue', black: 'Black' };
  const EZ = { color: 'Team color', stripes: 'Team color + stripes', plain: 'Plain turf' };
  rows.push(el('div.dc-head', { text: 'Stadium' }),
    textRow('Stadium name', sd, 'name', 32), textRow('Stadium city', sd, 'city', 24),
    row('Capacity', () => (sd.capacity ? sd.capacity.toLocaleString('en-US') : '—'), (d) => { sd.capacity = Math.max(20000, Math.min(110000, (sd.capacity || 65000) + d * 1000)); }, async () => {
      const v = parseInt(await ask('Capacity:', sd.capacity || 65000, { type: 'number', max: 6 }), 10); if (!(v > 0)) return false; sd.capacity = v; return true; }),
    choice('Roof', ['open', 'retractable', 'dome'], () => sd.roof || 'open', (v) => { sd.roof = v; }),
    choice('Surface', ['grass', 'turf'], () => (/turf|artificial/i.test(sd.surface || '') ? 'turf' : 'grass'), (v) => { sd.surface = v; }),
    choice('Turf color', Object.values(TURFS), () => TURFS[sd.turf || 'classic'], (v) => { sd.turf = Object.keys(TURFS).find((k) => TURFS[k] === v); }),
    choice('End zones', Object.values(EZ), () => EZ[sd.endzone || 'color'], (v) => { sd.endzone = Object.keys(EZ).find((k) => EZ[k] === v); }),
    choice('Midfield logo', ['On', 'Off'], () => (sd.midLogo === false ? 'Off' : 'On'), (v) => { sd.midLogo = v === 'On'; }),
    colorRow('Seat color', seatsView, 'seats'));
  rows.push(action(`Reset the ${UNIFORM_NAMES[kind].toLowerCase()} uniform to the team colors`, () => { delete t.uniforms[kind]; ctx.onChange(); teamEditor(ctx, ti, screens.nav.index); }));
  rows.push(
    action('Use team colors for the logo', () => {
      Object.assign(t.logo, { bg: t.colors.primary, fg: t.colors.secondary, border: t.colors.accent });
      teamEditor(ctx, ti, rows.length);
      ctx.onChange();
    }),
    action(t.logo.dataUrl ? 'Replace logo image…' : 'Upload a logo image…', async () => {
      const f = await pickFile('image/*', true);
      if (!f) return;
      const img = await loadImage(f.data);
      if (!img) { notice("That file couldn't be read as an image."); return; }
      t.logo.dataUrl = await shrinkImage(img, 256);
      t.logo._img = await loadImage(t.logo.dataUrl);
      changed();
      teamEditor(ctx, ti, rows.length);
    }),
  );
  if (t.logo.dataUrl || t.logo._img) rows.push(action('Remove logo image (use the built logo)', () => {
    delete t.logo.dataUrl; delete t.logo.image; t.logo._img = null;
    changed();
    teamEditor(ctx, ti, rows.length);
  }));
  // Alternate logos (UPDATE 6.1): a different picture on the helmet or at midfield than the team logo (scorebug, menus).
  for (const k of Object.keys(ALT_LOGOS)) {
    const what = ALT_LOGO_NAMES[k].toLowerCase(), at = rows.length;
    rows.push(action(t[k] ? `Replace ${what} image…` : `Upload a ${what} image (else the team logo)…`, async () => {
      const f = await pickFile('image/*', true);
      if (!f) return;
      const img = await loadImage(f.data);
      if (!img) { notice("That file couldn't be read as an image."); return; }
      const dataUrl = await shrinkImage(img, 256);
      t[k] = { dataUrl, _img: await loadImage(dataUrl) };
      changed();
      teamEditor(ctx, ti, at);
    }));
    if (t[k]) rows.push(action(`Remove ${what} (use the team logo)`, () => { delete t[k]; changed(); teamEditor(ctx, ti, at); }));
  }
  rows.push(action(prefs.home === ti ? '★ This is your team' : 'Make this my team', () => { prefs.home = ti; if (prefs.away === ti) prefs.away = (ti + 1) % teams.length; ctx.onChange(); teamEditor(ctx, ti, focus); }));
  const done = el('div.start-btn', { text: 'Done' });
  done.activate = leave;
  const items = [...rows.filter((r) => r.activate), done];
  redraw();
  screens.frame('depth-screen', title,
    el('div.te-layout', {}, el('div.te-preview', {}, preview, bugPreview, altPreview), el('div.setup-opts.card-opts', {}, rows, done)),
    el('div.setup-help', { html: '◀︎▶︎ change &nbsp; <b class="btn A">A</b> type / choose &nbsp; <b class="btn LB">LB</b>/<b class="btn RB">RB</b> team &nbsp; <b class="btn B">B</b> back' }));
  screens.nav.set(items, { columns: 1, index: Math.min(focus, items.length - 1), onBack: leave, onTab: (d) => { dropSnap(`team:${ti}`); teamEditor(ctx, (ti + d + teams.length) % teams.length); } });
}

/**
 * League → Teams & Logos → League & Conferences: league name, championship game name, the two conference
 * names and the league logo (painted at both 25-yard lines, and at midfield in the championship game).
 * ctx = the team editor's ctx (onBack returns to the team list, onChange autosaves).
 */
/** The uniform with each unset detail reading as its derived color; only a change is written to the uniform. */
const extrasView = (t, uni) => new Proxy(uni, { get: (o, k) => o[k] ?? (UNIFORM_EXTRAS.includes(k) ? defaultExtra(t, o, k) : undefined) });

/** Starting color for a uniform detail (what the renderer would derive), so the color row has something to edit. */
function defaultExtra(t, uni, k) {
  const dark = (c) => { const h = (c || '#000000').replace('#', ''); return 0.299 * parseInt(h.slice(0, 2), 16) + 0.587 * parseInt(h.slice(2, 4), 16) + 0.114 * parseInt(h.slice(4, 6), 16) < 140; };
  return { sleeves: uni.jersey, shoulders: uni.jersey, facemask: dark(uni.helmet) ? '#cfcfcf' : '#333333', socks: dark(uni.pants) ? '#f2f2f2' : t.colors.primary, gloves: t.colors.secondary, cleats: '#151515' }[k];
}

export function leagueEditor(ctx, focus = 0) {
  const { screens } = ctx;
  screens.extraButtons = null;
  const preview = document.createElement('canvas');
  preview.width = preview.height = 150;
  const title = el('h1', { text: 'League & Conferences' });
  const redraw = () => {
    const g = preview.getContext('2d');
    g.clearRect(0, 0, 150, 150);
    drawLogo(g, LEAGUE.logo, 75, 75, 69);
    [0, 1].forEach((i) => { const c = confPrev[i].getContext('2d'); c.clearRect(0, 0, 70, 70); const cl = LEAGUE.confLogos?.[i]; if (cl?._img) drawLogo(c, { shape: 'circle', text: '', _img: cl._img, dataUrl: cl.dataUrl }, 35, 35, 32); });
  };
  const confPrev = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = c.height = 70; return c; });
  const changed = () => { redraw(); ctx.onChange(); };
  const { row, textRow, colorRow, choice } = rowKit(changed);
  const confRow = (i) => row(`Conference ${i + 1} name`, () => CONFERENCES[i], () => {}, async () => {
    const v = await ask(`Conference ${i + 1} name:`, CONFERENCES[i]);
    if (!v || !v.trim()) return false;
    CONFERENCES[i] = v.trim().slice(0, 20);
    return true;
  });
  const rows = [
    textRow('League name', LEAGUE, 'name', 30),
    textRow('Championship game', LEAGUE, 'championship', 30),
    confRow(0),
    confRow(1),
    el('div.dc-head', { text: 'League logo (25-yard lines; midfield in the championship)' }),
    choice('Logo shape', LOGO_SHAPES, () => LEAGUE.logo.shape, (v) => { LEAGUE.logo.shape = v; }),
    textRow('Logo letters', LEAGUE.logo, 'text', 4),
    colorRow('Logo background', LEAGUE.logo, 'bg'),
    colorRow('Logo letters color', LEAGUE.logo, 'fg'),
    colorRow('Logo border', LEAGUE.logo, 'border'),
    action(LEAGUE.logo.dataUrl ? 'Replace logo image…' : 'Upload a logo image…', async () => {
      const f = await pickFile('image/*', true);
      if (!f) return;
      const img = await loadImage(f.data);
      if (!img) { notice("That file couldn't be read as an image."); return; }
      LEAGUE.logo.dataUrl = await shrinkImage(img, 256); delete LEAGUE.logo.image;
      LEAGUE.logo._img = await loadImage(LEAGUE.logo.dataUrl);
      changed();
      leagueEditor(ctx, rows.length);
    }),
  ];
  if (LEAGUE.logo.dataUrl || LEAGUE.logo.image) rows.push(action('Remove logo image (use the built logo)', () => {
    delete LEAGUE.logo.dataUrl; delete LEAGUE.logo.image; LEAGUE.logo._img = null;
    changed();
    leagueEditor(ctx, rows.length);
  }));
  // Conference logos: uploaded images shown in the end zones next to the team name (else an initials badge).
  rows.push(el('div.dc-head', { text: 'Conference logos (end zones)' }));
  LEAGUE.confLogos ||= [null, null];
  [0, 1].forEach((i) => {
    const has = !!(LEAGUE.confLogos[i]?.dataUrl || LEAGUE.confLogos[i]?.image);
    rows.push(action(`${CONFERENCES[i]}: ${has ? 'replace logo image…' : 'upload a logo image…'}`, async () => {
      const f = await pickFile('image/*', true);
      if (!f) return;
      const img = await loadImage(f.data);
      if (!img) { notice("That file couldn't be read as an image."); return; }
      const dataUrl = await shrinkImage(img, 256);
      LEAGUE.confLogos[i] = { dataUrl, _img: await loadImage(dataUrl) };
      changed();
      leagueEditor(ctx, screens.nav.index);
    }));
    if (has) rows.push(action(`${CONFERENCES[i]}: remove logo image`, () => { LEAGUE.confLogos[i] = null; changed(); leagueEditor(ctx, screens.nav.index); }));
  });
  const done = el('div.start-btn', { text: 'Done' });
  done.activate = ctx.onBack;
  const items = [...rows.filter((r) => r.activate), done];
  redraw();
  screens.frame('depth-screen', title,
    el('div.te-layout', {}, el('div.te-preview', {}, preview, el('div', { style: { display: 'flex', gap: '10px', justifyContent: 'center' } }, ...confPrev)), el('div.setup-opts.card-opts', {}, rows, done)),
    el('div.setup-help', { html: '◀︎▶︎ change &nbsp; <b class="btn A">A</b> type / choose &nbsp; <b class="btn B">B</b> back' }));
  screens.nav.set(items, { columns: 1, index: Math.min(focus, items.length - 1), onBack: ctx.onBack });
}

const ORIGIN = new WeakMap(); // team -> its players' ratings / overalls when the team overall was first changed
function setTeamOvr(t, target) {
  const keep = (ORIGIN.has(t) && ORIGIN.get(t).roster === t.roster.length) ? ORIGIN.get(t) : { roster: t.roster.length, p: new Map(t.roster.map((p) => [p, { r: { ...p.ratings }, o: p.ovr }])) };
  ORIGIN.set(t, keep);
  for (const [p, b] of keep.p) { Object.assign(p.ratings, b.r); p.ovr = b.o; }
  setTeamOverall(t, target);
}

/** Option-row builders shared by the team and league editors (◀▶ change, A types / chooses). */
function rowKit(changed) {
  const row = (label, get, spin, onType) => {
    const val = el('span.opt-val');
    const r = el('div.opt-row', {}, el('span.opt-label', { text: label }), val);
    const draw = () => { val.innerHTML = `◀︎ ${get()} ▶︎`; };
    r.spin = (d) => { spin(d); draw(); changed(); };
    r.activate = async () => { if (await onType()) { draw(); changed(); } };
    draw();
    return r;
  };
  const textRow = (label, obj, key, max) => row(label, () => obj[key] || '—', () => {}, async () => {
    const v = await ask(`${label}:`, obj[key] || '');
    if (v === null || !v.trim()) return false;
    obj[key] = v.trim().slice(0, max);
    return true;
  });
  const pick = (list, cur, d) => list[(Math.max(0, list.indexOf(cur)) + d + list.length) % list.length];
  const swatch = (c) => `<i class="te-swatch" style="background:${c}"></i>${c}`;
  const colorRow = (label, obj, key, after = () => {}) => row(label, () => swatch(obj[key]), (d) => { obj[key] = pick(PALETTE, obj[key], d); after(); }, async () => {
    const v = await ask(`${label} (hex color like #c83803):`, obj[key]);
    if (!v || !HEX.test(v.trim())) return false;
    obj[key] = (v.trim().startsWith('#') ? '' : '#') + v.trim().toLowerCase();
    after();
    return true;
  });
  const choice = (label, list, get, set) => row(label, () => get(), (d) => set(pick(list, get(), d)), () => { set(pick(list, get(), 1)); return true; });

  return { row, textRow, colorRow, choice };
}

/** Downscale an uploaded image so saves stay small (PNG data URL, longest side <= max). */
async function shrinkImage(img, max) {
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
