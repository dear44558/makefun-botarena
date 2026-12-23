// version-compare.js — A/B two versions of your bot on identical tasks.
// Version X and version Y each face the same three opponents on the same
// seeds; we report totals, the difference, and every order whose outcome
// changed between the versions.

import { runDuel } from './duel-engine.js';

/** Flatten a duel log into per-order outcomes from `botId`'s point of view. */
export function orderOutcomes(log, botId) {
  const out = [];
  for (const leg of log.legs) {
    for (const e of leg.entries) {
      const mine = e.seat1.bot === botId ? e.seat1 : e.seat2;
      out.push({
        leg: e.leg, order: e.order, size: e.size, ceiling: e.ceiling,
        myBid: mine.bid, won: e.winnerBot === botId,
        profit: e.winnerBot === botId ? e.profit : 0,
      });
    }
  }
  return out;
}

export function compareBotVersions(versionX, versionY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0, drawsX = 0, drawsY = 0;
  for (const opp of opponents) {
    let scoreX = 0, scoreY = 0;
    for (const seed of seeds) {
      const logX = runDuel(versionX, opp, seed);
      const logY = runDuel(versionY, opp, seed);
      scoreX += logX.totals[versionX.id];
      scoreY += logY.totals[versionY.id];
      if (logX.winner === versionX.id) winsX++; else if (logX.winner === null) drawsX++;
      if (logY.winner === versionY.id) winsY++; else if (logY.winner === null) drawsY++;
      const ox = orderOutcomes(logX, versionX.id);
      const oy = orderOutcomes(logY, versionY.id);
      for (let k = 0; k < ox.length; k++) {
        if (ox[k].won !== oy[k].won || ox[k].profit !== oy[k].profit) {
          changedOrders.push({
            opponent: opp.name, seed, leg: ox[k].leg, order: ox[k].order,
            size: ox[k].size, ceiling: ox[k].ceiling,
            x: { bid: ox[k].myBid, won: ox[k].won, profit: ox[k].profit },
            y: { bid: oy[k].myBid, won: oy[k].won, profit: oy[k].profit },
          });
        }
      }
    }
    perOpponent.push({ opponent: opp, scoreX, scoreY, diff: scoreY - scoreX });
    totalX += scoreX; totalY += scoreY;
  }
  return {
    versionX, versionY, opponents, seeds, perOpponent, changedOrders,
    totalX, totalY, diff: totalY - totalX, winsX, winsY, drawsX, drawsY,
    duelsEach: opponents.length * seeds.length,
  };
}
