// CPU difficulty tiers. Boosts are added to every rating via PlaySim.R(); the other fields are read
// by the sim (reaction delays, QB accuracy, tackling, fumbles) and the play caller (blitz rate).
// humanAccuracy scales the scatter of the human's throws; cpuRead scales how badly CPU defenders
// misjudge where a human's pass is going.
export const DIFFICULTY = {
  rookie: { label: 'Rookie', cpuBoost: -5, humanBoost: 3, cpuReact: 1.3, cpuAccuracy: 1.4, cpuTackle: -0.04, humanTackle: -0.05, cpuFumble: 1.5, humanFumble: 0.5, blitz: 0.1, smart: 0.6, humanAccuracy: 0.6, cpuRead: 1.6, humanTraffic: 0.15, humanMiss: 0.6 },
  pro: { label: 'Pro', cpuBoost: 0, humanBoost: 0, cpuReact: 1, cpuAccuracy: 1, cpuTackle: 0, humanTackle: 0, cpuFumble: 1, humanFumble: 1, blitz: 0.27, smart: 0.85, humanAccuracy: 0.8, cpuRead: 1.3, humanTraffic: 1, humanMiss: 1 },
  allpro: { label: 'All-Pro', cpuBoost: 3, humanBoost: -1, cpuReact: 0.88, cpuAccuracy: 0.88, cpuTackle: 0.03, humanTackle: 0.02, cpuFumble: 0.85, humanFumble: 0.95, blitz: 0.3, smart: 0.95, humanAccuracy: 0.95, cpuRead: 1.1, humanTraffic: 1, humanMiss: 1 },
  legend: { label: 'Legend', cpuBoost: 4, humanBoost: -2, cpuReact: 0.78, cpuAccuracy: 0.8, cpuTackle: 0.05, humanTackle: 0.035, cpuFumble: 0.8, humanFumble: 0.85, blitz: 0.33, smart: 1, humanAccuracy: 1.05, cpuRead: 1, humanTraffic: 1, humanMiss: 1 },
};
const TIERS = Object.values(DIFFICULTY);
// Dynamic moves between those four during a game; these values only stand in where no level is known.
DIFFICULTY.dynamic = { ...DIFFICULTY.pro, label: 'Dynamic' };
export const DIFFICULTY_KEYS = Object.keys(DIFFICULTY);

/** The numbers in force: a fixed tier, or for Dynamic a blend at `level` (0 = Rookie ... 3 = Legend). */
export function tierFor(key, level = 1) {
  if (key !== 'dynamic') return DIFFICULTY[key] || DIFFICULTY.pro;
  const i = Math.min(2, Math.floor(level)), k = level - i, a = TIERS[i], b = TIERS[i + 1];
  return Object.fromEntries(Object.keys(a).map((n) => [n, n === 'label' ? 'Dynamic' : a[n] + (b[n] - a[n]) * k]));
}

/**
 * Dynamic's level after a drive. `margin` = your score minus the CPU's, `swing` = how that changed since the last
 * drive. Small steps, so it never jumps.
 */
export function dynamicLevel(level, margin, swing) {
  const step = margin >= 10 ? 0.25 : margin <= -7 ? -0.25 : swing >= 6 ? 0.1 : swing <= -6 ? -0.1 : 0;
  return Math.max(0, Math.min(3, level + step));
}

/** The fixed tier closest to where Dynamic ended up. */
export const suggestedDifficulty = (level) => DIFFICULTY_KEYS[Math.round(level)];

/** PlaySim config fields for a difficulty, given which team (if any) is human. */
export function difficultyConfig(key, humanTeam, level) {
  const d = tierFor(key, level);
  if (humanTeam === null || humanTeam === undefined) return { difficulty: null, boost: [0, 0] };
  const boost = [0, 0];
  boost[humanTeam] = d.humanBoost;
  boost[1 - humanTeam] = d.cpuBoost;
  return { difficulty: d, boost };
}
