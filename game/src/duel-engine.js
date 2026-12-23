// duel-engine.js — BotArena's deterministic sealed-bid duel engine.
// Rules: 30 delivery orders (1-5 capacity units, price ceiling 8-28), each bot
// starts with 24 capacity, bids hidden integers above its cost (3/unit) and at
// or below the ceiling, lowest valid bid wins (Seat 1 wins ties), winner earns
// bid minus cost. The same order sequence is played twice with seats swapped.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 1; // fixed: Seat 1 wins equal bids, shown in the UI

/** mulberry32: tiny seeded PRNG — same seed, same stream, everywhere. */
export function seededRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders of a duel, generated only from the seed. */
export function generateOrders(seed) {
  const rng = seededRng(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(rng() * 5),        // 1..5 capacity units
      ceiling: 8 + Math.floor(rng() * 21),    // 8..28 points
    });
  }
  return orders;
}

/** Why a bid counts or not — the exact validity rule, in one place. */
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'bid is not a whole number' };
  if (order.size > capacityLeft) return { valid: false, reason: 'not enough capacity left' };
  if (bid <= COST_PER_UNIT * order.size) return { valid: false, reason: 'bid is not above cost' };
  if (bid > order.ceiling) return { valid: false, reason: 'bid is above the price ceiling' };
  return { valid: true, reason: 'valid bid' };
}

/**
 * Play one leg: `seat1Bot` sits in Seat 1 (tie priority), `seat2Bot` in Seat 2.
 * A bot is { id, name, bid(visibleState) -> integer | null } and only ever
 * sees the order, the ceiling and its OWN remaining capacity.
 */
export function playLeg(orders, seat1Bot, seat2Bot, seed, leg) {
  const seats = [
    { bot: seat1Bot, seat: 1, capacity: START_CAPACITY, score: 0, won: 0 },
    { bot: seat2Bot, seat: 2, capacity: START_CAPACITY, score: 0, won: 0 },
  ];
  // Each bot gets its own seeded stream so pseudo-random bots stay deterministic.
  const streams = seats.map((s) => seededRng(seed * 7919 + leg * 104729 + s.seat * 31 + hashString(s.bot.id)));
  const entries = [];
  for (const order of orders) {
    const bids = seats.map((s, i) => {
      const visibleState = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index + 1,
        size: order.size,
        ceiling: order.ceiling,
        cost: COST_PER_UNIT * order.size,
        capacityLeft: s.capacity,
        myScore: s.score,
        seat: s.seat,
        rng: streams[i],
      };
      let bid = null;
      try { bid = s.bot.bid(visibleState); } catch { bid = null; }
      return bid === undefined ? null : bid;
    });
    const checks = bids.map((bid, i) => validateBid(bid, order, seats[i].capacity));
    let winner = -1;
    if (checks[0].valid && checks[1].valid) {
      winner = bids[0] === bids[1] ? TIE_PRIORITY_SEAT - 1 : (bids[0] < bids[1] ? 0 : 1);
    } else if (checks[0].valid) winner = 0;
    else if (checks[1].valid) winner = 1;

    let profit = 0;
    if (winner >= 0) {
      profit = bids[winner] - COST_PER_UNIT * order.size;
      seats[winner].capacity -= order.size;
      seats[winner].score += profit;
      seats[winner].won += 1;
    }
    entries.push({
      leg, order: order.index, size: order.size, ceiling: order.ceiling,
      cost: COST_PER_UNIT * order.size,
      seat1: { bot: seat1Bot.id, bid: bids[0], valid: checks[0].valid, why: checks[0].reason, capacityAfter: seats[0].capacity, scoreAfter: seats[0].score },
      seat2: { bot: seat2Bot.id, bid: bids[1], valid: checks[1].valid, why: checks[1].reason, capacityAfter: seats[1].capacity, scoreAfter: seats[1].score },
      winnerSeat: winner < 0 ? 0 : winner + 1,
      winnerBot: winner < 0 ? null : seats[winner].bot.id,
      profit,
      explanation: explainOrder(order, bids, checks, winner, seats),
    });
  }
  return { entries, seats: seats.map((s) => ({ bot: s.bot.id, seat: s.seat, score: s.score, capacityLeft: s.capacity, ordersWon: s.won })) };
}

/** Plain-language reason an order was won or lost — shown on the replay screen. */
export function explainOrder(order, bids, checks, winner, seats) {
  const name = (i) => seats[i].bot.name;
  if (winner < 0) {
    return `No valid bid (${name(0)}: ${checks[0].reason}; ${name(1)}: ${checks[1].reason}) — order goes to nobody.`;
  }
  const loser = 1 - winner;
  if (!checks[loser].valid) {
    return `${name(winner)} wins unopposed at ${bids[winner]} — ${name(loser)} ${checks[loser].reason}. Profit ${bids[winner] - COST_PER_UNIT * order.size}.`;
  }
  if (bids[0] === bids[1]) {
    return `Equal bids at ${bids[0]} — fixed Seat ${TIE_PRIORITY_SEAT} priority gives it to ${name(winner)}. Profit ${bids[winner] - COST_PER_UNIT * order.size}.`;
  }
  return `${name(winner)} underbids ${name(loser)} ${bids[winner]} vs ${bids[loser]} and earns ${bids[winner] - COST_PER_UNIT * order.size} (bid − cost ${COST_PER_UNIT * order.size}).`;
}

/**
 * A full duel: the seed's 30 orders played twice, seats swapped, each bot
 * starting each leg again with 24 capacity. Higher total wins; equal is a draw.
 */
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(orders, botA, botB, seed, 1);
  const leg2 = playLeg(orders, botB, botA, seed, 2);
  const totalA = leg1.seats[0].score + leg2.seats[1].score;
  const totalB = leg1.seats[1].score + leg2.seats[0].score;
  const log = {
    app: 'BotArena', version: 1, seed,
    botA: botA.id, botB: botB.id,
    rules: { orders: ORDERS_PER_DUEL, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT, tiePrioritySeat: TIE_PRIORITY_SEAT },
    orders,
    legs: [leg1, leg2],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winner: totalA === totalB ? null : (totalA > totalB ? botA.id : botB.id),
  };
  log.hash = hashDuelLog(log);
  return log;
}

/** Short stable hash of the whole duel log (FNV-1a over its canonical JSON). */
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  return 'ba-' + hashString(text).toString(16).padStart(8, '0');
}

export function hashString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Export a full duel log as JSON text (developer page). */
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

/** Import a duel log JSON text; verifies shape and re-checks its hash. */
export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.app !== 'BotArena' || !Array.isArray(log.legs) || log.legs.length !== 2) {
    throw new Error('Not a BotArena duel log (needs app:"BotArena" and two legs).');
  }
  const recomputed = hashDuelLog(log);
  if (log.hash && log.hash !== recomputed) {
    throw new Error(`Hash mismatch: log says ${log.hash}, contents hash to ${recomputed}.`);
  }
  log.hash = recomputed;
  return log;
}
