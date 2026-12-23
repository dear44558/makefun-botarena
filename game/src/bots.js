// bots.js — the bot interface and BotArena's built-in deterministic bots.
//
// BOT INTERFACE: a bot is { id, name, blurb, bid(visibleState) } where
// bid() returns one hidden integer bid, or null to pass. visibleState is
// exactly what the rules allow a bot to see:
//   { orderIndex, ordersLeft, size, ceiling, cost, capacityLeft,
//     myScore, seat, rng }
// rng is a seeded stream (deterministic per duel) for pseudo-random bots.
// A bid only counts if cost < bid <= ceiling and size <= capacityLeft.

/** Sprint: bids cost+1 to win volume early, whatever the margin. */
export const sprintBot = {
  id: 'sprint', name: 'Sprint', color: '#ffb020',
  blurb: 'Bids low (cost + ~2/unit) on everything it can carry. Wins volume early, thin margins, runs dry late.',
  bid(s) {
    if (s.size > s.capacityLeft) return null;
    return Math.min(s.ceiling, s.cost + Math.max(1, Math.round(s.size * 2.0)));
  },
};

/** Marge: only plays when the ceiling leaves a real margin per unit. */
export const margeBot = {
  id: 'marge', name: 'Marge', color: '#37d67a',
  blurb: 'Demands ~3 points of margin per capacity unit; passes cheap orders and keeps capacity for rich ones.',
  bid(s) {
    if (s.size > s.capacityLeft) return null;
    const target = s.cost + s.size * 3;
    if (s.ceiling < s.cost + s.size * 2.4) return null;
    return Math.min(s.ceiling, target);
  },
};

/** Taktik: adapts its margin to remaining capacity vs orders left. */
export const taktikBot = {
  id: 'taktik', name: 'Taktik', color: '#4da3ff',
  blurb: 'Prices capacity by scarcity: cheap when capacity is plentiful, expensive when orders outnumber it, dumps leftovers at the end.',
  bid(s) {
    if (s.size > s.capacityLeft) return null;
    if (s.ordersLeft > 5 && s.ceiling < s.cost + s.size * 1.7) return null; // skip thin orders
    const pressure = s.ordersLeft / Math.max(1, s.capacityLeft); // orders chasing each unit
    let marginPerUnit = pressure > 2.0 ? 2.8 : pressure > 1.2 ? 2.3 : 1.6;
    if (s.ordersLeft <= 4) marginPerUnit = 0.6; // endgame: unused capacity is worthless
    const bid = Math.min(s.ceiling, s.cost + Math.max(1, Math.round(s.size * marginPerUnit)));
    return bid > s.cost ? bid : null;
  },
};

/** Zufall-fix: seeded pseudo-random bids — same seed, same "random" duel. */
export const zufallFixBot = {
  id: 'zufall-fix', name: 'Zufall-fix', color: '#c792ff',
  blurb: 'Seeded pseudo-random: passes ~1 in 7, otherwise bids anywhere from cost + 1.2/unit up to the ceiling.',
  bid(s) {
    if (s.size > s.capacityLeft || s.ceiling <= s.cost) return null;
    if (s.rng() < 0.15) return null;
    const lo = s.cost + Math.max(1, Math.round(s.size * 1.2));
    return Math.min(s.ceiling, lo + Math.floor(s.rng() * Math.max(1, s.ceiling - lo + 1)));
  },
};

/** Sniper: sits out until an order pays far above cost, then bids to take it. */
export const sniperBot = {
  id: 'sniper', name: 'Sniper', color: '#ff5c7a',
  blurb: 'Passes unless the ceiling is at least 1.9x cost, then bids cost + 2/unit to steal the rich order.',
  bid(s) {
    if (s.size > s.capacityLeft) return null;
    if (s.ceiling < s.cost * 1.9) return null;
    return Math.min(s.ceiling, s.cost + Math.round(s.size * 2.0));
  },
};

/**
 * makeParamBot: build your own bot version from three parameters — this is
 * what the version-comparison screen tunes (version X vs version Y).
 *   marginPerUnit: profit demanded per capacity unit
 *   minCeilingRatio: pass unless ceiling >= cost * this
 *   reserve: keep this much capacity back until the last 6 orders
 */
export function makeParamBot(id, name, params, color = '#2dd4bf') {
  const { marginPerUnit = 1.6, minCeilingRatio = 1.2, reserve = 0 } = params;
  return {
    id, name, color, params: { marginPerUnit, minCeilingRatio, reserve },
    blurb: `Custom version: margin ${marginPerUnit}/unit, plays ceilings ≥ ${minCeilingRatio}× cost, reserve ${reserve}.`,
    bid(s) {
      if (s.size > s.capacityLeft) return null;
      if (s.ceiling < s.cost * minCeilingRatio) return null;
      if (s.ordersLeft > 6 && s.capacityLeft - s.size < reserve) return null;
      const bid = Math.min(s.ceiling, s.cost + Math.max(1, Math.round(s.size * marginPerUnit)));
      return bid > s.cost ? bid : null;
    },
  };
}

export const BUILTIN_BOTS = [sprintBot, margeBot, taktikBot, zufallFixBot, sniperBot];

export function botById(id) {
  return BUILTIN_BOTS.find((b) => b.id === id) || taktikBot;
}
