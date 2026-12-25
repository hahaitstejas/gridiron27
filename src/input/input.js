import { ControllerState } from './actions.js';
import { readGamepad, findPadPressingA, padInUse, rumble } from './gamepad.js';
import { Keyboard } from './keyboard.js';
import { TouchPad, TOUCH } from './touch.js';

/**
 * Input manager for one player. Starts unassigned; the first gamepad to press A claims the slot
 * (browsers only expose pads after a button press). Player 1 also gets the keyboard; player 2
 * (`{ keyboard: false, other }`) claims any pad except player 1's (`other()` = its pad index).
 */
export class InputManager {
  constructor({ keyboard = true, other = () => -1 } = {}) {
    this.keyboard = keyboard ? new Keyboard() : null;
    this.touch = keyboard && TOUCH ? new TouchPad() : null;
    this.other = other;
    this.claiming = keyboard; // player 2 only claims a pad while 2-player setup asks for one
    this.padIndex = -1;
    this.padId = '';
    this.state = new ControllerState();
    this.onConnect = null;
    this.onPad = null; // the player just touched the pad (main.js switches hints and keys to it)
    this.padWas = false;
    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad.index === this.padIndex) { this.padIndex = -1; this.onDisconnect?.(); }
    });
  }
  get connected() { return this.padIndex >= 0; }
  poll(dt) {
    if (this.padIndex < 0 && this.claiming) {
      const i = findPadPressingA(this.other(), !!this.keyboard); // player 1: any button; player 2 joins with A
      if (i >= 0) {
        this.padIndex = i;
        this.padId = navigator.getGamepads()[i].id;
        this.swallowA = true; // the connecting press shouldn't also act in-game
        this.onConnect?.(this.padId);
      }
    }
    if (this.keyboard) {
      const pad = this.padIndex >= 0 && navigator.getGamepads()[this.padIndex];
      const on = !!pad && padInUse(pad);
      if (on && !this.padWas) this.onPad?.();
      this.padWas = on;
    }
    const kb = this.keyboard ? this.keyboard.read() : { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, buttons: {} };
    const gp = this.padIndex >= 0 ? readGamepad(this.padIndex) : null;
    let raw = kb;
    if (this.touch) {
      const t = this.touch.read(), big = (a, b) => (Math.abs(a) >= Math.abs(b) ? a : b);
      raw = { lx: big(t.lx, kb.lx), ly: big(t.ly, kb.ly), rx: big(t.rx, kb.rx), ry: big(t.ry, kb.ry), lt: Math.max(t.lt, kb.lt), rt: Math.max(t.rt, kb.rt), buttons: { ...kb.buttons, ...t.buttons } };
    }
    this.padA = false;
    if (gp) {
      const kt = raw;
      raw = {
        lx: Math.abs(gp.lx) > Math.abs(kt.lx) ? gp.lx : kt.lx,
        ly: Math.abs(gp.ly) > Math.abs(kt.ly) ? gp.ly : kt.ly,
        rx: Math.abs(gp.rx) > Math.abs(kt.rx) ? gp.rx : kt.rx,
        ry: Math.abs(gp.ry) > Math.abs(kt.ry) ? gp.ry : kt.ry,
        lt: Math.max(gp.lt, kt.lt), rt: Math.max(gp.rt, kt.rt),
        buttons: { ...kt.buttons },
      };
      for (const [b, v] of Object.entries(gp.buttons)) if (v) raw.buttons[b] = true;
      if (this.swallowA) { if (!gp.buttons.A) this.swallowA = false; else raw.buttons.A = false; }
      this.padA = !!gp.buttons.A && !this.swallowA; // the choice screen: A on a controller means "Controller"
    }
    this.state.update(raw, dt);
  }
  get frame() { return this.state.frame; }
  consume() { this.state.consumeEdges(); }
  rumble(strength, ms) { if (this.padIndex >= 0) rumble(this.padIndex, strength, ms); }
}
