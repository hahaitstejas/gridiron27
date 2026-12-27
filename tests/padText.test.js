// Button words follow what the player holds: keys with keyboard + mouse, PlayStation names on a PlayStation pad, Xbox otherwise.
import { describe, it, expect } from 'vitest';
import { padText, setPad, applyControls, isPS } from '../src/input/keyboard.js';
import { DRILLS } from '../src/game/drills.js';

const XBOX = /\b(LB|RB|LT|RT|RS|LS)\b|(^|press |hold |tap |\+ |\/ )[ABXY](?= |$|,)/i;
const tips = Object.values(DRILLS).flatMap((d) => d.mouseTips || d.tips || []);
const rows = ['LT + RT + A', 'RS ↑', 'X / Y / B', 'A snap · B switch player · LS twice player lock · RS click pre-play menu', 'View / Both triggers'];

describe('button words', () => {
  it('knows a PlayStation pad by its id, and calls anything else Xbox', () => {
    expect(isPS('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe(true);
    expect(isPS('Wireless Controller Extended Gamepad')).toBe(true);
    expect(isPS('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe(false);
    expect(isPS('Generic USB Joystick')).toBe(false);
  });
  it('shows no Xbox names on a PlayStation pad or a keyboard', () => {
    applyControls({ controls: 'pad' }); setPad('054c DualSense');
    for (const t of [...tips, ...rows]) expect(padText(t)).not.toMatch(XBOX);
    expect(padText('LT + RT + A')).toBe('L2 + R2 + ✕');
    setPad('Xbox'); expect(padText('A (Space) at the line snaps the ball')).toBe('A at the line snaps the ball');
    applyControls({ controls: 'mouse' });
    for (const t of tips) expect(padText(t)).not.toMatch(/\b(LB|RB|LT|RT|RS|LS)\b|[ABXY] \(/);
  });
});
