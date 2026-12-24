// CPU difficulty tiers. Boosts are added to every rating via PlaySim.R(); the other fields are read
// by the sim (reaction delays, QB accuracy, tackling, fumbles) and the play caller (blitz rate).
// humanAccuracy scales the scatter of the human's throws; cpuRead scales how badly CPU defenders
// misjudge where a human's pass is going.
export const DIFFICULTY = {
  rookie: { label: 'Rookie', cpuBoost: -5, humanBoost: 3, cpuReact: 1.3, cpuAccuracy: 1.4, cpuTackle: -0.04, humanTackle: -0.05, cpuFumble: 1.5, humanFumble: 0.5, blitz: 0.1, smart: 0.6, humanAccuracy: 0.6, cpuRead: 1.6 },
  pro: { label: 'Pro', cpuBoost: 0, humanBoost: 0, cpuReact: 1, cpuAccuracy: 1, cpuTackle: 0, humanTackle: 0, cpuFumble: 1, humanFumble: 1, blitz: 0.27, smart: 0.85, humanAccuracy: 0.8, cpuRead: 1.3 },
  allpro: { label: 'All-Pro', cpuBoost: 3, humanBoost: -1, cpuReact: 0.88, cpuAccuracy: 0.88, cpuTackle: 0.03, humanTackle: 0.02, cpuFumble: 0.85, humanFumble: 0.95, blitz: 0.3, smart: 0.95, humanAccuracy: 0.95, cpuRead: 1.1 },
  legend: { label: 'Legend', cpuBoost: 4, humanBoost: -2, cpuReact: 0.78, cpuAccuracy: 0.8, cpuTackle: 0.05, humanTackle: 0.035, cpuFumble: 0.8, humanFumble: 0.85, blitz: 0.33, smart: 1, humanAccuracy: 1.05, cpuRead: 1 },
};
export const DIFFICULTY_KEYS = Object.keys(DIFFICULTY);

/** PlaySim config fields for a difficulty, given which team (if any) is human. */
export function difficultyConfig(key, humanTeam) {
  const d = DIFFICULTY[key] || DIFFICULTY.pro;
  if (humanTeam === null || humanTeam === undefined) return { difficulty: null, boost: [0, 0] };
  const boost = [0, 0];
  boost[humanTeam] = d.humanBoost;
  boost[1 - humanTeam] = d.cpuBoost;
  return { difficulty: d, boost };
}
