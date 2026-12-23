// leaderboard.js — round-robin league of all built-in bots.
// Every pair plays both seat orders on every seed; 3 league points per duel
// win, 1 per draw. Fully deterministic: same seed set, same table.

import { runDuel } from './duel-engine.js';

export function roundRobinLeaderboard(bots, seeds) {
  const rows = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, totalScore: 0, ordersWon: 0,
  }]));
  let duels = 0;
  for (let i = 0; i < bots.length; i++) {
    for (let j = 0; j < bots.length; j++) {
      if (i === j) continue; // both seat orders: (i,j) and (j,i) both run
      for (const seed of seeds) {
        const log = runDuel(bots[i], bots[j], seed);
        duels++;
        const a = rows.get(bots[i].id), b = rows.get(bots[j].id);
        a.played++; b.played++;
        a.totalScore += log.totals[bots[i].id];
        b.totalScore += log.totals[bots[j].id];
        a.ordersWon += log.legs[0].seats[0].ordersWon + log.legs[1].seats[1].ordersWon;
        b.ordersWon += log.legs[0].seats[1].ordersWon + log.legs[1].seats[0].ordersWon;
        if (log.winner === null) {
          a.draws++; b.draws++; a.leaguePoints += 1; b.leaguePoints += 1;
        } else if (log.winner === bots[i].id) {
          a.wins++; b.losses++; a.leaguePoints += 3;
        } else {
          b.wins++; a.losses++; b.leaguePoints += 3;
        }
      }
    }
  }
  const table = [...rows.values()].map((r) => ({
    ...r, avgScore: r.played ? r.totalScore / r.played : 0,
  })).sort((x, y) => y.leaguePoints - x.leaguePoints || y.avgScore - x.avgScore);
  return { table, duels, seeds };
}
