# makefun-botarena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/dear44558/makefun-botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/dear44558/makefun-botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable duel arena for autonomous bots. Two bot strategies
bid on sealed delivery orders; you watch the duel live, replay a loss move by
move from its seed, run a round-robin league, and A/B two versions of your own
bot on identical tasks.

## Open the app

No build step, no network. Serve the folder with any static server and open it
in desktop Chrome:

```sh
node serve.ts            # then open http://localhost:8080
# or: python3 -m http.server -d game 8080
```

## The duel rules (exactly as implemented)

- A duel is **30 delivery orders**; each needs **1–5 capacity units** and has a
  **price ceiling of 8–28 points**.
- Each bot starts with **24 capacity units**.
- On every order both bots see the size, the ceiling and their **own** remaining
  capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if it is **above the bot's cost (3 points per unit)**,
  **not above the ceiling**, and the bot has enough capacity left.
- The **lowest valid bid wins**; on equal bids **Seat 1 has fixed priority**
  (shown in the UI). An order with no valid bid goes to nobody.
- The winner spends the capacity and earns **its bid minus its cost**.
- The same order sequence is **played twice with the seats swapped**, each bot
  starting again with 24 units. Higher total score wins; equal totals draw.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play/pause/step/speed through all
   60 orders with both bids, winner, capacity and running score visible.
2. **Replay** — reopen any finished duel from its seed, scrub order by order,
   read why each order was won or lost. Seed and duel-log hash are shown big.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders) with W/D/L, league points (3/1/0) and average score.
4. **Version compare** — tune version X vs version Y (margin/unit, ceiling
   threshold, capacity reserve), run both against the same three opponents on
   the same seeds, see the difference and every order whose result changed.
5. **Developer** — the bot interface, how to add a bot, and JSON export/import
   of a full duel log (import verifies the log hash).

## Determinism

Orders and each bot's `rng` stream derive only from the duel seed
(`game/src/duel-engine.js`), so the same seed and bots always produce exactly
the same duel log — verified over 300 seeds × all bot pairs in testing. The
replay screen shows the seed and a short hash (`ba-xxxxxxxx`) of the log.

## Bot interface

A bot is a JavaScript object with a `bid(visibleState)` function returning one
integer bid or `null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot',
  bid({ size, ceiling, cost, capacityLeft, ordersLeft, myScore, seat, rng }) {
    if (size > capacityLeft) return null;
    return Math.min(ceiling, cost + size * 2); // valid: cost < bid <= ceiling
  },
};
```

**Add a bot:** put it in `game/src/bots.js`, add it to `BUILTIN_BOTS`, reload —
it appears in every picker, the league and comparisons.

Built-in bots: **Sprint** (low bids, wins volume), **Marge** (margin-first,
passes thin orders), **Taktik** (adapts margin to capacity vs orders left),
**Zufall-fix** (seeded pseudo-random), **Sniper** (only rich ceilings), plus a
parameter-tunable **Custom** version.

## Layout

- `game/index.html` + `game/src/{duel-engine,bots,leaderboard,version-compare,app}.js`, `style.css` — the app
- `main.ts` — Node 22 entry that copies `game/` + `screenshots/` to `/output` and writes `dossier.json`
- `screenshots/` — live duel, replay, leaderboard, version comparison
- `LICENSE` — MIT

No libraries, no network requests, no accounts, no real money — points only.
