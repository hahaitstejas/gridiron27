import * as THREE from 'three';
import { GOAL_X, HALF_WIDTH } from '../core/constants.js';
import { kickSpot, LANDING_ZONE, fgPreview } from '../sim/kicking.js';

// Kick aiming on the field (render only, the user's reference video / picture):
// - field goals / PATs: a teal-blue arc from the holder over the crossbar where the kick is aimed (left stick moves it) and three
//   yellow rings where it crosses the posts at full / 90% / 80% power (the owner's reference: no green / red);
// - kickoffs: the landing zone as a neon green rectangle on the turf (the receiving goal line to the 20, sideline to sideline),
//   plus a target ring where the kick will come down at the current power and aim;
// - punts: just the target ring.
const NEON = 0x12f04a;
const _X = new THREE.Vector3(1, 0, 0), _t = new THREE.Vector3();

export class KickAim {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    // Field goals: the flight as an arc from the holder's spot over the crossbar where the kick is aimed (UPDATE 5.8, the
    // user's call: the old tall beam at the posts bloomed into a screen-wide green glare). A thin tube with dashes running
    // toward the posts; colors stay at or under 1.0 (not tone mapped) so the bloom pass never picks it up.
    this.arcMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { uColor: { value: new THREE.Color(NEON) }, uT: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uColor; uniform float uT; varying vec2 vUv; void main(){
        float ends = smoothstep(0.0, 0.05, vUv.x);
        vec3 c = mix(vec3(0.10, 0.36, 0.95), vec3(0.30, 0.92, 0.85), vUv.x); // blue at the ball -> teal at the posts
        gl_FragColor = vec4(c * 0.9, ends * 0.9); }`,
    });
    this.arc = new THREE.Mesh(new THREE.BufferGeometry(), this.arcMat);
    this.arc.renderOrder = 4;
    this.arcKey = '';
    this.group.add(this.arc);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf2dc3c, toneMapped: false, fog: false });
    this.rings = [0, 1, 2].map(() => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.07, 8, 40).rotateY(Math.PI / 2), ringMat); r.renderOrder = 4; this.group.add(r); return r; });
    // Landing zone (the user's landingzone.jpeg): a neon band with "LANDING ZONE" in black block letters across each end of the zone
    // (at the goal line and at the 20), thin neon lines up the sidelines, no fill. The text reads from the receiving end zone.
    const neon = new THREE.MeshBasicMaterial({ color: NEON, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const c = document.createElement('canvas'); c.width = 2048; c.height = 96;
    const x = c.getContext('2d');
    x.fillStyle = '#12f04a'; x.fillRect(0, 0, 2048, 96);
    x.fillStyle = '#04140a'; x.font = '900 70px "Oswald", "Saira Condensed", "Arial Black", sans-serif'; x.textBaseline = 'middle';
    for (let k = 0; k < 3; k++) { x.save(); x.translate(k * 683 + 340, 52); x.scale(1.25, 1); x.textAlign = 'center'; x.fillText('LANDING ZONE', 0, 0); x.restore(); }
    const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = 8;
    const bandMat = new THREE.MeshBasicMaterial({ map: bt, transparent: true, opacity: 1, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const band = () => { const g = new THREE.PlaneGeometry(HALF_WIDTH * 2, 2.6); g.rotateX(-Math.PI / 2); return new THREE.Mesh(g, bandMat); };
    const flat = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.zone = new THREE.Group();
    this.bands = [band(), band()];
    this.sides = [new THREE.Mesh(flat(), neon), new THREE.Mesh(flat(), neon)];
    this.zone.add(...this.bands, ...this.sides);
    for (const m of [...this.bands, ...this.sides]) m.renderOrder = 2;
    this.group.add(this.zone);
    // Target ring with four chevrons pointing in.
    const r = document.createElement('canvas'); r.width = r.height = 128;
    const y = r.getContext('2d');
    y.strokeStyle = '#39ff6a'; y.lineWidth = 7; y.beginPath(); y.arc(64, 64, 40, 0, Math.PI * 2); y.stroke();
    y.fillStyle = '#39ff6a';
    for (let k = 0; k < 4; k++) { y.save(); y.translate(64, 64); y.rotate((k * Math.PI) / 2); y.beginPath(); y.moveTo(0, -46); y.lineTo(-11, -62); y.lineTo(11, -62); y.closePath(); y.fill(); y.restore(); }
    y.beginPath(); y.arc(64, 64, 6, 0, Math.PI * 2); y.fill();
    const rt = new THREE.CanvasTexture(r); rt.colorSpace = THREE.SRGBColorSpace;
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 6.5).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: rt, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3 }));
    this.ring.renderOrder = 3;
    this.group.add(this.ring);
    // A flag pin standing on the spot: from behind the kicker a flat ring 50 yards off is only a thin line.
    this.pin = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 8).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }));
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.5, 4).rotateX(Math.PI).translate(0, 0.25, 0), new THREE.MeshBasicMaterial({ color: 0x39ff6a, toneMapped: false, fog: false }));
    pole.scale.y = 5; tip.position.y = 5; tip.scale.setScalar(1.7);
    pole.renderOrder = tip.renderOrder = 4;
    this.pin.add(pole, tip); this.group.add(this.pin);
  }

  /** Per frame (sim = null hides it). The aim marks are for the human kicker before the kick; the landing zone shows on every
   *  kickoff in a game with a human (kicking or returning) until the ball comes down. */
  update(sim, t) {
    const type = sim?.offPlay?.type;
    const fgLook = type === 'fg' || sim?.offPlay?.fake === 'fg';
    // Only while the kick is still to come: a fake or a blown snap never kicks, and its arc hung there, backwards, over the next kickoff.
    const aiming = !!sim && !!sim.meter && !!sim.kickLook && (sim.state === 'presnap' || (sim.state === 'live' && !!sim.kick && !sim.kick.launched));
    const zoneOn = !!sim && type === 'kickoff' && sim.offPlay.kick !== 'onside' && (!!sim.humanTeams?.length || sim.humanTeam != null)
      && sim.state !== 'dead' && sim.state !== 'finished' && (!sim.kick?.launched || sim.ball.state === 'kick');
    this.group.visible = aiming || zoneOn;
    if (!this.group.visible) return;
    const b = sim.ball, dir = sim.dir, aim = sim.kickAim || 0;
    // The marks are locked to where the kick is set up, taken once per play before the snap: the ball travels back to the
    // holder / punter after the snap, and the arc / ring used to slide back with it (the owner's report).
    if (this.anchorSim !== sim) {
      this.anchorSim = sim;
      const los = sim.losX ?? b.x;
      const punter = type === 'punt' ? sim.players.find((p) => p.team === sim.offIdx && p.slot === 'P') : null;
      this.anchor = { fgX: los - dir * 7, z: b.z, kickX: punter ? punter.x : b.x };
    }
    const A = this.anchor;
    this.arc.visible = aiming && fgLook;
    if (!this.arc.visible) for (const r of this.rings) r.visible = false;
    this.zone.visible = zoneOn;
    this.ring.visible = aiming && !fgLook && sim.offPlay.kick !== 'onside';
    this.pin.visible = this.ring.visible;
    if (this.arc.visible) {
      // The real flight (Dec 2026, the owner's call): his full-power kick at this aim with the wind, from the holder's spot until it
      // crosses the goalpost plane (or lands short), so you can see whether it gets there; green = through, red = short / wide.
      const sx = A.fgX, sz = A.z;
      const loft = sim.kickLoft || 0, key = `${sim.id ?? ''},${sx.toFixed(2)},${sz.toFixed(2)},${aim.toFixed(3)},${loft.toFixed(3)}`;
      if (key !== this.arcKey || this.arcSim !== sim) {
        this.arcKey = key; this.arcSim = sim;
        const f = fgPreview(sim, sx, sz, aim, 1, loft);
        const pts = f ? f.pts.map(([x, y, z]) => new THREE.Vector3(x, Math.max(0.05, y), z)) : [new THREE.Vector3(sx, 0.5, sz), new THREE.Vector3((GOAL_X + 10) * dir, 4, aim * 6)];
        // Rings: where the kick crosses the posts' plane at full / 90% / 80% power (hidden when that power falls short of it).
        [1, 0.9, 0.8].forEach((pw, i) => {
          const q = pw === 1 ? f : fgPreview(sim, sx, sz, aim, pw, loft), e = q?.pts[q.pts.length - 1];
          this.rings[i].visible = !!e && e[1] > 0.3;
          if (!e) return;
          // Face along the flight where it crosses (the owner: the rings tilt with the kick's angle, not always upright).
          const d = q.pts[q.pts.length - 2] || e;
          this.rings[i].position.set(e[0], e[1], e[2]);
          _t.set(e[0] - d[0], e[1] - d[1], e[2] - d[2]);
          if (_t.lengthSq() > 1e-6) this.rings[i].quaternion.setFromUnitVectors(_X, _t.normalize());
        });
        this.arc.geometry.dispose();
        this.arc.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.11, 8, false);
      }
      this.arcMat.uniforms.uT.value = t;
      return;
    }
    if (zoneOn) {
      // Receiving goal line to the receiving 20 (LANDING_ZONE): a band inside each end, sideline lines between them.
      const x0 = GOAL_X * dir, x1 = (GOAL_X - LANDING_ZONE) * dir, cx = (x0 + x1) / 2, w = Math.abs(x1 - x0), e = 0.45;
      const [near, far] = this.bands;
      near.position.set(x0 - dir * 1.3, 0.04, 0); far.position.set(x1 + dir * 1.3, 0.04, 0);
      // Text reads from the receiving end zone looking upfield (toward the kicker).
      for (const m of this.bands) m.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const [l, r] = this.sides;
      l.position.set(cx, 0.04, -HALF_WIDTH + e / 2); l.scale.set(w, 1, e);
      r.position.set(cx, 0.04, HALF_WIDTH - e / 2); r.scale.set(w, 1, e);
    }
    if (!this.ring.visible) return;
    // The spot the kick comes down on when it is timed right (sim/kicking.js kickSpot): the stick moves it anywhere in his range.
    const spot = kickSpot(sim);
    this.ring.position.set(spot.x, 0.04, spot.z); this.pin.position.set(spot.x, 0, spot.z);
    const s = (1 + Math.sin(t * 6) * 0.06) * 1.8;
    this.ring.scale.set(s, 1, s);
  }
}
