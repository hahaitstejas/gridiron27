import { ControllerState } from './actions.js';
import { readGamepad, findPadPressingA, padInUse, rumble } from './gamepad.js';
import { Keyboard } from './keyboard.js';

/**
 * Input manager for one player. Starts unassigned; the first gamepad to press A claims the slot
 * (browsers only expose pads after a button press). Player 1 also gets the keyboard; player 2
 * (`{ keyboard: false, other }`) claims any pad except player 1's (`other()` = its pad index).
 */
export class InputManager {
  constructor({ keyboard = true, other = () => -1 } = {}) {
    this.keyboard = keyboard ? new Keyboard() : null;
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
    this.padA = false;
    if (gp) {
      raw = {
        lx: Math.abs(gp.lx) > Math.abs(kb.lx) ? gp.lx : kb.lx,
        ly: Math.abs(gp.ly) > Math.abs(kb.ly) ? gp.ly : kb.ly,
        rx: Math.abs(gp.rx) > Math.abs(kb.rx) ? gp.rx : kb.rx,
        ry: Math.abs(gp.ry) > Math.abs(kb.ry) ? gp.ry : kb.ry,
        lt: Math.max(gp.lt, kb.lt), rt: Math.max(gp.rt, kb.rt),
        buttons: { ...kb.buttons },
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
