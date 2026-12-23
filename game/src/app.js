// app.js — BotArena screens: live arena, replay, leaderboard, version
// comparison and the developer page, all driven by the real duel engine.

import { runDuel, exportDuelLogJson, importDuelLogJson, START_CAPACITY } from './duel-engine.js';
import { BUILTIN_BOTS, botById, makeParamBot } from './bots.js';
import { roundRobinLeaderboard } from './leaderboard.js';
import { compareBotVersions } from './version-compare.js';

const $ = (id) => document.getElementById(id);
const customBot = () => makeParamBot('custom', 'Custom', readParams('y'), '#2dd4bf');
const allBots = () => [...BUILTIN_BOTS, customBot()];
const pickBot = (id) => allBots().find((b) => b.id === id) || botById(id);
const flatEntries = (log) => log.legs.flatMap((l) => l.entries);
const botName = (log, id) => (id === log.botA ? log._a.name : id === log.botB ? log._b.name : id);
const botColor = (log, id) => (id === log.botA ? log._a.color : log._b.color);

function fillPickers() {
  for (const id of ['arena-a', 'arena-b', 'replay-a', 'replay-b']) {
    $(id).innerHTML = allBots().map((b) => `<option value="${b.id}">${b.name}</option>`).join('');
  }
  $('arena-a').value = 'taktik'; $('arena-b').value = 'sprint';
  $('replay-a').value = 'taktik'; $('replay-b').value = 'sprint';
}

// ---------- shared duel rendering ----------
function seedBar(el, log, step) {
  const done = step >= 60;
  const state = done
    ? (log.winner ? `🏆 ${botName(log, log.winner)} wins ${log.totals[log.botA]}–${log.totals[log.botB]}` : `Draw ${log.totals[log.botA]}–${log.totals[log.botB]}`)
    : step === 0 ? 'Ready — press Play or step' : `Leg ${step <= 30 ? 1 : 2} · order ${((step - 1) % 30) + 1} of 30 revealed`;
  el.innerHTML = `<span><span class="k">SEED</span> <span class="v">${log.seed}</span></span>
    <span><span class="k">DUEL-LOG HASH</span> <span class="v hash">${log.hash}</span></span>
    <span class="state">${state}<br><small class="muted">same seed + bots ⇒ same log</small></span>`;
}

/** Score/capacity of botA/botB after `step` revealed orders. */
function stateAfter(log, step) {
  const entries = flatEntries(log);
  let a = { score: 0, cap: START_CAPACITY, bid: null, valid: false, why: '' };
  let b = { score: 0, cap: START_CAPACITY, bid: null, valid: false, why: '' };
  let legScoreA = 0, legScoreB = 0;
  for (let i = 0; i < step; i++) {
    const e = entries[i];
    const ea = e.seat1.bot === log.botA ? e.seat1 : e.seat2;
    const eb = e.seat1.bot === log.botB ? e.seat1 : e.seat2;
    if (i === 30) { legScoreA = a.score; legScoreB = b.score; }
    a = { score: legScoreA + ea.scoreAfter, cap: ea.capacityAfter, bid: ea.bid, valid: ea.valid, why: ea.why };
    b = { score: legScoreB + eb.scoreAfter, cap: eb.capacityAfter, bid: eb.bid, valid: eb.valid, why: eb.why };
  }
  return { a, b, entry: step > 0 ? entries[step - 1] : null, next: entries[step] || null };
}

function botCard(el, bot, seat, st, isWinner) {
  const bidText = st.bid === null ? (st.why ? 'PASS' : '— hidden —') : `bid ${st.bid}`;
  const bidClass = st.why ? (isWinner ? 'win' : st.valid ? '' : 'bad') : '';
  el.style.setProperty('--c', bot.color);
  el.className = 'botcard' + (isWinner ? ' winner' : '');
  el.innerHTML = `<div class="botname">${bot.name}</div>
    <div class="seat">Seat ${seat}${seat === 1 ? ' · wins ties' : ''}</div>
    <div class="bigscore">${st.score}<small> pts total</small></div>
    <div class="bidchip ${bidClass}">${bidText}${isWinner ? ' ✓ wins order' : ''}</div>
    <div class="caplabel">Capacity left: ${st.cap} / ${START_CAPACITY} units</div>
    <div class="capbar"><i style="width:${(st.cap / START_CAPACITY) * 100}%"></i></div>
    <div class="blurb">${bot.blurb}</div>`;
}

function orderCard(el, log, step) {
  const { entry, next } = stateAfter(log, step);
  const shown = entry || next;
  if (!shown) { el.innerHTML = '<h2>Duel finished</h2>'; return; }
  el.innerHTML = `<h2>${entry ? `Leg ${entry.leg} · Order ${entry.order}/30` : `Next: Leg ${next.leg} · Order ${next.order}/30 — bids sealed`}</h2>
    <div class="units">${'📦'.repeat(shown.size)}${'▫️'.repeat(5 - shown.size)}</div>
    <div class="orderfacts">
      <div class="fact"><div class="fv">${shown.size}</div><div class="fk">CAPACITY UNITS</div></div>
      <div class="fact"><div class="fv">${shown.ceiling}</div><div class="fk">PRICE CEILING</div></div>
      <div class="fact"><div class="fv">${shown.cost}</div><div class="fk">COST (3/UNIT)</div></div>
    </div>
    <div class="explain">${entry ? entry.explanation : 'Both bots see the size, the ceiling and their own capacity, then submit one hidden bid — or pass. Lowest valid bid wins.'}</div>`;
}

function logTable(el, log, step, limit) {
  const entries = flatEntries(log);
  const rows = entries.map((e, i) => ({ e, i })).filter(({ i }) => !limit || (i < step && i >= step - limit));
  el.innerHTML = `<tr><th>#</th><th>Order</th><th>Size</th><th>Ceil</th><th>${log._a.name} bid</th><th>${log._b.name} bid</th><th>Winner</th><th>+pts</th><th>Score A–B</th></tr>` +
    rows.map(({ e, i }) => {
      const ea = e.seat1.bot === log.botA ? e.seat1 : e.seat2;
      const eb = e.seat1.bot === log.botB ? e.seat1 : e.seat2;
      const st = stateAfter(log, i + 1);
      return `<tr class="${i === step - 1 ? 'cur' : ''}"><td>${i + 1}</td><td>L${e.leg}·${e.order}</td><td>${e.size}</td><td>${e.ceiling}</td>
        <td>${ea.bid ?? 'pass'}${ea.valid ? '' : ' ✗'}</td><td>${eb.bid ?? 'pass'}${eb.valid ? '' : ' ✗'}</td>
        <td>${e.winnerBot ? `<b style="color:${botColor(log, e.winnerBot)}">${botName(log, e.winnerBot)}</b>` : '— nobody'}</td>
        <td>${e.profit || ''}</td><td>${st.a.score}–${st.b.score}</td></tr>`;
    }).join('');
}

// ---------- 1 · Arena ----------
let arena = { log: null, step: 0, timer: null };
function newArenaDuel(step = 0) {
  const a = pickBot($('arena-a').value), b = pickBot($('arena-b').value);
  arena.log = runDuel(a, b, Number($('arena-seed').value) || 0);
  arena.log._a = a; arena.log._b = b;
  arena.step = step;
  renderArena();
}
function renderArena() {
  const { log, step } = arena;
  seedBar($('arena-seedbar'), log, step);
  const st = stateAfter(log, step);
  const leg = step <= 30 ? 1 : 2;
  botCard($('arena-card-a'), log._a, leg === 1 ? 1 : 2, st.a, st.entry?.winnerBot === log.botA);
  botCard($('arena-card-b'), log._b, leg === 1 ? 2 : 1, st.b, st.entry?.winnerBot === log.botB);
  orderCard($('arena-order'), log, step);
  $('arena-striplabel').textContent = `All 60 orders (leg 1: ${log._a.name} in Seat 1 · leg 2: seats swapped) — colour = order winner`;
  $('arena-strip').innerHTML = flatEntries(log).map((e, i) => {
    const revealed = i < step;
    const bg = revealed ? (e.winnerBot ? botColor(log, e.winnerBot) : '') : '';
    return `<i class="${revealed && !e.winnerBot ? 'none' : ''} ${i === step - 1 ? 'cur' : ''}" style="${bg ? `background:${bg}` : ''}" title="L${e.leg} order ${e.order}">${e.order}</i>`;
  }).join('');
  logTable($('arena-log'), log, step, 3);
  $('arena-play').textContent = arena.timer ? '⏸ Pause' : (step >= 60 ? '↺ Replay duel' : '▶ Play');
}
function arenaPlayToggle() {
  if (arena.timer) { clearInterval(arena.timer); arena.timer = null; renderArena(); return; }
  if (arena.step >= 60) arena.step = 0;
  arena.timer = setInterval(() => {
    arena.step++;
    if (arena.step >= 60) { clearInterval(arena.timer); arena.timer = null; }
    renderArena();
  }, Number($('arena-speed').value));
  renderArena();
}

// ---------- 2 · Replay ----------
let replay = { log: null, step: 0 };
function openReplay(step = 0, log = null) {
  if (log) { replay.log = log; }
  else {
    const a = pickBot($('replay-a').value), b = pickBot($('replay-b').value);
    replay.log = runDuel(a, b, Number($('replay-seed').value) || 0);
    replay.log._a = a; replay.log._b = b;
  }
  replay.step = step;
  renderReplay();
}
function renderReplay() {
  const { log, step } = replay;
  seedBar($('replay-seedbar'), log, step);
  $('replay-scrub').value = step;
  const st = stateAfter(log, step);
  orderCard($('replay-detail'), log, step);
  $('replay-detail').insertAdjacentHTML('beforeend',
    `<p class="rules" style="text-align:left">Running total after ${step} orders: <b style="color:${log._a.color}">${log._a.name} ${st.a.score}</b> (capacity ${st.a.cap}) · <b style="color:${log._b.color}">${log._b.name} ${st.b.score}</b> (capacity ${st.b.cap}). Scrub or step to inspect why each order was won or lost.</p>`);
  logTable($('replay-log'), log, step, 0);
  const cur = $('replay-log').querySelector('tr.cur');
  if (cur) { const wrap = cur.closest('.logwrap'); wrap.scrollTop += cur.getBoundingClientRect().top - wrap.getBoundingClientRect().top - wrap.clientHeight / 2; }
}

// ---------- 3 · Leaderboard ----------
function runLeaderboard() {
  const from = Number($('lb-from').value) || 1, to = Number($('lb-to').value) || from;
  const seeds = [];
  for (let s = from; s <= to && seeds.length < 60; s++) seeds.push(s);
  const { table, duels } = roundRobinLeaderboard(BUILTIN_BOTS, seeds);
  const maxPts = Math.max(...table.map((r) => r.leaguePoints), 1);
  $('lb-meta').textContent = `${duels} duels · seeds ${from}–${to} · deterministic`;
  $('lb-table').innerHTML = `<table class="league"><tr><th>#</th><th>Bot</th><th>W–D–L</th><th>League pts (3/1/0)</th><th></th><th>Avg score / duel</th><th>Orders won</th></tr>` +
    table.map((r, i) => `<tr><td class="rank">${i + 1}</td>
      <td><span class="dot" style="background:${r.bot.color}"></span><b>${r.bot.name}</b> <span class="muted">${r.bot.blurb}</span></td>
      <td>${r.wins}–${r.draws}–${r.losses}</td><td><b>${r.leaguePoints}</b></td>
      <td><div class="ptsbar"><i style="width:${(r.leaguePoints / maxPts) * 100}%;background:${r.bot.color}"></i></div></td>
      <td>${r.avgScore.toFixed(1)}</td><td>${r.ordersWon}</td></tr>`).join('') + '</table>';
}

// ---------- 4 · Version comparison ----------
const PARAM_DEFS = [
  ['marginPerUnit', 'Margin demanded per unit', 0.2, 4, 0.1],
  ['minCeilingRatio', 'Pass unless ceiling ≥ × cost', 1, 2.5, 0.05],
  ['reserve', 'Capacity reserve (until last 6 orders)', 0, 12, 1],
];
function paramPanel(el, key, title, defaults, color) {
  el.innerHTML = `<h3 style="color:${color}">${title}</h3>` + PARAM_DEFS.map(([k, label, min, max, step]) =>
    `<div class="slider"><label>${label} <span id="cmp-${key}-${k}-v">${defaults[k]}</span></label>
     <input id="cmp-${key}-${k}" type="range" min="${min}" max="${max}" step="${step}" value="${defaults[k]}"></div>`).join('');
  for (const [k] of PARAM_DEFS) {
    $(`cmp-${key}-${k}`).addEventListener('input', (e) => { $(`cmp-${key}-${k}-v`).textContent = e.target.value; });
  }
}
function readParams(key) {
  const p = {};
  for (const [k] of PARAM_DEFS) p[k] = Number($(`cmp-${key}-${k}`)?.value ?? 0);
  return p;
}
function runCompare() {
  const x = makeParamBot('version-x', 'Version X', readParams('x'), '#4da3ff');
  const y = makeParamBot('version-y', 'Version Y', readParams('y'), '#2dd4bf');
  const opps = BUILTIN_BOTS.filter((b) => $(`opp-${b.id}`)?.checked).slice(0, 3);
  const from = Number($('cmp-from').value) || 1, to = Number($('cmp-to').value) || from;
  const seeds = [];
  for (let s = from; s <= to && seeds.length < 30; s++) seeds.push(s);
  const r = compareBotVersions(x, y, opps.length ? opps : BUILTIN_BOTS.slice(0, 3), seeds);
  const verdict = r.diff > 0 ? `✅ Version Y is better by ${r.diff} pts` : r.diff < 0 ? `⚠ Version Y is worse by ${-r.diff} pts` : 'Versions tie exactly';
  $('cmp-result').innerHTML = `
    <div class="cmp-total">
      <div class="panel"><div class="muted">VERSION X · ${r.duelsEach} duels · ${r.winsX}W ${r.drawsX}D</div><div class="fv" style="color:#4da3ff">${r.totalX}</div><div class="muted">total points</div></div>
      <div class="panel"><div class="muted">DIFFERENCE (Y − X)</div><div class="fv ${r.diff >= 0 ? 'diffpos' : 'diffneg'}">${r.diff >= 0 ? '+' : ''}${r.diff}</div><div><b>${verdict}</b></div></div>
      <div class="panel"><div class="muted">VERSION Y · ${r.duelsEach} duels · ${r.winsY}W ${r.drawsY}D</div><div class="fv" style="color:#2dd4bf">${r.totalY}</div><div class="muted">total points</div></div>
    </div>
    <div class="replaygrid">
      <div class="logwrap tall"><table class="log"><tr><th>Opponent (same seeds ${from}–${to})</th><th>X scored</th><th>Y scored</th><th>Diff</th></tr>
      ${r.perOpponent.map((p) => `<tr><td><span class="dot" style="background:${p.opponent.color}"></span>${p.opponent.name}</td><td>${p.scoreX}</td><td>${p.scoreY}</td><td class="${p.diff >= 0 ? 'diffpos' : 'diffneg'}"><b>${p.diff >= 0 ? '+' : ''}${p.diff}</b></td></tr>`).join('')}</table></div>
      <div class="logwrap tall"><table class="log"><tr><th colspan="5">Orders where the result changed (${r.changedOrders.length})</th></tr>
      <tr><th>Vs / seed</th><th>Order</th><th>Size/Ceil</th><th>X: bid → profit</th><th>Y: bid → profit</th></tr>
      ${r.changedOrders.slice(0, 40).map((c) => `<tr><td>${c.opponent} · s${c.seed}</td><td>L${c.leg}·${c.order}</td><td>${c.size} / ${c.ceiling}</td>
        <td>${c.x.bid ?? 'pass'} → ${c.x.won ? '+' + c.x.profit : 'lost'}</td><td>${c.y.bid ?? 'pass'} → ${c.y.won ? '+' + c.y.profit : 'lost'}</td></tr>`).join('')}</table></div>
    </div>`;
}

// ---------- 5 · Developer: export / import duel log JSON ----------
function devExport() {
  const { _a, _b, ...log } = arena.log;
  $('dev-json').value = exportDuelLogJson(log);
  $('dev-status').textContent = `Exported seed ${log.seed} duel (${log.hash}). Import it anywhere to replay the identical 60 orders.`;
}
function devImport(text) {
  try {
    const log = importDuelLogJson(text);
    log._a = pickBot(log.botA); log._b = pickBot(log.botB);
    $('replay-seed').value = log.seed;
    openReplay(60, log);
    showScreen('replay');
    $('dev-status').textContent = `Imported and hash-verified (${log.hash}) — opened in Replay.`;
  } catch (err) {
    $('dev-status').textContent = 'Import failed: ' + err.message;
  }
}

// ---------- wiring ----------
function showScreen(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.screen === name));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === 'screen-' + name));
  if (name === 'replay' && replay.log) renderReplay(); // scroll current row into view once visible
}
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => showScreen(b.dataset.screen)));
$('arena-new').addEventListener('click', () => newArenaDuel(0));
$('arena-play').addEventListener('click', arenaPlayToggle);
$('arena-step').addEventListener('click', () => { arena.step = Math.min(60, arena.step + 1); renderArena(); });
$('arena-back').addEventListener('click', () => { arena.step = Math.max(0, arena.step - 1); renderArena(); });
$('arena-speed').addEventListener('change', () => { if (arena.timer) { arenaPlayToggle(); arenaPlayToggle(); } });
$('replay-open').addEventListener('click', () => openReplay(0));
$('replay-step').addEventListener('click', () => { replay.step = Math.min(60, replay.step + 1); renderReplay(); });
$('replay-back').addEventListener('click', () => { replay.step = Math.max(0, replay.step - 1); renderReplay(); });
$('replay-scrub').addEventListener('input', (e) => { replay.step = Number(e.target.value); renderReplay(); });
$('lb-run').addEventListener('click', runLeaderboard);
$('cmp-run').addEventListener('click', runCompare);
$('dev-export').addEventListener('click', devExport);
$('dev-download').addEventListener('click', () => {
  if (!$('dev-json').value) devExport();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([$('dev-json').value], { type: 'application/json' }));
  a.download = `botarena-duel-seed${arena.log.seed}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});
$('dev-import').addEventListener('click', () => devImport($('dev-json').value));
$('dev-file').addEventListener('change', async (e) => { if (e.target.files[0]) devImport(await e.target.files[0].text()); });

// ---------- init (+ ?shot= states for screenshots) ----------
paramPanel($('cmp-x'), 'x', '🧪 Version X (current)', { marginPerUnit: 1.7, minCeilingRatio: 1.2, reserve: 0 }, '#4da3ff');
paramPanel($('cmp-y'), 'y', '🚀 Version Y (candidate)', { marginPerUnit: 2.2, minCeilingRatio: 1.35, reserve: 4 }, '#2dd4bf');
$('cmp-opps').innerHTML = '<div class="muted" style="margin:8px 0 4px">Opponents (pick 3):</div>' + BUILTIN_BOTS.map((b) =>
  `<label style="display:block;font-weight:650"><input type="checkbox" id="opp-${b.id}" ${['sprint', 'taktik', 'sniper'].includes(b.id) ? 'checked' : ''}> <span class="dot" style="background:${b.color}"></span>${b.name}</label>`).join('');
fillPickers();
const q = new URLSearchParams(location.search);
const seed = q.get('seed');
if (seed) { $('arena-seed').value = seed; $('replay-seed').value = seed; }
newArenaDuel(Number(q.get('step') || 0));
openReplay(Number(q.get('rstep') || 0));
runLeaderboard();
runCompare();
devExport();
if (q.get('shot')) showScreen(q.get('shot'));
