import { describe, it, expect } from 'vitest';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { GameSession } from '../src/game/session.js';
import { DRILLS, DRILL_IDS, medalFor } from '../src/game/drills.js';
import { LESSONS, LESSON_IDS } from '../src/game/drills.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';

const teams = generateLeagueRosters(defaultTeams(), 44);

describe('skills drills', () => {
  it('every drill runs its reps from the right spot and ends with a score', () => {
    for (const id of DRILL_IDS) {
      const s = new GameSession({ teams: [teams[1], teams[2]], settings: { quarterMinutes: 5, drill: { id }, drillAuto: true, penalties: false }, humanTeam: 0, seed: 5 });
      const spots = [];
      let over = false;
      for (let k = 0; k < 60 * 60 * 20 && !over; k++) {
        if (s.state === 'presnap' && s.presnapT === 0) spots.push(s.match.yardLine);
        s.tick(STEP, null);
        for (const e of s.events) if (e.type === 'gameOver') over = true;
      }
      expect(over).toBe(true);
      expect(s.drill.log.length).toBe(DRILLS[id].reps);
      expect(s.drill.score).toBe(s.drill.log.reduce((a, l) => a + l.pts, 0));
      // Defense drills: the human's side is on defense, the CPU has the ball.
      expect(s.match.possession).toBe(DRILLS[id].side === 'offense' ? 0 : 1);
      if (id === 'kicking') expect(spots.slice(0, 3)).toEqual([92, 87, 82]); // 25, 30, 35 yd kicks
    }
  }, 120000);
  it('medals follow the thresholds', () => {
    const [b, sv, g] = DRILLS.passing.medals;
    expect(medalFor('passing', b - 1)).toBe(-1);
    expect(medalFor('passing', b)).toBe(0);
    expect(medalFor('passing', sv)).toBe(1);
    expect(medalFor('passing', g + 500)).toBe(2);
  });

  it('rushing drill with "you pick": you call the play, only runs are offered, no audibles', () => {
    const s = new GameSession({ teams: [teams[1], teams[2]], settings: { quarterMinutes: 5, drill: { id: 'rushing', pick: true }, penalties: false }, humanTeam: 0, seed: 5 });
    for (let i = 0; i < 600 && s.state !== 'playcall'; i++) s.tick(STEP, null);
    expect(s.state).toBe('playcall');
    expect(s.needsHumanCall).toBe(true);
    expect(s.choice.def).toBeTruthy();
    expect(s.playFilter({ type: 'pass', id: 'x' })).toBe(false);
    expect(s.playFilter({ type: 'run', id: 'x' })).toBe(true);
  });

  it('every How to Play lesson runs until its goal is done (or the tries run out)', () => {
    let passed = 0;
    for (const id of LESSON_IDS) {
      const s = new GameSession({ teams: [teams[1], teams[2]], settings: { quarterMinutes: 5, drill: { id }, drillAuto: true, penalties: false }, humanTeam: 0, seed: 7 });
      let over = false;
      for (let k = 0; k < 60 * 60 * 20 && !over; k++) {
        s.tick(STEP, null);
        for (const e of s.events) if (e.type === 'gameOver') over = true;
      }
      expect(over, id).toBe(true);
      expect(s.drill.log.length).toBeLessThanOrEqual(LESSONS[id].reps);
      expect(s.drill.passed || s.drill.log.length === LESSONS[id].reps).toBe(true);
      if (s.drill.passed) passed++;
      expect(s.match.possession).toBe(LESSONS[id].side === 'offense' ? 0 : 1);
    }
    expect(passed).toBeGreaterThanOrEqual(3); // the CPU passes nearly all of them: the goals are fair
  }, 120000);
});

describe('practice: pick the opponent\'s play too', () => {
  it('after your call the screen asks for the other side, then the snap sequence starts', () => {
    const s = new GameSession({ teams: [teams[1], teams[2]], settings: { quarterMinutes: 5, practice: { side: 'offense', yardLine: 25, down: 1, toGo: 10, after: 'reset', pickOpp: true }, penalties: false }, humanTeam: 0, seed: 5 });
    for (let i = 0; i < 600 && !s.needsHumanCall; i++) s.tick(STEP, null);
    expect(s.needsHumanCall).toBe(true);
    s.humanChoose(listOffPlays().find((p) => p.type === 'run'));
    for (let i = 0; i < 30; i++) s.tick(STEP, null);
    expect(s.state).toBe('playcall'); // still waiting for the defense call
    expect(s.needsHumanCall).toBe(true);
    const d = listDefPlays().find((p) => p.coverage === 'man');
    s.humanChoose(d);
    expect(s.choice.def).toBe(d);
    s.tick(STEP, null);
    expect(s.state).toBe('presnap');
  });
});
