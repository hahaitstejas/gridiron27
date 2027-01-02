import * as THREE from 'three';

// Camera rig with smoothed follow. Modes: broadcast (behind the offense), endzone, sky, follow.
// Dec 15 (the owner): the game camera stays nearly straight down the field (it zooms, it doesn't swing); 0.62 rad swings looked like a spin.
const YAW_MAX = 0.12;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** A view as the point looked at, the way there (yaw, pitch), how far off the camera stands, and the lens. */
function viewOf(pos, at, fov) {
  const x = at.x - pos.x, y = at.y - pos.y, z = at.z - pos.z, r = Math.hypot(x, y, z) || 0.01;
  return { x: at.x, y: at.y, z: at.z, r, yaw: Math.atan2(z, x), pitch: Math.asin(y / r), fov, px: pos.x, py: pos.y, pz: pos.z };
}

/** The ball stays in the picture behind a returner: open the view upwards while it is above the frame, his feet (`rb` back) still in.
 *  Tilts `l` and returns the lens to use. */
function keepUp(p, l, ball, rd, rb, fov) {
  const out = (ball.x - p.x) * rd; // yards in front of the camera
  const top = out > 0 ? Math.min(1.1, Math.atan2((ball.y || 0) - p.y, out) + 0.15) : 0;
  const base = Math.atan2(l.y - p.y, Math.hypot(l.x - p.x, l.z - p.z)), half = (fov * Math.PI) / 360;
  if (top <= base + half) return fov;
  const feet = Math.atan2(-p.y, rb) - 0.05;
  l.y = p.y + Math.tan((top + feet) / 2) * Math.hypot(l.x - p.x, l.z - p.z);
  return Math.min(80, Math.max(fov, ((top - feet) * 180) / Math.PI));
}

export class CameraRig {
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(54, aspect, 0.3, 2500);
    this.mode = 'broadcast';
    this.pos = new THREE.Vector3(-40, 9, 0);
    this.look = new THREE.Vector3(-25, 0, 0);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    this._p = new THREE.Vector3();
    this._l = new THREE.Vector3();
    this.shake = 0; this.shakeK = 1; // Settings → Camera shake
    this.yaw = 0; // broadcast swing off the attack direction (carry / pass shots), radians
    this.at = new THREE.Vector3(); // what the camera looks at this frame (aim)
    this.fov = 54; // the lens the current shot asks for (camera.fov = the lens shown: they differ in a flight)
    this.shown = this.wanted = this.flight = null; // see glide(); shown = null: the next frame is simply there (film tools)
    this.hurry = 1; // sped-up games: flights go this much faster
    this.zoom = 1; // broadcast distance/height scale (settings: wide / tight)
    this.near = 1; // under 1 on phones: before the throw only, so the men aren't specks on a small screen
  }

  /**
   * focus: {x, y, z} point to follow (ball). dir: +1/-1 direction the camera faces along x.
   * phase: 'presnap' | 'live' | 'air' | 'dead'. snap = true teleports.
   */
  update(dt, focus, dir, phase, snap = false, extra = {}) {
    const p = this._p, l = this._l;
    const fz = focus.z;
    let fov = 54; // lens per shot, eased below
    // A presentation shot (touchdown celebration) overrides the mode: low, in front of the subject.
    // Touchdown (Dec 2026, E2): keep following the scorer through the end zone a beat before the celebration close-up takes over,
    // then ease into it (slower look-at) instead of cutting.
    let shot = extra.shot;
    this.eyeOn = null;
    if (shot) {
      if (this._shotAge === undefined) { this._shotAge = 0; this._shotHold = focus.td && /^(carry|breakaway|kickcam)$/.test(this._lastPhase || '') ? 0.8 : 0; }
      this._shotAge += dt;
      if (this._shotAge < this._shotHold) shot = null;
    } else { this._shotAge = undefined; }
    // A close-up is a cutscene: it cuts in and out (the owner, Dec 25).
    if (!!shot !== !!this._wasShot) { snap = true; this.cuts = true; }
    if (this.debug) { p.set(...this.debug.p); l.set(...this.debug.l); } // dev screenshots (window.__g27.renderer.rig.debug)
    else if (shot) {
      const fx = Math.cos(shot.facing), fz2 = Math.sin(shot.facing);
      const c = shot.close || 0; // 0 = the wide shot, 1 = tight on the scorer after a picked celebration
      const dist = 8 - c * 4.4, side = 2.5 - c * 1.3, up = 4.2 - c * 2.4;
      p.set(shot.x + fx * dist + fz2 * side, up, shot.z + fz2 * dist - fx * side);
      l.set(shot.x, 1.1 + c * 0.25, shot.z);
      fov = 54 - c * 18; // zoom in on him (the owner: close-ups should feel close)
    } else switch (this.mode) {
      case 'endzone':
        p.set(focus.x - dir * 30, 14, fz * 0.3);
        l.set(focus.x + dir * 5, 0, fz * 0.8);
        break;
      case 'all22':
        // Coaches' film: high above the back of the play, wide enough for all 22 (and the deep safeties).
        p.set(focus.x - dir * 26, 30, fz * 0.2);
        l.set(focus.x + dir * (phase === 'air' ? 16 : 10), 0, fz * 0.4);
        break;
      case 'skycam':
        // The cable-suspended camera right behind the offense, a little above helmet height... and following the ball.
        p.set(focus.x - dir * (phase === 'air' ? 11 : 8.5), phase === 'air' ? 9 : 6.2, fz * 0.95);
        l.set(focus.x + dir * 9, 1.2, fz);
        break;
      case 'cable': {
        // Sideline cable cam: low on the near sideline, moving with the ball (classic side-on TV view, pulled in).
        const side = extra.sideline ?? -1;
        p.set(focus.x - dir * 4, 6.5, side * 36);
        l.set(focus.x + dir * 2, 0.5, fz * 0.6);
        break;
      }
      case 'sky':
        p.set(focus.x - dir * 6, 42, fz);
        l.set(focus.x + dir * 3, 0, fz);
        break;
      case 'art':
        // Play art (hold RT at the line): pulled up and back so every route and the whole defense is in view.
        // (Dec 2026, the owner: "RT goes too up") the reference holds the broadcast angle, just a little higher and further back.
        // (Dec 11, the owner: height good, but see every player and the deep back): wider and further back, aimed lower.
        // Checked with a scratch script: all 22 in frame above the scorebug on several snaps.
        p.set(focus.x - dir * 17.5, 9.6, fz * 0.6);
        l.set(focus.x + dir * 5, 0, fz * 0.7);
        fov = 62;
        break;
      case 'follow':
        p.set(focus.x - dir * 7, 3.2, fz + (extra.side ?? 3));
        l.set(focus.x + dir * 4, 1, fz);
        break;
      default: {
        if (phase === 'fg') {
          // Dec 16 (the owner's full-screen reference clip, fitted to it: holder 70% down the frame, the line 57%, the posts in
          // view at the top): 17 yds behind the holder, 8.25 up, 15 deg down, 50 deg lens. Once the kick is away the camera
          // goes after the ball, aimed at it (Dec 24: panning to the posts was confusing), and stops 16 yds in front of them.
          const c0 = focus.x - dir * 24, ball = focus.ball, far = dir * 44; // 44 = 16 yds short of the posts
          if (ball) {
            const cx = dir * Math.max(dir * c0, Math.min(dir * ball.x - 14, dir * far));
            fov = 46;
            p.set(cx, 8.25, fz * 0.5 + ball.z * 0.5);
            l.set(dir * Math.min(dir * ball.x, 61), Math.max(1, ball.y), ball.z);
          } else {
            fov = 50.6;
            p.set(c0, 8.25, fz);
            l.set(c0 + dir * 10, 8.25 - 10 * Math.tan(15.2 * Math.PI / 180), fz * 0.5);
          }
          break;
        }
        if (phase === 'goalline') {
          // N8: goal-line snap: low in the end zone just behind the goal line, looking back out at the pile (eased by the rig).
          const gd = focus.dir || dir;
          p.set(gd * 53.5, 2.1, Math.max(-12, Math.min(12, focus.z * 0.5)));
          l.set(focus.x - gd * 1.2, 1.0, focus.z);
          fov = 50;
          break;
        }
        if (phase === 'breakaway') {
          // A runner in the open (main.js `breakaway`): a low chase shot from one side (the field side when he's near a sideline), about 9 yds behind and 6 to
          // the side, just over helmet height, looking a little ahead of him, so the pursuit behind him is in frame and you
          // can see whether he pulls away.
          // Dec 15 (the owner: "camera angles should be relatively straight all the time but can zoom"): straight behind him, not side-on.
          const bd = focus.dir || dir; // returns pass their own direction
          p.set(focus.x - bd * 8.5 * this.zoom, 3.4 * this.zoom, focus.z);
          l.set(focus.x + bd * 5, 1.0, focus.z);
          fov = 50;
          break;
        }
        if (phase === 'onside') {
          // Onside kick, snap to whistle: close behind one side, high enough to see the ball and the men round it. Never turns round.
          const d = focus.dir;
          p.set(focus.x - d * 15 * this.zoom, 9 * this.zoom, focus.z * 0.8);
          l.set(focus.x + d * 3, 0.5, focus.z * 0.9);
          fov = 50;
          break;
        }
        if (phase === 'kickcam' && focus.kc) {
          // Kickoffs / punts (Dec 2026, E4 / E5): high behind the kicking team, rising as the ball goes up and following its flight;
          // when a returner has it live it cuts low behind him, facing upfield like the carry shot.
          const kc = focus.kc, kd = kc.kd;
          if (kc.run && !this._kr) this.brisk = true; // the kick is away: turn to the returner fast (the owner: it came too late)
          this._kr = kc.run || this._kr ? 1 : 0; // a cut (Dec 24): the two shots face each other, easing between them flipped over the top
          const e = this._kr, z0 = this.zoom;
          // While the kick is up the eyes stay on the ball through the swing (glide): it used to look at the returner and lose it.
          if (kc.flying) this.eyeOn = focus;
          // A: behind the kicker
          const ay = Math.min(1, (focus.y || 0) / 25);
          const aBack = (kc.punt && !kc.launched ? 16 : 22 + 12 * ay) * z0, aUp = (kc.punt && !kc.launched ? (kc.px != null ? 7 : 9) : 12 + 12 * ay) * z0;
          // Your coverage chasing a return: far enough back that your man is in it with the returner.
          const back = kc.me == null ? aBack : Math.max(20, Math.min(40, (focus.x - kc.me) * kd + 11)) * z0, up = kc.me == null ? aUp : back * 0.5;
          const ax = kc.px != null && kc.punt && !kc.launched ? kc.px - kd * 12 * z0 : focus.x - kd * back, az = focus.z * 0.5;
          // B: behind the returner, facing upfield (-kd)
          const sp = Math.hypot(kc.vx || 0, kc.vz || 0), w = Math.min(1, Math.max(0, (sp - 1.5) / 4));
          let want = sp > 0.5 ? Math.atan2(kc.vz, kc.vx * -kd) : this.yaw;
          if (Math.abs(want) > Math.PI / 2) want = Math.sign(want) * (Math.PI - Math.abs(want)) * 0.5;
          want = Math.max(-YAW_MAX, Math.min(YAW_MAX, want)) * w + this.yaw * (1 - w);
          this.yaw += (want - this.yaw) * (1 - Math.exp(-dt * (kc.settle ? 0.6 : 1.5)));
          const rd = -kd, fx = rd * Math.cos(this.yaw), fzz = Math.sin(this.yaw), rb = (kc.settle ? 7.4 : 7.8 * (1 + 0.5 * ay)) * z0, ru = (kc.settle ? 4.4 : 3.7) * z0;
          const rx = (kc.rx ?? focus.x), rz = (kc.rz ?? focus.z);
          const bx = rx - fx * rb, by = ru, bz = Math.max(-34, Math.min(34, rz - fzz * rb));
          p.set(ax + (bx - ax) * e, up + (by - up) * e, az + (bz - az) * e);
          l.set((focus.x + kd * 6) + ((rx + fx * 4.5) - (focus.x + kd * 6)) * e, 1 * e + 0.8 * (1 - e), (focus.z * 0.9) + ((rz + fzz * 4.5) - focus.z * 0.9) * e);
          fov = 54 - 6 * e;
          if (e && !kc.settle && kc.run) fov = keepUp(p, l, focus, rd, rb, fov);
          break;
        }
        if (phase === 'carry') {
          // Ball carrier past the line (Dec 2026, the owner's reference clips): the camera comes down and in behind him and swings
          // with his path, so a run to the sideline is seen along his line (the yard lines go diagonal), not straight upfield.
          // After the whistle (`settle`) it holds on the pile and pushes in a little.
          const sp = Math.hypot(focus.vx || 0, focus.vz || 0), w = Math.min(1, Math.max(0, (sp - 1.5) / 4));
          let want = sp > 0.5 ? Math.atan2(focus.vz, focus.vx * dir) : this.yaw;
          if (Math.abs(want) > Math.PI / 2) want = Math.sign(want) * (Math.PI - Math.abs(want)) * 0.5; // running back: keep facing upfield
          want = Math.max(-YAW_MAX, Math.min(YAW_MAX, want)) * w + this.yaw * (1 - w);
          this.yaw += (want - this.yaw) * (1 - Math.exp(-dt * (focus.settle ? 0.6 : 1.5)));
          const fx = dir * Math.cos(this.yaw), fzz = Math.sin(this.yaw), c = focus.settle ? 1 : 0;
          this._carryK = Math.min(1, (this._carryK || 0) + dt * 1.2); // ease from the snap framing over ~0.8 s
          const e = this._carryK, back = (12 + (7.8 - 0.4 * c - 12) * e) * this.zoom, up = (5.6 + (3.7 + 0.8 * c - 5.6) * e) * this.zoom; // settle rises over the helmets: men walking past the pile filled the frame at helmet height
          p.set(focus.x - fx * back, up, Math.max(-34, Math.min(34, focus.z - fzz * back)));
          const ahead = 4.5 - 2.5 * c; // settled: the downed man sits clear of the scorebug
          l.set(focus.x + fx * ahead, 1.0, focus.z + fzz * ahead);
          fov = 54 - 6 * e - (focus.tight ? 10 : 0); // a catch on the sideline stays close
          break;
        }
        this._carryK = 0;
        // Broadcast: high behind the offense, pulling back when the ball is in the air.
        // Low and tight like a TV game: just above helmet height behind the quarterback at the line, easing up and
        // back once the ball is snapped and further when it's thrown deep.
        let back = phase === 'presnap' ? 10.5 : phase === 'kick' ? 34 : phase === 'return' ? 20 : phase === 'air' ? 15 : 12;
        let height = phase === 'presnap' ? 4.6 : phase === 'kick' ? 24 : phase === 'return' ? 11 : phase === 'air' ? 7.2 : 5.6;
        // A human on offense or defense needs the whole formation (backfield included) in frame: further back and higher.
        // Console-style framing (the user's reference picture): further back on a longer lens (44-46 deg instead of 54), aimed well
        // downfield, so the players are big, overlap in depth and the stands fill the top third (the old 20 / 9.5 at 54 deg read
        // like a top-down map).
        let ahead = phase === 'presnap' ? 7 : 6;
        if (this.wideView && (phase === 'presnap' || phase === 'live')) {
          back = phase === 'presnap' ? 23 : 20; height = phase === 'presnap' ? 10.2 : 9.4; ahead = phase === 'presnap' ? 8 : 7; fov = phase === 'presnap' ? 46 : 48;
        }
        // N7: in the red zone the shot comes a little lower and tighter (eased by distance to the goal line; the rig smooths it).
        if (phase === 'presnap' || phase === 'live') {
          const toGoal = 50 - focus.x * dir, rz = Math.min(1, Math.max(0, (20 - toGoal) / 14));
          back *= 1 - 0.12 * rz; height *= 1 - 0.16 * rz;
        }
        // AF6: a long count at the line eases the shot in a touch (up to 8% closer after ~4 s set).
        if (phase === 'return' && focus.lead) ahead += focus.lead;
        if (phase === 'presnap' && focus.count > 0) { const c = Math.min(1, focus.count / 4); back *= 1 - 0.08 * c; height *= 1 - 0.05 * c; }
        // A pass in the air (the reference clips): the shot turns toward where it's going and comes down and in as it arrives, so
        // the catch is already framed the way the run after it will be.
        let want = 0, zk = 0.85;
        if (phase === 'air' && focus.air) {
          const sd = focus.air.side; // UB9: a sideline ball drops sooner and lower, lined up behind the receiver (it zooms, never swings)
          const a = Math.min(1, Math.max(0, (focus.air.k - (sd ? 0.25 : 0.45)) / (sd ? 0.5 : 0.55)));
          const pin = focus.air.deep ? 0.35 : 1; // AP7: deep balls stay wider so the receiver and the deep defender are both in view
          back -= (sd ? 5.4 : 4.2) * a * pin; height -= (sd ? 3.1 : 2.2) * a * pin; ahead -= (sd ? 2.6 : 2) * a * pin;
          if (sd) { zk = 0.85 + 0.13 * a; fov -= 12 * a; } // a longer lens on the toe-tap
          want = Math.max(-YAW_MAX, Math.min(YAW_MAX, focus.air.ang)) * (0.35 + 0.65 * a);
        }
        if (phase === 'presnap' || snap) this.yaw = 0;
        else this.yaw += (want - this.yaw) * (1 - Math.exp(-dt * (phase === 'air' ? 1.4 : 0.8)));
        const fx = dir * Math.cos(this.yaw), fzz = Math.sin(this.yaw);
        const z = this.zoom * (phase === 'presnap' || phase === 'live' ? this.near : 1); // a ball in the air keeps the wide shot: seeing the open man beats size
        p.set(focus.x - fx * back * z, height * z, fz * zk - fzz * back * z);
        l.set(focus.x + fx * ahead, phase === 'presnap' ? 1.1 : 0.8, fz * 0.95 + fzz * ahead);
        // A human returner waiting under a kick (main.js): tilt up to it, himself (`back` yards off) still in.
        if (focus.ball) fov = keepUp(p, l, focus.ball, dir, (back - 5) * this.zoom, fov);
      }
    }
    // A shot from another side (a close-up, a change of possession, a kick return) or more than 18 yards off isn't eased here (that flew over the
    // players looking straight down): the rig takes the new view at once and glide() flies the camera there.
    const ax = this.look.x - this.pos.x, az = this.look.z - this.pos.z, bx = l.x - p.x, bz = l.z - p.z;
    if (focus?.over && !shot) p.y += focus.over;
    const turned = ax * bx + az * bz < 0.5 * Math.hypot(ax, az) * Math.hypot(bx, bz) || Math.hypot(l.x - this.look.x, l.z - this.look.z) > 18;
    this._wasShot = !!shot;
    if (snap || turned) {
      this.pos.copy(p);
      this.look.copy(l);
    } else {
      const k = 1 - Math.exp(-dt * (shot ? (shot.close >= 0.6 ? 4 : 2.2) : focus?.fast ? 8 : phase === 'presnap' ? 3 : 4.2)); // fast: a human returner's shot once the kick is away
      const kl = 1 - Math.exp(-dt * (focus?.fast ? 10 : 6));
      this.pos.lerp(p, k);
      this.look.lerp(l, kl);
    }
    if (!this.debug) this.setFov(snap || turned || Math.abs(this.fov - fov) < 0.01 ? fov : this.fov + (fov - this.fov) * (1 - Math.exp(-dt * 3)));
    this.camera.position.copy(this.pos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.5);
      const s = this.shake * 0.25 * this.shakeK;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }
    this.aim(this.look.x, this.look.y, this.look.z);
    if (phase !== 'kickcam') this._kr = 0;
    this._lastPhase = shot ? this._lastPhase : phase;
  }

  /** Scripted shots (replay orbit, intro, menu) use the standard lens. */
  setFov(f = 54) { this.fov = f; if (this.camera.fov !== f) { this.camera.fov = f; this.camera.updateProjectionMatrix(); } }

  /** Every shot looks at its subject through here, so glide() knows what it is. */
  aim(x, y, z) { this.at.set(x, y, z); this.camera.lookAt(x, y, z); }

  get flying() { return !!this.flight; }

  /**
   * The play camera never jump cuts (the owner, Dec 24); cutscenes cut straight in and out (`cuts`, Dec 25). Called right before every draw with the camera set to the view the shot wants: when that view
   * jumps, the camera flies there from where it was last shown, circling the thing it looks at (never through it, never straight down).
   */
  glide(dt) {
    const cam = this.camera, to = viewOf(cam.position, this.at, this.fov), was = this.wanted;
    this.wanted = to;
    const cut = this.cuts || this.wasCuts; // the frame a cutscene ends on is a cut too
    this.wasCuts = this.cuts; this.cuts = false;
    this.jumped = !this.shown; // a hard cut this frame: the whip blur must not smear it
    if (!this.shown || this.debug) { this.shown = to; this.flight = null; return; }
    const cos = Math.sin(to.pitch) * Math.sin(was.pitch) + Math.cos(to.pitch) * Math.cos(was.pitch) * Math.cos(to.yaw - was.yaw);
    if (Math.hypot(to.px - was.px, to.py - was.py, to.pz - was.pz) > 0.6 + 40 * dt || Math.acos(Math.min(1, cos)) > 0.07 + 3 * dt) {
      if (cut) { this.shown = to; this.flight = null; this.jumped = true; return; }
      const a = this.shown, far = Math.hypot(to.px - a.px, to.py - a.py, to.pz - a.pz), turn = Math.abs(wrapA(to.yaw - a.yaw));
      this.flight = { a, t: 0, dur: Math.min(this.brisk ? 2 : 2.2, 0.5 + far / 70 + turn * 0.3), yaw: a.yaw + wrapA(to.yaw - a.yaw), lift: Math.min(6, far * 0.15) };
    }
    this.brisk = false;
    const f = this.flight;
    if (!f) { this.shown = to; return; }
    f.t += dt * this.hurry;
    const k = f.t / f.dur;
    if (k >= 1) { this.flight = null; this.shown = to; return; }
    f.yaw += wrapA(to.yaw - f.yaw); // the subject may turn meanwhile: keep going round the same way
    const e = k * k * k * (k * (k * 6 - 15) + 10), a = f.a, mix = (p, q) => p + (q - p) * e;
    const x = mix(a.x, to.x), y = mix(a.y, to.y), z = mix(a.z, to.z), r = mix(a.r, to.r), yaw = mix(a.yaw, f.yaw), pitch = mix(a.pitch, to.pitch);
    const keep = (v, m) => Math.max(-m, Math.min(m, v)); // out of the stands, unless the shot itself is up there
    cam.position.set(
      keep(x - Math.cos(yaw) * Math.cos(pitch) * r, Math.max(66, Math.abs(a.px), Math.abs(to.px))),
      Math.max(Math.min(a.py, to.py), y - Math.sin(pitch) * r) + f.lift * 4 * e * (1 - e),
      keep(z - Math.sin(yaw) * Math.cos(pitch) * r, Math.max(33, Math.abs(a.pz), Math.abs(to.pz))));
    const b = this.eyeOn, w = b ? Math.min(1, 2.5 * e * (1 - e)) : 0;
    cam.lookAt(x + ((b?.x ?? x) - x) * w, y + ((b?.y ?? y) - y) * w, z + ((b?.z ?? z) - z) * w);
    cam.fov = mix(a.fov, to.fov); cam.updateProjectionMatrix();
    this.shown = viewOf(cam.position, { x, y, z }, cam.fov);
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
