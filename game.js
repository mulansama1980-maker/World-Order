'use strict';
/* WORLD ORDER — simulation engine: economy, politics, AI, diplomacy, war, events. No DOM access in this file. */
const SAVE_KEY = 'worldorder_save_v1';
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DATA = {}; COUNTRY_DATA.forEach(d => DATA[d.id] = d);
const IDS = COUNTRY_DATA.map(d => d.id);
let S = null; // the whole game state (JSON-serialisable)

/* ---------- helpers ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function rnd() { S.rs = (S.rs + 0x6D2B79F5) | 0; let t = Math.imul(S.rs ^ (S.rs >>> 15), 1 | S.rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const rr = (a, b) => a + rnd() * (b - a);
const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 0.5;
const pick = a => a[Math.floor(rnd() * a.length)];
function pickW(list, wf) { const w = list.map(wf); let s = w.reduce((a, b) => a + Math.max(0, b), 0); if (s <= 0) return pick(list); let r = rnd() * s; for (let i = 0; i < list.length; i++) { r -= Math.max(0, w[i]); if (r <= 0) return list[i]; } return list[list.length - 1]; }
const C = id => S.c[id];
/* Multi-seat support: S.player is the 'active seat'. Per-seat data lives in S.inbox/pending/... for the active seat and in S.seats[id] for the others. */
const SEAT_KEYS = ['inbox', 'pending', 'turnLog', 'series', 'lastSummary', 'gameOver'];
const freshSeat = () => ({ inbox: [], pending: [], turnLog: [], series: [], lastSummary: null, gameOver: null });
const isHuman = id => !!S && S.humans.includes(id);
function useSeat(id) { if (S.player === id) return; const st = {}; SEAT_KEYS.forEach(k => st[k] = S[k]); S.seats[S.player] = st; const nx = S.seats[id] || freshSeat(); SEAT_KEYS.forEach(k => S[k] = nx[k]); delete S.seats[id]; S.player = id; }
function withSeat(id, fn) { const old = S.player; useSeat(id); try { return fn(); } finally { useSeat(old); } }
function decide(o) { S.humans.slice().forEach(h => { if (h === o.a || h === o.b || h === o.target) return; withSeat(h, () => S.inbox.push(Object.assign({}, o, { id: S.nid++ }))); }); }
const N = id => DATA[id].name;
const R = (a, b) => S.rel[a][b];
function mod(a, b, v, back) { S.rel[a][b] = clamp(S.rel[a][b] + v, -100, 100); if (back !== 0) { const bk = back === undefined ? 0.6 : back; S.rel[b][a] = clamp(S.rel[b][a] + v * bk, -100, 100); } }
const dateStr = (t = S.turn) => MONTHS[(t) % 12] + ' ' + (2027 + Math.floor(t / 12));
const fmtB = v => v >= 1000 ? '$' + (v / 1000).toFixed(2) + 'T' : '$' + v.toFixed(0) + 'B';
const worldGdp = () => IDS.reduce((s, i) => s + C(i).gdp, 0);
function dist(a, b) { const A = DATA[a], B = DATA[b], r = Math.PI / 180; const x = Math.sin((B.lat - A.lat) * r / 2) ** 2 + Math.cos(A.lat * r) * Math.cos(B.lat * r) * Math.sin((B.lon - A.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); }
const relLabel = v => v <= -75 ? 'Hostile' : v <= -40 ? 'Tense' : v <= -10 ? 'Unfriendly' : v < 10 ? 'Neutral' : v < 40 ? 'Friendly' : v < 75 ? 'Strong' : 'Very close';
const ideoLabel = v => v <= -55 ? 'Socialist' : v <= -20 ? 'Social democratic' : v < 20 ? 'Centrist' : v < 55 ? 'Conservative' : 'Nationalist';

/* ---------- relations, alliances, agreements ---------- */
const alliesOf = id => { const s = new Set(); S.alliances.forEach(a => { if (a.members.includes(id)) a.members.forEach(m => m !== id && s.add(m)); }); return [...s]; };
const isAllied = (a, b) => S.alliances.some(x => x.members.includes(a) && x.members.includes(b));
const hasAgr = (type, a, b) => S.agreements.some(g => g.type === type && ((g.a === a && g.b === b) || (g.a === b && g.b === a)));
const agrOf = (type, id) => S.agreements.filter(g => g.type === type && (g.a === id || g.b === id)).map(g => g.a === id ? g.b : g.a);
const sanctioned = (from, to) => S.sanctions.some(s => s.from === from && s.to === to);
const warsOf = id => S.wars.filter(w => w.A.includes(id) || w.B.includes(id));
const sideOf = (w, id) => w.A.includes(id) ? 'A' : w.B.includes(id) ? 'B' : null;
const areEnemies = (a, b) => S.wars.some(w => (w.A.includes(a) && w.B.includes(b)) || (w.A.includes(b) && w.B.includes(a)));
const enemiesOf = id => { const s = new Set(); warsOf(id).forEach(w => (sideOf(w, id) === 'A' ? w.B : w.A).forEach(e => s.add(e))); return [...s]; };
const rivalsOf = id => IDS.filter(o => o !== id && R(id, o) < -35);

/* ---------- military ---------- */
const strength = c => c.equip * .4 + c.tech * .25 + c.manp * .15 + c.ready * .2;
const combat = c => strength(c) * (0.55 + c.stab / 222) * (0.65 + 0.35 * Math.min(1.3, Math.sqrt(c.gdp / 6000))) * (1 - c.exh / 260);
const personnel = c => Math.round(Math.sqrt(DATA[c.id].pop) * c.manp * 0.8);
function reach(a, b) { return dist(a, b) < 3500 + strength(C(a)) * 60; }
function bloc(id, wt) { return alliesOf(id).reduce((s, m) => s + (areEnemies(m, id) ? 0 : combat(C(m)) * wt), 0); }

/* ---------- logging ---------- */
function log(cat, txt, ids, imp, reason, secret, extra) {
  const item = { t: S.turn, id: S.nid++, cat, txt, ids: ids || [], imp: imp || 1, reason: reason || '', hidden: false };
  if (extra) Object.assign(item, extra);
  const pid = S.player;
  if (secret && !item.ids.some(isHuman)) {
    const q = Math.max(0.15, ...S.humans.map(h => intelQuality(item.ids[0], h)));
    if (rnd() > q * 0.8) item.hidden = true; else item.txt = 'Intelligence indicates: ' + item.txt.charAt(0).toLowerCase() + item.txt.slice(1);
  }
  (item.ids || []).forEach(i => { if (S.c[i]) { const c = C(i); c.recent.unshift({ t: S.turn, txt: txt, seen: !item.hidden }); if (c.recent.length > 14) c.recent.pop(); } });
  S.news.unshift(item); if (S.news.length > 500) S.news.pop();
  if (item.imp >= 3 && !item.hidden) { S.history.unshift({ t: S.turn, txt: item.txt, cat, ids: item.ids }); if (S.history.length > 400) S.history.pop(); }
  if (!item.hidden) S.humans.forEach(h => { if (item.ids.includes(h)) { if (h === S.player) S.turnLog.push(item); else if (S.seats[h]) S.seats[h].turnLog.push(item); } });
  return item;
}
function intelQuality(id, v) {
  v = v || S.player;
  if (!id || id === v) return 1; const p = C(v);
  return clamp(0.3 + p.dip * 0.003 + (isAllied(v, id) ? 0.25 : 0) + (hasAgr('defcoop', v, id) ? 0.15 : 0) + (hasAgr('trade', v, id) ? 0.05 : 0) + (R(id, v) > 40 ? 0.1 : 0), 0.15, 0.95);
}

/* ---------- new game ---------- */
function interestRate(dPct, infl) { return (2.0 + 0.012 * Math.max(0, dPct - 60) + 0.3 * Math.max(0, Math.min(infl, 12) - 2)) / 100; }
function initCountry(d) {
  const dev = clamp(d.eco / 100, 0.2, 1);
  const pol = { tax: d.tax, edu: 3.5 + 2 * dev, health: 2.8 + 4.5 * dev, infra: 3 - 0.8 * dev, res: 0.3 + 2.4 * dev * dev, ind: 1.2 - 0.3 * dev, env: 0.3 + 0.6 * dev, mil: d.milPct };
  const dPct = d.debt, rate = interestRate(dPct, d.infl), def0 = clamp(dPct * 0.028 - 0.3, -1, 5.5), intPct = dPct * rate;
  const nonMil = pol.edu + pol.health + pol.infra + pol.res + pol.ind + pol.env;
  const avail = d.tax - intPct + def0 - 3 - d.milPct;
  if (nonMil > avail) { const f = Math.max(0.3, avail / nonMil); ['edu', 'health', 'infra', 'res', 'ind', 'env'].forEach(k => pol[k] = Math.round(pol[k] * f * 4) / 4); }
  const sum = pol.edu + pol.health + pol.infra + pol.res + pol.ind + pol.env + pol.mil;
  const other = Math.max(2, d.tax - sum - intPct + def0);
  const tech = clamp(d.mil * 0.45 + d.eco * 0.55 - 5, 8, 95);
  const c = {
    id: d.id, gdp: d.gdp, growth: d.pot, infl: d.infl, infl0: d.infl, unemp: d.unemp, unemp0: d.unemp, debt: d.gdp * d.debt / 100, treasury: d.gdp * 0.03, balance: 0, tb: d.tb, resAvail: d.res,
    pol, pol0: Object.assign({}, pol), other, def0, lt: 0, green: 0, mods: [],
    equip: d.mil, tech, tech0: tech, manp: clamp(d.mil * 0.9 + (d.pop > 200 ? 8 : 0), 5, 98), manp0: clamp(d.mil * 0.9 + (d.pop > 200 ? 8 : 0), 5, 98), ready: 50, alert: 0, exh: 0,
    stab: d.stab, stab0: d.stab, approval: clamp(46 + (d.stab - 50) * 0.3 + rr(-5, 5), 20, 80), satisf: 0, tensions: clamp(60 - d.stab * 0.6 + rr(-4, 4), 5, 90),
    ideo: d.ideo, dip: d.dip, rep: clamp(50 + (d.dem ? 3 : -3) + (d.dip - 50) * 0.2, 20, 90), pers: d.pers, gov: d.gov, dem: d.dem,
    nextElection: d.dem ? Math.floor(rr(5, 46)) : null, recent: [], intent: null, cool: {}, regionShare: 0, aidRecv: 0, aidGiven: 0, gdpHist: [], stabHist: []
  };
  c.pop = d.pop; c.approval0 = c.approval; c.satisf = c.approval - 3; c.pers0 = d.pers;
  return c;
}
function newGame(pidArg, seed) {
  const pids = [].concat(pidArg), pid = pids[0];
  seed = seed || Math.floor(Math.random() * 1e9);
  S = { v: 1, seed, rs: seed, turn: 0, player: pid, humans: pids.slice(), seats: {}, out: {}, ready: [], names: {}, c: {}, rel: {}, base: {}, alliances: [], agreements: [], sanctions: [], wars: [], events: [], news: [], history: [], inbox: [], pending: [], regions: {}, world: { energy: 100, shock: 0 }, nid: 1, wid: 1, turnLog: [], lastSummary: null, gameOver: null, series: [], pastWars: [], playerElectionAt: 47 };
  COUNTRY_DATA.forEach(d => S.c[d.id] = initCountry(d));
  IDS.forEach(a => { S.rel[a] = {}; S.base[a] = {}; });
  const pairs = {};
  const setp = (a, b, v) => pairs[a + b] = (pairs[a + b] || 0) + v, setb = (a, b, v) => { setp(a, b, v); setp(b, a, v); };
  START_ALLIANCES.forEach(al => al.members.forEach(a => al.members.forEach(b => a !== b && setp(a, b, 26))));
  RIVALRIES.forEach(r => setb(r[0], r[1], r[2])); FRIENDSHIPS.forEach(f => setb(f[0], f[1], f[2]));
  IDS.forEach(a => IDS.forEach(b => { if (a === b) return; let v = (pairs[a + b] || 0) + (DATA[a].dem && DATA[b].dem ? 6 : DATA[a].dem !== DATA[b].dem ? -4 : 3) + (DATA[a].reg === DATA[b].reg ? 3 : 0) + rr(-9, 9); v = clamp(Math.round(v), -90, 90); S.rel[a][b] = v; S.base[a][b] = v; }));
  START_ALLIANCES.forEach(al => S.alliances.push({ id: 'al' + (S.nid++), name: al.name, members: al.members.slice(), founded: 0 }));
  REGIONS.forEach(r => { S.regions[r.id] = {}; r.interested.forEach(i => S.regions[r.id][i] = Math.round(rr(8, 25) * (1 + C(i).dip / 100))); });
  [['DEU', 'FRA'], ['USA', 'CAN'], ['USA', 'JPN'], ['CHN', 'RUS'], ['GBR', 'FRA'], ['JPN', 'KOR'], ['USA', 'MEX'], ['AUS', 'JPN'], ['DEU', 'ITA'], ['CHN', 'IDN'], ['IND', 'RUS'], ['SAU', 'USA']].forEach(p => S.agreements.push({ type: 'trade', a: p[0], b: p[1], since: -24 }));
  [['USA', 'KOR'], ['CHN', 'PAK'], ['GBR', 'AUS']].forEach(p => S.agreements.push({ type: 'defcoop', a: p[0], b: p[1], since: -30 }));
  pids.slice(1).forEach(h => S.seats[h] = freshSeat());
  log('event', 'The world enters 2027. ' + pids.map(N).join(', ') + (pids.length > 1 ? ' are' : ' is') + ' led by human governments; the rest follow their own interests.', pids, 3);
  recordSeries();
}

/* ---------- AI context ---------- */
function econNeed(c) { const d = DATA[c.id]; return clamp((d.pot - c.growth) * 0.2 + (c.unemp - c.unemp0) * 0.1 + Math.max(0, c.debt / c.gdp * 100 - 100) * 0.004 + Math.max(0, c.infl - c.infl0 - 2) * 0.05 + 0.2, 0, 1); }
function threatFrom(c, t) {
  if (!reach(t.id, c.id)) return 0; const hostile = Math.max(0, -R(t.id, c.id)) / 100;
  const pw = (combat(t) + bloc(t.id, .4)) / (combat(c) + bloc(c.id, .4) + 1);
  return clamp(pw * hostile * 1.3 + (areEnemies(c.id, t.id) ? 0.5 : 0), 0, 1.5);
}
function threatLevel(c) { let m = 0, who = null; IDS.forEach(i => { if (i === c.id) return; const v = threatFrom(c, C(i)); if (v > m) { m = v; who = i; } }); return { v: m, who }; }
function imp(c, t) { return 0.25 * Math.min(1, t.gdp / 20000) + 0.2 * t.dip / 100 + (dist(c.id, t.id) < 3500 ? 0.3 : 0) + (rivalsOf(c.id).some(r => R(t.id, r) < -30) ? 0.25 : 0); }

/* ---------- proposals (used by AI and the player) ---------- */
const THRESH = { trade: 14, defcoop: 26, alliance: 40, improve: 18, delegation: 14 };
function evalProp(fromId, toId, type, extra) {
  const f = C(fromId), t = C(toId), P = PERS[t.pers], F = [], add = (l, v) => F.push([l, v]);
  if (areEnemies(fromId, toId)) return { ok: false, score: -99, reason: 'The two countries are at war.' };
  const rel = R(toId, fromId); add('their existing relationship with ' + N(fromId), rel * 0.45); add('international reputation', (f.rep - 50) * 0.15);
  if (sanctioned(toId, fromId) || sanctioned(fromId, toId)) add('sanctions between the two', -25);
  const th = threatLevel(t), sharedRiv = rivalsOf(toId).filter(r => R(fromId, r) < -30).length;
  if (type === 'trade') { add('economic ambitions', P.trade * 28); add('preference for self-reliance', -P.iso * 24); add('market size', f.eco / 100 * 8); add('need for growth', econNeed(t) * 12); if (hasAgr('trade', fromId, toId)) return { ok: false, score: -99, reason: 'A trade agreement already exists.' }; }
  else if (type === 'defcoop') { add('alliance-minded outlook', P.ally * 22); add('preference for self-reliance', -P.iso * 22); add('shared concern over ' + (sharedRiv ? 'common rivals' : 'security'), sharedRiv * 14 + th.v * 20); add('partner military capability', f.mil / 100 * 8); if (hasAgr('defcoop', fromId, toId)) return { ok: false, score: -99, reason: 'Defence cooperation already exists.' }; }
  else if (type === 'alliance') {
    if (rel < 15) return { ok: false, score: -50, reason: 'relations are too weak for a formal alliance' };
    add('alliance-minded outlook', P.ally * 30); add('preference for self-reliance', -P.iso * 35); add('common rivals', Math.min(2, sharedRiv) * 16); add('perceived threat from ' + (th.who ? N(th.who) : 'rivals'), th.v * 35); add('partner weight', (f.mil + f.dip) / 200 * 10);
    const clash = alliesOf(toId).some(a => areEnemies(a, fromId) || R(a, fromId) < -50); if (clash) add('conflict with its existing partners', -35);
    if (warsOf(fromId).length && !warsOf(toId).length) add('reluctance to be drawn into war', -18 * (1 - P.war));
    if (extra && extra.alliance) { const al = S.alliances.find(x => x.id === extra.alliance); if (al) { const av = al.members.filter(m => m !== fromId).map(m => R(m, toId)); const mn = Math.min(...av), avg = av.reduce((a, b) => a + b, 0) / av.length; if (mn < -25 || avg < 8) return { ok: false, score: -40, reason: 'existing members of ' + al.name + ' object to the new member' }; } }
  } else if (type === 'improve' || type === 'delegation') { add('openness to dialogue', P.dip * 12 + 18); add('current tensions', rel < -50 ? -20 : 0); }
  const score = F.reduce((s, x) => s + x[1], 0), need = THRESH[type] || 0, ok = score + rr(-6, 6) >= need;
  const sorted = F.filter(x => ok ? x[1] > 3 : x[1] < -3).sort((a, b) => ok ? b[1] - a[1] : a[1] - b[1]);
  const why = sorted.slice(0, 2).map(x => x[0]).join(' and ');
  return { ok, score, reason: ok ? (why ? 'driven by ' + why : 'it serves its interests') : (why ? 'cited ' + why : 'the terms were insufficiently attractive') };
}
function addAgreement(type, a, b) { S.agreements.push({ type, a, b, since: S.turn }); mod(a, b, type === 'trade' ? 8 : 10, 0.9); S.base[a][b] += 4; S.base[b][a] += 4; }
function newAlliance(a, b) { const id = 'al' + (S.nid++); const name = pick(['Concord', 'Accord', 'Compact', 'League', 'Entente', 'Union']); S.alliances.push({ id, name: N(a).split(' ').pop() + '\u2013' + N(b).split(' ').pop() + ' ' + name, members: [a, b], founded: S.turn }); return S.alliances[S.alliances.length - 1]; }
function formAlliance(fromId, toId, only) {
  const mine = only === 'new' ? [] : S.alliances.filter(a => a.members.includes(fromId) && !a.members.includes(toId) && (!only || a.id === only));
  let tried = null;
  for (const al of mine) { const r = evalProp(fromId, toId, 'alliance', { alliance: al.id }); if (r.ok) { al.members.push(toId); al.members.forEach(m => { if (m !== toId) mod(m, toId, 6, 0.8); }); return { ok: true, al, reason: r.reason, joined: true }; } tried = r; }
  if (tried && !tried.ok && mine.length) return { ok: false, reason: tried.reason };
  const r = evalProp(fromId, toId, 'alliance');
  if (!r.ok) return r;
  const al = newAlliance(fromId, toId); mod(fromId, toId, 10, 0.9); return { ok: true, al, reason: r.reason };
}
function leaveAlliance(id, al, why) {
  al.members = al.members.filter(m => m !== id); const rest = al.members.slice();
  rest.forEach(m => mod(m, id, -18, 0.3)); C(id).rep = clamp(C(id).rep - 4, 0, 100);
  log('diplomatic', N(id) + ' has left the ' + al.name + '.', [id, ...rest.slice(0, 3)], 3, why);
  if (al.members.length < 2) { S.alliances = S.alliances.filter(x => x !== al); log('diplomatic', 'The ' + al.name + ' has dissolved.', al.members.concat([id]), 3, 'Too few members remained.'); }
}
function dissolveAgreements(a, b) { S.agreements = S.agreements.filter(g => !((g.a === a && g.b === b) || (g.a === b && g.b === a))); }

/* ---------- economy, politics, military (monthly) ---------- */
const modSum = (c, k) => c.mods.reduce((s, m) => m.k === k ? s + m.v : s, 0);
const addMod = (c, k, v, months, name) => c.mods.push({ k, v, until: S.turn + months, name });
function recordSeries() { S.humans.forEach(h => withSeat(h, () => { const c = C(h); S.series.push({ t: S.turn, gdp: c.gdp, stab: c.stab, appr: c.approval, mil: strength(c), dip: c.dip, infl: c.infl, share: c.gdp / worldGdp() * 100 }); if (S.series.length > 360) S.series.shift(); })); }
function regionShare(id, rid) { const r = S.regions[rid], tot = Object.values(r).reduce((a, b) => a + b, 0); return tot ? (r[id] || 0) / tot : 0; }
function worldStep() {
  let eT = 100, shock = 0; const wg = worldGdp();
  S.wars.forEach(w => { const mem = w.A.concat(w.B); if (mem.some(m => DATA[m].exp)) eT += 12; shock += Math.min(25, mem.reduce((s, m) => s + C(m).gdp, 0) / wg * 120); });
  S.sanctions.forEach(s => { shock += 0.5 * (C(s.from).gdp + C(s.to).gdp) / wg * 20; });
  S.events.forEach(e => { if (e.type === 'energy') eT += e.sev * 40; if (e.type === 'dispute') shock += 6; });
  S.world.energy += (Math.min(eT, 220) - S.world.energy) * 0.1; S.world.shock += (Math.min(shock, 45) - S.world.shock) * 0.15;
}
function evFx(c) {
  const d = DATA[c.id]; let g = 0, un = 0, res = 0;
  S.events.forEach(e => { if (e.type === 'recession') { g -= e.sev * (d.exp ? 0.6 : 1) * 0.9; un += e.sev * 0.2; } if (e.type === 'shortage') res += d.res < 60 ? -e.sev * 14 : e.sev * 4; });
  return { g, un, res };
}
function econStep(c) {
  const d = DATA[c.id], p = c.pol, p0 = c.pol0, dPct = c.debt / c.gdp * 100, fx = evFx(c), W = S.world;
  c.lt += ((.22 * (p.edu - p0.edu) + .4 * (p.res - p0.res) + .18 * (p.infra - p0.infra) + .08 * (p.health - p0.health) + modSum(c, 'lt')) - c.lt) * 0.03;
  c.green += (p.env - p0.env) * 0.1;
  const stim = .1 * (p.infra - p0.infra) + .04 * (p.mil - p0.mil) + .15 * (p.ind - p0.ind) - .06 * (p.tax - p0.tax) - .12 * (p.env - p0.env) + 0.04 * c.green;
  let tr = 0; agrOf('trade', c.id).forEach(o => { tr += Math.min(.3, .06 + .2 * C(o).gdp / (C(o).gdp + c.gdp)); }); tr = Math.min(.9, tr);
  let sanc = 0; S.sanctions.forEach(s => { if (s.to === c.id) sanc += 1.2 * C(s.from).gdp / (C(s.from).gdp + c.gdp); if (s.from === c.id) sanc += 0.15 * 1.2 * C(s.to).gdp / (C(s.to).gdp + c.gdp) * 0.5; }); sanc = Math.min(3, sanc);
  let war = 0; warsOf(c.id).forEach(w => war += w.lead.includes(c.id) ? 0.8 : 0.4);
  const open = d.exp ? 0.6 : 0.75, nonBel = warsOf(c.id).length === 0 ? 1 : 0;
  const eg = d.exp ? (W.energy - 100) * 0.018 : -(W.energy - 100) * 0.012;
  const reg = IDS.length && REGIONS.reduce((s, r) => s + (r.interested.includes(c.id) ? regionShare(c.id, r.id) * 0.7 : 0), 0);
  c.regionShare = reg;
  const g = d.pot + c.lt + stim + clamp((c.stab - 55) * 0.025, -1, .6) - Math.min(0.6, Math.max(0, dPct - 110) * 0.008) - Math.min(1.5, Math.max(0, c.infl - 6) * 0.12) + tr - sanc - war + eg - W.shock * 0.06 * open + (W.shock * 0.02 * nonBel) + fx.g + modSum(c, 'g') + (c.resAvail - 50) * 0.008 + reg - (c.alert === 2 ? 0.4 : 0) + gauss() * 0.25;
  c.growth = c.growth * 0.75 + clamp(g, -9, 10) * 0.25; c.gdp *= 1 + c.growth / 1200; c.pop *= 1 + (d.eco > 60 ? 0.0008 : 0.0018) / 12;
  // budget
  const alertPct = [0, .15, .5][c.alert]; let warPct = 0; warsOf(c.id).forEach(w => warPct += w.lead.includes(c.id) ? 4 : 1.5);
  c.rev = c.gdp * p.tax / 1200;
  const interest = c.debt * interestRate(dPct, c.infl) / 12;
  c.spend = c.gdp * (c.other + p.edu + p.health + p.infra + p.res + p.ind + p.env + p.mil + alertPct + warPct) / 1200 + interest + c.aidGiven;
  c.interest = interest; c.aidGiven = 0;
  c.balance = c.rev - c.spend; c.treasury += c.balance;
  if (c.treasury < 0) { c.debt -= c.treasury; c.treasury = 0; } else if (c.treasury > c.gdp * 0.05) { const ex = c.treasury - c.gdp * 0.04; c.debt = Math.max(0, c.debt - ex); c.treasury -= ex; }
  const defPct = -c.balance * 12 / c.gdp * 100;
  c.infl0 += (3 - c.infl0) * 0.004;
  c.infl += ((c.infl0 + .25 * (defPct - c.def0) + 0.04 * (W.energy - 100) * (d.exp ? .2 : 1) + .3 * (c.growth - d.pot) + modSum(c, 'infl')) - c.infl) * 0.12; c.infl = clamp(c.infl, -1, 70);
  c.unemp += ((c.unemp0 - .5 * (c.growth - d.pot) + .1 * (c.infl - c.infl0) + modSum(c, 'unemp') + fx.un - (c.alert === 2 ? .3 : 0)) - c.unemp) * 0.1; c.unemp = clamp(c.unemp, 1, 45);
  c.tb = d.tb + (d.exp ? (W.energy - 100) * 0.05 : -(W.energy - 100) * 0.02) + agrOf('trade', c.id).length * 0.15 - W.shock * 0.03 - sanc * 0.8;
  c.resAvail += ((d.res + c.regionShare * 12 + fx.res) - c.resAvail) * 0.1; c.resAvail = clamp(c.resAvail, 0, 100);
}
function milStep(c) {
  const p = c.pol, p0 = c.pol0;
  c.equip = clamp(c.equip + (p.mil - p0.mil) * 0.35 + (c.alert === 2 ? 0.08 : 0) + (agrOf('defcoop', c.id).length ? 0.05 : 0) + modSum(c, 'equip'), 0, 100);
  c.tech = clamp(c.tech + (p.res - p0.res) * 0.05 + (p.edu - p0.edu) * 0.015 + 0.015 + modSum(c, 'tech'), 5, 99);
  c.ready += (([45, 70, 92][c.alert] + (warsOf(c.id).length ? 8 : 0)) - c.ready) * 0.2;
  c.manp = clamp(c.manp + (c.alert === 2 ? (Math.min(98, c.manp0 + 15) - c.manp) * 0.08 : (c.manp0 - c.manp) * 0.03), 0, 100);
  if (!warsOf(c.id).length) c.exh = Math.max(0, c.exh - 3);
}
function politicsStep(c) {
  const d = DATA[c.id], p = c.pol, p0 = c.pol0, dPct = c.debt / c.gdp * 100; let warA = 0, warS = 0;
  warsOf(c.id).forEach(w => { const adv = sideOf(w, c.id) === 'A' ? w.score : -w.score; warA += adv * 0.04 - Math.min(2, (S.turn - w.start) * 0.05); warS += 2.5 + (adv < -30 ? 2 : 0); });
  const aT = 50 + (c.approval0 - 50) + (c.growth - d.pot) * 3 - (c.infl - c.infl0) * 1.5 - (c.unemp - c.unemp0) * 1.8 - (p.tax - p0.tax) * 0.9 + (p.health - p0.health) * 2 + (p.edu - p0.edu) * 1 + (p.infra - p0.infra) * 0.8 + warA - (c.alert === 2 ? 3 : 0) + modSum(c, 'appr') * 8;
  c.approval = clamp(c.approval + (aT - c.approval) * 0.1, 3, 97); c.satisf = clamp(c.satisf + ((c.approval - 3 - Math.max(0, c.tensions - 50) * 0.2) - c.satisf) * 0.12, 3, 97);
  const sT = c.stab0 * 0.7 + 16.5 + 0.35 * (c.approval - c.approval0) - Math.max(0, dPct - 100) * 0.06 - (c.infl - c.infl0) * 1.2 - (c.unemp - c.unemp0) * 0.8 - (c.tensions - 40) * 0.3 * 0.5 - warS - (d.dem ? 0 : 0) + modSum(c, 'stab') * 8;
  c.stab = clamp(c.stab + (sT - c.stab) * 0.1 + gauss() * 0.25, 0, 100);
  c.tensions = clamp(c.tensions + ((35 + (50 - c.stab) * 0.4 + warS * 2 + (c.unemp - c.unemp0) * 1.5 + modSum(c, 'tens') * 8) - c.tensions) * 0.1, 2, 98);
  c.rep = clamp(c.rep + (50 + c.green * 0.5 + (c.dem ? 3 : -3) + (c.dip - 50) * 0.1 - c.rep) * 0.01, 5, 98);
  c.dip = clamp(c.dip + ((d.dip + (c.gdp / d.gdp - 1) * 12 + (c.rep - 50) * 0.15 + modSum(c, 'dip')) - c.dip) * 0.04, 5, 100);
  c.mods = c.mods.filter(m => m.until > S.turn);
}
function regionStep() { REGIONS.forEach(r => { const o = S.regions[r.id]; Object.keys(o).forEach(k => { o[k] *= 0.985; }); }); }

/* ---------- policy / region actions (shared by player and AI) ---------- */
const POLICY = {
  tax: { name: 'Income & corporate tax rate', unit: '% GDP revenue', step: 1, pros: 'More revenue to fund programmes and cut debt.', cons: 'Drags on growth and public approval.' },
  edu: { name: 'Education', unit: '% GDP', step: .25, pros: 'Slowly raises productivity and technology; improves satisfaction.', cons: 'Costs money now; benefits take years.' },
  health: { name: 'Healthcare', unit: '% GDP', step: .25, pros: 'Boosts approval and a little long-term output.', cons: 'Large recurring cost.' },
  infra: { name: 'Infrastructure', unit: '% GDP', step: .25, pros: 'Immediate stimulus plus lasting productivity gains.', cons: 'Raises the deficit.' },
  res: { name: 'Research & development', unit: '% GDP', step: .25, pros: 'Best long-run growth and military technology.', cons: 'Slow payoff; competes with other spending.' },
  mil: { name: 'Military spending', unit: '% GDP', step: .25, pros: 'Builds equipment and capability over time.', cons: 'Costs funds and worries neighbours.' },
  ind: { name: 'Support for domestic industries', unit: '% GDP', step: .25, pros: 'Short-term jobs and growth.', cons: 'Fuels inflation; irritates trade partners.' },
  env: { name: 'Environmental policy', unit: '% GDP', step: .25, pros: 'Builds green capital and international reputation.', cons: 'Short-term drag on growth.' }
};
function polRange(c, k) { const b = c.pol0[k]; return k === 'tax' ? [Math.max(8, b * 0.55), Math.min(60, b * 1.5 + 6)] : [Math.max(0.1, b * 0.35), b * 2.2 + 1.2]; }
function setPolicy(id, k, v) {
  const c = C(id), r = polRange(c, k); v = clamp(Math.round(v / POLICY[k].step) * POLICY[k].step, r[0], r[1]); const old = c.pol[k]; if (v === old) return false; c.pol[k] = v;
  if (k === 'mil' && v > old) IDS.forEach(o => { if (o !== id && dist(id, o) < 4500 && !isAllied(id, o)) mod(o, id, -(v - old) * 3 * (R(o, id) < 20 ? 1.3 : 0.6), 0); });
  if (k === 'tax') c.approval = clamp(c.approval - (v - old) * 0.6, 0, 100);
  return true;
}
function setAlert(id, lvl) { const c = C(id); if (lvl > c.alert) IDS.forEach(o => { if (o !== id && dist(id, o) < 4500 && R(o, id) < 25 && !isAllied(id, o)) mod(o, id, -3 * (lvl - c.alert), 0); }); c.alert = lvl; }
function deploy(id, rid) {
  const c = C(id), r = REGIONS.find(x => x.id === rid), o = S.regions[rid]; const add = 8 + strength(c) / 12; const cost = c.gdp * 0.0006;
  c.treasury -= cost; o[id] = (o[id] || 0) + add;
  Object.keys(o).forEach(k => { if (k !== id && k !== undefined && !isAllied(id, k) && C(k)) mod(k, id, -clamp(add * 0.12 * (o[k] < o[id] ? 1 : 0.4), 0, 3), 0); });
  return add;
}
const REFORMS = [
  { id: 'liberal', name: 'Economic liberalisation', cost: .5, pros: '+0.6 growth for 3 years.', cons: 'Public anger now (approval -6, stability -2), some job losses.', fx(c) { c.approval -= 6; c.stab -= 2; c.tensions += 4; addMod(c, 'g', .6, 36, 'Liberalisation'); addMod(c, 'unemp', .3, 12, 'Liberalisation'); } },
  { id: 'stimulus', name: 'Industrial stimulus package', cost: .4, pros: '+0.45 growth and approval boost for 18 months.', cons: 'Adds inflation pressure.', fx(c) { c.approval += 2; addMod(c, 'g', .45, 18, 'Stimulus'); addMod(c, 'infl', .35, 18, 'Stimulus'); } },
  { id: 'anticorr', name: 'Anti-corruption & civil service reform', cost: .15, pros: 'Stability and approval rise steadily; a little growth.', cons: 'Politically costly in the short run for elites.', fx(c) { c.stab += 2; c.approval += 3; addMod(c, 'stab', .25, 12, 'Reform'); addMod(c, 'g', .15, 24, 'Reform'); } },
  { id: 'order', name: 'Public order & security reform', cost: .25, pros: 'Stability +6 and falling internal tensions.', cons: 'Approval -4; reputation suffers in autocracies.', fx(c) { c.stab += 6; c.approval -= 4; addMod(c, 'tens', -.4, 12, 'Security reform'); if (!c.dem) c.rep -= 2; } },
  { id: 'defence', name: 'Strengthen national defences', cost: .45, pros: 'Equipment +3, readiness +8, deters attack.', cons: 'Cost; neighbours grow wary.', fx(c) { c.equip = clamp(c.equip + 3, 0, 100); c.ready = clamp(c.ready + 8, 0, 100); c.manp = clamp(c.manp + 1.5, 0, 100); IDS.forEach(o => { if (o !== c.id && dist(c.id, o) < 3500 && R(o, c.id) < 20) mod(o, c.id, -2, 0); }); } },
  { id: 'charm', name: 'Soft-power & cultural diplomacy campaign', cost: .08, pros: 'Diplomatic influence +3, reputation +2, friendlier world opinion.', cons: 'No direct material gain.', fx(c) { c.dip = clamp(c.dip + 3, 0, 100); c.rep = clamp(c.rep + 2, 0, 100); IDS.forEach(o => { if (o !== c.id) mod(o, c.id, 1, 0); }); } }
];

/* ---------- war ---------- */
function declareWar(a, d, reason) {
  const w = { id: S.wid++, name: N(a) + '\u2013' + N(d) + ' War', A: [a], B: [d], lead: [a, d], start: S.turn, score: 0, reason, talks: false, lastOffer: -9 };
  S.wars.push(w); dissolveAgreements(a, d); S.sanctions = S.sanctions.filter(s => !((s.from === a && s.to === d) || (s.from === d && s.to === a)));
  mod(d, a, -35, 0.5); S.base[d][a] -= 12; S.base[a][d] -= 8;
  IDS.forEach(x => { if (x === a || x === d) return; const cx = C(x); let pen = (cx.dem ? 1.3 : 0.8) * (PERS[cx.pers].dip * 4 + 3) * (1 + Math.max(0, R(x, d)) / 80); if (isAllied(x, a)) pen *= 0.4; mod(x, a, -pen, 0); });
  C(a).rep = clamp(C(a).rep - 9, 0, 100); C(a).approval = clamp(C(a).approval + 4, 0, 100); C(d).approval = clamp(C(d).approval + 8, 0, 100); C(d).stab = clamp(C(d).stab + 2, 0, 100);
  log('military', N(a) + ' has declared war on ' + N(d) + '.', [a, d], 3, reason);
  callAllies(w); return w;
}
function joinScore(mId, w, side) {
  const m = C(mId), P = PERS[m.pers], fr = side === 'B' ? w.lead[1] : w.lead[0], foe = side === 'B' ? w.lead[0] : w.lead[1];
  let s = (isAllied(mId, fr) ? 24 : 0) + 0.4 * R(mId, fr) - 0.3 * Math.max(0, R(mId, foe)) + 0.25 * Math.max(0, -R(mId, foe)) - P.iso * 30 - P.caut * 12 + P.war * 14 - m.exh * 0.3 - 12 * warsOf(mId).length - (m.stab < 35 ? 10 : 0) - (reach(mId, foe) ? 0 : 18);
  if (side === 'A') s -= 22; return s;
}
function callAllies(w) {
  [['B', w.lead[1]], ['A', w.lead[0]]].forEach(([side, lead]) => {
    const asked = new Set(); S.alliances.filter(al => al.members.includes(lead)).forEach(al => al.members.forEach(m => { if (m !== lead && !asked.has(m) && !w.A.includes(m) && !w.B.includes(m)) asked.add(m); }));
    asked.forEach(m => {
      if (areEnemies(m, lead)) return;
      if (isHuman(m)) { withSeat(m, () => S.inbox.push({ id: S.nid++, kind: 'support', t: S.turn, war: w.id, side, from: lead, title: 'Ally requests military support', text: N(lead) + ' has asked you to join the ' + w.name + ' on its side.' })); return; }
      const s = joinScore(m, w, side), join = s > 14 + rr(-8, 8);
      if (join) addToWar(m, w, side, 'Alliance obligations, sympathy for ' + N(lead) + ' and hostility toward ' + N(side === 'B' ? w.lead[0] : w.lead[1]));
      else { mod(lead, m, -6, 0.3); log('diplomatic', N(m) + ' has declined to join the ' + w.name + ' despite its ties to ' + N(lead) + '.', [m, lead], 2, N(m) + ' judged the costs too high' + (PERS[C(m).pers].iso > 0.5 ? ' and prefers to stay out of foreign wars' : '') + '.'); }
    });
  });
}
function addToWar(mId, w, side, why) {
  const foes = side === 'A' ? w.B : w.A; (side === 'A' ? w.A : w.B).push(mId);
  foes.forEach(f => { dissolveAgreements(mId, f); mod(f, mId, -22, 0.4); });
  log('military', N(mId) + ' has joined the ' + w.name + ' on the side of ' + N(side === 'A' ? w.lead[0] : w.lead[1]) + '.', [mId, w.lead[0], w.lead[1]], 3, why);
}
function peaceWil(id, w) {
  const c = C(id), P = PERS[c.pers], adv = sideOf(w, id) === 'A' ? w.score : -w.score, age = S.turn - w.start;
  let v = c.exh / 65 + Math.max(0, -adv - 12) / 55 + (c.stab < 35 ? 0.35 : 0) + (c.stab < 22 ? 0.4 : 0) + (1 - P.war) * 0.25 + age / 70 - (adv > 35 ? 0.55 : 0) + (c.debt / c.gdp > 1.6 && c.treasury <= 0 ? 0.3 : 0);
  return v;
}
function processWar(w) {
  const pw = side => side.reduce((s, m) => s + combat(C(m)) * (w.lead.includes(m) ? 1 : 0.6), 0);
  const pa = pw(w.A), pb = pw(w.B); w.score = clamp(w.score + ((pa - pb) / (pa + pb + 1)) * 9 + gauss() * 3, -100, 100);
  [['A', w.A, pa, pb], ['B', w.B, pb, pa]].forEach(([sd, mem, own, en]) => mem.forEach(m => {
    const c = C(m), lead = w.lead.includes(m), dmg = 0.35 + 0.6 * en / (en + own + 1), adv = sd === 'A' ? w.score : -w.score;
    c.equip = clamp(c.equip - dmg * (lead ? 1.1 : 0.6), 0, 100); c.manp = clamp(c.manp - dmg * 0.35, 0, 100); c.exh = clamp(c.exh + 1.0 + dmg * (lead ? 1.4 : 0.8), 0, 100);
    c.gdp *= 1 - 0.0018 * (lead ? 1.6 : 0.8) * (0.6 + dmg) - (adv < -40 && lead ? 0.003 : 0);
  }));
  const l = w.lead; if (w.score >= 88 || C(l[1]).stab < 8) return endWar(w, 'A'); if (w.score <= -88 || C(l[0]).stab < 8) return endWar(w, 'B');
  if (C(l[0]).exh > 88 && C(l[1]).exh > 88) return endWar(w, 'draw');
  const hum = l.filter(isHuman), wa = peaceWil(l[0], w), wd = peaceWil(l[1], w);
  if (hum.length) {
    hum.forEach(pl => {
      const enemy = l[0] === pl ? l[1] : l[0], we = l[0] === pl ? wd : wa; if (isHuman(enemy)) return;
      if (we > 0.7 && S.turn - w.lastOffer > 3 && !withSeat(pl, () => S.inbox.some(i => i.kind === 'proposal' && i.type === 'peace' && i.war === w.id))) { w.lastOffer = S.turn; withSeat(pl, () => S.inbox.push({ id: S.nid++, kind: 'proposal', type: 'peace', war: w.id, from: enemy, t: S.turn, why: N(enemy) + ' is weary of the conflict (exhaustion ' + Math.round(C(enemy).exh) + '%) and seeks a ceasefire.' })); log('military', N(enemy) + ' has proposed a ceasefire to ' + N(pl) + '.', [enemy, pl], 3, 'War weariness and the course of the fighting.'); }
    });
  } else if ((wa > 0.8 && wd > 0.8) || (Math.min(wa, wd) > 0.35 && Math.max(wa, wd) > 1.1)) {
    if (!w.talks) { w.talks = true; log('military', 'Two nations have entered peace negotiations: ' + N(l[0]) + ' and ' + N(l[1]) + '.', l, 3, 'Exhaustion (' + Math.round(C(l[0]).exh) + '% / ' + Math.round(C(l[1]).exh) + '%) and a stalled front.'); }
    else endWar(w, Math.abs(w.score) >= 45 ? (w.score > 0 ? 'A' : 'B') : 'draw');
  }
}
function endWar(w, kind) {
  S.wars = S.wars.filter(x => x !== w); const [a, d] = w.lead, win = kind === 'A' ? w.A : kind === 'B' ? w.B : null, lose = kind === 'A' ? w.B : kind === 'B' ? w.A : null;
  const all = w.A.concat(w.B);
  if (win) {
    const wl = kind === 'A' ? a : d, ll = kind === 'A' ? d : a, rep = C(ll).gdp * rr(0.03, 0.06);
    C(wl).treasury += rep; C(ll).debt += rep; C(ll).stab = clamp(C(ll).stab - 8, 0, 100); C(ll).tensions = clamp(C(ll).tensions + 15, 0, 100); C(wl).approval = clamp(C(wl).approval + 8, 0, 100); C(wl).stab = clamp(C(wl).stab + 3, 0, 100); C(wl).dip = clamp(C(wl).dip + 4, 0, 100); C(ll).dip = clamp(C(ll).dip - 4, 0, 100);
    if (wl === a) C(a).rep = clamp(C(a).rep + 2, 0, 100); else C(wl).rep = clamp(C(wl).rep + 5, 0, 100);
    lose.forEach(l => win.forEach(x => { mod(l, x, -12, 0.5); S.base[l][x] -= 10; }));
    log('military', N(wl) + ' has prevailed in the ' + w.name + '; ' + N(ll) + ' sues for peace and pays reparations of ' + fmtB(rep) + '.', all.slice(0, 4), 3, 'Final war score ' + Math.round(w.score) + '. ' + N(ll) + ' lost military capacity and domestic stability.');
    const lc = C(ll); if (lc.pers0 !== undefined && PERS[lc.pers].war > .5) { lc.pers = 'defensive'; log('diplomatic', N(ll) + ' shifts to a defensive foreign policy after defeat.', [ll], 2, 'Defeat discredited an assertive strategy.'); }
  } else {
    all.forEach(x => all.forEach(y => { if (x < y && !(w.A.includes(x) && w.A.includes(y)) && !(w.B.includes(x) && w.B.includes(y))) { mod(x, y, 6, 0.8); S.base[x][y] -= 6; S.base[y][x] -= 6; } }));
    log('military', 'A ceasefire has ended the ' + w.name + ' after ' + (S.turn - w.start) + ' months.', all.slice(0, 4), 3, 'Neither side could secure a decisive result; both were exhausted.');
  }
  S.pastWars.push({ name: w.name, start: w.start, end: S.turn, result: kind, A: w.A, B: w.B }); if (S.pastWars.length > 50) S.pastWars.shift();
  all.forEach(x => { C(x).cool['peace'] = S.turn; });
}
function withdrawFromWar(id, w) { const side = sideOf(w, id); (side === 'A' ? w.A : w.B).splice((side === 'A' ? w.A : w.B).indexOf(id), 1); const lead = side === 'A' ? w.lead[0] : w.lead[1]; mod(lead, id, -20, 0.4); C(id).rep = clamp(C(id).rep - 4, 0, 100); log('military', N(id) + ' has withdrawn from the ' + w.name + '.', [id, lead], 3, 'Withdrawal after weighing costs of continued fighting.'); }

/* ---------- government change & elections ---------- */
function govChange(id, cause) {
  const c = C(id), old = c.pers;
  c.ideo = clamp(cause === 'election' ? -c.ideo * 0.6 + rr(-35, 35) : rr(-85, 85), -90, 90);
  c.pers = pickW(Object.keys(PERS).filter(k => k !== old), k => { const P = PERS[k]; return 1 + (c.ideo > 25 ? P.war + P.iso + P.mil : c.ideo < -25 ? P.dip + P.trade : P.caut) + (cause === 'collapse' ? P.iso * 1.5 : 0); });
  c.stab = cause === 'election' ? clamp(c.stab + 3, 0, 100) : clamp(38, 0, 100); c.approval = 55; c.tensions = clamp(c.tensions - 10, 0, 100);
  c.nextElection = c.dem ? S.turn + Math.floor(rr(44, 52)) : null;
  let note = '';
  if (!c.dem && cause === 'collapse' && rnd() < 0.2) { c.dem = 1; c.gov = 'Transitional democracy'; c.nextElection = S.turn + 30; note = ' The country moves toward democratic rule.'; }
  IDS.forEach(o => { if (o !== id && S.rel[id][o] < 0) S.rel[id][o] *= 0.75; });
  if (PERS[c.pers].iso > 0.5) { const al = S.alliances.filter(a => a.members.includes(id)); if (al.length && rnd() < 0.4) leaveAlliance(id, pick(al), 'New leadership favours non-alignment.'); }
  log('domestic', (cause === 'election' ? 'Election upset in ' : 'Government falls in ') + N(id) + ': new leadership pursues a ' + c.pers + ' foreign policy (previously ' + old + ').' + note, [id], 3, cause === 'election' ? 'Voters punished the incumbent (approval was low).' : 'Stability collapsed amid economic and political pressure.');
}
function checkPolitics() {
  IDS.forEach(id => {
    const c = C(id);
    if (isHuman(id)) { withSeat(id, () => {
      c.lowStab = c.stab < 10 ? (c.lowStab || 0) + 1 : 0;
      if (c.lowStab >= 3) S.gameOver = { kind: 'collapse', t: S.turn, text: 'Unrest overwhelms the capital and your government falls. Stability stayed critically low for too long.' };
      if (c.dem && c.nextElection !== null && S.turn >= c.nextElection) {
        const p = c.approval >= 50 ? 1 : clamp((c.approval - 30) / 20, 0.03, 0.95);
        if (rnd() < p) { c.approval = clamp(c.approval + 5, 0, 100); c.nextElection = S.turn + 48; log('domestic', 'You have won re-election with approval at ' + Math.round(c.approval - 5) + '%.', [id], 3, 'Voters backed your record.'); }
        else S.gameOver = { kind: 'election', t: S.turn, text: 'Voters turn you out of office. With approval at ' + Math.round(c.approval) + '%, your party loses the election.' };
      }
      if (S.gameOver) S.out[id] = S.gameOver.kind; });
      if (S.out[id]) S.humans = S.humans.filter(h => h !== id);
      return;
    }
    if (c.dem && c.nextElection !== null && S.turn >= c.nextElection) { if (rnd() < clamp((c.approval - 30) / 40, 0.05, 0.95)) { c.nextElection = S.turn + 48; log('domestic', 'The incumbent government of ' + N(id) + ' wins re-election.', [id], 1, 'Approval ' + Math.round(c.approval) + '%.'); } else govChange(id, 'election'); }
    else if (c.stab < 16 && rnd() < 0.12) govChange(id, 'collapse');
  });
}

/* ---------- global events ---------- */
const DISASTERS = ['A major earthquake', 'Catastrophic flooding', 'A devastating drought', 'A powerful typhoon', 'A series of wildfires'];
function aidDecision(target, title, text) { decide({ kind: 'decision', key: 'aid', t: S.turn, target, title, text }); }
function ev(type, name, o) { const e = Object.assign({ id: S.nid++, type, name, start: S.turn }, o); S.events.push(e); return e; }
function rollEvents() {
  S.events = S.events.filter(e => { if (S.turn >= e.start + e.dur) { log('event', 'The ' + e.name.toLowerCase() + ' has eased.', [], 2); return false; } return true; });
  const has = t => S.events.some(e => e.type === t);
  if (!has('recession') && rnd() < 0.03) { const e = ev('recession', 'Global economic recession', { sev: rr(.8, 2), dur: Math.floor(rr(10, 18)) }); log('event', 'A global economic recession has begun, hitting trade-dependent economies hardest.', [], 3, 'Credit tightening and weak demand spread across major markets.'); }
  if (!has('energy') && rnd() < 0.04) { ev('energy', 'Global energy crisis', { sev: rr(.6, 1.5), dur: Math.floor(rr(8, 16)) }); log('event', 'An energy crisis has pushed oil and gas prices sharply higher: exporters gain while importers suffer.', IDS.filter(i => DATA[i].exp && DATA[i].res > 85).slice(0, 3), 3, 'Supply disruptions and rising demand.'); decide({ kind: 'decision', key: 'energy', t: S.turn, title: 'Energy crisis', text: 'Fuel prices are soaring. How will your government respond?' }); }
  if (!has('shortage') && rnd() < 0.03) { ev('shortage', 'Critical resource shortage', { sev: rr(.6, 1.4), dur: Math.floor(rr(8, 14)) }); log('event', 'A critical resource shortage hits global supply chains. Resource-rich nations benefit; import-dependent ones struggle.', [], 2, 'Mining and logistics bottlenecks.'); }
  if (rnd() < 0.06) {
    const host = pickW(IDS.filter(i => !isHuman(i)), i => C(i).dip), att = IDS.filter(i => !isHuman(i) && (i === host || rnd() < 0.35 + C(i).dip / 200 + PERS[C(i).pers].dip * .3));
    att.forEach(a => att.forEach(b => { if (a < b && R(a, b) > -60) mod(a, b, rr(1.5, 4), 0.9); }));
    log('event', 'A diplomatic summit has convened in ' + DATA[host].cap + ', hosted by ' + N(host) + ', with ' + att.length + ' countries attending.', [host, ...att.slice(0, 3)], 3, 'Leaders met to ease tensions and discuss trade.');
    decide({ kind: 'decision', key: 'summit', t: S.turn, host, att, title: 'Summit invitation', text: N(host) + ' is hosting a summit in ' + DATA[host].cap + '. ' + att.length + ' countries will attend.' });
  }
  if (rnd() < 0.05) {
    const big = IDS.filter(i => C(i).gdp > 1500), a = pick(big), b = pick(big.filter(x => x !== a));
    if (a && b && hasAgr('trade', a, b) || (a && b && R(a, b) < 10)) { dissolveAgreements(a, b); mod(a, b, -22, 0.9); addMod(C(a), 'g', -.3, 8, 'Trade dispute'); addMod(C(b), 'g', -.3, 8, 'Trade dispute'); log('event', 'A trade dispute has erupted between ' + N(a) + ' and ' + N(b) + ', with tariffs on both sides.', [a, b], 3, 'Disagreements over market access and subsidies.'); decide({ kind: 'decision', key: 'dispute', t: S.turn, a, b, title: 'Trade dispute', text: N(a) + ' and ' + N(b) + ' have imposed tariffs on each other. Both ask for your position.' }); }
  }
  if (rnd() < 0.09) {
    const t = pick(IDS), c = C(t), loss = rr(.5, 2.5); c.gdp *= 1 - loss / 100; c.stab = clamp(c.stab - rr(4, 8), 0, 100); addMod(c, 'g', -.5, 6, 'Disaster');
    log('event', pick(DISASTERS) + ' has struck ' + N(t) + ', costing about ' + loss.toFixed(1) + '% of GDP.', [t], 3, 'Natural disaster.');
    IDS.forEach(o => { if (o !== t && !isHuman(o) && R(o, t) > 30 && rnd() < 0.5 + PERS[C(o).pers].dip * .3) { const amt = C(o).gdp * 0.0005; C(o).treasury -= amt; c.treasury += amt; mod(t, o, 6, 0.3); log('diplomatic', N(o) + ' has sent disaster relief to ' + N(t) + '.', [o, t], 2, 'Humanitarian solidarity and good relations.'); } });
    aidDecision(t, 'Disaster relief for ' + N(t), N(t) + ' is requesting international assistance after the disaster.');
  }
  if (rnd() < 0.06) { const t = pickW(IDS, i => C(i).eco), c = C(t); c.tech = clamp(c.tech + rr(3, 6), 0, 99); addMod(c, 'g', .5, 12, 'Breakthrough'); log('event', N(t) + ' announces a technological breakthrough that promises a productivity boost.', [t], 3, 'Years of research investment bear fruit.'); }
  if (rnd() < 0.06) { const t = pickW(IDS, i => 110 - C(i).stab), c = C(t); c.stab = clamp(c.stab - rr(6, 12), 0, 100); c.tensions = clamp(c.tensions + 12, 0, 100); log('event', 'Political instability grips ' + N(t) + ': protests and cabinet infighting weaken the government.', [t], 3, 'Stability was ' + Math.round(c.stab) + '.'); }
  if (rnd() < 0.04) { const t = pickW(IDS.filter(i => DATA[i].eco < 50), i => 1); if (t) { log('event', 'A humanitarian crisis is unfolding in ' + N(t) + ', with a growing refugee emergency.', [t], 3, 'Conflict and food insecurity.'); C(t).stab = clamp(C(t).stab - 4, 0, 100); aidDecision(t, 'Humanitarian crisis in ' + N(t), 'International agencies appeal for contributions to help ' + N(t) + '.'); IDS.forEach(o => { if (o !== t && !isHuman(o) && R(o, t) > 20 && rnd() < 0.3 + PERS[C(o).pers].dip * .3) { C(o).treasury -= C(o).gdp * 0.0004; mod(t, o, 5, 0.3); } }); } }
  if (rnd() < 0.05) {
    const pairs = []; IDS.forEach(a => IDS.forEach(b => { if (a < b && R(a, b) < -30 && R(b, a) < -30 && reach(a, b) && !areEnemies(a, b)) pairs.push([a, b]); }));
    if (pairs.length) { const [a, b] = pick(pairs); mod(a, b, -10, 1); C(a).tensions = clamp(C(a).tensions + 5, 0, 100); C(b).tensions = clamp(C(b).tensions + 5, 0, 100); log('event', 'A regional security crisis is escalating between ' + N(a) + ' and ' + N(b) + '.', [a, b], 3, 'Border incidents and rival troop movements.'); decide({ kind: 'decision', key: 'security', t: S.turn, a, b, title: 'Security crisis: ' + N(a) + ' vs ' + N(b), text: 'Tensions between ' + N(a) + ' and ' + N(b) + ' risk open conflict. The world watches what you will do.' }); }
  }
}

/* ---------- AI decision-making ---------- */
const TYPE_LABEL = { trade: 'trade agreement', defcoop: 'defence cooperation pact', alliance: 'alliance' };
function aiPropose(fId, tId, type, why) {
  if (isHuman(tId)) {
    if (withSeat(tId, () => S.inbox.some(i => i.kind === 'proposal' && i.type === type && i.from === fId))) return;
    const al = type === 'alliance' ? S.alliances.find(a => a.members.includes(fId) && !a.members.includes(tId)) : null;
    withSeat(tId, () => S.inbox.push({ id: S.nid++, kind: 'proposal', type, from: fId, alliance: al ? al.id : null, t: S.turn, why }));
    log('diplomatic', N(fId) + ' has proposed a ' + TYPE_LABEL[type] + ' to ' + N(tId) + '.', [fId, tId], 2, why); return;
  }
  const r = type === 'alliance' ? formAlliance(fId, tId) : evalProp(fId, tId, type);
  if (r.ok) {
    if (type !== 'alliance') addAgreement(type, fId, tId);
    const big = C(fId).gdp + C(tId).gdp > 7000;
    log('diplomatic', type === 'alliance' ? (r.joined ? N(tId) + ' has joined the ' + r.al.name + ' at the invitation of ' + N(fId) + '.' : N(fId) + ' and ' + N(tId) + ' have formed the ' + r.al.name + '.') : (big && type === 'trade' ? 'Major trade agreement: ' : '') + N(fId) + ' and ' + N(tId) + ' have signed a ' + TYPE_LABEL[type] + '.', [fId, tId], type === 'trade' && !big ? 2 : 3, N(fId) + ': ' + why + ' ' + N(tId) + ' accepted, ' + r.reason + '.');
  } else {
    mod(fId, tId, -1, 0.5);
    log('diplomatic', N(tId) + ' has rejected a ' + TYPE_LABEL[type] + ' proposal from ' + N(fId) + '.', [fId, tId], type === 'alliance' ? 2 : 1, N(fId) + ' proposed because: ' + why + ' ' + N(tId) + ' declined, ' + (r.reason || 'terms unattractive') + '.');
  }
}
function fitPers(c, th, eN) { if (warsOf(c.id).length === 0 && th.v > 0.7) return 'defensive'; if (eN > 0.7) return 'economic'; if (c.stab < 28) return 'isolationist'; return c.pers; }
function aiTurn(c) {
  const id = c.id, P = PERS[c.pers], cand = [], th = threatLevel(c), eN = econNeed(c), dPct = c.debt / c.gdp * 100, wars = warsOf(id), defPct = -c.balance * 12 / c.gdp * 100, p = c.pol, p0 = c.pol0;
  const push = (u, cat, label, why, run, target, secret) => { if (u > 0.05) cand.push({ u, cat, label, why, run, target, secret }); };
  const thWho = th.who ? N(th.who) : 'rivals';
  // domestic
  if (p.mil < p0.mil * 1.8) push(P.mil * (0.12 + 0.9 * th.v) + (wars.length ? 0.3 * P.mil : 0), 'domestic', 'Build up military', 'Perceived threat from ' + thWho + ' (threat index ' + th.v.toFixed(2) + ').', () => { setPolicy(id, 'mil', p.mil + .25); log('economic', N(id) + ' has increased its defence budget.', [id], 1, 'Perceived threat from ' + thWho + '.', true); }, th.who, true);
  if (p.mil > p0.mil * 0.6) push((1 - P.mil) * (Math.max(0, dPct - 110) / 120 + Math.max(0, defPct - 3) * 0.08) * (th.v < 0.2 ? 1 : 0.2), 'domestic', 'Cut military spending', 'High debt and a low external threat.', () => { setPolicy(id, 'mil', p.mil - .25); log('economic', N(id) + ' has reduced military spending.', [id], 1, 'Budget pressure with a low external threat.', true); }, null, true);
  if (p.tax < p0.tax * 1.4) push(Math.max(0, defPct - 2.5) * 0.14 * (c.approval > 40 ? 1 : 0.5) + Math.max(0, dPct - 100) * 0.004 * (defPct > 1.5 ? 1 : 0.3), 'domestic', 'Raise taxes', 'Budget deficit of ' + defPct.toFixed(1) + '% of GDP.', () => { setPolicy(id, 'tax', p.tax + 1); log('economic', N(id) + ' has raised taxes to narrow its deficit.', [id], 1, 'Deficit ' + defPct.toFixed(1) + '% of GDP.'); }, null);
  if (p.tax > p0.tax * 0.8) push(dPct < 95 && defPct < 2 ? (c.approval < 42 ? 0.22 : 0) + (defPct < 1 && dPct < 80 ? 0.14 : 0) : 0, 'domestic', 'Cut taxes', 'Weak approval and healthy finances.', () => { setPolicy(id, 'tax', p.tax - 1); log('economic', N(id) + ' has cut taxes to boost growth and approval.', [id], 1, 'Approval ' + Math.round(c.approval) + '%.'); }, null);
  [['infra', 'infrastructure'], ['res', 'research and development'], ['edu', 'education']].forEach(([k, nm]) => { if (p[k] < p0[k] * 1.6) push((0.1 + 0.3 * eN + (k === 'res' ? P.dip * 0.05 : 0)) * (c.treasury > 0 || defPct < 3 ? 1 : 0.4) * Math.max(0, 1 - dPct / 220) * (p[k] / p0[k] < 1 ? 1.4 : 1), 'domestic', 'Invest in ' + nm, 'Seeking long-run growth (economic need ' + eN.toFixed(2) + ').', () => { setPolicy(id, k, p[k] + .25); log('economic', N(id) + ' is investing more in ' + nm + '.', [id], 1, 'Long-term growth strategy.', true); }, null, true); });
  if (defPct > 5 && dPct > 90) push(0.15 + defPct * 0.02, 'domestic', 'Austerity', 'Deficit of ' + defPct.toFixed(1) + '% of GDP.', () => { const ks = ['edu', 'infra', 'health', 'ind'].filter(k => p[k] > p0[k] * 0.75); if (!ks.length) return; const k = pick(ks); setPolicy(id, k, p[k] - .25); log('economic', N(id) + ' has trimmed public spending.', [id], 1, 'Deficit ' + defPct.toFixed(1) + '% of GDP.', true); }, null, true);
  if (c.alert < 2) push(P.mil * (th.v > 0.55 ? 0.6 : 0) + (wars.length ? 0.4 : 0) - c.alert * 0.2, 'domestic', 'Raise alert level', 'Imminent threat from ' + thWho + '.', () => { setAlert(id, c.alert + 1); log('military', N(id) + ' has raised its military readiness.', [id, th.who].filter(Boolean), 2, 'Imminent threat from ' + thWho + '.', true); }, th.who, true);
  if (c.alert > 0 && !wars.length && th.v < 0.3) push(0.35, 'domestic', 'Stand down', 'The threat has subsided.', () => { setAlert(id, c.alert - 1); log('military', N(id) + ' has lowered its military alert level.', [id], 1, 'The security situation has eased.', true); }, null, true);
  REGIONS.forEach(r => { if (r.interested.includes(id) && !wars.length) push((0.1 * P.mil + 0.08 * P.war + 0.07 * P.trade) * (c.treasury > 0 ? 1 : 0.3), 'domestic', 'Project influence in ' + r.name, 'Strategic interests in the ' + r.name + '.', () => { deploy(id, r.id); log('military', N(id) + ' has deployed forces to the ' + r.name + '.', [id], 2, 'Strategic and economic interests in ' + r.desc.toLowerCase(), true); }, null, true); });
  const fp = fitPers(c, th, eN); if (fp !== c.pers && S.turn - (c.cool.shift || -99) > 30) push(0.2, 'domestic', 'Shift foreign policy', 'Circumstances changed.', () => { const old = c.pers; c.pers = fp; c.cool.shift = S.turn; log('diplomatic', N(id) + ' has shifted its foreign policy from ' + old + ' to ' + fp + '.', [id], 2, fp === 'defensive' ? 'A rising threat from ' + thWho + '.' : fp === 'economic' ? 'Economic troubles demand a trade-first approach.' : 'Domestic instability forces an inward turn.'); }, null);
  // foreign
  IDS.forEach(o => {
    if (o === id) return; const t = C(o), rel = R(id, o), im = imp(c, t), en = areEnemies(id, o), sharedRiv = rivalsOf(id).filter(r => R(o, r) < -30 || R(r, o) < -30).length;
    if (en) return;
    if (rel > -65 && rel < 55) push(P.dip * (0.2 + 0.5 * im) * (rel < -30 ? 0.5 : 1) * (1 - P.iso * 0.6), 'foreign', 'Improve ties with ' + N(o), 'Seeks a better relationship (' + relLabel(rel).toLowerCase() + ') because ' + N(o) + ' matters to its interests.', () => { mod(id, o, rr(3, 7), 0.9); log('diplomatic', N(id) + ' has moved to improve relations with ' + N(o) + '.', [id, o], 1, 'Diplomatic outreach (' + relLabel(rel).toLowerCase() + ' ties).'); }, o);
    if (!hasAgr('trade', id, o) && rel > -15 && !sanctioned(id, o) && !sanctioned(o, id)) push(P.trade * (0.28 + 0.5 * im) * (0.6 + 0.7 * eN) * (1 - P.iso * 0.7), 'foreign', 'Seek trade deal with ' + N(o), 'Wants access to ' + N(o) + '\u2019s market to support growth.', () => aiPropose(id, o, 'trade', 'it wants growth and market access.'), o);
    if (!hasAgr('defcoop', id, o) && rel > 25 && !isAllied(id, o)) push(P.ally * (0.12 + 0.5 * th.v + 0.2 * im) * (1 - P.iso * 0.8), 'foreign', 'Seek defence cooperation with ' + N(o), 'Wants deterrence against ' + thWho + '.', () => aiPropose(id, o, 'defcoop', 'it wants stronger deterrence against ' + thWho + '.'), o, true);
    if (!isAllied(id, o) && rel > 35) push(P.ally * (0.1 + 0.5 * th.v + 0.25 * im + 0.12 * sharedRiv) * (1 - P.iso * 0.85), 'foreign', 'Seek alliance with ' + N(o), 'Shares rivals and concerns with ' + N(o) + (th.who ? '; threatened by ' + N(th.who) : '') + '.', () => aiPropose(id, o, 'alliance', 'common security concerns' + (th.who ? ' over ' + N(th.who) : '') + '.'), o, true);
    if (rel < -45 && !sanctioned(id, o)) push(P.sanc * (-rel / 100) * 0.65 * (hasAgr('trade', id, o) ? 0.5 : 1), 'foreign', 'Sanction ' + N(o), 'Hostility toward ' + N(o) + ' (relations ' + Math.round(rel) + ').', () => { S.sanctions.push({ from: id, to: o, since: S.turn }); dissolveAgreements(id, o); mod(o, id, -15, 0.5); log('economic', N(id) + ' has imposed economic sanctions on ' + N(o) + '.', [id, o], 3, 'Deep hostility (relations ' + Math.round(rel) + ') and a wish to weaken a rival.'); }, o);
    if (sanctioned(id, o) && rel > -20) push(0.3, 'foreign', 'Lift sanctions on ' + N(o), 'Relations have recovered.', () => { S.sanctions = S.sanctions.filter(s => !(s.from === id && s.to === o)); mod(o, id, 6, 0.8); log('economic', N(id) + ' has lifted sanctions on ' + N(o) + '.', [id, o], 2, 'Relations have thawed.'); }, o);
    if (rel < -30) push((0.2 + 0.25 * P.war) * (-rel / 100) * 0.35 * (th.who === o ? 1.5 : 1), 'foreign', 'Warn ' + N(o), 'Rising friction with ' + N(o) + '.', () => { mod(id, o, -3, 1); mod(o, id, -2, 0); log('diplomatic', N(id) + ' has issued a diplomatic warning to ' + N(o) + '.', [id, o], 2, 'Relations at ' + Math.round(rel) + ' and a perceived threat to its interests.'); }, o);
    if ((t.stab < 30 || S.events.length && false) && rel > 25 && !wars.length) push(P.dip * 0.25 * (rel / 100) * 1.5, 'foreign', 'Aid ' + N(o), N(o) + ' is in crisis.', () => { const amt = c.gdp * 0.0004; c.treasury -= amt; t.treasury += amt; mod(o, id, 8, 0.4); log('diplomatic', N(id) + ' has sent economic assistance to ' + N(o) + '.', [id, o], 2, N(o) + ' faces instability (' + Math.round(t.stab) + ') and is a friendly partner.'); }, o);
    // war
    const wOk = rel < -42 && reach(id, o) && !isAllied(id, o) && wars.length < (P.war > 0.7 ? 2 : 1) && c.stab > 38 && c.exh < 25 && dPct < 190 && S.turn - Math.max(c.cool.peace || -99, t.cool.peace || -99) > 18 && S.turn > 6;
    if (wOk) {
      const mine = combat(c) + bloc(id, .45), their = combat(t) + bloc(o, .6), ratio = mine / (their + 1), opp = clamp((60 - t.stab) / 60 + (t.growth < 0 ? .2 : 0), 0, 1);
      let u = P.war * clamp((ratio - 0.85) * 0.8, 0, 1) * (-rel - 30) / 70 * (0.35 + 0.65 * opp + 0.3 * P.war) * 1.5;
      if (c.nuke0 === undefined) c.nuke0 = DATA[id].nuke; if (DATA[id].nuke && DATA[o].nuke) u *= 0.2; else if (DATA[o].nuke) u *= 0.6; if (hasAgr('trade', id, o)) u *= 0.5; if (th.who === o) u *= 1.3;
      push(u, 'foreign', 'Prepare war against ' + N(o), 'Hostility toward ' + N(o) + ' (relations ' + Math.round(rel) + '), favourable balance of power (' + ratio.toFixed(2) + ':1)' + (opp > 0.4 ? ' and an unstable target' : '') + '.', () => { if (rnd() < 0.7) declareWar(id, o, 'Relations at ' + Math.round(rel) + '; ' + PERS[c.pers].desc.toLowerCase() + '; power ratio ' + ratio.toFixed(2) + ':1' + (opp > 0.4 ? '; ' + N(o) + ' seen as unstable' : '') + '.'); }, o, true);
    }
  });
  S.alliances.filter(al => al.members.includes(id)).forEach(al => {
    const others = al.members.filter(m => m !== id), avg = others.reduce((s, m) => s + R(id, m), 0) / others.length;
    const split = others.some(m => areEnemies(m, id));
    push(Math.max(0, (-avg - 5) / 60 + P.iso * 0.25 - 0.05) + (split ? 0.5 : 0), 'foreign', 'Leave ' + al.name, 'Relations with fellow members have soured (average ' + Math.round(avg) + ').', () => leaveAlliance(id, al, 'Average opinion of other members had fallen to ' + Math.round(avg) + (P.iso > .5 ? ' and the government prefers non-alignment.' : '.')), null);
  });
  wars.forEach(w => {
    if (!w.lead.includes(id)) { const wil = peaceWil(id, w); push(wil > 0.9 ? 0.5 : 0, 'foreign', 'Withdraw from war', 'War exhaustion.', () => withdrawFromWar(id, w), null); }
  });
  S.wars.forEach(w => {
    if (w.A.includes(id) || w.B.includes(id) || wars.length > 1) return;
    [['A', w.lead[0], w.lead[1]], ['B', w.lead[1], w.lead[0]]].forEach(([side, fr, foe]) => { if (R(id, fr) < 25 || areEnemies(id, fr) || (side === 'A' && w.lead[0] === fr && R(id, fr) < 50)) return; const s = joinScore(id, w, side); if (s > 12) push(0.2 + s / 120, 'foreign', 'Join war for ' + N(fr), 'Sides with ' + N(fr) + ' (relations ' + Math.round(R(id, fr)) + ').', () => addToWar(id, w, side, 'Sympathy and strategic interest; ' + N(foe) + ' is seen as a threat.'), fr); });
  });
  if (!cand.length) { c.intent = null; return; }
  cand.forEach(x => x.s = x.u * (0.65 + 0.7 * rnd())); cand.sort((a, b) => b.s - a.s);
  c.intent = { label: cand[0].label, cat: cand[0].cat, target: cand[0].target || null, u: cand[0].u };
  const dom = cand.find(x => x.cat === 'domestic'); if (dom && dom.u > 0.1 && rnd() < 0.5) { dom.run(); }
  const fors = cand.filter(x => x.cat === 'foreign' && x.u > 0.09); let n = 0;
  if (fors.length && rnd() < 0.6) { fors[0].run(); n++; if (fors[1] && rnd() < 0.3) fors[1].run(); }
}
function relationDrift() {
  IDS.forEach(a => IDS.forEach(b => {
    if (a === b) return; let d = 0; const bs = S.base[a][b];
    d += (bs - S.rel[a][b]) * 0.012;
    if (hasAgr('trade', a, b)) d += 0.35; if (hasAgr('defcoop', a, b)) d += 0.3; if (isAllied(a, b)) d += 0.45;
    if (sanctioned(a, b) || sanctioned(b, a)) d -= 0.6; if (areEnemies(a, b)) d -= 1.2;
    if (rivalsOf(a).includes(b)) d -= 0.15;
    if (DATA[a].dem && DATA[b].dem) d += 0.05; else if (DATA[a].dem !== DATA[b].dem) d -= 0.04;
    S.rel[a][b] = clamp(S.rel[a][b] + d, -100, 100);
  }));
  // allies who share enemies or rivals grow closer; alliances can fray over contradictions
  S.alliances.forEach(al => al.members.forEach(a => al.members.forEach(b => { if (a !== b && alliesOf(a).some(x => areEnemies(x, b) && !isAllied(x, b) && false)) mod(a, b, -0.5, 1); })));
}

/* ---------- player actions ---------- */
const PHASE = { deploy: 'apply', reform: 'apply', withdrawAgr: 'apply', leaveAlliance: 'apply', liftSanction: 'apply', withdrawWar: 'apply', trade: 'diplo', defcoop: 'diplo', alliance: 'diplo', improve: 'diplo', delegation: 'diplo', aid: 'diplo', sanction: 'diplo', warn: 'diplo', lowerRel: 'diplo', peace: 'diplo', supportReq: 'diplo', war: 'war' };
const AID_TIERS = [0.0005, 0.0015, 0.004];
function queueAction(type, to, opts) {
  opts = opts || {}; const pl = S.player, c = C(pl);
  if (S.pending.some(p => p.type === type && p.to === to && (p.region || '') === (opts.region || '') && (p.reform || '') === (opts.reform || '') && (p.war || 0) === (opts.war || 0))) return { err: 'That action is already queued.' };
  if (to && areEnemies(pl, to) && !['peace', 'war', 'sanction', 'warn'].includes(type) && type !== 'lowerRel') return { err: 'You are at war with ' + N(to) + '.' };
  if (type === 'war') { if (areEnemies(pl, to)) return { err: 'Already at war with them.' }; if (!reach(pl, to)) return { err: N(to) + ' is beyond your military reach.' }; if (isAllied(pl, to)) return { err: 'Leave your alliance with ' + N(to) + ' before declaring war.' }; }
  if (type === 'reform') { if ((c.cool['reform_' + opts.reform] || -1) > S.turn) return { err: 'That reform is still in effect.' }; }
  const lbl = { trade: 'Propose trade agreement', defcoop: 'Request military cooperation', alliance: 'Propose alliance', improve: 'Improve relations', delegation: 'Send diplomatic delegation', aid: 'Offer economic assistance', sanction: 'Impose sanctions', warn: 'Issue diplomatic warning', lowerRel: 'Reduce diplomatic relations', peace: 'Propose peace / ceasefire', supportReq: 'Request military support', war: 'DECLARE WAR', deploy: 'Deploy forces', reform: 'Reform', withdrawAgr: 'Withdraw from agreement', leaveAlliance: 'Leave alliance', liftSanction: 'Lift sanctions', withdrawWar: 'Withdraw from war' }[type];
  const item = Object.assign({ id: S.nid++, type, to: to || null, phase: PHASE[type], label: lbl + (to ? ' \u2014 ' + N(to) : '') }, opts);
  if (type === 'deploy') item.label = 'Deploy forces to ' + REGIONS.find(r => r.id === opts.region).name;
  if (type === 'reform') item.label = REFORMS.find(r => r.id === opts.reform).name;
  if (type === 'aid') item.label += ' (' + fmtB(c.gdp * AID_TIERS[opts.tier]) + ')';
  if (type === 'leaveAlliance') item.label = 'Leave ' + S.alliances.find(a => a.id === opts.alliance).name;
  if (type === 'withdrawAgr') item.label = 'Withdraw from ' + (opts.agr === 'trade' ? 'trade' : 'defence') + ' agreement \u2014 ' + N(to);
  S.pending.push(item); return { ok: true, item };
}
function cancelPending(id) { S.pending = S.pending.filter(p => p.id !== id); }
function execPlayer(p) {
  const pl = S.player, c = C(pl), to = p.to, tn = to ? N(to) : '';
  if (to && isHuman(to) && ['trade', 'defcoop', 'alliance'].includes(p.type)) { const al = p.type === 'alliance' && p.alliance && p.alliance !== 'new' ? p.alliance : null; withSeat(to, () => S.inbox.push({ id: S.nid++, kind: 'proposal', type: p.type, from: pl, alliance: al, t: S.turn, why: N(pl) + ' proposes this to you directly.' })); log('diplomatic', N(pl) + ' has proposed a ' + TYPE_LABEL[p.type] + ' to ' + N(to) + '.', [pl, to], 2, 'Direct proposal between two human-led governments.'); return; }
  const rej = (what, r) => { log('diplomatic', tn + ' has rejected your ' + what + '.', [pl, to], 2, tn + ' ' + r.reason + '.'); mod(to, pl, -1, 0); };
  switch (p.type) {
    case 'trade': case 'defcoop': { const r = evalProp(pl, to, p.type); if (r.ok) { addAgreement(p.type, pl, to); log('diplomatic', tn + ' has accepted your ' + TYPE_LABEL[p.type] + '.', [pl, to], 2, tn + ' accepted, ' + r.reason + '.'); } else rej(TYPE_LABEL[p.type] + ' proposal', r); break; }
    case 'alliance': { const r = formAlliance(pl, to, p.alliance); if (r.ok) log('diplomatic', r.joined ? tn + ' has joined the ' + r.al.name + '.' : 'You and ' + tn + ' have formed the ' + r.al.name + '.', [pl, to], 3, tn + ' accepted, ' + r.reason + '.'); else rej('alliance proposal', r); break; }
    case 'improve': { const r = isHuman(to) ? { ok: true, reason: '' } : evalProp(pl, to, 'improve'); c.treasury -= c.gdp * 0.0001; if (r.ok) { mod(pl, to, rr(4, 8), 0.9); log('diplomatic', 'Relations with ' + tn + ' have improved after your outreach.', [pl, to], 1, tn + ' responded positively.'); } else rej('overture', r); break; }
    case 'delegation': { const r = isHuman(to) ? { ok: true, reason: '' } : evalProp(pl, to, 'delegation'); c.treasury -= c.gdp * 0.0003; if (r.ok) { mod(pl, to, rr(7, 12), 0.9); c.dip = clamp(c.dip + 0.4, 0, 100); log('diplomatic', 'Your delegation was warmly received in ' + DATA[to].cap + '.', [pl, to], 2, tn + ' welcomed the visit.'); } else { mod(pl, to, 2, 0.3); log('diplomatic', 'Your delegation to ' + tn + ' achieved little.', [pl, to], 1, tn + ' ' + r.reason + '.'); } break; }
    case 'aid': { const amt = c.gdp * AID_TIERS[p.tier], rc = C(to); c.treasury -= amt; rc.treasury += amt; const gain = clamp(4 + 16 * Math.sqrt(amt / (rc.gdp * 0.01)), 4, 30) * (rc.stab < 35 ? 1.4 : 1); mod(to, pl, gain, 0.5); c.rep = clamp(c.rep + 0.8, 0, 100); rc.stab = clamp(rc.stab + 1.5, 0, 100); log('diplomatic', 'You have sent ' + fmtB(amt) + ' in economic assistance to ' + tn + '.', [pl, to], 2, tn + '\u2019s opinion of you rose by about ' + Math.round(gain) + '.'); break; }
    case 'sanction': S.sanctions.push({ from: pl, to, since: S.turn }); dissolveAgreements(pl, to); mod(to, pl, -15, 0.5); log('economic', 'You have imposed sanctions on ' + tn + '.', [pl, to], 3, 'Your decision.'); break;
    case 'warn': mod(to, pl, -6, 0.4); log('diplomatic', 'You issued a diplomatic warning to ' + tn + '.', [pl, to], 2, 'Your decision.'); break;
    case 'lowerRel': mod(to, pl, -10, 0.7); S.base[pl][to] -= 3; log('diplomatic', 'You have downgraded diplomatic relations with ' + tn + '.', [pl, to], 2, 'Your decision.'); break;
    case 'peace': { const w = S.wars.find(x => x.id === p.war); if (!w) break; const enemy = sideOf(w, pl) === 'A' ? w.lead[1] : w.lead[0], we = peaceWil(enemy, w) + (c.rep - 50) * 0.004; if (isHuman(enemy)) { withSeat(enemy, () => S.inbox.push({ id: S.nid++, kind: 'proposal', type: 'peace', war: w.id, from: pl, t: S.turn, why: N(pl) + ' proposes a ceasefire.' })); break; } if (we > 0.5) { endWar(w, Math.abs(w.score) >= 45 ? (w.score > 0 ? 'A' : 'B') : 'draw'); } else log('military', N(enemy) + ' has rejected your ceasefire proposal.', [pl, enemy], 3, N(enemy) + ' still believes it can improve its position (willingness ' + we.toFixed(2) + ').'); break; }
    case 'supportReq': { const w = S.wars.find(x => x.id === p.war); if (!w) break; const side = sideOf(w, pl); let joined = 0; alliesOf(pl).concat(agrOf('defcoop', pl)).filter((v, i, a) => a.indexOf(v) === i).forEach(m => { if (w.A.includes(m) || w.B.includes(m) || areEnemies(m, pl)) return; const s = joinScore(m, w, side) + 6; if (s > 14 + rr(-8, 8)) { addToWar(m, w, side, 'Responding to a request from ' + N(pl) + '.'); joined++; } else log('military', N(m) + ' has declined to send military support to ' + N(pl) + '.', [pl, m], 2, N(m) + ' judged the war not worth the cost or risk.'); }); if (!joined) log('military', 'No ally has agreed to join your war.', [pl], 2, 'Allies weighed their own security, exhaustion and the risks.'); break; }
    case 'war': declareWar(pl, to, 'Your decision.'); break;
    case 'deploy': { const r = REGIONS.find(x => x.id === p.region); deploy(pl, p.region); log('military', 'You deployed forces to the ' + r.name + '.', [pl], 2, 'Your decision.'); break; }
    case 'reform': { const r = REFORMS.find(x => x.id === p.reform); c.treasury -= c.gdp * r.cost / 100; r.fx(c); c.cool['reform_' + r.id] = S.turn + 24; log('domestic', 'Reform enacted: ' + r.name + '.', [pl], 2, 'Your decision.'); break; }
    case 'withdrawAgr': { S.agreements = S.agreements.filter(g => !(g.type === p.agr && ((g.a === pl && g.b === to) || (g.b === pl && g.a === to)))); mod(to, pl, -9, 0.6); c.rep = clamp(c.rep - 2, 0, 100); log('diplomatic', 'You withdrew from the ' + (p.agr === 'trade' ? 'trade' : 'defence cooperation') + ' agreement with ' + tn + '.', [pl, to], 2, 'Your decision; ' + tn + ' views this as a breach of trust.'); break; }
    case 'leaveAlliance': { const al = S.alliances.find(a => a.id === p.alliance); if (al) leaveAlliance(pl, al, 'Your decision.'); break; }
    case 'liftSanction': S.sanctions = S.sanctions.filter(s => !(s.from === pl && s.to === to)); mod(to, pl, 5, 0.8); log('economic', 'You lifted sanctions on ' + tn + '.', [pl, to], 2, 'Your decision.'); break;
    case 'withdrawWar': { const w = S.wars.find(x => x.id === p.war); if (w && !w.lead.includes(pl)) withdrawFromWar(pl, w); break; }
  }
}
function runPending(phase) { const rest = []; const run = S.pending.filter(p => p.phase === phase); S.pending.forEach(p => { if (p.phase !== phase) rest.push(p); }); S.pending = rest; run.forEach(execPlayer); }

/* ---------- inbox ---------- */
function answerInbox(id, choice) {
  const i = S.inbox.findIndex(x => x.id === id); if (i < 0) return; const it = S.inbox[i]; S.inbox.splice(i, 1); const pl = S.player, c = C(pl);
  if (it.kind === 'proposal') {
    if (choice === 'accept') {
      if (it.type === 'peace') { const w = S.wars.find(x => x.id === it.war); if (w) endWar(w, Math.abs(w.score) >= 45 ? (w.score > 0 ? 'A' : 'B') : 'draw'); }
      else if (it.type === 'alliance') { const al = it.alliance && S.alliances.find(a => a.id === it.alliance); if (al && !al.members.includes(pl)) { al.members.push(pl); al.members.forEach(m => m !== pl && mod(m, pl, 6, 0.8)); log('diplomatic', 'You have joined the ' + al.name + '.', [pl, it.from], 3, 'You accepted the invitation from ' + N(it.from) + '.'); } else { const n = newAlliance(pl, it.from); mod(pl, it.from, 10, 0.9); log('diplomatic', 'You and ' + N(it.from) + ' have formed the ' + n.name + '.', [pl, it.from], 3, 'You accepted ' + N(it.from) + '\u2019s proposal.'); } }
      else { addAgreement(it.type, pl, it.from); log('diplomatic', 'You accepted a ' + TYPE_LABEL[it.type] + ' with ' + N(it.from) + '.', [pl, it.from], 2, 'Your decision.'); }
    } else { mod(it.from, pl, it.type === 'alliance' ? -4 : -2, 0.3); if (it.type !== 'peace') log('diplomatic', 'You declined ' + N(it.from) + '\u2019s ' + (TYPE_LABEL[it.type] || 'ceasefire') + ' proposal.', [pl, it.from], 1, 'Your decision.'); }
  } else if (it.kind === 'support') {
    const w = S.wars.find(x => x.id === it.war);
    if (choice === 'join' && w && !w.A.includes(pl) && !w.B.includes(pl)) addToWar(pl, w, it.side, 'You answered ' + N(it.from) + '\u2019s call.'); else { mod(it.from, pl, -14, 0.4); c.rep = clamp(c.rep - 3, 0, 100); log('military', 'You declined ' + N(it.from) + '\u2019s request to join its war.', [pl, it.from], 2, 'Your decision; ' + N(it.from) + ' feels let down.'); }
  } else if (it.kind === 'decision') {
    const k = it.key; const att = it.att || [];
    if (k === 'summit') { if (choice === 'attend') { c.treasury -= c.gdp * 0.0002; att.forEach(a => mod(pl, a, 2, 0.9)); mod(pl, it.host, 3, 0.9); c.dip = clamp(c.dip + 1, 0, 100); log('diplomatic', 'You attended the summit in ' + DATA[it.host].cap + ', strengthening ties.', [pl, it.host], 2, 'Your decision.'); } else if (choice === 'host') { c.treasury -= c.gdp * 0.001; att.forEach(a => mod(pl, a, 3, 0.9)); c.dip = clamp(c.dip + 3, 0, 100); c.rep = clamp(c.rep + 2, 0, 100); mod(pl, it.host, -3, 0.3); log('diplomatic', 'You hosted a parallel side-summit that drew several delegations.', [pl], 3, 'Your decision.'); } else { mod(pl, it.host, -5, 0.6); c.dip = clamp(c.dip - 1, 0, 100); log('diplomatic', 'You boycotted the summit hosted by ' + N(it.host) + '.', [pl, it.host], 2, 'Your decision.'); } }
    else if (k === 'aid') { if (choice === 'small' || choice === 'large') { const amt = c.gdp * (choice === 'small' ? 0.0004 : 0.0015), rc = C(it.target); c.treasury -= amt; rc.treasury += amt; mod(it.target, pl, choice === 'small' ? 8 : 16, 0.5); c.rep = clamp(c.rep + (choice === 'small' ? 0.6 : 1.5), 0, 100); log('diplomatic', 'You sent ' + fmtB(amt) + ' in aid to ' + N(it.target) + '.', [pl, it.target], 2, 'Your decision.'); } }
    else if (k === 'energy') { if (choice === 'subsidy') { c.treasury -= c.gdp * 0.004; c.approval = clamp(c.approval + 4, 0, 100); addMod(c, 'infl', -0.3, 8, 'Fuel subsidy'); log('economic', 'You launched an emergency fuel subsidy.', [pl], 2, 'Your decision: costly but cushions households.'); } else if (choice === 'invest') { c.treasury -= c.gdp * 0.003; addMod(c, 'g', 0.25, 24, 'Energy investment'); c.resAvail = clamp(c.resAvail + 3, 0, 100); log('economic', 'You committed to a long-term energy security programme.', [pl], 2, 'Your decision.'); } else { c.approval = clamp(c.approval - 3, 0, 100); log('economic', 'You let markets absorb the energy shock.', [pl], 1, 'Your decision.'); } }
    else if (k === 'dispute') { if (choice === 'a' || choice === 'b') { const f = choice === 'a' ? it.a : it.b, o = choice === 'a' ? it.b : it.a; mod(pl, f, 8, 0.9); mod(pl, o, -10, 0.9); log('diplomatic', 'You backed ' + N(f) + ' in its trade dispute with ' + N(o) + '.', [pl, f, o], 2, 'Your decision.'); } else if (choice === 'mediate') { const ok = rnd() < 0.2 + c.dip / 200; if (ok) { mod(it.a, it.b, 12, 1); c.rep = clamp(c.rep + 3, 0, 100); log('diplomatic', 'Your mediation eased the trade dispute between ' + N(it.a) + ' and ' + N(it.b) + '.', [pl, it.a, it.b], 3, 'Your standing as an honest broker.'); } else log('diplomatic', 'Your mediation in the ' + N(it.a) + '\u2013' + N(it.b) + ' dispute was rebuffed.', [pl, it.a, it.b], 2, 'Neither side was ready to compromise.'); } }
    else if (k === 'security') { if (choice === 'a' || choice === 'b') { const f = choice === 'a' ? it.a : it.b, o = choice === 'a' ? it.b : it.a; mod(pl, f, 10, 0.9); mod(pl, o, -14, 0.9); log('diplomatic', 'You declared support for ' + N(f) + ' in its standoff with ' + N(o) + '.', [pl, f, o], 3, 'Your decision.'); } else if (choice === 'mediate') { const ok = rnd() < 0.2 + c.dip / 250; if (ok) { mod(it.a, it.b, 10, 1); C(it.a).tensions = clamp(C(it.a).tensions - 6, 0, 100); C(it.b).tensions = clamp(C(it.b).tensions - 6, 0, 100); c.rep = clamp(c.rep + 4, 0, 100); c.dip = clamp(c.dip + 2, 0, 100); log('diplomatic', 'Your mediation defused the crisis between ' + N(it.a) + ' and ' + N(it.b) + '.', [pl, it.a, it.b], 3, 'Your standing as an honest broker.'); } else log('diplomatic', 'Your mediation attempt in the ' + N(it.a) + '\u2013' + N(it.b) + ' crisis failed.', [pl, it.a, it.b], 2, 'Both sides resisted outside pressure.'); } }
  }
}

/* ---------- turn processing ---------- */
function endTurn() {
  if (!S || !S.humans.length) return null;
  const T = S.turn, hs = S.humans.slice(), before = {};
  hs.forEach(h => { const p0 = C(h); before[h] = { gdp: p0.gdp, stab: p0.stab, appr: p0.approval, tre: p0.treasury, dip: p0.dip, mil: strength(p0) }; });
  hs.forEach(h => withSeat(h, () => { S.turnLog = []; S.inbox = S.inbox.filter(i => { if (T - i.t >= 2) { if (i.kind === 'support') mod(i.from, h, -8, 0.3); return false; } return true; }); }));
  hs.forEach(h => withSeat(h, () => runPending('apply')));    // 1 apply every human player's decisions
  worldStep(); IDS.forEach(i => { econStep(C(i)); milStep(C(i)); politicsStep(C(i)); }); regionStep();   // 2-3 economy and domestic politics
  IDS.filter(i => !isHuman(i)).sort(() => rnd() - 0.5).forEach(i => aiTurn(C(i)));                       // 4-5 independent AI decisions
  hs.forEach(h => withSeat(h, () => runPending('diplo')));    // 6 resolve diplomatic proposals
  relationDrift();                                            // 7 alliances and rivalries evolve
  hs.forEach(h => withSeat(h, () => runPending('war'))); S.wars.slice().forEach(processWar);   // 8 conflicts
  rollEvents(); checkPolitics();                              // 9 events, elections, governments
  S.turn++; recordSeries();                                   // 10 final update
  hs.forEach(h => withSeat(h, () => { const c = C(h), b = before[h]; S.lastSummary = { date: dateStr(), turn: S.turn, deltas: { gdp: (c.gdp / b.gdp - 1) * 100, stab: c.stab - b.stab, appr: c.approval - b.appr, tre: c.treasury - b.tre, dip: c.dip - b.dip, mil: strength(c) - b.mil }, mine: S.turnLog.map(n => ({ txt: n.txt, cat: n.cat, imp: n.imp, reason: n.reason, id: n.id })), world: S.news.filter(n => n.t === T && !n.hidden && n.imp >= 2 && !n.ids.includes(h)).slice(0, 10).map(n => ({ txt: n.txt, cat: n.cat, imp: n.imp, id: n.id })), inbox: S.inbox.length }; }));
  S.ready = []; save(true); return S.lastSummary;
}

/* ---------- save / load ---------- */
function save(auto) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); return true; } catch (e) { return false; } }
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
function load() { try { const j = localStorage.getItem(SAVE_KEY); if (!j) return false; const o = JSON.parse(j); if (!o || o.v !== 1) return false; if (!o.humans) { o.humans = [o.player]; o.seats = {}; o.out = {}; o.ready = []; } o.names = o.names || {}; S = o; return true; } catch (e) { return false; } }
function wipeSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } }
