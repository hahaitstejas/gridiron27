import { updateTricks, lateralArrived } from './tricks.js';
import { GOAL_X, END_X, HALF_WIDTH, HASH_Z, BALL_CARRY_HEIGHT } from '../core/constants.js';
import { needsRest, energyOf } from '../game/fatigue.js';
import { clamp, wrapAngle } from '../core/math.js';
import { makeSimPlayer } from './entities.js';
import { integrate, resolveCollisions, keepOffBodies, overLegs, steerRound, faceToward } from './movement.js';
import { updateBlocking } from './blocking.js';
import { updateBallFlight, updatePendingThrow } from './passing.js';
import { updateTackles, updateMoves, updateWrap, startMove, pileOnBall } from './tackling.js';
import { closeTackleLog } from './tackleStyle.js';
import { updateAnimations } from './anim.js';
import { getDefFormation, motionVia, playFormation } from '../data/playbook.js';
import { fbFallback, fallbackOrder, frontLists, DEPTH_SLOTS } from '../data/depthChart.js';
import { ROUTES } from '../data/routes.js';
import { runOffenseAI, readCreep } from '../ai/offense.js';
import { runDefenseAI, assignDefense, alignMan, disguiseAlign, frontAlign, blitzAlign } from '../ai/defense.js';
import { applyHuman } from './human.js';
import { setupSpecialSnap, updateSpecial, newMeter, METER_MAX, kickSpot, fgCoast, fgWall, dynamicKickoff } from './kicking.js';
import { feetAt } from './contact.js';
import { incomplete } from './passing.js';
import { addFoul, foulRate, applyReturnFoul } from './fouls.js';
import { WEATHER_MODS } from '../game/weather.js';

export const KICK_PLAYS = new Set(['kickoff', 'punt', 'fg']);

const OL_SLOTS = new Set(['LT', 'LG', 'C', 'RG', 'RT']);
// Ratings that fade as a player tires (see game/fatigue.js).
const TIRING = new Set(['speed', 'acceleration', 'agility', 'strength', 'passRush', 'blockShed', 'breakTackle', 'tackling', 'runBlock', 'passBlock']);
export const MAX_PLAY_TIME = 40;
const ROUTE_TASKS = new Set(['route', 'catch', 'escort']), IN_Z = HALF_WIDTH - 0.3; // stayIn: his feet stay inside the line

/**
 * Simulates a single scrimmage play from the snap to the whistle. Pure logic: no rendering,
 * no DOM, deterministic for a given RNG seed + inputs. Produces `result` when the play ends.
 */
export class PlaySim {
  constructor(cfg) {
    this.cfg = cfg;
    this.rng = cfg.rng;
    this.offIdx = cfg.offIdx;
    this.defIdx = 1 - cfg.offIdx;
    this.teams = cfg.teams; // [team0, team1] with roster + depth
    this.dir = cfg.dir; // offense attacks toward +x (1) or -x (-1)
    this.losX = cfg.losX;
    this.ballZ = clamp(cfg.ballZ ?? 0, -HASH_Z, HASH_Z);
    this.offPlay = cfg.offPlay;
    this.defPlay = cfg.defPlay;
    this.humanTeam = cfg.humanTeam ?? null;
    this.lockId = -1; // career mode: the human's one player (set by the session), no switching
    this.manual = -1; // ...and a route of his that only the stick runs
    // Local 2-player: every human team has its own controlled player (controlled[team]); `humanTeam`
    // is the team whose context the human-control code is running in (see withHuman()).
    this.humanTeams = cfg.humanTeams || (this.humanTeam !== null ? [this.humanTeam] : []);
    this.controlled = {};
    this.camDir = cfg.camDir ?? this.dir;
    this.boost = cfg.boost || [0, 0];
    this.energy = cfg.energy || null; // [Map, Map] roster id -> 0..1 (game/fatigue.js)
    this.subRelax = cfg.subRelax || 0; // big moments: starters stay in longer
    this.difficulty = cfg.difficulty || null;
    this.sliders = cfg.sliders || null; // [team0, team1] gameplay sliders, 0..100 (50 = default)
    this.firstDownX = cfg.firstDownX ?? null;
    this.down = cfg.down ?? 0; // 1-4 on scrimmage plays (the CPU QB throws to the sticks on 3rd / 4th down)
    this.defAdj = cfg.defAdj || null; // pre-snap coverage call: { cover: 'press'|'off', shade: 'in'|'out' }
    this.motion = null; // a player in pre-snap motion (startMotion)
    this.weather = cfg.weather || null; // { type, wind: {x, z}, time } (game/weather.js)
    this.wx = WEATHER_MODS[this.weather?.type] || {};
    this.wind = this.weather?.wind || { x: 0, z: 0 };
    // Field: 'turf' is a step faster; rain and snow make it slick (snow on grass the worst).
    this.surface = cfg.surface || 'grass';
    const wet = this.weather?.type === 'rain' ? 1 : this.weather?.type === 'snow' ? 1.6 : 0;
    this.slick = wet * (this.surface === 'turf' ? 0.7 : 1);

    this.t = 0;
    this.state = 'presnap';
    this.events = [];
    this.players = [];
    this.engagements = [];
    this.injuries = []; // players hurt on this play (tackling.js)
    this.possTeam = this.offIdx;
    this.passThrown = false;
    this.pendingThrow = null;
    this.qbCrossed = false;
    this.handedOff = false;
    this.ballLiveRun = false; // a runner has the ball (handoff, catch, scramble, turnover)
    this.result = null;
    this.deadT = 0;
    this.stats = { passer: null, target: null, receiver: null, rusher: null, tackler: null, assist: null, airYards: 0, catchX: null, catchZ: null };
    this.ball = { state: 'presnap', x: 0, y: 0.15, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, carrier: -1, t: 0, T: 0, kind: '', spin: 0, resolved: false, intended: -1, target: null };
    this.setup();
  }

  // ---- coordinate helpers (offense frame) ----
  toWorld(down, lat) { return { x: this.losX + this.dir * down, z: this.ballZ + this.dir * lat }; }
  toLocal(x, z) { return { down: (x - this.losX) * this.dir, lat: (z - this.ballZ) * this.dir }; }
  teamDir(team) { return team === this.offIdx ? this.dir : -this.dir; }
  R(p, key) { return clamp((p.r[key] ?? 40) + this.boost[p.team] - (p.fatigue && TIRING.has(key) ? p.fatigue : 0) - (this.wx[key] || 0), 0, 115); }
  emit(type, data = {}) { this.events.push({ type, t: this.t, ...data }); }
  carrier() { return this.ball.state === 'held' ? this.players[this.ball.carrier] : null; }
  offense() { return this.players.filter((p) => p.team === this.offIdx); }
  defense() { return this.players.filter((p) => p.team === this.defIdx); }
  bySlot(team, slot) { return this.players.find((p) => p.team === team && p.slot === slot); }
  isHumanControlled(p) { return (this.controlled[p.team] === p.id && this.humanTeams.includes(p.team)) || (p.id === this.coopId && p.team === this.coopTeam); }
  isHuman(team) { return this.humanTeams.includes(team); }
  /** Gameplay slider for a team as -1..1 (0 = default). */
  sl(team, key) { const v = this.sliders?.[team]?.[key]; return v === undefined ? 0 : (v - 50) / 50; }
  get controlledId() { return this.humanTeam === null ? -1 : this.controlled[this.humanTeam] ?? -1; }
  set controlledId(id) { if (this.humanTeam !== null) this.controlled[this.humanTeam] = id; }
  /** Run fn with `team` as the current human (2-player: each human's input runs in their own context). */
  withHuman(team, fn) {
    const prev = this.humanTeam;
    this.humanTeam = team;
    try { return fn(); } finally { this.humanTeam = prev; }
  }
  /** One human's controller frame: `input` is either a frame (single player) or { perTeam: true, 0: f, 1: f }. */
  inputFor(input, team) {
    if (!input) return null;
    if (input.perTeam) return input[team] || null;
    return team === this.humanTeam ? input : null;
  }

  setup() {
    const offF = playFormation(this.offPlay);
    const defF = getDefFormation(this.defPlay.formation);
    if (!offF || !defF) throw new Error(`Missing formation ${this.offPlay.formation} / ${this.defPlay.formation}`);
    this.place(offF, this.offIdx, 'O');
    this.place(defF, this.defIdx, 'D');
    this.alignDefense(defF);
    alignMan(this);
    disguiseAlign(this);
    frontAlign(this);
    blitzAlign(this);
    // Whatever the alignment rules said, nobody lines up behind his own end line.
    for (const d of this.defense()) {
      const l = this.toLocal(d.x, d.z);
      if (l.down > this.roomDeep()) { const w = this.toWorld(Math.max(1, this.roomDeep()), l.lat); d.x = w.x; d.z = w.z; }
    }
    // Two alignment rules can stack defenders on one spot: they stood merged until the snap, then popped apart in a tick.
    { const D = this.defense(); for (let k = 0; k < 4; k++) resolveCollisions(D); for (const d of D) if (d.alignX !== undefined) { d.alignX = d.x; d.alignZ = d.z; } }
    const oFace = this.dir > 0 ? 0 : Math.PI;
    for (const p of this.players) {
      p.facing = p.pfacing = p.side === 'O' ? oFace : oFace + Math.PI;
      p.px = p.x; p.pz = p.z;
      p.alignX = p.x; p.alignZ = p.z;
      p.lookSlot = p.team === this.offIdx ? FAKE_LOOK[this.offPlay.fake]?.[p.slot] : undefined; // a fake's men stand like the kick's
      p.anim = stanceFor(p);
    }
    const c = this.bySlot(this.offIdx, 'C');
    this.ball.x = this.ball.px = this.losX;
    this.ball.z = this.ball.pz = this.ballZ;
    this.ball.y = this.ball.py = 0.15;
    this.ball.carrier = c ? c.id : -1;
    this.computeIcons();
    this.isKick = KICK_PLAYS.has(this.offPlay.type);
    if (this.isKick && this.offPlay.type === 'kickoff') { this.ball.state = 'tee'; this.ball.carrier = -1; this.ball.y = 0.25; }
    for (const t of this.humanTeams) this.withHuman(t, () => this.pickControlled());
    this.pickCoop();
  }

  /**
   * Local co-op (two humans on one team, cfg.coop): player 2 gets his own man. On offense the first read (a receiver
   * whose route he can freelance; the QB is player 1's), on defense a linebacker / safety away from player 1's man.
   * Not on kicks.
   */
  pickCoop() {
    this.coopTeam = this.cfg.coop && this.humanTeam !== null ? this.humanTeam : null;
    this.coopId = -1;
    if (this.coopTeam === null || this.isKick) return;
    const t = this.coopTeam, mine = this.controlled[t];
    if (t === this.offIdx) {
      const read = (this.offPlay.read || []).map((s) => this.bySlot(t, s)).find((p) => p && p.id !== mine && p.slot !== 'QB');
      const any = this.offense().find((p) => p.id !== mine && !OL_SLOTS.has(p.slot) && p.slot !== 'QB');
      this.coopId = (read || any)?.id ?? -1;
    } else {
      const order = ['MLB', 'FS', 'SS', 'ROLB', 'LOLB', 'NB'];
      const p = order.map((s) => this.bySlot(t, s)).find((q) => q && q.id !== mine);
      this.coopId = p?.id ?? -1;
    }
  }

  /** Run fn as player 2 of a co-op team (his controlled player stands in for player 1's for the duration). */
  withCoop(fn) {
    const t = this.coopTeam, save = this.controlled[t], prevH = this.humanTeam;
    this.controlled[t] = this.coopId; this.humanTeam = t;
    try { fn(); } finally {
      const now = this.controlled[t];
      this.coopId = now === save ? this.coopId : now; // a B switch onto player 1's man doesn't take it from him
      this.controlled[t] = save; this.humanTeam = prevH;
    }
  }

  /** The human's starting player: kicker/returner on kicks, QB on offense, a defender on defense. */
  pickControlled() {
    const fgYards = this.offPlay.type === 'fg' || this.offPlay.fake === 'fg' ? 67 - this.losX * this.dir : null; // spot 7 behind the line to the posts
    if (this.isKick) {
      if (this.humanTeam === this.offIdx) {
        this.meter = newMeter(fgYards);
        if (this.cfg.iced) this.meter.fall = 1.12;
        if (fgYards !== null) this.meter.speed = Math.min(METER_MAX, this.meter.speed * (this.cfg.nerve || 1));
        this.meter.wob = Math.min(0.014, Math.hypot(this.wind.x, this.wind.z) * 0.0015); // JG8: the needle wobbles in a strong wind
        this.kickAim = 0; this.kickLoft = 0;
        this.controlledId = this.bySlot(this.offIdx, this.offPlay.type === 'punt' ? 'P' : 'K')?.id ?? -1;
      } else if (this.humanTeam === this.defIdx) {
        // Field goals: you're the edge rusher coming off the end of the line (B8), diving (X) across the kick.
        this.controlledId = (this.bySlot(this.defIdx, 'KR') || this.bySlot(this.defIdx, 'PR') || this.bySlot(this.defIdx, 'B8') || this.bySlot(this.defIdx, 'B9') || this.defense()[0]).id;
      }
    } else if (this.humanTeam === this.offIdx) {
      this.controlledId = this.bySlot(this.offIdx, 'QB')?.id ?? -1;
      // A fake punt / field goal (the owner, Dec 16): the same kick meter at the line and the ring on the kicker, so nothing gives it
      // away; the meter only times the snap (session.snap hands the human the QB).
      if (this.offPlay.fake) { this.meter = newMeter(fgYards); this.kickAim = 0; this.kickLoft = 0; this.controlledId = this.bySlot(this.offIdx, this.offPlay.fake === 'punt' ? 'P' : 'K')?.id ?? this.controlledId; }
    } else if (this.humanTeam === this.defIdx && this.offPlay.fake) {
      this.controlledId = (this.bySlot(this.defIdx, 'PR') || this.bySlot(this.defIdx, 'B8') || this.bySlot(this.defIdx, 'B9') || this.defense()[0]).id;
    } else if (this.humanTeam === this.defIdx) this.controlledId = this.defaultDefender();
  }

  place(formation, teamIdx, side) {
    const team = this.teams[teamIdx];
    // Injured players are unavailable: treat them as already on the field.
    const used = new Set(this.cfg.unavailable?.[teamIdx] || []);
    const byId = new Map(team.roster.map((p) => [p.id, p]));
    // Depth-chart slot if there is one, else players of that position by overall (special teams
    // use position groups like DE/OLB). Never pull the starting QB onto special teams.
    const qb1 = team.depth.QB?.[0];
    // Nor the starting back on a kicking or return unit, unless the owner's chart has him first at that very return spot.
    const rb1 = KICK_PLAYS.has(this.offPlay.type) ? team.depth.HB?.[0] : undefined;
    const rbOK = (id, fp) => id !== rb1 || ((fp.p === 'KR' || fp.p === 'PR') && team.depth[fp.p]?.[0] === id);
    const byPos = (pos) => team.roster.filter((p) => p.pos === pos).sort((a, b) => b.ovr - a.ovr).map((p) => p.id);
    // No (healthy) fullback AND nobody healthy on the FB depth chart: the 3rd/4th tight end lines up there before a
    // halfback does (depthChart.js fbFallback). The owner's chart always wins (Dec 2026: a TE / HB he put at FB used to
    // be ignored whenever the roster had no listed FB, and someone outside his top 3 played).
    const noFB = !team.roster.some((p) => p.pos === 'FB' && !used.has(p.id)) && !(team.depth.FB || []).some((id) => byId.has(id) && !used.has(id));
    // A 3-4 team in a four-man front: its edge OLBs play end (depthChart.js frontLists).
    const front = side === 'D' ? frontLists(team, formation) : null;
    // Career backup's drive (session.spell): he goes to the front of his position's order, ahead of the situational men.
    const spelled = KICK_PLAYS.has(this.offPlay.type) ? undefined : this.cfg.spell?.[teamIdx];
    const spells = (fp) => spelled !== undefined && byId.get(spelled)?.pos === (DEPTH_SLOTS[fp.p]?.[0] || fp.p);
    // Situational depth spots (depthChart.js): their man is picked first, so a WR1 the owner put at SLWR plays the slot and
    // the next receiver takes his outside spot. An empty spot or a no-huddle keep leaves the normal pick.
    const pre = new Map();
    for (const fp of formation.players) {
      const s = this.specialist(fp, side, formation), keep = this.cfg.keep?.[teamIdx]?.[fp.s];
      if (!s || (spells(fp) && fp.d === 0) || (keep !== undefined && byId.has(keep) && !used.has(keep))) continue;
      const id = (team.depth[s] || []).find((x) => byId.has(x) && !used.has(x) && x !== qb1);
      if (id !== undefined) { pre.set(fp, id); used.add(id); }
    }
    // The kicker is claimed before his holder: with no punter the holder took him and a halfback attempted the field goal.
    const foot = formation.players.find((fp) => fp.s === 'K'), footId = foot && team.depth.K?.[0];
    if (foot && !pre.has(foot) && byId.has(footId) && !used.has(footId)) { pre.set(foot, footId); used.add(footId); }
    for (const fp of formation.players) {
      let src = fp.p === 'FB' && noFB ? fbFallback(team, used) : front?.[fp.p] || team.depth[fp.p] || byPos(fp.p);
      if (spells(fp)) src = [spelled, ...src.filter((id) => id !== spelled)];
      // Never the starting QB on another spot, and no quarterback returning kicks.
      const list = src.filter((id) => byId.has(id) && rbOK(id, fp)).filter((id) => fp.p === 'QB' || (id !== qb1 && !((fp.p === 'KR' || fp.p === 'PR') && byId.get(id)?.pos === 'QB')));
      let rp = null;
      // No-huddle: the same eleven stay on the field (nobody had time to sub).
      const keep = this.cfg.keep?.[teamIdx]?.[fp.s];
      if (keep !== undefined && byId.has(keep) && !used.has(keep)) rp = byId.get(keep);
      if (!rp && pre.has(fp)) rp = byId.get(pre.get(fp));
      // Rotation: a tired player at this spot sits if someone fresher further down the depth chart can go.
      const rotate = this.energy && !KICK_PLAYS.has(this.offPlay.type);
      const tired = (id) => rotate && byId.has(id) && needsRest(this.energy, teamIdx, byId.get(id), this.subRelax);
      for (let i = fp.d; i < list.length && !rp; i++) {
        if (used.has(list[i])) continue;
        if (tired(list[i]) && list.slice(i + 1).some((id) => !used.has(id) && !tired(id))) continue;
        rp = byId.get(list[i]);
      }
      for (let i = 0; i < list.length && !rp; i++) if (!used.has(list[i])) rp = byId.get(list[i]);
      // The depth chart ran dry (injuries): the closest fit by archetype (a back → WR / TE, never a QB).
      if (!rp) { const id = fallbackOrder(team, fp.p, used).find((x) => rbOK(x, fp)); if (id !== undefined && (fp.p === 'QB' || id !== qb1)) rp = byId.get(id); }
      if (!rp) rp = team.roster.find((p) => !used.has(p.id) && !['QB', 'K', 'P'].includes(p.pos));
      if (!rp) rp = team.roster.find((p) => !used.has(p.id) && p.id !== qb1 && !['K', 'P', 'LS'].includes(p.pos));
      if (!rp) rp = team.roster.find((p) => !used.has(p.id));
      used.add(rp.id);
      const sp = makeSimPlayer(this.players.length, rp, teamIdx, side, fp.s);
      // Ability goals: a trait whose in-game goal isn't met yet stays off (cfg.traitOn from the session).
      if (this.cfg.traitOn && sp.traits.length) sp.traits = sp.traits.filter((id) => this.cfg.traitOn(teamIdx, rp.id, id));
      if (this.surface === 'turf') sp.maxSpeed *= 1.012; // fast track
      if (this.energy) {
        // Tired legs: a step slower, and weaker at the point of attack.
        const e = energyOf(this.energy, teamIdx, rp.id);
        sp.energy = e;
        sp.fatigue = (1 - e) * 14;
        sp.maxSpeed -= (1 - e) * 0.9;
        sp.accel -= (1 - e) * 1.2;
      }
      // Backed up near the goal line: nobody lines up behind the end line (shallower punter/QB).
      let down = fp.at[0];
      if (side === 'O') {
        const room = (this.losX * this.dir + END_X - 0.8); // yards from the LOS back to the end line
        if (-down > room) down = -room;
      } else {
        // Defense near its own goal: deep players line up inside the end zone, not past the end line.
        const room = END_X - this.losX * this.dir - 1.5;
        if (down > room) down = Math.max(1, room);
      }
      // The dynamic kickoff's lines are painted ones (their 40, their 35-30): they stay put when the kick is from the 20 after a safety.
      if (fp.s !== 'K' && dynamicKickoff(this)) down += -15 - this.losX * this.dir;
      const w = this.toWorld(down, fp.at[1]);
      sp.x = w.x;
      sp.z = clamp(w.z, -HALF_WIDTH + 1, HALF_WIDTH - 1);
      sp.at = fp.at;
      sp.align = fp.align;
      this.players.push(sp);
    }
  }

  /** The situational depth slot (3DRB, SLWR, NB, KOS, ...) that fills formation spot `fp` on this snap, or null. */
  specialist(fp, side, formation) {
    const ot = this.offPlay.type, dt = this.defPlay.type;
    if (side === 'O') {
      if (ot === 'kickoff') return fp.p === 'K' ? 'KOS' : null;
      if (KICK_PLAYS.has(ot) || ot === 'kneel' || ot === 'spike' || this.offPlay.fake) return null;
      if (fp.p === 'WR' && fp.d === 2) return 'SLWR';
      if (fp.p !== 'HB' || fp.d !== 0 || !this.down) return null;
      const toGo = this.firstDownX != null ? (this.firstDownX - this.losX) * this.dir : 10;
      if (toGo <= 2 || GOAL_X - this.losX * this.dir <= 2) return 'PWHB';
      return this.down >= 3 ? '3DRB' : null;
    }
    if (dt === 'block') return fp.s === 'B2' ? 'RLE' : fp.s === 'B6' ? 'RRE' : fp.p === 'DT' ? 'RDT' : null;
    if (dt === 'return' || KICK_PLAYS.has(ot)) return null;
    if (fp.p === 'CB' && fp.d === 2) return 'NB';
    // Sub packages (a third corner on the field): the first backer is the one who stays on.
    return fp.p === 'MLB' && fp.d === 0 && formation.players.some((q) => q.p === 'CB' && q.d === 2) ? 'SUBLB' : null;
  }

  /** Receivers on each side of the ball, outermost first. */
  receiverSets() {
    const elig = this.offense().filter((p) => !OL_SLOTS.has(p.slot) && p.slot !== 'QB');
    const loc = (p) => this.toLocal(p.x, p.z);
    const backs = elig.filter((p) => loc(p).down < -2.5 && Math.abs(loc(p).lat) < 4.5);
    const line = elig.filter((p) => !backs.includes(p));
    const L = line.filter((p) => loc(p).lat < 0).sort((a, b) => loc(a).lat - loc(b).lat);
    const R = line.filter((p) => loc(p).lat >= 0).sort((a, b) => loc(b).lat - loc(a).lat);
    const TE = line.filter((p) => p.pos === 'TE').sort((a, b) => Math.abs(loc(a).lat) - Math.abs(loc(b).lat));
    return { elig, backs, L, R, TE };
  }

  alignDefense() {
    const sets = this.receiverSets();
    for (const d of this.defense()) {
      if (!d.align) continue;
      let rec = null;
      let outside = 0;
      if (d.align === 'L1') { rec = sets.L[0]; outside = -1; }
      else if (d.align === 'R1') { rec = sets.R[0]; outside = 1; }
      else if (d.align === 'slot') {
        const side = sets.R.length >= sets.L.length ? sets.R : sets.L;
        rec = side[1] || side[0];
        outside = side === sets.R ? -1 : 1; // inside shade
      }
      if (rec) {
        const l = this.toLocal(rec.x, rec.z);
        if (Math.abs(l.lat) > 5) {
          const w = this.toWorld(d.at[0], l.lat + outside * 0.8);
          d.x = w.x; d.z = clamp(w.z, -HALF_WIDTH + 1, HALF_WIDTH - 1);
        }
      }
    }
  }

  /** Receiver buttons. `all` = every eligible receiver, blockers too (for hot routes). */
  computeIcons(all = false) {
    if (!all && this.humanTeams?.length === 2 && this.offPlay.type === 'pass') {
      // 2 players: the same buttons the decoys get on a run, so the letters don't change at the snap.
      const real = new Set(Object.values(this.iconMap(false)));
      this.icons = Object.fromEntries(Object.entries(this.iconMap(true)).filter(([, id]) => real.has(id)));
      return;
    }
    this.icons = this.iconMap(all);
  }

  /** Button -> player id map for the receivers (every eligible man with `all`). */
  iconMap(all = false) {
    const icons = {};
    if (this.offPlay.type !== 'pass' && !this.offPlay.rpo && !all) return icons; // RPO: the pass half's buttons show until the handoff
    const routes = this.offPlay.routes || {};
    const runners = this.offense().filter((p) => (all ? !OL_SLOTS.has(p.slot) && p.slot !== 'QB' : routes[p.slot] && ROUTES[routes[p.slot].replace(/_(l|r)$/, '')]));
    const loc = (p) => this.toLocal(p.x, p.z);
    const free = new Set(runners);
    const give = (btn, p) => { if (p && free.has(p)) { icons[btn] = p.id; free.delete(p); } };
    give('RB', runners.find((p) => loc(p).down < -2.5 && Math.abs(loc(p).lat) < 4.5));
    // The play's own Y man always gets Y (the owner on "Verticals Y Cross": the tight end had B, so Y threw to the slot man).
    give('Y', [...free].find((p) => p.slot === 'Y') || [...free].find((p) => p.pos === 'TE'));
    give('X', [...free].find((p) => p.slot === 'X') || [...free].sort((a, b) => loc(a).lat - loc(b).lat)[0]);
    give('B', [...free].sort((a, b) => loc(b).lat - loc(a).lat)[0]);
    for (const btn of ['A', 'Y', 'RB']) if (!icons[btn]) give(btn, [...free][0]);
    return icons;
  }

  defaultDefender() {
    const d = this.bySlot(this.defIdx, 'MLB') || this.defense()[5];
    return d ? d.id : -1;
  }

  // ---- pre-snap motion ----
  /** Players who may go in motion: receivers and backs (not the QB or linemen). */
  motionCandidates() {
    return this.offense().filter((p) => ['WR', 'TE', 'HB', 'FB'].includes(p.pos) && !OL_SLOTS.has(p.slot) && p.slot !== 'QB');
  }

  /**
   * Send a player in motion, parallel to the line: `across` = toward and past the ball to the other
   * side (jet / across motion), otherwise out wider. He's still moving at the snap (a running start)
   * and his route starts from wherever he is.
   */
  startMotion(id, across = true, opts = {}) {
    const p = this.players[id];
    if (!p || this.state !== 'presnap' || this.motion) return false;
    const to = this.motionTarget(p, across, opts);
    const path = [...this.motionVia(p, to), to];
    const speed = opts.speed ?? 5.5 + this.R(p, 'speed') * 0.01;
    let len = 0, a = p;
    for (const q of path) { len += Math.hypot(q.x - a.x, q.z - a.z); a = q; }
    this.motion = { id, to, path, speed, cap: Math.min(7, len / speed + 0.8) }; // cap: how long the session waits for him
    return true;
  }

  /** The bend (world, [] or one point) a motion across the ball takes behind the line: motionVia in playbook.js. */
  motionVia(p, to) {
    const qb = this.bySlot(p.team, 'QB'), back = this.offense().find((q) => q !== p && ['RB', 'FB', 'F'].includes(q.slot) && Math.abs(this.toLocal(q.x, q.z).lat) < 2.5);
    const s = this.toLocal(p.x, p.z), e = this.toLocal(to.x, to.z);
    const qd = qb ? this.toLocal(qb.x, qb.z).down : -5;
    const v = motionVia([s.down, s.lat], [e.down, e.lat], qd, /orbit/.test(this.offPlay?.id || ''), back ? this.toLocal(back.x, back.z).down : qd);
    return v ? [this.toWorld(v[0], v[1])] : [];
  }

  /**
   * Snap before a play's motion man has set? Yes, unless he carries the ball back the other way (a bounce back:
   * snapped mid-shuffle he ran the wrong way and lost yards). Boomerang / return route men still go early.
   */
  motionEarly() {
    const mo = this.motion, p = mo && this.players[mo.id];
    if (!p) return false;
    const play = this.offPlay, here = this.toLocal(p.x, p.z).lat;
    const dir = Math.sign(this.toLocal(p.x + p.vx, p.z + p.vz).lat - here);
    if (play.run?.carrier === p.slot) return Math.sign((play.run.aim?.[1] ?? here) - here) === dir;
    // The owner (Dec 24): a man with a route to run gets set first, unless it just carries on the way he is going (a flat, a swing).
    const a = play.routes?.[p.slot] || '', first = ROUTES[a.replace(/_(l|r)$/, '')]?.pts[0];
    if (first) { const s = a.endsWith('_l') ? -1 : a.endsWith('_r') ? 1 : Math.sign(here) || 1; return Math.sign(first[1] * s) === dir && Math.abs(first[1]) > Math.abs(first[0]); }
    return true;
  }

  /** Where a man sent in motion stops (world), for startMotion and the play art. */
  motionTarget(p, across = true, { depth = null, to: toLat = null } = {}) {
    const l = this.toLocal(p.x, p.z);
    const side = Math.abs(l.lat) < 1 ? 1 : Math.sign(l.lat);
    const lim = HALF_WIDTH - 2;
    let lat = toLat ?? (across ? -side * Math.max(3, Math.abs(l.lat) * 0.6) : l.lat + side * 6); // to = the play's own motion spot
    const wz = clamp(this.toWorld(0, lat).z, -lim, lim);
    lat = this.toLocal(this.losX, wz).lat;
    let down = depth ?? Math.min(l.down, -1);
    // Don't stop on top of a teammate (a lineman's spot): set up a step behind him instead.
    const w = this.toWorld(down, lat);
    if (this.players.some((q) => q !== p && q.team === p.team && Math.hypot(q.x - w.x, q.z - w.z) < 1.1)) down -= 1.2;
    return this.toWorld(down, lat);
  }

  /**
   * Before the snap a human defender can walk around (left stick): walk up, bail, slide over a gap or a receiver.
   * He stays on the defense's side of the neutral zone and inside the field; his new spot becomes his alignment.
   */
  presnapMove(input, dt) {
    if (!input || this.kickLook) return;
    for (const t of this.humanTeams) {
      if (t === this.offIdx) continue;
      const f = input.perTeam ? input[t] : t === this.humanTeam ? input : null;
      const p = this.players[this.controlled[t]];
      if (!f || !p || p.team !== t) continue;
      const mag = Math.min(1, Math.hypot(f.lx || 0, f.ly || 0));
      if (mag < 0.25) { if (p.userMoved && p.anim === 'shuffle') { p.vx = p.vz = 0; p.anim = stanceFor(p); } continue; }
      const cam = this.camDir;
      const sx = -f.ly * cam, sz = f.lx * cam;
      const v = (f.rt > 0.5 ? 4.2 : 3) * mag;
      let nx = p.x + (sx / mag) * v * dt, nz = p.z + (sz / mag) * v * dt;
      const loc = this.toLocal(nx, nz);
      // Defense side of the ball: at least a yard off it (no encroaching), not past 25 yds deep.
      const down = Math.max(0.95, Math.min(25, loc.down));
      const w = this.toWorld(down, loc.lat);
      nx = w.x; nz = clamp(w.z, -HALF_WIDTH + 1, HALF_WIDTH - 1);
      p.vx = (nx - p.x) / dt; p.vz = (nz - p.z) / dt;
      p.x = nx; p.z = nz;
      p.alignX = nx; p.alignZ = nz;
      p.userMoved = true;
      p.anim = 'shuffle';
      p.facing = this.dir > 0 ? Math.PI : 0; // keep facing the offense
    }
  }

  /**
   * Kicks: before the snap the human kicker aims with the stick (left / right) and, on punts, picks the kind of punt
   * with D-pad up / down (each puts the spot in its usual place, the stick moves it from there): Normal → Coffin corner (out of bounds deep in their end) → Pooch (high, short, lands soft).
   */
  presnapKickAim(input, dt) {
    if (!this.kickLook || !this.meter || !input) return;
    const f = input.perTeam ? input[this.offIdx] : this.humanTeam === this.offIdx ? input : null;
    if (!f) return;
    this.kickAim = clamp(this.kickAim + (f.lx || 0) * dt * 1.2 * (this.camDir > 0 ? 1 : -1), -1, 1);
    if (this.offPlay.type === 'fg' || this.offPlay.fake === 'fg') this.kickLoft = clamp((this.kickLoft || 0) - (f.ly || 0) * dt * 1.2, -1, 1);
    kickSpot(this, f.lx || 0, f.ly || 0, dt);
    if (this.offPlay.type === 'punt' || this.offPlay.fake === 'punt') {
      const styles = ['normal', 'coffin', 'pooch'];
      const k = styles.indexOf(this.kickStyle || 'normal');
      const step = f.pressed?.Up || f.flick?.up ? 1 : f.pressed?.Down || f.flick?.down ? -1 : 0;
      if (step) { this.kickStyle = styles[(k + step + 3) % 3]; kickSpot(this, 0, 0, 0, this.kickStyle); this.emit('kickStyle', { style: this.kickStyle }); }
    }
  }

  /**
   * Footing on a wet or snowy field: a hard cut at speed can go out from under you (agility helps; grass in snow
   * is worst). A slip costs a step; a ball carrier who slips in traffic may go down.
   */
  footing(p, pvx, pvz, dt) {
    if (p.state !== 'active' || p.move) return;
    const sp = Math.hypot(p.vx, p.vz);
    if (sp < 6) return;
    const turn = Math.abs(pvx * p.vz - pvz * p.vx) / (Math.hypot(pvx, pvz) * sp + 1e-6); // sin of the angle turned this tick
    const cut = turn / dt; // radians per second, roughly
    if (cut < 2.2) return;
    const chance = this.slick * (cut - 2.2) * 0.02 * (1.3 - this.R(p, 'agility') / 100) * dt * 60;
    if (this.rng.next() < chance) {
      p.state = 'stumble'; p.stumbleT = 0.4; p.speedCap = 0.35; p.anim = 'stumble'; p.animT = 0;
      this.emit('slip', { player: p.id });
    }
  }

  /** FB9: running over a man's legs costs a step and some balance, and the man with the ball can catch his feet on them (once per body, agility helps). */
  bodyTrip(c, ball) {
    if (c.state !== 'active' || c.move || c.wrap || c.trip || c.engagement) return;
    const sp = Math.hypot(c.vx, c.vz);
    if (sp < 3) return;
    for (const q of this.players) {
      if (!overLegs(c, q)) continue;
      (c._stepped ||= new Set());
      if (c._stepped.has(q.id)) continue;
      c._stepped.add(q.id);
      c.vx *= 0.88; c.vz *= 0.88; c.bal = Math.max(0.05, (c.bal ?? 1) - 0.12);
      if (ball && this.rng.next() < 0.3 * (1.25 - this.R(c, 'agility') / 100)) {
        c.state = 'stumble'; c.stumbleT = 0.45; c.speedCap = 0.35; c.anim = 'stumble'; c.animT = 0;
        this.emit('bodyTrip', { player: c.id, over: q.id });
      }
      return;
    }
  }

  /** CPU defense, late in a long count: the blitzers creep toward the line (a tell, a step closer to the QB). */
  updateCreep(dt) {
    if (this.isKick) return;
    for (const d of this.defense()) {
      if (!(this.creep || d.earlyCreep) || this.humanTeams.includes(d.team) || this.defPlay.assign?.[d.slot] !== 'blitz') continue;
      const l = this.toLocal(d.x, d.z);
      d.creepTo ??= Math.max(1.3, l.down - 2.2);
      if (l.down <= d.creepTo + 0.02) { if (d.anim === 'shuffle') { d.vx = d.vz = 0; d.anim = stanceFor(d); } continue; }
      const w = this.toWorld(Math.max(d.creepTo, l.down - 1.4 * dt), l.lat);
      d.vx = (w.x - d.x) / dt; d.vz = (w.z - d.z) / dt;
      d.x = w.x; d.z = w.z; d.alignX = w.x; d.alignZ = w.z;
      d.anim = 'shuffle';
    }
  }

  updateMotion(dt) {
    const mo = this.motion;
    if (!mo) return;
    const p = this.players[mo.id];
    let tgt = mo.path?.[0] ?? mo.to;
    if (tgt !== mo.to && Math.hypot(tgt.x - p.x, tgt.z - p.z) < 0.6) { mo.path.shift(); tgt = mo.path[0]; }
    const dx = tgt.x - p.x, dz = tgt.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.15) {
      // There: he turns to the line of scrimmage and gets in his stance (he used to stay sideways, looking at the sideline), then he is set.
      p.vx = p.vz = 0; p.anim = stanceFor(p);
      faceToward(p, p.x + this.dir, p.z, 9, dt);
      if ((mo.setT = (mo.setT || 0) + dt) > 0.4) mo.done = true;
    }
    else {
      const v = Math.min(mo.speed, d / dt);
      p.vx = (dx / d) * v; p.vz = (dz / d) * v;
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.facing = Math.atan2(p.vz, p.vx);
      p.anim = 'run';
    }
    alignMan(this, dt);
  }

  /** A kick, or a fake punt / FG before the snap: it looks and plays like the kick until then (the owner, Dec 16). */
  get kickLook() { return this.isKick || (!!this.offPlay.fake && this.state === 'presnap'); }

  // ---- snap ----
  snap() {
    if (this.state !== 'presnap') return;
    this.state = 'live';
    this.t = 0;
    if (this.offPlay.fake) this.meter = null; // the fake's meter only timed the snap
    if (this.isKick) {
      setupSpecialSnap(this);
      if (this.meter && this.meter.phase === 'idle') this.meter.phase = 'power'; // the snap press starts the meter
      return;
    }
    const qb = this.bySlot(this.offIdx, 'QB');
    const c = this.bySlot(this.offIdx, 'C');
    const play = this.offPlay;
    for (const p of this.players) p.state = 'active';
    // Offense tasks
    for (const p of this.offense()) {
      const a = (play.routes || {})[p.slot];
      if (p.slot === 'QB' && (play.type === 'kneel' || play.type === 'spike')) {
        p.task = { type: play.type };
      } else if (p.slot === 'QB' && play.type === 'run' && (play.run?.carrier === 'QB' || play.run?.style === 'speed_option')) {
        p.task = { type: 'qb_keep', option: play.run.style === 'speed_option' };
      } else if (p.slot === 'QB') {
        p.task = play.type === 'pass'
          ? { type: 'qb_pass', drop: dropFor(play, this.toLocal(p.x, p.z).down), phase: 'drop' }
          : { type: 'qb_handoff' };
      } else if (OL_SLOTS.has(p.slot)) {
        p.task = play.type === 'run' ? { type: 'run_block', pull: (play.run?.pull || []).includes(p.slot), slice: play.run?.slice?.[p.slot] } : { type: 'pass_block' };
      } else if (play.pa && play.type === 'pass' && p.slot === (play.pa.carrier || 'RB') && (!a || a === 'block')) {
        // Play action: carry out the fake through the mesh, then pick up a rusher.
        p.task = { type: 'pa_fake', to: this.toWorld(-3.2, -this.toLocal(p.x, p.z).lat * 0.3 + (play.boot ? -play.boot * 1.5 : 0)) };
      } else if (play.type === 'run' && play.run && play.run.carrier === p.slot) {
        p.task = play.run.style === 'speed_option' ? { type: 'pitch_trail' } : { type: 'run_path', phase: 'mesh' };
      } else if (a && ROUTES[a.replace(/_(l|r)$/, '')]) {
        p.task = this.makeRoute(p, a);
      } else if (a === 'stalk' || (play.screen && a === 'block' && Math.abs(this.toLocal(p.x, p.z).lat) > 4.5)) { // split out on a screen: he blocks a man out there
        p.task = { type: 'stalk' };
      } else {
        p.task = play.type === 'run' ? { type: 'run_block', pull: (play.run?.pull || []).includes(p.slot), slice: play.run?.slice?.[p.slot] } : { type: 'pass_block' };
      }
    }
    assignDefense(this);
    if (play.type === 'kneel') for (const d of this.players) if (d.team !== this.offIdx) d.task = { type: 'stand' }; // victory formation: the defense stays put (R9)
    readCreep(this);
    // Ball: shotgun/pistol snaps fly to the QB, under center is immediate.
    if (qb && c) {
      const qd = this.toLocal(qb.x, qb.z).down;
      if (qd < -2) {
        this.ball.state = 'snap';
        this.ball.t = 0;
        this.ball.T = 0.32 + (-qd - 4) * 0.03;
        this.ball.muff = play.type !== 'kneel' && play.type !== 'spike' && this.rng.next() < 0.004; // ND7: now and then the shotgun snap goes through his hands
        this.ball.from = { x: c.x, y: 0.4, z: c.z };
        this.ball.carrier = qb.id;
      } else {
        this.ball.state = 'held';
        this.ball.carrier = qb.id;
      }
    }
    this.emit('snap');
  }

  makeRoute(p, name) {
    const base = name.replace(/_(l|r)$/, '');
    const tpl = ROUTES[base];
    const l = this.toLocal(p.x, p.z);
    let s = name.endsWith('_l') ? -1 : name.endsWith('_r') ? 1 : Math.abs(l.lat) < 0.5 ? 1 : Math.sign(l.lat);
    const pts = tpl.pts.map(([d, o]) => {
      const lat = clamp(l.lat + o * s, -this.ballZ * this.dir - HALF_WIDTH + 1.5, -this.ballZ * this.dir + HALF_WIDTH - 1.5);
      return this.toWorld(l.down + d, lat);
    });
    // A back lined up right behind the QB (pistol) or another back (I) releases around him, not through him.
    const first = tpl.pts[0];
    if (first && first[0] > 0.5 && this.players.some((q) => {
      if (q === p || q.team !== p.team || ['LT', 'LG', 'C', 'RG', 'RT'].includes(q.slot)) return false; // linemen move out of the way
      const m = this.toLocal(q.x, q.z);
      return Math.abs(m.lat - l.lat) < 1.2 && m.down > l.down + 0.4 && m.down < l.down + 4;
    })) {
      const side = Math.sign(tpl.pts.at(-1)[1] * s) || (l.lat >= 0 ? 1 : -1);
      pts.unshift(this.toWorld(l.down + 0.6, l.lat + side * 1.8));
    }
    if (tpl.end === 'continue') {
      const a = pts.length > 1 ? pts[pts.length - 2] : { x: p.x, z: p.z };
      const b = pts[pts.length - 1];
      let dx = b.x - a.x; const dz = b.z - a.z;
      if (dx * this.dir < 0) dx = 0; // a last leg drawn a touch backward (swings) carries on flat, never back
      const dl = Math.hypot(dx, dz) || 1;
      pts.push({ x: b.x + (dx / dl) * 40, z: b.z + (dz / dl) * 40 });
    }
    // Keep routes on the field: stop at the sideline and the back of the end zone, then settle
    // and work back to the QB (a simple scramble drill).
    const maxX = GOAL_X + 8, maxZ = HALF_WIDTH - 1.2;
    let end = tpl.end;
    for (let i = 0; i < pts.length; i++) {
      const prev = i ? pts[i - 1] : { x: p.x, z: p.z };
      const q = pts[i];
      let k = 1;
      const tdx = q.x - prev.x, tdz = q.z - prev.z;
      if (q.x * this.dir > maxX) k = Math.min(k, (maxX - prev.x * this.dir) / (tdx * this.dir || 1e-6));
      if (Math.abs(q.z) > maxZ) k = Math.min(k, (maxZ - Math.abs(prev.z)) / (Math.abs(tdz) || 1e-6));
      if (k < 1) {
        pts[i] = { x: prev.x + tdx * Math.max(0, k), z: prev.z + tdz * Math.max(0, k) };
        pts.length = i + 1;
        end = 'settle';
        break;
      }
    }
    return { type: 'route', name: tpl.kind || base, pts, idx: 0, end, settled: false }; // kind: what a drawn route plays like (go, curl ...)
  }

  // ---- main tick ----
  tick(dt, input) {
    this.events.length = 0;
    for (const p of this.players) { p.px = p.x; p.pz = p.z; p.pfacing = p.facing; }
    const b = this.ball;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    if (this.state === 'presnap') {
      this.presnapMove(input, dt);
      this.presnapKickAim(input, dt);
      this.updateCreep(dt);
      this.updateMotion(dt);
      updateAnimations(this, dt);
      return;
    }
    this.t += dt;
    for (const p of this.players) {
      p.animT += dt;
      if (p.tackleCd > 0) p.tackleCd -= dt;
      if (p.noEngageT > 0) p.noEngageT -= dt;
      if (p.state === 'down') {
        p.downT -= dt;
        p.desired.x = 0; p.desired.z = 0;
        if (p.downT <= 0 && this.state === 'live') { p.state = 'active'; p.anim = 'getup'; p.animT = 0; p.speedCap = 0.2; p.recoverAt = this.t + 0.45; } // on his way up he can't run yet
      } else if (p.state === 'active' && p.recoverAt && this.t > p.recoverAt && !p.move) {
        p.speedCap = 1; p.recoverAt = 0;
      } else if (p.state === 'stumble') {
        p.stumbleT -= dt;
        if (p.stumbleT <= 0) { p.state = 'active'; p.speedCap = 1; }
      }
    }

    if (this.state === 'live') {
      this.updateBall(dt);
      if (this.kick) {
        if (input?.perTeam) this.withHuman(this.isHuman(this.offIdx) ? this.offIdx : this.humanTeam, () => updateSpecial(this, dt, this.inputFor(input, this.offIdx)));
        else updateSpecial(this, dt, this.humanTeam !== null ? input : null);
      }
      this.updatePush(input);
      this.updateQBSpecial();
      this.updateOption();
      updatePendingThrow(this, dt);
      runOffenseAI(this, dt);
      updateTricks(this, dt);
      runDefenseAI(this, dt);
      if (input?.perTeam) { for (const t of this.humanTeams) { const f = input[t]; if (f) this.withHuman(t, () => applyHuman(this, f, dt)); } }
      else if (this.humanTeam !== null && input) applyHuman(this, input, dt);
      if (this.coopTeam !== null && this.coopId >= 0 && input?.coop) this.withCoop(() => applyHuman(this, input.coop, dt));
      this.driveSneak(dt);
      updateMoves(this, dt);
      updateBlocking(this, dt);
      const goingDown = this.ballLiveRun && b.state === 'held' ? this.carrier() : null; // OA1: see below
      for (const p of this.players) {
        if (p.state === 'down' && p.wrapOn != null) continue; // updateWrap carries him with the runner (moving him here too doubled it)
        if (p.state === 'down') { const f = p.diveSlide > this.t ? 0.95 : 0.85; p.vx *= f; p.vz *= f; p.x += p.vx * dt; p.z += p.vz * dt; continue; }
        if (p.state === 'tackled') continue;
        if (p.engagement) continue;
        if (this.ball.state === 'loose') this.chaseLooseBall(p);
        // Running with the ball costs a little top speed. GB1: after 4+ s of a run everybody still running is winded (6% off, like a human's
        // sprint wind), the men chasing the runner as much as he is: when only he tired, they reeled in runners 10 points faster.
        const has = b.state === 'held' && b.carrier === p.id;
        if (this.ballLiveRun && (has || p.team !== this.players[b.carrier]?.team)) {
          p.carryT = (p.carryT || 0) + dt;
          const k = (has ? 0.95 : 1) * (p.carryT > 4 && !this.isHumanControlled(p) ? 0.94 : 1);
          p.desired.x *= k; p.desired.z *= k;
        }
        // Wrapped up (tackling.js updateHold): he churns forward along his drive line.
        if (p.wrap) { p.desired.x = p.wrap.dx * p.wrap.speed; p.desired.z = p.wrap.dz * p.wrap.speed; }
        // Tripped (tackling.js startTrip): his feet are gone, he stumbles on along his line, slowing, until he goes down.
        else if (p.trip) { const tr = p.trip, k = tr.speed * (1 - 0.6 * Math.min(1, tr.t / tr.dur)); p.desired.x = tr.dx * k; p.desired.z = tr.dz * k; }
        // OA1: once the runner is going down, CPU players still 2+ yds away ease up instead of flying into the pile (no late hit look).
        if (goingDown?.state === 'tackled' && p !== goingDown && !p.move && !this.isHumanControlled(p)) {
          const k = clamp((Math.hypot(p.x - goingDown.x, p.z - goingDown.z) - 2.2) / 3, 0, 1) * 0.5;
          p.desired.x *= 1 - k; p.desired.z *= 1 - k;
        }
        if (p.state === 'active' && !p.wrap && !p.trip && !this.isHumanControlled(p)) steerRound(p, this.players);
        const inb = !this.kick && p.team === this.offIdx && b.carrier !== p.id && ROUTE_TASKS.has(p.task?.type);
        if (inb && !this.passThrown) this.stayIn(p);
        const pvx = p.vx, pvz = p.vz;
        integrate(p, dt);
        if (inb && !this.passThrown && Math.abs(p.z) > IN_Z && p.vz * p.z > 0) { p.z = Math.sign(p.z) * IN_Z; p.vz = 0; }
        if (this.slick) this.footing(p, pvx, pvz, dt);
        this.bodyTrip(p, this.ballLiveRun && b.state === 'held' && b.carrier === p.id);
      }
      resolveCollisions(this.players);
      if (this.kick) fgWall(this);
      updateTackles(this, dt);
      this.checkLateHits(dt);
      this.updateTackledCarrier(dt);
      this.checkRules();
      if (this.t > MAX_PLAY_TIME && this.state === 'live') this.whistle('timeout');
    } else if (this.state === 'dead') {
      this.deadT += dt;
      updateWrap(this, dt); // a hold still on at the whistle is let go
      for (const p of this.players) {
        if (p.engagement) { p.engagement = null; }
        if (p.state === 'tackled' || p.state === 'down') { p.vx *= 0.8; p.vz *= 0.8; p.x += p.vx * dt; p.z += p.vz * dt; continue; }
        // JA1: a runner who went out of bounds carries on toward the bench, slowing over a second
        const oob = this.result?.outOfBounds && p.id === this.result.carrierId && this.deadT < 1.1;
        p.desired.x *= oob ? 0.975 : 0.9; p.desired.z *= oob ? 0.975 : 0.9;
        if (this.deadT > 0.6 && !oob) { p.desired.x = 0; p.desired.z = 0; }
        // The man who fair-caught it stands where he is and the others step round him (peeled off them, he shuffled in a crouch, spinning).
        if (this.result?.fairCatch && p.id === b.carrier) { p.vx = p.vz = p.desired.x = p.desired.z = 0; continue; }
        if (!oob) this.peelOff(p);
        integrate(p, dt);
        const sp = Math.hypot(p.vx, p.vz);
        if (sp > 0.7 && this.deadT > 0.5) p.facing += wrapAngle(Math.atan2(p.vz, p.vx) - p.facing) * Math.min(1, dt * 8);
      }
      this.engagements.length = 0;
      resolveCollisions(this.players);
      keepOffBodies(this.players);
      if (b.state === 'air' || b.state === 'loose') this.updateBall(dt);
      if (this.kick) fgCoast(this, dt);
    }
    this.syncBall();
    updateAnimations(this, dt);
    // The last tick: nobody steps this sim again, so a man still running would be drawn frozen mid-stride.
    if (this.finished) for (const p of this.players) if (p.state === 'active' && ['run', 'backpedal', 'shuffle'].includes(p.anim)) { p.anim = 'idle'; p.animT = 0; }
  }

  updateBall(dt) {
    const b = this.ball;
    if (b.state === 'snap') {
      b.t += dt;
      const qb = this.players[b.carrier];
      const k = Math.min(1, b.t / b.T);
      b.x = b.from.x + (qb.x - b.from.x) * k;
      b.z = b.from.z + (qb.z - b.from.z) * k;
      b.y = b.from.y + (BALL_CARRY_HEIGHT - b.from.y) * k + Math.sin(k * Math.PI) * (this.kick?.lowSnap ? -0.6 : this.kick?.badSnap ? 1.1 : 0.3); // GH2: a bad snap sails high (or skips in low)
      b.y = Math.max(0.12, b.y);
      if (k >= 1) {
        if (b.trick) { lateralArrived(this, qb); return; }
        if (b.muff) { b.muff = false; b.carrier = qb.id; this.fumble(qb); b.vy = 1.2; b.vx *= 0.5; b.vz *= 0.5; return; }
        b.state = 'held';
        if (b.pitch) {
          b.pitch = false;
          const rb = this.players[b.carrier];
          this.handedOff = true;
          this.setRunner(rb, 'handoff');
          rb.task.aim = this.toWorld(this.offPlay.run.aim[0], this.offPlay.run.aim[1]);
          rb.task.aimUntil = this.t + 0.6;
        } else if (!this.kick && this.rng.next() < (this.slick ? 0.006 : 0.002)) {
          // IF2: a fumbled snap drops at the QB's feet and rolls back a little.
          this.fumble(qb, null, 0);
          b.vx = -this.dir * this.rng.range(0.6, 2) + this.rng.gauss(0, 0.6); b.vz = this.rng.gauss(0, 0.8); b.vy = this.rng.range(0.4, 1.2);
        } else this.emit('snapCaught');
      }
    } else if (b.state === 'air') {
      updateBallFlight(this, dt);
    } else if (b.state === 'loose') {
      b.vy -= 10.72 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < 0.12) {
        // A football's bounce is a guess: each hard landing kicks it off at a new angle with a random rebound
        // (sometimes it pops up, sometimes it dies); soft contacts just roll it along.
        b.y = 0.12;
        const hard = Math.abs(b.vy) > 1.2;
        if (hard) {
          const turnA = this.rng.range(-0.7, 0.7), c = Math.cos(turnA), sn = Math.sin(turnA);
          const k = this.rng.range(0.45, 0.8);
          [b.vx, b.vz] = [(b.vx * c - b.vz * sn) * k, (b.vx * sn + b.vz * c) * k];
          b.vy = Math.abs(b.vy) * this.rng.range(0.2, 0.6) * (1 - 0.25 * Math.min(1, this.slick)) * (this.surface === 'turf' && !this.slick ? 1.15 : 1); // GF1: wet / snowy turf deadens the hop; KE1: dry carpet pops it up more
          b.hop = Math.abs(turnA) > 0.35; // EE4 (look only): a sharp turn is a point hop, it tumbles faster on screen
        } else { const f = this.weather?.type === 'snow' ? 0.88 /* LE7: snow piles up in front of it */ : this.slick ? 0.95 : this.surface === 'turf' ? 0.935 : 0.92; b.vy = 0; /* HF1: a loose ball skids on wet grass and slick turf */ b.vx *= f; b.vz *= f; if (this.surface !== 'turf' && Math.abs(b.z) > 20) b.vz += Math.sign(b.z) * 0.8 * dt; /* KE6: a grass field is crowned, a ball near the sideline drifts toward it */ }
      }
      b.tumble = (b.tumble || 0) + dt * (Math.hypot(b.vx, b.vz) * (b.hop ? 3.6 : 2.5) + (b.y > 0.5 ? 9 : 0));
      b.spin = b.tumble; // the replay keeps spin, not tumble
      if (this.state === 'live') this.updateLooseBall();
    }
  }

  // ---- fumbles ----
  fumble(c, by, power = 0) {
    const b = this.ball;
    b.state = 'loose';
    // OE6: a passer stripped in the pocket drops it behind him (his arm is cocked back), not in a random direction
    const sacked = c.task?.type === 'qb_pass' && !this.passThrown;
    // TB5: a hit knocks it out away from the hitter (off the side he came in on), a random squirt only with no one on him
    const hit = by && by !== c && Math.hypot(by.x - c.x, by.z - c.z) < 3;
    const a = sacked ? (this.dir > 0 ? Math.PI : 0) + this.rng.range(-1.1, 1.1) : hit ? Math.atan2(c.z - by.z, c.x - by.x) + this.rng.range(-1.1, 1.1) : this.rng.range(0, Math.PI * 2);
    const sp = this.rng.range(1.5, 4.5);
    b.vx = c.vx * 0.4 + Math.cos(a) * sp; b.vz = c.vz * 0.4 + Math.sin(a) * sp; b.vy = this.rng.range(2.6, 4.6) + Math.max(0, power - 0.6) * 3.5; // B16: it pops out and up (FF1: a big hit knocks it higher than a strip)
    // LE3: squeezed out of a pile (3+ bodies around him) it squirts out low and quick along the turf
    if (this.players.filter((q) => q !== c && q.state !== 'out' && Math.hypot(q.x - c.x, q.z - c.z) < 1.6).length >= 3) { b.vx *= 1.5; b.vz *= 1.5; b.vy *= 0.35; }
    b.carrier = -1;
    b.looseFrom = this.possTeam;
    b.fumX = b.x;
    this.stats.fumbleBy = c.id;
    this.stats.forcedBy = by ? by.id : null;
    this.emit('fumble', { player: c.id, by: by?.id });
  }

  chaseLooseBall(p) {
    if (p.state !== 'active' || (this.isHumanControlled(p) && p.userActive)) return;
    const b = this.ball;
    if (Math.hypot(b.x - p.x, b.z - p.z) < 14) {
      const dx = b.x + b.vx * 0.3 - p.x, dz = b.z + b.vz * 0.3 - p.z, d = Math.hypot(dx, dz) || 1;
      p.desired.x = (dx / d) * p.maxSpeed; p.desired.z = (dz / d) * p.maxSpeed;
      // Low ball: the side that dropped it falls on it, and so does anyone with the other side right there; standing over it looked like nobody cared.
      if (!this.isHumanControlled(p) && b.y < 0.8 && d > 0.7 && d < 2 && (p.team === b.looseFrom || this.players.some((q) => q.team !== p.team && q.state === 'active' && Math.hypot(q.x - b.x, q.z - b.z) < 2.5))) {
        p.facing = Math.atan2(dz, dx); startMove(this, p, 'tackle_dive');
      }
    }
  }

  updateLooseBall() {
    const b = this.ball;
    // Out of bounds: the team that fumbled keeps it (through the end zone: touchback/safety).
    if (Math.abs(b.z) > HALF_WIDTH || Math.abs(b.x) > END_X) { this.whistle('fumbleOOB'); return; }
    if (b.y > 1.0) return;
    let best = null, bd = 0.75, dove = false;
    for (const p of this.players) {
      if (p.state !== 'active') continue;
      // II6: a man laying out at it (a dive, X) reaches it from farther and gets his body on it more often.
      const dv = p.move?.type === 'tackle_dive' || p.move?.type === 'dive' || (this.kick?.blocked && p.task?.type === 'hold_kick'), /* IH8: the holder falls on a blocked kick */ d = Math.hypot(p.x - b.x, p.z - b.z) - (dv ? 0.55 : 0);
      if (d < bd) { bd = d; best = p; dove = dv; }
    }
    // Scoop and run or fall on it: the team that dropped it is careful (a yard is worth less than the ball), the team taking it away gambles.
    const room = best && best.team === b.looseFrom ? 2.5 : 1.5;
    const crowd = best && this.players.some((q) => q.team !== best.team && q.state !== 'down' && Math.hypot(q.x - best.x, q.z - best.z) < room);
    const scoop = best && !crowd;
    if (best && this.rng.next() < 0.18 + this.R(best, 'awareness') * 0.002 + (dove ? 0.35 : 0) + (scoop ? 0.2 : 0)) {
      this.stats.recoveredBy = best.id;
      this.emit('recovery', { player: best.id, team: best.team });
      // A blocked kick fallen on by the kicking team: dead there (behind the line on 4th down = the other team's ball).
      if (this.kick?.blocked && best.team === this.offIdx) { this.whistle('blockedDead'); return; }
      best.anim = 'catch'; best.animT = 0;
      const td = this.teamDir(best.team);
      best.caughtInEZ = b.x * td <= -GOAL_X;
      this.setRunner(best, 'fumble');
      // Falling on the ball in a crowd: down by contact right there. Only a clean scoop gets returned.
      if (!scoop) {
        // He dives on it (render pose 'smother': face down, curled over the ball); a short dive toward where it lay.
        best.facing = Math.atan2(b.z - best.z, b.x - best.x) || best.facing;
        best.state = 'tackled'; best.anim = 'smother'; best.animT = 0; best.smother = true; best.fallT = 0.3; best.vx *= 0.35; best.vz *= 0.35; best.fallDir = { fwd: 1, side: 0 };
        pileOnBall(this, best);
      }
    } else if (best && bd < 0.45 && b.y < 0.6 && b.lastTouch !== best.id) {
      // DC4: a rolling ball he doesn't get a hand on caroms off his legs, away from him (once per man).
      b.lastTouch = best.id;
      const sp = Math.hypot(b.vx, b.vz);
      if (sp > 1.5) {
        const a = Math.atan2(b.z - best.z, b.x - best.x) + this.rng.gauss(0, 0.4);
        b.vx = Math.cos(a) * sp * 0.6 + best.vx * 0.3; b.vz = Math.sin(a) * sp * 0.6 + best.vz * 0.3; b.vy = Math.max(b.vy, 0.8 + this.rng.next());
        b.hop = 1; this.emit('ballKicked', { player: best.id });
      }
    }
  }

  /** Roughing the passer (late hits on a QB who just threw) and defensive holding in man coverage. */
  checkLateHits(dt) {
    if (this.kick) return;
    const qb = this.bySlot(this.offIdx, 'QB');
    if (qb && this.releaseT !== undefined && this.t - this.releaseT > 0.25 && this.t - this.releaseT < 0.6) {
      for (const d of this.players) {
        if (d.team === qb.team || d.engagement || d.state !== 'active') continue;
        const dist = Math.hypot(d.x - qb.x, d.z - qb.z);
        // Only a man still running into him: standing beside him is no hit.
        if (dist < 0.9 && ((qb.x - d.x) * d.vx + (qb.z - d.z) * d.vz) / (dist || 1) > 3 && this.rng.next() < 0.03 * foulRate(this) * dt * 60 / 10) {
          addFoul(this, 'roughing', d.team, d, { spotX: qb.x });
          break;
        }
      }
    }
    // GA6: a defender who can't pull up and hits a QB who already slid (the slide gives himself up): unnecessary roughness, by awareness.
    const sl = this.ball.state === 'held' ? this.players[this.ball.carrier] : null;
    if (sl?.slideSpot && !this._slideHit && sl.slot === 'QB') {
      for (const d of this.players) {
        if (d.team === sl.team || d.state !== 'active' || this.isHumanControlled(d) || Math.hypot(d.x - sl.x, d.z - sl.z) > 0.9) continue;
        const cl = ((sl.x - d.x) * d.vx + (sl.z - d.z) * d.vz) / (Math.hypot(sl.x - d.x, sl.z - d.z) || 1);
        if (cl < 5) continue;
        this._slideHit = true;
        if (this.rng.next() < 0.3 * (1.2 - this.R(d, 'awareness') / 100) * foulRate(this)) { addFoul(this, 'unr_def', d.team, d, { spotX: sl.slideSpot.x }); this.emit('lateSlideHit', { player: d.id }); }
        break;
      }
    }
    if (!this.passThrown && this.offPlay.type === 'pass' && this.t > 0.8 && this.t < 3) {
      for (const d of this.players) {
        if (d.task?.type !== 'man') continue;
        const r = this.players[d.task.target];
        const sep = Math.hypot(r.x - d.x, r.z - d.z);
        // Beaten at the break and grabbing to recover.
        if (sep < 1 && Math.hypot(r.vx, r.vz) - Math.hypot(d.vx, d.vz) > 2.5 && this.rng.next() < 0.01 * foulRate(this) * dt * 60) {
          addFoul(this, 'holding_def', d.team, d, { spotX: d.x });
        }
        // Contact past five yards before the ball is thrown: illegal contact.
        else if (sep < 1.0 && this.toLocal(r.x, r.z).down > 5.5 && this.rng.next() < 0.0012 * foulRate(this) * dt * 60) {
          addFoul(this, 'illegal_contact', d.team, d, { spotX: d.x });
        }
      }
    }
  }

  /** Yards from the line of scrimmage to the defense's end line (deep zones and alignments stay inside it). */
  roomDeep() { return END_X - this.losX * this.dir - 1.5; }

  /** QB-only plays: kneel downs, spikes and designed QB runs. */
  /** Tush push timing: a needle sweeps across a bar; the push is as good as how close to the middle A lands. */
  // (UPDATE 5.2, the user's reference video) A human's needle sweeps at the line before the snap (session.js advances pushPre); the
  // A press that snaps the ball is the timing. The CPU (and old flows) still time it in the first beat of the play.
  pushNeedle() { const t = (this.state === 'presnap' ? this.pushPre || 0 : this.push ? this.t - this.push.t0 : 0) * 1.7; const k = t % 2; return k < 1 ? k : 2 - k; }
  /** The timing press at the line: quality from how close the needle is to the middle. */
  pushAtSnap() {
    const d = Math.abs(this.pushNeedle() - 0.5);
    this.push = { t0: 0, quality: d < 0.08 ? 1 : d < 0.18 ? 0.65 : d < 0.3 ? 0.35 : 0 };
    this.emit('push', { quality: this.push.quality });
  }

  updatePush(input) {
    if (!this.offPlay.push || this.isKick) return;
    if (!this.push) this.push = { t0: this.t, quality: null };
    if (this.push.quality !== null) return;
    // career, not the QB (or coach mode): nobody is there to time it
    const human = this.isHuman(this.offIdx) && this.controlledId === this.bySlot(this.offIdx, 'QB')?.id;
    if (!human) { this.push.quality = this.rng.range(0.25, 0.85); return; }
    const f = input?.perTeam ? input[this.offIdx] : input;
    if (f?.pressed?.A) {
      const d = Math.abs(this.pushNeedle() - 0.5);
      this.push.quality = d < 0.08 ? 1 : d < 0.18 ? 0.65 : d < 0.3 ? 0.35 : 0;
      this.emit('push', { quality: this.push.quality });
    } else if (this.t - this.push.t0 > 1.4) { this.push.quality = 0; this.emit('push', { quality: 0 }); }
  }

  /** A run where the QB fakes to the back and keeps it wide the other way: the defense chases the fake. */
  nakedBoot() { const p = this.offPlay; return p.type === 'run' && p.run?.carrier === 'QB' && !p.run.style && Math.abs(p.run.aim[1]) >= 5 && /boot|naked|fake/i.test(p.name); }

  updateQBSpecial() {
    const qb = this.bySlot(this.offIdx, 'QB');
    if (!qb || this.ball.carrier !== qb.id || this.ball.state !== 'held') return;
    const t = qb.task?.type;
    if (t === 'kneel' && this.t > 0.35 && qb.state === 'active') { qb.kneeling = true; qb.anim = 'kneel'; this.tackleCarrier(qb, null, 0); qb.fallT = 0.15; qb.vx = qb.vz = 0; }
    else if (t === 'spike' && this.t > 0.3 && qb.state === 'active') { this.ball.vx = this.ball.vz = 0; this.ball.vy = -6; this.ball.y = 1.6; qb.anim = 'throw'; qb.animT = 0.2; this.stats.spike = true; this.stats.spikeT = this.t; incomplete(this, 'spike'); }
    // Designed QB runs ride the mesh with the back for a beat so the blocks set up (draws sell the pass longer).
    else if (t === 'qb_keep' && this.t > (this.offPlay.run.style === 'draw' ? 0.6 : qb.task.option || this.toLocal(qb.x, qb.z).down > -2 && !this.nakedBoot() ? 0.15 : 0.4)) {
      const run = this.offPlay.run;
      const option = qb.task.option;
      // A sneak is a straight-ahead QB run from under center; everything else is a designed run (or the option keep).
      const sneak = !option && (Math.abs(run.aim[1]) < 1 || /sneak/i.test(this.offPlay.name)) && run.style !== 'draw' && this.toLocal(qb.x, qb.z).down > -2;
      const aim = option ? this.toWorld(0.5, (run.side || 1) * 7) : this.toWorld(run.aim[0], run.aim[1]);
      this.setRunner(qb, 'keep');
      qb.task.aim = aim; qb.task.aimUntil = this.t + (sneak ? 0.8 : 1.3);
      if (sneak) {
        qb.task.sneak = true; this.sneaker = qb; qb.task.t0 = this.t;
        // Square behind the center, low, into the pile. How far the push gets him is set by the timing (driveSneak).
        qb.facing = this.dir > 0 ? 0 : Math.PI;
      }
      if (option) {
        qb.task.option = true;
        const rb = this.bySlot(this.offIdx, run.carrier);
        if (rb && rb.state === 'active') rb.task = { type: 'pitch_trail' };
      }
    }
  }

  /** A sneak is a dive into bodies: straight ahead as far as the push carries him, then everyone around goes down on top. */
  driveSneak(dt) {
    const s = this.sneaker, b = this.ball;
    if (!this.offPlay.push || !s || b.carrier !== s.id || b.state !== 'held' || s.state !== 'active' || !s.task?.sneak) return;
    s.task.gain ??= -0.9 + 2.8 * (this.push?.quality ?? 0.5) + this.rng.range(-0.5, 0.8);
    s.desired.x = this.dir * 3.5; s.desired.z = 0;
    s.x += this.dir * 1.6 * (this.push?.quality ?? 0.5) * dt; // the men behind him carry the pile
    if (this.toLocal(s.x, s.z).down < s.task.gain && this.t - s.task.t0 < 1.0) return;
    const pile = this.players.filter((q) => q !== s && q.state === 'active' && Math.hypot(q.x - s.x, q.z - s.z) < 2)
      .sort((a, c) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(c.x - s.x, c.z - s.z));
    s.vx *= 0.3; s.vz *= 0.3; // stopped in the pile, so he does not slide on out of it
    this.tackleCarrier(s, pile.find((q) => q.team !== s.team) ?? null, 0.6);
    for (const q of pile.slice(0, 5)) {
      const a = Math.atan2(s.z - q.z, s.x - q.x) - q.facing;
      if (q.engagement) this.breakEngagement(q.engagement);
      q.state = 'tackled'; q.anim = 'falling'; q.animT = 0; q.fallT = this.rng.range(0.3, 0.55);
      q.fallDir = { fwd: Math.cos(a), side: Math.sin(a) }; q.vx = (s.x - q.x) * 0.8; q.vz = (s.z - q.z) * 0.8;
    }
  }

  /** Speed option: the QB pitches to the trailing back (CPU when a defender closes; the human with LB). */
  pitchOption() {
    const b = this.ball;
    const qb = this.players[b.carrier];
    if (!qb?.task?.option || b.state !== 'held') return false;
    const rb = this.bySlot(this.offIdx, this.offPlay.run.carrier);
    if (!rb || rb.task?.type !== 'pitch_trail' || rb.state !== 'active') return false;
    if (this.toLocal(qb.x, qb.z).down > 0.5) return false; // no forward laterals
    b.state = 'snap'; b.t = 0; b.T = 0.35; b.from = { x: qb.x, y: 1.1, z: qb.z }; b.carrier = rb.id; b.pitch = true; this.optionPitch = true;
    qb.task = { type: 'escort' };
    qb.anim = 'throw'; qb.animT = 0.15;
    this.emit('pitch', { from: qb.id, to: rb.id });
    return true;
  }

  updateOption() {
    const b = this.ball;
    if (b.state !== 'held') return;
    const qb = this.players[b.carrier];
    if (!qb?.task?.option || this.isHumanControlled(qb)) return;
    const l = this.toLocal(qb.x, qb.z);
    let near = 99;
    for (const d of this.players) if (d.team !== qb.team && d.state === 'active' && !d.engagement) near = Math.min(near, Math.hypot(d.x - qb.x, d.z - qb.z));
    if (near < 3 || Math.abs(l.lat) > 6.5) this.pitchOption();
  }

  syncBall() {
    const b = this.ball;
    if (b.state !== 'held') return;
    const c = this.players[b.carrier];
    if (!c) return;
    const pos = this.carrierBallPos(c);
    b.x = pos.x; b.z = pos.z; b.y = pos.y;
  }

  /**
   * Where the ball actually is for a carrier: tucked just in front of the body while running, and
   * carried forward as he falls (matches the falling animation, which pitches the body forward from
   * the feet). The dead-ball spot and goal-line plane both use this, not the player's feet.
   */
  carrierBallPos(c) {
    const fx = Math.cos(c.facing), fz = Math.sin(c.facing);
    const sc = c.height / 2.06;
    let fwd = 0.15, y = BALL_CARRY_HEIGHT;
    const falling = c.state === 'tackled' || (c.state === 'down' && c.anim !== 'getup');
    let side = 0;
    if (falling && c.move?.type !== 'slide' && !c.slideSpot) {
      const k = c.state === 'down' ? 1 : Math.min(1, c.animT / 0.45);
      const a = k * 1.45;
      const f = c.fallDir || { fwd: 1, side: 0 };
      if (f.fwd < -0.25) {
        // Over backward (render 'falling' back pose): the ball is at his chest as he lands on his back, behind his feet.
        fwd = 0.15 - 0.85 * Math.sin(a) * sc;
        y = 0.18 + 1.0 * Math.cos(a) * sc;
      } else {
        // Forward / to the side: the body pitches over by max(0.35, fwd) and rolls with `side` (players.js 'falling').
        const reach = 1.05 * Math.sin(a) * sc;
        fwd = 0.15 + reach * Math.max(0.35, f.fwd) + (c.reachOut ? 0.45 * k * sc : 0); // A8: the ball stretched out ahead
        side = reach * f.side * 0.8;
        y = 0.18 + 1.0 * Math.cos(a) * sc;
      }
    }
    else if (c.move?.type === 'dive') fwd += Math.min(1, c.move.t / 0.3) * 0.6 * sc; // IF6: a diving runner leads with the ball (the goal-line plane)
    // side: + = to his left in sim angles (render rootRoll = -side)
    return { x: c.x + fx * fwd - fz * side, z: c.z + fz * fwd + fx * side, y };
  }

  /** Called whenever someone new gains possession of the ball as a runner. */
  setRunner(p, how) {
    this.ballLiveRun = true;
    this.ball.state = 'held';
    this.ball.carrier = p.id;
    p.task = { type: 'carrier', how, t0: this.t };
    p.wantsBall = false;
    if (p.engagement) this.breakEngagement(p.engagement);
    if (p.team !== this.possTeam) {
      this.possTeam = p.team;
      // Every block flips with the ball: the old blockers have to chase now, and the men they held are free to block for him.
      while (this.engagements.length) this.breakEngagement(this.engagements[0]);
      this.emit('turnover', { how, player: p.id });
    }
    // Co-op: the runner is player 2's man → he keeps him (player 1 stays where he is); else player 1 takes the ball.
    const coopRuns = this.coopTeam !== null && p.id === this.coopId;
    for (const t of this.humanTeams) this.withHuman(t, () => {
      if (coopRuns && t === this.coopTeam) return;
      if (p.team === t) this.controlledId = this.lockId >= 0 ? this.lockId : p.id; // career: stay on your player
      else if (!this.players[this.controlledId] || this.players[this.controlledId].team !== t) {
        this.controlledId = this.nearestTo(t, p).id;
      }
    });
    // A designed QB run from the gun starts long before a handoff would: nobody knows yet that he isn't dropping back or giving it.
    const late = how === 'keep' && this.t < 0.7 && this.offPlay.run?.style !== 'speed_option' && this.toLocal(p.x, p.z).down < -2.5;
    for (const q of this.players) {
      if (q === p) continue;
      if (q.team === p.team) {
        if (!q.engagement && q.task?.type !== 'pass_block' && q.task?.type !== 'run_block' && q.task?.type !== 'kr_block') q.task = { type: 'escort' };
        if (q.slot === 'QB' && q.task?.type !== 'escort') q.task = { type: 'escort' };
      } else {
        // Defenders right on top of the catch/handoff react almost instantly.
        const near = Math.hypot(q.x - p.x, q.z - p.z) < 4 ? 0.2 : 1;
        // A QB crossing the line is in front of the zone defenders' eyes (they were reading him): quick reaction.
        const qbRun = how === 'scramble' ? (q.task?.type !== 'man' ? 0.3 : 0.75) : 1;
        // HA9 / IA2: a zone defender already playing the ball (breaking on the throw, rallying to it) is moving at the catch: quicker read.
        const onBall = how === 'catch' && q.task?.type === 'ball' && q.task.prev?.type === 'zone' ? (q.task.rally ? 0.9 : 0.75) : 1;
        q.task = { type: 'pursue', at: this.t + reactionDelay(this, q) * near * qbRun * onBall * (this.optionPitch ? (q === this._pg ? 0 : 0.5) : how === 'handoff' ? 1.3 : how === 'keep' ? (this.nakedBoot() ? 2 : 1.4) : 1) + (late ? (this.offPlay.run.style === 'draw' ? 0.2 : 0.4) : 0) };
        // Kick coverage keeps its lanes while closing so the returner can't find a seam. Kickoffs stay wider, so there are seams
        // to hit; the two safeties come straight for him.
        if (this.kick && q.team === this.offIdx) q.task.lane = (q.alignZ - this.ballZ) * (this.kick.type !== 'kickoff' ? 0.35 : q.slot === 'L5' || q.slot === 'R5' ? 0 : 0.8);
      }
    }
  }

  nearestTo(team, target) {
    let best = null, bd = 1e9;
    for (const p of this.players) {
      if (p.team !== team || p.state === 'down') continue;
      const d = Math.hypot(p.x - target.x, p.z - target.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best || this.players.find((p) => p.team === team);
  }

  breakEngagement(e) {
    if (!e) return;
    e.b.engagement = null;
    e.d.engagement = null;
    for (const h of e.helpers || []) h.engagement = null;
    const i = this.engagements.indexOf(e);
    if (i >= 0) this.engagements.splice(i, 1);
  }

  tackleCarrier(c, tackler, power = 1) {
    if (c.state === 'tackled') return;
    c.state = 'tackled';
    // A slide keeps its own pose through the end of the play (no fall).
    if (!c.slideSpot) { c.anim = 'falling'; c.animT = 0; }
    c.fallT = 0.33 + Math.min(0.15, Math.hypot(c.vx, c.vz) * 0.02); // a knee is on the turf after ~0.38 s (measured on the drawn falls)
    // Which way he goes down (his frame): his momentum plus the shove of the tackler. A runner hit head-on goes over
    // backward, one wrapped from the side falls away from the tackler. The renderer draws the fall this way and the
    // ball is spotted where it lands (carrierBallPos), so the spot matches the picture (sacks were up to 2 yds off).
    let vx = c.vx, vz = c.vz;
    if (tackler && tackler !== c) {
      const dx = c.x - tackler.x, dz = c.z - tackler.z, d = Math.hypot(dx, dz) || 1;
      const hit = Math.max(2, Math.hypot(tackler.vx, tackler.vz) * 0.6);
      vx += (dx / d) * hit; vz += (dz / d) * hit;
    }
    const a = Math.hypot(vx, vz) > 0.6 ? Math.atan2(vz, vx) - c.facing : 0;
    c.fallDir = { fwd: Math.cos(a), side: Math.sin(a) };
    // Reach (plan A8): going down forward within reach of the goal line or the line to gain, he stretches the ball out ahead
    // (carrierBallPos adds the arm, players.js draws it in his outstretched hand). Most runners do; the spot is where the ball is.
    if (c.fallDir.fwd > 0.3 && !c.slideSpot && !c.kneeling && c.task?.type !== 'qb_pass' && this.ball.carrier === c.id) {
      const td = this.teamDir(c.team), toGoal = GOAL_X - c.x * td;
      const toLine = c.team === this.offIdx && this.firstDownX != null ? (this.firstDownX - c.x) * td : -1;
      // KA6: a man hitting him from the side ties up the ball arm: he gets it out less often
      const side = tackler && tackler !== c ? Math.abs(-Math.sin(c.facing) * (c.x - tackler.x) + Math.cos(c.facing) * (c.z - tackler.z)) / (Math.hypot(c.x - tackler.x, c.z - tackler.z) || 1) : 0;
      // LT + RS up (a human's effort reach, the last 1.2 s): he stretches it out wherever he goes down.
      if (c.reachT != null && this.t - c.reachT < 1.2) c.reachOut = true;
      else if (((toGoal > 0 && toGoal < 2.2) || (toLine > 0 && toLine < 1.8)) && Math.abs(c.z) < HALF_WIDTH - 0.8) c.reachOut = this.rng.next() < (side > 0.7 ? 0.4 : 0.75);
    }
    this.stats.tackler = tackler ? tackler.id : null;
    this.emit('tackle', { player: c.id, tackler: tackler?.id, power });
  }

  updateTackledCarrier(dt) {
    // Players who fumbled while being tackled still fall.
    for (const p of this.players) {
      if (p.state !== 'tackled' || p.id === this.ball.carrier && this.ball.state === 'held') continue;
      p.fallT -= dt; p.x += p.vx * dt; p.z += p.vz * dt; p.vx *= 0.9; p.vz *= 0.9;
      if (p.fallT <= 0) { p.state = 'down'; p.downT = 1.5; p.anim = 'down'; }
    }
    const c = this.carrier();
    if (!c || c.state !== 'tackled' || this.state !== 'live') return;
    c.fallT -= dt;
    const slide = c.knocked ? 0.965 : 0.9; // knocked off his feet he travels
    c.vx *= slide; c.vz *= slide;
    c.x += c.vx * dt; c.z += c.vz * dt;
    if (c.swing) c.facing += c.swing * dt; // A3 hip drag: swung round by the hips as he falls
    // Reaching the ball over the goal line while going down is a touchdown.
    const bp = this.carrierBallPos(c);
    if (bp.x * this.teamDir(c.team) >= GOAL_X && Math.abs(bp.z) < HALF_WIDTH) { closeTackleLog(this, c, bp.x); this.whistle('td'); return; }
    if (c.fallT <= 0) {
      closeTackleLog(this, c, bp.x);
      c.state = 'down';
      c.downT = 2;
      c.anim = c.slideSpot ? 'slide' : c.smother ? 'smother' : 'down';
      this.whistle('tackle');
    }
  }

  /** Until the throw a man on his route stays on the field: he slows in time to stop at the sideline and works along it. */
  stayIn(p) {
    const s = Math.sign(p.z), room = Math.max(0, IN_Z - Math.abs(p.z)), v = Math.sqrt(1.4 * p.accel * room);
    if (p.desired.z * s > v) p.desired.z = room ? s * v : -s * 1.5; // knocked over the line: he steps back in
  }

  /**
   * Forward progress: while a defender has hold of the runner (or he is going down), remember the furthest point the ball reached
   * (c.fp, along his team's direction). Wrapped up and driven back 2+ yards = whistle. Breaking free
   * (nobody on him for 0.35 s) starts fresh, so reversing field after shaking a tackle still counts.
   */
  forwardProgress(c, bp, td) {
    const contact = !c.slideSpot && !!(c.wrap || c.trip || c.state === 'tackled');
    const f = bp.x * td;
    if (contact) {
      c.fpT = this.t;
      if (c.fp === undefined || f > c.fp) { c.fp = f; c.fpZ = bp.z; }
      const pocketQB = c.slot === 'QB' && !this.passThrown && !this.qbCrossed;
      if (f < c.fp - (this.slick ? 1.5 : 2) && c.state === 'active' && !pocketQB) { this.emit('forwardProgress', { player: c.id }); this.tackleCarrier(c, null, 0); c.fallT = 0.1; return false; } // JA5: on a wet field he loses his feet sooner
    } else if (c.fp !== undefined && this.t - c.fpT > 0.35) c.fp = undefined;
    return false;
  }

  checkRules() {
    if (this.state !== 'live') return;
    const c = this.carrier();
    if (!c || this.ball.state !== 'held') return;
    const l = this.toLocal(c.x, c.z);
    if (c.slot === 'QB' && c.team === this.offIdx && !this.passThrown && l.down > 0.2 && !this.qbCrossed) {
      this.qbCrossed = true;
      if (c.task?.type !== 'carrier') this.setRunner(c, 'scramble');
    }
    // QB takes off (running at the line before the throw): underneath defenders come up right away.
    if (!this.scramble && c.slot === 'QB' && c.team === this.offIdx && !this.passThrown && this.offPlay.type === 'pass' &&
        c.vx * this.dir > 2.5 && l.down > -2.5) {
      this.scramble = true;
      this.emit('scramble', { player: c.id });
      // He can still throw until he crosses the line: man defenders stay on their men, and only a zone defender with
      // nobody to cover nearby comes up for him (the rest of the coverage holds: no free 5-yard dump-offs).
      // Rushers he runs past come off their blocks (a lineman can't hold a man who's chasing the ball carrier).
      for (const d of this.players) {
        if (d.team === c.team || !d.engagement || Math.hypot(d.x - c.x, d.z - c.z) > 2.4) continue;
        if (this.rng.next() < 0.55 + this.R(d, 'blockShed') * 0.003) { this.breakEngagement(d.engagement); d.task = { type: 'pursue', at: this.t + 0.1 }; }
      }
      for (const d of this.players) {
        if (d.team === c.team || d.engagement || d.task?.type !== 'zone') continue;
        const dl = this.toLocal(d.x, d.z);
        if (dl.down > 11) continue;
        let near = 99;
        for (const r of this.players) if (r.team === c.team && (r.task?.type === 'route' || r.task?.type === 'catch')) near = Math.min(near, Math.hypot(r.x - d.x, r.z - d.z));
        // The underneath defender right in front of him (between the tackles, short) comes up no matter who's near.
        const inFront = dl.down < 7 && Math.abs(dl.lat - this.toLocal(c.x, c.z).lat) < 4.5;
        if (!inFront && (near < 5.5 || Math.hypot(d.x - c.x, d.z - c.z) > 9)) continue;
        d.task = { type: 'pursue', at: this.t + reactionDelay(this, d) };
      }
    }
    const td = this.teamDir(c.team);
    const bp = this.carrierBallPos(c), ballIn = Math.abs(bp.z) < HALF_WIDTH;
    // On his feet his planted shoes decide; going down (or sliding) his body does. In the air he isn't out until he lands.
    const air = (c.state === 'active' && (c.move?.type === 'dive' || c.move?.type === 'hurdle')) || this.t - (c.hurdleT ?? -9) < 0.5;
    const body = c.state === 'tackled' || c.state === 'down' || c.move?.type === 'slide';
    const at = air ? null : body ? (Math.abs(c.z) > HALF_WIDTH ? 'out' : 'in') : feetAt(c);
    if (ballIn || at === 'in') c.outX = null; else c.outX ??= bp.x; // where the ball left the field: the spot when he lands out
    if (at === 'out') { this.whistle('oob'); return; }
    if (this.forwardProgress(c, bp, td)) return;
    if (bp.x * td >= GOAL_X && c.state !== 'tackled' && (ballIn || at === 'in')) { this.whistle('td'); return; }
    if (c.x * td <= -END_X) { this.whistle('oob'); return; }
  }

  /** After the whistle the men round the ball walk off toward their own side, each in his own time: no wall of statues round the pile. */
  peelOff(p) {
    if (this.result.touchdown !== null || this.deadT < 0.3 + (p.id % 5) * 0.12) return;
    const dx = p.x - this.ball.x, dz = p.z - this.ball.z, d = Math.hypot(dx, dz);
    if (d > 5 + (p.id % 4)) return;
    let x = dx / (d || 1) - this.teamDir(p.team) * 0.9, z = dz / (d || 1);
    const n = Math.hypot(x, z) || 1, v = 1.7 + (p.id % 3) * 0.4;
    p.desired.x = (x / n) * v; p.desired.z = (z / n) * v;
  }

  whistle(reason) {
    if (this.state !== 'live') return;
    this.state = 'dead';
    this.deadT = 0;
    this.result = this.buildResult(reason);
    applyReturnFoul(this, this.result);
    this.emit('whistle', { reason });
    // JA2: a man who just left his feet for a dive / hit stick pulls up at the whistle instead of landing on the pile
    for (const p of this.players) if (p.state === 'active' && p.move && p.move.t < 0.25 && (p.move.type === 'tackle_dive' || p.move.type === 'hitstick')) { p.move = null; p.vx *= 0.5; p.vz *= 0.5; }
    if (this.result.touchdown !== null) this.emit('touchdown', { team: this.result.touchdown });
    if (this.result.safety) this.emit('safety', {});
    if (this.kick && this.kick.type !== 'fg' && this.result.possTeam === this.offIdx && !this.result.touchdown) this.result.turnover = false;
  }

  buildResult(reason) {
    const c = this.carrier();
    const r = {
      reason,
      offTeam: this.offIdx,
      possTeam: this.possTeam,
      playType: this.offPlay.type,
      losX: this.losX,
      dir: this.dir,
      spotX: this.losX,
      spotZ: this.ballZ,
      yards: 0,
      touchdown: null,
      safety: false,
      touchback: false,
      turnover: !KICK_PLAYS.has(this.offPlay.type) && this.possTeam !== this.offIdx,
      interception: false,
      fumbleLost: false,
      incomplete: reason === 'incomplete',
      sack: false,
      outOfBounds: reason === 'oob',
      passAttempt: this.passThrown && this.stats.passer !== null,
      complete: false,
      duration: this.t,
      ...this.stats,
    };
    if (this.kick) {
      r.kickType = this.kick.type;
      r.turnover = false;
      r.kicker = this.kick.kickerId;
      r.blocked = !!this.kick.blocked;
      if (reason === 'blockedDead') {
        r.possTeam = this.defIdx;
        r.spotX = clamp(this.ball.x, -GOAL_X, GOAL_X); r.spotZ = this.ball.z;
        return r;
      }
      if (reason === 'fg') {
        r.fgGood = !!this.kick.fgGood;
        r.possTeam = this.offIdx;
        return r;
      }
      r.onsideKick = this.kick.style === 'onside';
      if (['touchback', 'fairCatch', 'downed', 'kickOOB', 'kickShort'].includes(reason)) {
        r.possTeam = this.defIdx;
        r.touchback = reason === 'touchback';
        if (r.touchback && this.kick.touchbackYL) r.touchbackYL = this.kick.touchbackYL;
        r.kickShort = reason === 'kickShort'; // dynamic kickoff landed short of the landing zone
        r.fairCatch = reason === 'fairCatch';
        r.downed = reason === 'downed';
        r.kickOOB = reason === 'kickOOB';
        const b = this.ball;
        r.spotX = clamp(b.x, -GOAL_X, GOAL_X);
        r.spotZ = b.z;
        r.kickDistance = Math.abs(b.x - this.losX);
        return r;
      }
      r.returnFrom = this.kick.caughtAt ? this.kick.caughtAt.x : null;
      r.kickDistance = this.kick.caughtAt ? Math.abs(this.kick.caughtAt.x - this.losX) : 0;
      r.onside = this.possTeam === this.offIdx;
    }
    if (reason === 'fumbleOOB') {
      // Out of bounds while loose: the fumbling team keeps it at that spot (or touchback/safety in an end zone).
      const b = this.ball;
      const team = b.looseFrom ?? this.possTeam;
      r.possTeam = team;
      r.turnover = this.kick ? false : team !== this.offIdx;
      const td = this.teamDir(team);
      if (b.x * td > GOAL_X) { r.touchback = true; r.possTeam = 1 - team; r.turnover = !this.kick && r.possTeam !== this.offIdx; r.spotX = 0; }
      else if (b.x * td < -GOAL_X) { r.safety = true; r.spotX = -GOAL_X * td; }
      // HF2: a fumble that goes forward out of bounds comes back to where it was fumbled.
      else r.spotX = clamp(b.fumX != null && (b.x - b.fumX) * td > 0 ? b.fumX : b.x, -GOAL_X, GOAL_X);
      r.spotZ = clamp(b.z, -HALF_WIDTH, HALF_WIDTH);
      r.yards = (r.spotX - this.losX) * this.dir;
      r.fumble = true;
      return r;
    }
    if (reason === 'incomplete' || reason === 'timeout' && !c) {
      r.spotX = this.losX;
      return r;
    }
    if (c) {
      r.carrierId = c.id;
      // Spot the ball where it is (or where a QB began his slide), not where the feet are.
      const bp = c.slideSpot || this.carrierBallPos(c);
      r.spotX = clamp(reason === 'oob' ? c.outX ?? bp.x : bp.x, -END_X, END_X);
      r.spotZ = bp.z;
      const td = this.teamDir(c.team);
      // Forward progress: a runner pushed back while in a defender's grasp gets the ball where his progress stopped.
      if (reason === 'tackle' && c.fp !== undefined && r.spotX * td < c.fp) { r.ballSpotX = r.spotX; r.spotX = clamp(c.fp * td, -END_X, END_X); r.spotZ = c.fpZ; r.forwardProgress = true; }
      if (reason === 'td') r.touchdown = c.team;
      else if (r.spotX * td <= -GOAL_X) {
        if (c.caughtInEZ) { r.touchback = true; if (this.kick?.touchbackYL) r.touchbackYL = this.kick.touchbackYL; }
        else r.safety = true;
      }
      r.yards = (r.spotX - this.losX) * this.dir;
      if (r.touchdown === this.offIdx) r.yards = (GOAL_X * this.dir - this.losX) * this.dir;
      r.interception = !!this.stats.intBy;
      r.fumble = this.stats.fumbleBy !== undefined;
      r.fumbleLost = r.fumble && !this.kick && c.team !== this.offIdx;
      r.complete = this.stats.receiver !== null && !r.interception;
      r.sack = c.slot === 'QB' && c.team === this.offIdx && this.offPlay.type === 'pass' && !this.passThrown && !this.qbCrossed && r.yards < 0 && reason === 'tackle';
    }
    return r;
  }

  /** True once the play is over and the dead-ball wind down has played out. */
  get finished() { return this.state === 'dead' && this.deadT > 1.6; }
}

// Fake punt / FG spots -> the real kick formation's spot in the same place (special.json punt_fake / fg_fake vs punt / field_goal).
const FAKE_LOOK = { punt: { Y: 'LW', H: 'RW', X: 'GL', Z: 'GR', QB: 'PP' }, fg: { Y: 'LE', Z: 'RE', H: 'LW', F: 'RW', QB: 'H' } };

function stanceFor(p) {
  const slot = p.lookSlot || p.slot;
  if (['K', 'P', 'H', 'KR', 'KR2', 'PR'].includes(slot)) return 'stance2';
  if (slot === 'QB') return 'stance_qb';
  if (['LT', 'LG', 'C', 'RG', 'RT', 'LE', 'RE', 'LDT', 'RDT', 'DT', 'NT'].includes(slot)) return 'stance3';
  return 'stance2';
}

function dropFor(play, qbDown) {
  const steps = play.dropback || 5;
  const gun = qbDown < -2;
  const yards = gun ? { 1: 0.5, 3: 1.2, 5: 2.2, 7: 3.2 }[steps] ?? 2 : { 1: 1.5, 3: 3.5, 5: 5.5, 7: 7 }[steps] ?? 5;
  return yards;
}

export function reactionDelay(sim, p) {
  const awr = sim.R(p, 'awareness');
  let d = 0.6 - awr * 0.0045;
  if (sim.difficulty && p.team !== sim.humanTeam) d *= sim.difficulty.cpuReact ?? 1;
  d *= 1 - 0.3 * sim.sl(p.team, 'passCoverage');
  if (sim.defAdj?.keyed === sim.offPlay?.name && p.team === sim.defIdx) d *= 0.65; // he has seen this one: on it sooner
  // Coverage attitude (defAdj.aggr): aggressive defenders break on the throw sooner, conservative ones later.
  const ag = p.team === sim.defIdx ? sim.defAdj?.aggr : null;
  if (ag) d *= ag === 'aggressive' ? 0.78 : 1.15;
  if (p.task?.type === 'zone') d *= 0.8; // HA5: zone eyes are on the QB, they see the release
  if (p.jamWon) d *= 0.85; // IA6: a corner who won the jam is in phase, hip to hip: he sees the ball sooner
  else if (p.task?.type === 'man') d *= 1.3; // IA10: a man defender's eyes are on his receiver, he finds the ball late
  return Math.max(0.08, d);
}
