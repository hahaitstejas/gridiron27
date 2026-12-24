// Which team the human runs (roster, depth chart, trades, signings, contracts, the draft). In a career the CPU runs
// every team, the player's own included (the owner's call: "I should have no control over the team"), so it's -1;
// f.userTeam still says which team the career player is on (his games, news, the hub).
export const managed = (f) => (f?.career ? -1 : f?.userTeam ?? -1);
/** A friend's team in an online league: its owner makes the moves (franchise/onlineLeague.js), so the CPU never trades or swaps men on it. */
export const friendRuns = (f, ti) => !!f?.online?.humans?.includes(ti);
/** The career player can't be traded or cut in his rookie season (after that his club may move him like anyone). */
export const protectedCareer = (f, p) => !!p?.career && (p.rookieYear ?? f?.year ?? 0) >= (f?.year ?? 0);
