'use strict';
/* WORLD ORDER — interface layer. Reads the simulation state (S) and sends player orders to game.js. */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f0 = v => Math.round(v).toLocaleString('en-US'), f1 = v => v.toFixed(1), pc = v => v.toFixed(1) + '%';
const sgn = (v, d = 1) => (v >= 0 ? '+' : '') + v.toFixed(d);
let tab = 'overview', selId = null, intelId = null, newsFilter = 'all', pickCountry = null, mapLayer = 'relations';
const TABS = [['overview', 'Overview'], ['map', 'World Map'], ['diplomacy', 'Diplomacy'], ['economy', 'Economy'], ['military', 'Military'], ['domestic', 'Domestic Policy'], ['intel', 'Intelligence'], ['news', 'Global News'], ['history', 'History']];

function flag(id, w = 30) {
  const f = DATA[id].f, st = f.s, ws = f.w || st.map(() => 1), tot = ws.reduce((a, b) => a + b, 0); let pos = 0, sh = '';
  st.forEach((col, i) => { const sz = ws[i] / tot * (f.d === 'h' ? 20 : 30); sh += f.d === 'h' ? `<rect x="0" y="${pos}" width="30" height="${sz + .05}" fill="${col}"/>` : `<rect x="${pos}" y="0" width="${sz + .05}" height="20" fill="${col}"/>`; pos += sz; });
  (f.o || []).forEach(o => { if (o[0] === 'c') sh += `<circle cx="${o[1]}" cy="${o[2]}" r="${o[3]}" fill="${o[4]}"/>`; else if (o[0] === 'r') sh += `<rect x="${o[1]}" y="${o[2]}" width="${o[3]}" height="${o[4]}" fill="${o[5]}"/>`; else if (o[0] === 'p') sh += `<polygon points="${o[1]}" fill="${o[2]}"/>`; else if (o[0] === 'l') sh += `<line x1="${o[1]}" y1="${o[2]}" x2="${o[3]}" y2="${o[4]}" stroke="${o[5]}" stroke-width="${o[6]}"/>`; });
  return `<svg class="flag" viewBox="0 0 30 20" width="${w}" height="${Math.round(w * 2 / 3)}">${sh}</svg>`;
}
const bar = (v, cls = '') => `<div class="bar ${cls}"><i style="width:${clamp(v, 0, 100)}%"></i></div>`;
const stat = (l, v, cls = '') => `<div class="stat"><span>${l}</span><b class="${cls}">${v}</b></div>`;
const goodBad = (v, hi, lo) => v >= hi ? 'pos' : v <= lo ? 'neg' : '';
function relColor(v) { return v <= -40 ? 'var(--red)' : v <= -10 ? '#c98a5e' : v < 10 ? '#7c8ba3' : v < 40 ? '#6aa5d6' : v < 75 ? '#4fbd86' : '#8de0b3'; }
const relB = v => `<span class="relb" style="background:${relColor(v)}33;color:${relColor(v)}">${v > 0 ? '+' : ''}${Math.round(v)}</span>`;
const hash = s => { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
function fuzz(id, val, key) { const q = intelQuality(id); if (q >= .95) return Math.round(val) + ''; const w = (1 - q) * 32, off = ((hash(id + key + Math.floor(S.turn / 3)) % 1000) / 1000 - .5) * w; return '~' + Math.round(clamp(val + off - w / 2, 0, 100)) + '\u2013' + Math.round(clamp(val + off + w / 2, 0, 100)); }
function tier(d) { const p = d.eco * .5 + d.mil * .5; return p > 80 ? 'Great power' : p > 62 ? 'Major power' : p > 45 ? 'Middle power' : 'Regional power'; }
function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => e.hidden = true, 2800); }
function modal(title, body, foot, wide) { const m = $('#modal'); m.innerHTML = `<div class="mbox ${wide ? 'wide' : ''}"><div class="mhead"><h2 style="margin:0">${title}</h2><button class="btn ghost sm" data-act="close">\u2715</button></div><div class="mbody">${body}</div>${foot ? `<div class="mfoot">${foot}</div>` : ''}</div>`; m.hidden = false; }
const closeModal = () => { $('#modal').hidden = true; };

/* ---------- country selection ---------- */
let chosen = null;
function renderSelect() {
  $('#cards').innerHTML = COUNTRY_DATA.map(d => `<div class="card ${(MP.mode === 'multi' ? MP.takenBy(d.id) : chosen === d.id) ? 'on' : ''}" data-act="choose" data-id="${d.id}"><div class="nm">${flag(d.id, 32)}<span>${d.name}</span></div><div class="tier">${tier(d)} \u00b7 ${d.reg}</div>${MP.mode === 'multi' && MP.takenBy(d.id) ? `<div class="gld" style="font-size:12px">\u25cf ${esc(MP.takenBy(d.id))}</div>` : ''}<div class="mini" style="margin-top:6px"><span>GDP</span><b style="color:var(--text)">${fmtB(d.gdp)}</b><span>Military</span>${bar(d.mil)}<span>Economy</span>${bar(d.eco)}<span>Stability</span>${bar(d.stab, d.stab < 45 ? 'bad' : '')}</div></div>`).join('');
  const d = DATA[chosen];
  $('#sel-detail').innerHTML = MP.mode === 'multi' ? MP.setupHTML() : !d ? '<p class="mute">Select a country to see its starting position.</p>' : `<div class="big">${flag(d.id, 64)}<div><h2 style="margin:0">${d.name}</h2><small>${tier(d)} \u00b7 ${d.gov}</small></div></div>
  ${stat('Capital', d.cap)}${stat('Population', d.pop + ' million')}${stat('GDP', fmtB(d.gdp))}${stat('Government', d.gov)}${stat('Ideology', ideoLabel(d.ideo))}
  <div style="margin:10px 0 4px">${[['Economic strength', d.eco], ['Military strength', d.mil], ['Political stability', d.stab], ['Diplomatic influence', d.dip], ['Natural resources', d.res]].map(x => `<div class="stat"><span>${x[0]}</span><b>${x[1]}</b></div>${bar(x[1], x[1] < 40 ? 'bad' : '')}`).join('')}</div>
  <p class="mute" style="margin:10px 0">${chosen === 'USA' || d.eco > 80 ? 'Great powers have resources, but also rivals, responsibilities and global scrutiny.' : d.eco + d.mil < 100 ? 'A small power can still rise through trade, diplomacy, technology and well-chosen friends.' : 'A balanced position with real strategic choices.'}</p>
  <button class="btn gold" style="width:100%;padding:11px;font-size:15px" data-act="begin">Lead ${d.name}</button>`;
  $('#btn-continue').hidden = !hasSave();
  document.querySelectorAll('.modes [data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === MP.mode));
}
function startGame(pid, seed) { MP.reset(); newGame(pid, seed); tab = 'overview'; selId = null; intelId = null; showGame(); save(); }
function showGame() { $('#select').hidden = true; $('#game').hidden = false; render(); }
function showSelect() { MP.reset(); $('#curtain').hidden = true; $('#game').hidden = true; $('#select').hidden = false; chosen = null; renderSelect(); }

/* ---------- chrome: top bar, nav, side ---------- */
function renderTop() {
  const c = C(S.player), d = DATA[S.player], myW = warsOf(S.player).length, al = S.alliances.filter(a => a.members.includes(S.player)).length;
  $('#topbar').innerHTML = `<div class="who">${flag(S.player, 40)}<div><b>${d.name}</b><div class="dt">${dateStr()}${S.names && S.names[S.player] ? ' \u00b7 ' + esc(S.names[S.player]) : ''}</div></div></div>
  <div class="kpis">${[['GDP', fmtB(c.gdp) + ` <small class="${c.growth >= 0 ? 'pos' : 'neg'}">${sgn(c.growth)}%</small>`], ['Treasury', fmtB(c.treasury) + ` <small class="${c.balance >= 0 ? 'pos' : 'neg'}">${c.balance >= 0 ? '+' : '\u2212'}${fmtB(Math.abs(c.balance))}/mo</small>`], ['Stability', `<span class="${goodBad(c.stab, 60, 35)}">${f0(c.stab)}</span>`], ['Approval', `<span class="${goodBad(c.approval, 55, 38)}">${f0(c.approval)}%</span>`], ['Military', f0(strength(c))], ['Influence', f0(c.dip)], ['Alliances', al], ['Conflicts', `<span class="${myW ? 'neg' : ''}">${myW}</span>`]].map(k => `<div class="kpi"><span>${k[0]}</span><b>${k[1]}</b></div>`).join('')}</div>
  <div class="tools"><button class="btn ghost sm" data-act="save">Save</button><button class="btn ghost sm" data-act="loadgame">Load</button><button class="btn ghost sm" data-act="newgame">New game</button><button class="btn ghost sm" data-act="reset">Reset</button></div>`;
}
function renderNav() { $('#nav').innerHTML = TABS.map(t => `<a class="${tab === t[0] ? 'on' : ''}" data-act="tab" data-t="${t[0]}"><span>${t[1]}</span>${t[0] === 'diplomacy' && S.inbox.length ? `<span class="badge">${S.inbox.length}</span>` : ''}</a>`).join(''); }
function decisionOptions(it) {
  const k = it.key;
  if (k === 'summit') return [['attend', 'Attend (small cost, better ties)'], ['host', 'Host a side-summit (costly, +influence)'], ['boycott', 'Boycott']];
  if (k === 'aid') return [['small', 'Send modest aid'], ['large', 'Send large aid'], ['none', 'Do nothing']];
  if (k === 'energy') return [['subsidy', 'Fuel subsidy (costly, popular)'], ['invest', 'Energy security investment'], ['none', 'Let markets adjust']];
  if (k === 'dispute') return [['a', 'Back ' + N(it.a)], ['b', 'Back ' + N(it.b)], ['mediate', 'Offer mediation'], ['none', 'Stay neutral']];
  if (k === 'security') return [['a', 'Support ' + N(it.a)], ['b', 'Support ' + N(it.b)], ['mediate', 'Mediate'], ['none', 'Stay out']];
  return [['none', 'Dismiss']];
}
function inboxHTML() {
  if (!S.inbox.length) return '<small>No messages. The world is quiet for now.</small>';
  return S.inbox.map(it => {
    let body = '', acts = '';
    if (it.kind === 'proposal') { body = `<b>${flag(it.from, 18)} ${N(it.from)}</b> proposes ${it.type === 'peace' ? 'a ceasefire' : 'a ' + TYPE_LABEL[it.type]}.<small>${esc(it.why || '')}</small>`; acts = `<button class="btn sm" data-act="inbox" data-id="${it.id}" data-c="accept">Accept</button><button class="btn sm ghost" data-act="inbox" data-id="${it.id}" data-c="reject">Decline</button>`; }
    else if (it.kind === 'support') { body = `<b>${esc(it.title)}</b><small>${esc(it.text)}</small>`; acts = `<button class="btn sm danger" data-act="inbox" data-id="${it.id}" data-c="join">Join the war</button><button class="btn sm ghost" data-act="inbox" data-id="${it.id}" data-c="decline">Decline</button>`; }
    else { body = `<b>${esc(it.title)}</b><small>${esc(it.text)}</small>`; acts = decisionOptions(it).map(o => `<button class="btn sm ${o[0] === 'none' || o[0] === 'boycott' ? 'ghost' : ''}" data-act="inbox" data-id="${it.id}" data-c="${o[0]}">${esc(o[1])}</button>`).join(''); }
    return `<div class="sitem gold">${body}<div class="acts">${acts}</div></div>`;
  }).join('');
}
function renderSide() {
  $('#side').innerHTML = `<div class="scroll"><h3>Orders this month</h3>${S.pending.length ? S.pending.map(p => `<div class="sitem q"><span>${esc(p.label)}</span><button data-act="unqueue" data-id="${p.id}" title="Cancel">\u2715</button></div>`).join('') : '<small>No orders queued. Policy changes apply immediately; diplomatic and military orders resolve when you end the turn.</small>'}
  <h3 style="margin-top:16px">Messages & decisions</h3>${inboxHTML()}</div>
  <div class="end">${MP.active ? MP.endHTML() : `<button class="btn" data-act="endturn" ${S.gameOver ? 'disabled' : ''}>End turn \u2014 ${dateStr()}</button>`}</div>`;
}
function render() { if (!S) return; renderTop(); renderNav(); const v = $('#view'), st = v.scrollTop; v.innerHTML = VIEWS[tab](); v.scrollTop = st; renderSide(); if (S.gameOver && !(MP.active && MP.spectate[S.player])) showGameOver(); }

/* ---------- reusable fragments ---------- */
function cLink(id) { return `<a class="gld" style="cursor:pointer" data-act="country" data-id="${id}">${flag(id, 16)} ${N(id)}</a>`; }
function statusChips(id) {
  const pl = S.player, o = []; if (id === pl) return '<span class="chip you">You</span>';
  if (areEnemies(pl, id)) o.push('<span class="chip war">At war with you</span>'); if (isAllied(pl, id)) o.push('<span class="chip ally">Allied</span>'); if (hasAgr('trade', pl, id)) o.push('<span class="chip trade">Trade</span>'); if (hasAgr('defcoop', pl, id)) o.push('<span class="chip ally">Defence pact</span>'); if (sanctioned(pl, id)) o.push('<span class="chip sanc">You sanction</span>'); if (sanctioned(id, pl)) o.push('<span class="chip sanc">Sanctions you</span>');
  return o.join('');
}
function spark(vals, color, w = 200, h = 44) { if (vals.length < 2) return ''; const mn = Math.min(...vals), mx = Math.max(...vals), r = mx - mn || 1; return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline fill="none" stroke="${color}" stroke-width="1.6" points="${vals.map((v, i) => `${(i / (vals.length - 1) * (w - 4) + 2).toFixed(1)},${(h - 4 - (v - mn) / r * (h - 8)).toFixed(1)}`).join(' ')}"/></svg>`; }
function newsItem(n) { return `<div class="news ${n.cat} imp${n.imp}" data-act="news" data-id="${n.id}"><span class="d">${dateStr(n.t)}</span><span class="t">${esc(n.txt)}</span></div>`; }
const visNews = () => S.news.filter(n => !n.hidden);
function actBtn(type, to, label, opts, cls = '') { return `<button class="btn sm ${cls}" data-act="queue" data-type="${type}" data-to="${to || ''}" data-opts='${JSON.stringify(opts || {})}'>${label}</button>`; }

const warBetween = (a, b) => S.wars.find(w => (w.A.includes(a) && w.B.includes(b)) || (w.A.includes(b) && w.B.includes(a)));
function profileHTML(id) {
  const c = C(id), d = DATA[id], pl = S.player, me = id === pl, q = intelQuality(id), wars = warsOf(id);
  const al = S.alliances.filter(a => a.members.includes(id)), intent = c.intent;
  const intentTxt = me ? '\u2014' : !intent ? 'No clear direction' : q > .6 ? esc(intent.label) : q > .4 ? (intent.cat === 'foreign' ? 'Active on foreign policy' : 'Focused on domestic matters') : 'Unclear';
  const persTxt = me ? c.pers : q > .5 ? c.pers : 'Not assessed';
  let h = `<div style="display:flex;gap:12px;align-items:center;margin-bottom:8px">${flag(id, 54)}<div><h2 style="margin:0">${d.name}</h2><small>${DATA[id].cap} \u00b7 ${c.gov}</small></div></div>${statusChips(id)}
  <div class="grid g2" style="margin-top:6px"><div>${stat('Population', f0(c.pop) + 'M')}${stat('GDP', fmtB(c.gdp))}${stat('Growth', sgn(c.growth) + '%', c.growth >= 0 ? 'pos' : 'neg')}${stat('Inflation', pc(c.infl))}${stat('Unemployment', pc(c.unemp))}${stat('Debt / GDP', f0(c.debt / c.gdp * 100) + '%')}</div>
  <div>${stat('Military', fuzz(id, strength(c), 'm'))}${stat('Stability', me || q > .5 ? f0(c.stab) : fuzz(id, c.stab, 's'))}${stat('Influence', f0(c.dip))}${stat('Reputation', f0(c.rep))}${stat('Government', ideoLabel(c.ideo))}${stat('Posture', persTxt)}</div></div>`;
  if (!me) h += `<div class="stat"><span>Their view of you</span>${relB(R(id, pl))} <b>${relLabel(R(id, pl))}</b></div><div class="stat"><span>Your view of them</span>${relB(R(pl, id))} <b>${relLabel(R(pl, id))}</b></div><div class="stat"><span>Assessed intentions</span><b>${intentTxt}</b></div>`;
  h += `<div style="margin-top:8px"><small>Alliances:</small> ${al.length ? al.map(a => `<span class="chip ally">${esc(a.name)}</span>`).join('') : '<small>none</small>'}</div>`;
  h += `<div><small>Conflicts:</small> ${wars.length ? wars.map(w => `<span class="chip war">${esc(w.name)}</span>`).join('') : '<small>none</small>'}</div>`;
  const rec = c.recent.filter(r => r.seen).slice(0, 4);
  h += `<h3 style="margin-top:10px">Recent actions</h3>${rec.length ? rec.map(r => `<div style="font-size:12px;margin-bottom:3px"><span class="mute">${dateStr(r.t)}</span> ${esc(r.txt)}</div>`).join('') : '<small>Nothing observed.</small>'}`;
  if (!me) {
    const aid = [0, 1, 2].map(t => actBtn('aid', id, ['Small', 'Medium', 'Large'][t] + ' aid', { tier: t })).join('');
    const mine = S.alliances.filter(a => a.members.includes(pl) && !a.members.includes(id));
    let b = '';
    if (areEnemies(pl, id)) { const w = warBetween(pl, id); b += (w ? actBtn('peace', null, 'Propose ceasefire', { war: w.id }) + actBtn('supportReq', null, 'Request ally support', { war: w.id }) : '') + actBtn('sanction', id, 'Impose sanctions'); }
    else {
      b += (!hasAgr('trade', pl, id) ? actBtn('trade', id, 'Propose trade deal') : actBtn('withdrawAgr', id, 'Cancel trade deal', { agr: 'trade' }, 'ghost'));
      b += (!hasAgr('defcoop', pl, id) ? actBtn('defcoop', id, 'Request military cooperation') : actBtn('withdrawAgr', id, 'End defence pact', { agr: 'defcoop' }, 'ghost'));
      if (!isAllied(pl, id)) { b += mine.map(a => actBtn('alliance', id, 'Invite to ' + esc(a.name), { alliance: a.id })).join('') + actBtn('alliance', id, mine.length ? 'New bilateral alliance' : 'Propose alliance', { alliance: 'new' }); }
      b += actBtn('improve', id, 'Improve relations') + actBtn('delegation', id, 'Send delegation') + actBtn('warn', id, 'Issue warning', {}, 'ghost') + actBtn('lowerRel', id, 'Reduce relations', {}, 'ghost');
      b += sanctioned(pl, id) ? actBtn('liftSanction', id, 'Lift sanctions') : actBtn('sanction', id, 'Impose sanctions', {}, 'ghost');
      b += `<button class="btn sm danger" data-act="warconfirm" data-id="${id}">Declare war\u2026</button>`;
    }
    h += `<h3 style="margin-top:12px">Diplomatic options</h3><div class="actgrid">${b}</div><div class="actgrid" style="margin-top:6px">${aid}</div><small style="display:block;margin-top:6px">Orders resolve when you end the turn. ${N(id)} decides for itself.</small>`;
  }
  return h;
}

/* ---------- views ---------- */
const CONT = [[[-168, 66], [-140, 70], [-95, 72], [-80, 70], [-62, 60], [-55, 50], [-67, 44], [-76, 35], [-81, 25], [-97, 26], [-105, 22], [-95, 16], [-83, 9], [-78, 8], [-90, 15], [-105, 20], [-118, 32], [-124, 42], [-125, 50], [-140, 60]],
  [[-78, 8], [-60, 10], [-50, 0], [-35, -6], [-40, -22], [-48, -28], [-58, -38], [-66, -46], [-70, -55], [-74, -48], [-72, -30], [-71, -18], [-81, -5]],
  [[-10, 36], [-9, 43], [-5, 48], [5, 52], [10, 58], [20, 70], [40, 68], [70, 73], [100, 77], [140, 72], [170, 68], [180, 65], [160, 58], [142, 52], [135, 43], [127, 38], [122, 30], [110, 20], [105, 10], [100, 2], [98, 15], [90, 22], [80, 8], [72, 20], [67, 25], [57, 25], [50, 30], [56, 18], [43, 12], [35, 28], [32, 31], [27, 37], [22, 37], [12, 38], [3, 37]],
  [[-17, 21], [-10, 35], [10, 37], [32, 31], [43, 12], [51, 11], [40, -3], [40, -15], [33, -27], [20, -35], [12, -17], [9, 4], [-8, 5], [-17, 14]],
  [[114, -22], [130, -12], [142, -11], [153, -26], [148, -38], [135, -35], [115, -34]], [[-52, 62], [-30, 70], [-20, 80], [-60, 80], [-70, 72]], [[130, 31], [141, 41], [145, 44], [140, 36]], [[95, 5], [106, -6], [120, -9], [140, -8], [150, -6], [128, 2], [110, 2]]];
const MX = lon => (lon + 180) / 360 * 1000, MY = lat => (80 - lat) / 140 * 500;
function mapHTML() {
  const pl = S.player; let svg = `<svg class="map" viewBox="0 0 1000 500" preserveAspectRatio="xMidYMid meet">`;
  for (let x = -150; x <= 180; x += 30) svg += `<line class="grat" x1="${MX(x)}" y1="0" x2="${MX(x)}" y2="500"/>`; for (let y = -60; y <= 80; y += 20) svg += `<line class="grat" x1="0" y1="${MY(y)}" x2="1000" y2="${MY(y)}"/>`;
  CONT.forEach(p => svg += `<polygon class="land" points="${p.map(q => MX(q[0]).toFixed(0) + ',' + MY(q[1]).toFixed(0)).join(' ')}"/>`);
  S.wars.forEach(w => w.A.forEach(a => w.B.forEach(b => svg += `<line x1="${MX(DATA[a].lon)}" y1="${MY(DATA[a].lat)}" x2="${MX(DATA[b].lon)}" y2="${MY(DATA[b].lat)}" stroke="var(--red)" stroke-width="${w.lead.includes(a) && w.lead.includes(b) ? 2 : 1}" stroke-dasharray="5 4"/>`)));
  if (mapLayer === 'alliances') S.alliances.forEach((al, i) => al.members.forEach(a => al.members.forEach(b => { if (a < b) svg += `<line x1="${MX(DATA[a].lon)}" y1="${MY(DATA[a].lat)}" x2="${MX(DATA[b].lon)}" y2="${MY(DATA[b].lat)}" stroke="hsl(${(i * 67 + 200) % 360},55%,60%)" stroke-width="1" opacity=".5"/>`; })));
  REGIONS.forEach(r => { const x = MX(r.lon), y = MY(r.lat); svg += `<polygon points="${x},${y - 8} ${x + 8},${y} ${x},${y + 8} ${x - 8},${y}" fill="none" stroke="var(--gold)" stroke-width="1.5"/><text x="${x + 11}" y="${y + 3}" style="fill:var(--gold)">${r.name}</text>`; });
  IDS.forEach(id => {
    const c = C(id), x = MX(DATA[id].lon), y = MY(DATA[id].lat), r = 5 + Math.sqrt(c.gdp) / 14;
    let fill = id === pl ? 'var(--gold)' : mapLayer === 'relations' ? relColor(R(id, pl)) : mapLayer === 'power' ? `hsl(210,60%,${25 + strength(c) * .45}%)` : mapLayer === 'stability' ? `hsl(${c.stab * 1.2},55%,45%)` : (isAllied(pl, id) ? '#5f8cd0' : areEnemies(pl, id) ? '#e0605f' : '#51617a');
    svg += `<circle class="mk" data-act="mapsel" data-id="${id}" cx="${x}" cy="${y}" r="${Math.min(r, 20)}" fill="${fill}" ${selId === id ? 'stroke="#fff" stroke-width="2.5"' : ''}/><text x="${x}" y="${y + 3}" text-anchor="middle" style="font-weight:600">${id}</text>`;
  });
  return svg + '</svg>';
}
const VIEWS = {};
VIEWS.overview = () => {
  const pl = S.player, c = C(pl), al = S.alliances.filter(a => a.members.includes(pl)), ser = S.series;
  const rank = f => IDS.slice().sort((a, b) => f(C(b)) - f(C(a))).indexOf(pl) + 1;
  return `<h2>Overview \u2014 ${N(pl)}</h2>
  <div class="grid g4"><div class="panel"><h3>Economy</h3>${stat('GDP', fmtB(c.gdp))}${stat('Growth', sgn(c.growth) + '%', c.growth >= 0 ? 'pos' : 'neg')}${stat('Inflation', pc(c.infl))}${stat('Unemployment', pc(c.unemp))}${stat('Debt / GDP', f0(c.debt / c.gdp * 100) + '%')}${stat('Global rank', '#' + rank(x => x.gdp))}</div>
  <div class="panel"><h3>Domestic</h3>${stat('Stability', f0(c.stab), goodBad(c.stab, 60, 35))}${stat('Approval', f0(c.approval) + '%', goodBad(c.approval, 55, 38))}${stat('Satisfaction', f0(c.satisf) + '%')}${stat('Tensions', f0(c.tensions), c.tensions > 55 ? 'neg' : '')}${stat('Government', ideoLabel(c.ideo))}${stat('Next election', c.nextElection !== null ? dateStr(c.nextElection) : 'None')}</div>
  <div class="panel"><h3>Military</h3>${stat('Strength', f0(strength(c)))}${stat('Readiness', f0(c.ready) + '%')}${stat('Alert level', ['Normal', 'Elevated', 'Mobilised'][c.alert])}${stat('Personnel', f0(personnel(c)) + 'K')}${stat('Spending', pc(c.pol.mil) + ' of GDP')}${stat('Global rank', '#' + rank(strength))}</div>
  <div class="panel"><h3>Diplomacy</h3>${stat('Influence', f0(c.dip))}${stat('Reputation', f0(c.rep))}${stat('Alliances', al.length)}${stat('Trade partners', agrOf('trade', pl).length)}${stat('Sanctions on you', S.sanctions.filter(s => s.to === pl).length)}${stat('Global rank', '#' + rank(x => x.dip))}</div></div>
  <div class="grid g3"><div class="panel"><h3>GDP trend</h3>${spark(ser.map(s => s.gdp), 'var(--blue)', 260)}</div><div class="panel"><h3>Stability</h3>${spark(ser.map(s => s.stab), 'var(--green)', 260)}</div><div class="panel"><h3>Approval</h3>${spark(ser.map(s => s.appr), 'var(--gold)', 260)}</div></div>
  <div class="grid g2"><div class="panel"><h3>Alliances</h3>${al.length ? al.map(a => `<div style="margin-bottom:6px"><b>${esc(a.name)}</b><br>${a.members.map(m => `<span class="chip ${m === pl ? 'you' : 'ally'}" data-act="country" data-id="${m}" style="cursor:pointer">${m}</span>`).join('')}</div>`).join('') : '<small>You are non-aligned. Neutrality is a valid strategy.</small>'}
  <h3 style="margin-top:10px">Active conflicts</h3>${S.wars.length ? S.wars.map(w => `<div style="margin-bottom:5px"><span class="chip war">${esc(w.name)}</span> <small>${w.A.map(a => a).join(', ')} vs ${w.B.join(', ')} \u00b7 score ${sgn(w.score, 0)} (+ favours ${w.lead[0]}) \u00b7 ${S.turn - w.start} months</small></div>`).join('') : '<small>No wars in the world right now.</small>'}</div>
  <div class="panel"><h3>Latest news</h3>${visNews().slice(0, 8).map(newsItem).join('') || '<small>Nothing yet.</small>'}</div></div>`;
};
VIEWS.map = () => `<h2>World Map</h2><div class="mapwrap"><div>${mapHTML()}<div class="filters" style="margin:8px 0 0">${[['relations', 'Opinion of you'], ['alliances', 'Alliance links'], ['power', 'Military power'], ['stability', 'Stability'], ['blocs', 'Your ties']].map(l => `<button class="btn sm ${mapLayer === l[0] ? 'on' : 'ghost'}" data-act="layer" data-l="${l[0]}">${l[1]}</button>`).join('')}</div>
<div class="legend"><span><i style="background:var(--gold)"></i>You</span><span><i style="background:#4fbd86"></i>Friendly</span><span><i style="background:#7c8ba3"></i>Neutral</span><span><i style="background:#c98a5e"></i>Unfriendly</span><span><i style="background:var(--red)"></i>Hostile</span><span>Red dashes: war \u00b7 Gold diamonds: contested strategic regions \u00b7 Marker size: GDP</span></div></div>
<div class="panel" style="max-height:72vh;overflow:auto">${selId ? profileHTML(selId) : '<p class="mute">Click a country to open its profile and diplomatic options.</p>'}</div></div>`;
VIEWS.diplomacy = () => {
  const pl = S.player, rows = IDS.filter(i => i !== pl).sort((a, b) => R(b, pl) - R(a, pl));
  return `<h2>Diplomacy</h2><div class="panel"><h3>Your orders</h3><small>Open a country to propose agreements. Other governments accept or refuse on their own interests; their reasoning appears in the news.</small>
  <table style="margin-top:8px"><tr><th>Country</th><th>Their view</th><th>Your view</th><th>Ties</th><th>Alliances</th></tr>${rows.map(i => `<tr class="row" data-act="country" data-id="${i}"><td>${flag(i, 20)} ${N(i)}</td><td>${relB(R(i, pl))} ${relLabel(R(i, pl))}</td><td>${relB(R(pl, i))}</td><td>${statusChips(i)}</td><td><small>${S.alliances.filter(a => a.members.includes(i)).map(a => a.name).join(', ') || '\u2014'}</small></td></tr>`).join('')}</table></div>
  <div class="grid g2"><div class="panel"><h3>Alliances of the world</h3>${S.alliances.map(a => `<div style="margin-bottom:8px"><b>${esc(a.name)}</b> <small>since ${dateStr(Math.max(0, a.founded))}</small><br>${a.members.map(m => `<span class="chip ${m === pl ? 'you' : 'ally'}">${m}</span>`).join('')}${a.members.includes(pl) ? ` ${actBtn('leaveAlliance', null, 'Leave', { alliance: a.id }, 'ghost')}` : ''}</div>`).join('')}</div>
  <div class="panel"><h3>Your agreements & sanctions</h3>${S.agreements.filter(g => g.a === pl || g.b === pl).map(g => `<div>${g.type === 'trade' ? 'Trade' : 'Defence'} \u2014 ${cLink(g.a === pl ? g.b : g.a)}</div>`).join('') || '<small>None.</small>'}${S.sanctions.filter(s => s.from === pl || s.to === pl).map(s => `<div class="gld">${s.from === pl ? 'You sanction ' + N(s.to) : N(s.from) + ' sanctions you'}</div>`).join('')}</div></div>`;
};
VIEWS.economy = () => {
  const c = C(S.player), pl = S.player, rows = IDS.slice().sort((a, b) => C(b).gdp - C(a).gdp), W = S.world;
  return `<h2>Economy</h2><div class="grid g3"><div class="panel"><h3>National accounts (monthly)</h3>${stat('Revenue', fmtB(c.rev || 0))}${stat('Spending', fmtB(c.spend || 0))}${stat('Debt interest', fmtB(c.interest || 0))}${stat('Balance', (c.balance >= 0 ? '+' : '\u2212') + fmtB(Math.abs(c.balance)), c.balance >= 0 ? 'pos' : 'neg')}${stat('Treasury', fmtB(c.treasury))}${stat('Total debt', fmtB(c.debt))}</div>
  <div class="panel"><h3>Indicators</h3>${stat('GDP', fmtB(c.gdp))}${stat('GDP per head', '$' + f0(c.gdp / c.pop * 1000))}${stat('Growth', sgn(c.growth) + '%', c.growth >= 0 ? 'pos' : 'neg')}${stat('Inflation', pc(c.infl))}${stat('Unemployment', pc(c.unemp))}${stat('Trade balance', sgn(c.tb) + '% GDP')}${stat('Resource availability', f0(c.resAvail))}${stat('Technology level', f0(c.tech))}</div>
  <div class="panel"><h3>Global conditions</h3>${stat('Energy price index', f0(W.energy), W.energy > 120 ? 'neg' : '')}${stat('Trade disruption', f1(W.shock), W.shock > 15 ? 'neg' : '')}${stat('World GDP', fmtB(worldGdp()))}${stat('Your share', pc(c.gdp / worldGdp() * 100))}<h3 style="margin-top:8px">Active events</h3>${S.events.length ? S.events.map(e => `<div><span class="chip sanc">${esc(e.name)}</span> <small>${e.start + e.dur - S.turn} months left</small></div>`).join('') : '<small>None</small>'}${c.mods.length ? `<h3 style="margin-top:8px">Your temporary effects</h3>${c.mods.map(m => `<div><small>${esc(m.name)}: ${m.k} ${sgn(m.v, 2)} (${m.until - S.turn} mo)</small></div>`).join('')}` : ''}</div></div>
  <div class="panel"><h3>World economies</h3><table><tr><th>#</th><th>Country</th><th>GDP</th><th>Growth</th><th>Inflation</th><th>Unemployment</th><th>Debt/GDP</th></tr>${rows.map((i, k) => `<tr class="row" data-act="country" data-id="${i}" ${i === pl ? 'style="background:#dcb65e14"' : ''}><td>${k + 1}</td><td>${flag(i, 20)} ${N(i)}</td><td>${fmtB(C(i).gdp)}</td><td class="${C(i).growth >= 0 ? 'pos' : 'neg'}">${sgn(C(i).growth)}%</td><td>${pc(C(i).infl)}</td><td>${pc(C(i).unemp)}</td><td>${f0(C(i).debt / C(i).gdp * 100)}%</td></tr>`).join('')}</table></div>`;
};
VIEWS.military = () => {
  const pl = S.player, c = C(pl), reachable = IDS.filter(i => i !== pl && reach(pl, i) && !areEnemies(pl, i) && !isAllied(pl, i)), rows = IDS.slice().sort((a, b) => strength(C(b)) - strength(C(a)));
  return `<h2>Military</h2><div class="grid g3"><div class="panel"><h3>Forces</h3>${stat('Overall strength', f0(strength(c)))}${[['Equipment', c.equip], ['Technology', c.tech], ['Manpower', c.manp], ['Readiness', c.ready]].map(x => `<div class="stat"><span>${x[0]}</span><b>${f0(x[1])}</b></div>${bar(x[1])}`).join('')}${stat('Active personnel', f0(personnel(c)) + 'K')}${stat('War exhaustion', f0(c.exh) + '%', c.exh > 40 ? 'neg' : '')}</div>
  <div class="panel"><h3>Alert level</h3><div class="actgrid">${['Normal', 'Elevated', 'Mobilised'].map((n, i) => `<button class="btn sm ${c.alert === i ? 'gold' : 'ghost'}" data-act="alert" data-l="${i}">${n}</button>`).join('')}</div><small style="display:block;margin-top:6px">Higher alert lifts readiness and manpower but costs money, drags the economy at full mobilisation, and alarms hostile neighbours.</small><h3 style="margin-top:12px">Defence measures</h3><div class="actgrid">${actBtn('reform', null, 'Strengthen national defences', { reform: 'defence' })}</div><small style="display:block;margin-top:6px">Adjust spending under Domestic Policy.</small></div>
  <div class="panel"><h3>Declare war</h3><small>Only countries within reach appear. War has economic, diplomatic and domestic costs for you and the world.</small><div class="pick"><select id="warsel">${reachable.map(i => `<option value="${i}">${N(i)} (${relLabel(R(i, pl))})</option>`).join('')}</select><button class="btn sm danger" data-act="warpick">Review\u2026</button></div></div></div>
  <div class="panel"><h3>Conflicts</h3>${S.wars.length ? S.wars.map(w => { const mine = sideOf(w, pl); return `<div style="margin-bottom:10px"><b>${esc(w.name)}</b> <small>${S.turn - w.start} months \u00b7 ${esc(w.reason)}</small><div>${w.A.map(a => `<span class="chip ${a === pl ? 'you' : 'war'}">${a}</span>`).join('')} vs ${w.B.map(a => `<span class="chip ${a === pl ? 'you' : 'war'}">${a}</span>`).join('')}</div><div class="bar" style="max-width:340px"><i style="width:${50 + w.score / 2}%;background:var(--blue)"></i></div><small>Front: ${w.score > 10 ? w.lead[0] + ' advancing' : w.score < -10 ? w.lead[1] + ' advancing' : 'stalemate'} (${sgn(w.score, 0)})</small>${mine ? `<div class="actgrid" style="margin-top:4px">${actBtn('peace', null, 'Negotiate ceasefire', { war: w.id })}${actBtn('supportReq', null, 'Request ally support', { war: w.id })}${!w.lead.includes(pl) ? actBtn('withdrawWar', null, 'Withdraw from war', { war: w.id }, 'ghost') : ''}</div>` : ''}</div>`; }).join('') : '<small>No active wars.</small>'}</div>
  <div class="panel"><h3>Strategic regions</h3><div class="grid g2">${REGIONS.map(r => { const o = S.regions[r.id], tot = Object.values(r.interested.length ? o : {}).reduce((a, b) => a + b, 0) || 1, top = Object.keys(o).sort((a, b) => o[b] - o[a]).slice(0, 4); return `<div><b>${r.name}</b> <small>${r.desc}</small>${top.map(k => `<div class="stat"><span>${k}</span><b>${f0(o[k] / tot * 100)}%</b></div>`).join('')}${r.interested.includes(pl) ? `<div style="margin-top:4px">${actBtn('deploy', null, 'Deploy forces', { region: r.id })}</div>` : '<small>Not within your sphere of interest.</small>'}</div>`; }).join('')}</div></div>
  <div class="panel"><h3>World military ranking (estimates)</h3><table><tr><th>#</th><th>Country</th><th>Strength</th><th>Alert</th></tr>${rows.slice(0, 12).map((i, k) => `<tr class="row" data-act="country" data-id="${i}"><td>${k + 1}</td><td>${flag(i, 20)} ${N(i)}</td><td>${fuzz(i, strength(C(i)), 'r')}</td><td>${intelQuality(i) > .5 ? ['Normal', 'Elevated', 'Mobilised'][C(i).alert] : '?'}</td></tr>`).join('')}</table></div>`;
};
VIEWS.domestic = () => {
  const c = C(S.player), p = c.pol, p0 = c.pol0;
  return `<h2>Domestic Policy</h2><div class="panel"><h3>Budget levers \u2014 changes take effect immediately</h3>${Object.keys(POLICY).map(k => { const P = POLICY[k], r = polRange(c, k), d = p[k] - p0[k]; return `<div class="pol"><div><b>${P.name}</b><br><small>${P.unit}; baseline ${f1(p0[k])}</small></div><div class="fx"><em>+ ${P.pros}</em><br><u>\u2212 ${P.cons}</u></div><div class="ctl"><button class="btn sm ghost" data-act="policy" data-k="${k}" data-d="-1" ${p[k] <= r[0] ? 'disabled' : ''}>\u2212</button><b>${f1(p[k])}${k === 'tax' ? '%' : ''}<br><small class="${d > 0 ? (k === 'tax' ? 'neg' : 'pos') : d < 0 ? (k === 'tax' ? 'pos' : 'neg') : ''}">${d ? sgn(d, 2) : 'baseline'}</small></b><button class="btn sm ghost" data-act="policy" data-k="${k}" data-d="1" ${p[k] >= r[1] ? 'disabled' : ''}>+</button></div></div>`; }).join('')}
  <div style="margin-top:10px">${stat('Monthly balance', (c.balance >= 0 ? '+' : '\u2212') + fmtB(Math.abs(c.balance)), c.balance >= 0 ? 'pos' : 'neg')}${stat('Long-term growth capital', sgn(c.lt, 2) + ' pts')}${stat('Green capital', f1(c.green))}</div></div>
  <div class="panel"><h3>Reforms \u2014 queued, cost paid from the treasury</h3>${REFORMS.filter(r => r.id !== 'defence').map(r => { const cd = (c.cool['reform_' + r.id] || -1) - S.turn; return `<div class="pol"><div><b>${r.name}</b><br><small>Cost ${fmtB(c.gdp * r.cost / 100)}</small></div><div class="fx"><em>+ ${r.pros}</em><br><u>\u2212 ${r.cons}</u></div><div class="ctl">${cd > 0 ? `<small>Active ${cd} mo</small>` : actBtn('reform', null, 'Enact', { reform: r.id })}</div></div>`; }).join('')}</div>`;
};
VIEWS.intel = () => {
  const pl = S.player; intelId = intelId || IDS.find(i => i !== pl);
  const id = intelId, c = C(id), q = intelQuality(id), rec = c.recent.filter(r => r.seen).slice(0, 8);
  const top = (f, n) => IDS.filter(o => o !== id).sort(f).slice(0, n);
  return `<h2>Intelligence \u2014 Country Reports</h2><div class="grid" style="grid-template-columns:230px 1fr"><div class="panel" style="padding:6px;max-height:75vh;overflow:auto">${IDS.filter(i => i !== pl).map(i => `<div class="row" style="padding:5px 8px;cursor:pointer;${i === id ? 'background:#ffffff12' : ''}" data-act="intelsel" data-id="${i}">${flag(i, 20)} ${N(i)}</div>`).join('')}</div>
  <div><div class="panel"><div style="display:flex;gap:12px;align-items:center;margin-bottom:6px">${flag(id, 48)}<div><h2 style="margin:0">${N(id)}</h2><small>Intelligence quality: ${f0(q * 100)}% \u00b7 ${q < .5 ? 'figures are estimates' : 'good visibility'}</small></div></div>
  <div class="grid g2"><div><h3>Economy (public)</h3>${stat('GDP', fmtB(c.gdp))}${stat('Growth', sgn(c.growth) + '%', c.growth >= 0 ? 'pos' : 'neg')}${stat('Inflation', pc(c.infl))}${stat('Unemployment', pc(c.unemp))}${stat('Debt/GDP', f0(c.debt / c.gdp * 100) + '%')}${stat('Trade partners', agrOf('trade', id).length)}</div>
  <div><h3>Security & politics</h3>${stat('Military strength', fuzz(id, strength(c), 'm'))}${stat('Equipment', fuzz(id, c.equip, 'e'))}${stat('Technology', fuzz(id, c.tech, 't'))}${stat('Readiness', fuzz(id, c.ready, 'r'))}${stat('Stability', fuzz(id, c.stab, 's'))}${stat('Government approval', fuzz(id, c.approval, 'a'))}${stat('Defence spending', q > .45 ? pc(c.pol.mil) + ' of GDP' : '~' + f1(c.pol.mil * (.8 + hash(id) % 40 / 100)) + '% of GDP')}</div></div></div>
  <div class="grid g2"><div class="panel"><h3>Diplomacy</h3>${stat('Foreign policy posture', q > .5 ? c.pers : 'Unclear')}${stat('Influence', f0(c.dip))}${stat('Their view of you', relLabel(R(id, pl)))}<div style="margin-top:6px"><small>Closest partners:</small><br>${top((a, b) => R(id, b) - R(id, a), 4).map(o => `<span class="chip ally">${o} ${Math.round(R(id, o))}</span>`).join('')}</div><div><small>Main rivals:</small><br>${top((a, b) => R(id, a) - R(id, b), 3).map(o => `<span class="chip war">${o} ${Math.round(R(id, o))}</span>`).join('')}</div><div style="margin-top:4px"><small>Alliances:</small> ${S.alliances.filter(a => a.members.includes(id)).map(a => `<span class="chip ally">${esc(a.name)}</span>`).join('') || '<small>none</small>'}</div></div>
  <div class="panel"><h3>Assessment of intentions</h3><p style="margin:0 0 8px">${!c.intent ? 'Analysts see no clear initiative.' : q > .6 ? `Most likely current priority: <b>${esc(c.intent.label)}</b>.` : q > .4 ? `Analysts believe ${N(id)} is mostly occupied with ${c.intent.cat === 'foreign' ? 'foreign affairs' : 'internal matters'}. Details are uncertain.` : 'We have too little visibility to judge. Strategic intentions remain unknown.'}</p><small>Improve intelligence by raising diplomatic influence, signing trade and defence agreements, and allying.</small><h3 style="margin-top:10px">Observed recent actions</h3>${rec.length ? rec.map(r => `<div style="font-size:12px;margin-bottom:3px"><span class="mute">${dateStr(r.t)}</span> ${esc(r.txt)}</div>`).join('') : '<small>Nothing observed.</small>'}</div></div>
  <button class="btn sm" data-act="country" data-id="${id}">Open diplomatic options</button></div></div>`;
};
VIEWS.news = () => {
  const pl = S.player, f = { all: () => true, major: n => n.imp >= 3, diplomatic: n => n.cat === 'diplomatic', military: n => n.cat === 'military', economic: n => n.cat === 'economic', domestic: n => n.cat === 'domestic' || n.cat === 'event', mine: n => n.ids.includes(pl) };
  return `<h2>Global News</h2><div class="filters">${[['all', 'All'], ['major', 'Major'], ['diplomatic', 'Diplomatic'], ['military', 'Military'], ['economic', 'Economic'], ['domestic', 'Domestic & events'], ['mine', 'Involving you']].map(x => `<button class="btn sm ${newsFilter === x[0] ? 'on' : 'ghost'}" data-act="nfilter" data-f="${x[0]}">${x[1]}</button>`).join('')}</div>${visNews().filter(f[newsFilter]).slice(0, 80).map(newsItem).join('') || '<small>No news matches.</small>'}`;
};
VIEWS.history = () => {
  const pl = S.player, c = C(pl), byYear = {}; S.history.forEach(h => { const y = 2027 + Math.floor(h.t / 12); (byYear[y] = byYear[y] || []).push(h); });
  const rank = f => IDS.slice().sort((a, b) => f(C(b)) - f(C(a))).indexOf(pl) + 1;
  return `<h2>History</h2><div class="grid g2"><div class="panel"><h3>Your standing</h3>${stat('Years in office', f1(S.turn / 12))}${stat('GDP rank', '#' + rank(x => x.gdp))}${stat('Military rank', '#' + rank(strength))}${stat('Influence rank', '#' + rank(x => x.dip))}${stat('World GDP share', pc(c.gdp / worldGdp() * 100))}</div>
  <div class="panel"><h3>Wars of this era</h3>${S.pastWars.length ? S.pastWars.slice().reverse().map(w => `<div><b>${esc(w.name)}</b> <small>${dateStr(w.start)} \u2013 ${dateStr(w.end)} \u00b7 ${w.result === 'draw' ? 'ceasefire' : (w.result === 'A' ? w.A[0] : w.B[0]) + ' prevailed'}</small></div>`).join('') : '<small>No wars have ended yet.</small>'}</div></div>
  <div class="panel"><h3>Timeline of important events</h3>${Object.keys(byYear).sort((a, b) => b - a).map(y => `<h3 style="margin-top:10px;color:var(--gold)">${y}</h3>${byYear[y].slice(0, 60).map(h => `<div class="news ${h.cat} imp3" style="cursor:default"><span class="d">${MONTHS[h.t % 12].slice(0, 3)}</span>${esc(h.txt)}</div>`).join('')}`).join('') || '<small>History is just beginning.</small>'}</div>`;
};

/* ---------- modals ---------- */
function summaryModal(s) {
  const d = s.deltas, chip = (l, v, u, inv) => `<span class="delta ${(inv ? -v : v) >= 0.05 ? 'pos' : (inv ? -v : v) <= -0.05 ? 'neg' : ''}">${l} ${sgn(v, 1)}${u}</span>`;
  const it = x => `<div class="news ${x.cat} imp${x.imp}" style="cursor:default"><span class="t">${esc(x.txt)}</span>${x.reason ? `<div class="why">${esc(x.reason)}</div>` : ''}</div>`;
  modal('Month summary \u2014 ' + s.date, `${chip('GDP', d.gdp, '%')}${chip('Stability', d.stab, '')}${chip('Approval', d.appr, '')}${chip('Military', d.mil, '')}${chip('Influence', d.dip, '')}<span class="delta">Treasury ${d.tre >= 0 ? '+' : '\u2212'}${fmtB(Math.abs(d.tre))}</span>
  <h3 style="margin-top:12px">Involving ${N(S.player)}</h3>${s.mine.length ? s.mine.map(it).join('') : '<small>A quiet month for your government.</small>'}<h3 style="margin-top:12px">Around the world</h3>${s.world.length ? s.world.map(it).join('') : '<small>Nothing major.</small>'}${S.inbox.length ? `<p class="gld" style="margin-top:10px">You have ${S.inbox.length} message(s) awaiting a decision (right-hand panel).</p>` : ''}`, '<button class="btn gold" data-act="close">Continue</button>', true);
}
function newsModal(id) {
  const n = S.news.find(x => x.id === id); if (!n) return;
  modal('News item', `<div class="news ${n.cat} imp${n.imp}" style="cursor:default"><span class="d">${dateStr(n.t)}</span><span class="t">${esc(n.txt)}</span></div>${n.reason ? `<h3>Why it happened</h3><p>${esc(n.reason)}</p>` : ''}<h3>Countries involved</h3><div>${[...new Set(n.ids)].filter(i => S.c[i]).map(i => `<div style="margin:4px 0">${cLink(i)} <small>${relLabel(R(i, S.player) || 0)} toward you \u00b7 GDP ${fmtB(C(i).gdp)}</small></div>`).join('') || '<small>Global event.</small>'}</div>`, '<button class="btn ghost" data-act="close">Close</button>');
}
function profileModal(id) { modal(N(id), profileHTML(id), '<button class="btn ghost" data-act="close">Close</button>'); }
function warConfirm(id) {
  const pl = S.player, a = C(pl), t = C(id), mine = combat(a) + bloc(pl, .45), their = combat(t) + bloc(id, .6);
  modal('Declare war on ' + N(id) + '?', `<p>${flag(id, 28)} War is not a button that hands you territory. Expect: economic disruption, war costs, exhaustion, condemnation from much of the world, and risk to your own stability.</p>${stat('Rough balance of power (with allies)', (mine / (their + 1)).toFixed(2) + ' : 1')}${stat('Their allies', alliesOf(id).map(i => i).join(', ') || 'none')}${stat('Their view of you', relLabel(R(id, pl)))}${stat('Your reputation', f0(a.rep))}${stat('Reach', reach(pl, id) ? 'In range' : 'Out of range')}<small>The declaration takes effect when you end the turn.</small>`, `<button class="btn ghost" data-act="close">Cancel</button><button class="btn danger" data-act="declare" data-id="${id}">Queue declaration of war</button>`);
}
function showGameOver() { if ($('#modal').dataset.over) return; modal('Your time in office has ended', `<p>${esc(S.gameOver.text)}</p><p class="mute">${dateStr()} \u2014 you led ${N(S.player)} for ${f1(S.turn / 12)} years. GDP finished at ${fmtB(C(S.player).gdp)}.</p>`, MP.active ? '<button class="btn gold" data-act="spectate">Keep watching the world</button><button class="btn ghost" data-act="newgame2">Leave game</button>' : '<button class="btn gold" data-act="newgame2">Start a new game</button>'); $('#modal').dataset.over = '1'; }

/* ---------- events ---------- */
const H = {
  choose: d => { if (MP.mode === 'multi') return MP.assign(d.id); chosen = d.id; renderSelect(); },
  begin: () => { const sv = $('#seed').value.trim(); startGame(chosen, sv ? parseInt(sv.replace(/\D/g, '')) || hash(sv) : undefined); },
  continue: () => { if (load()) { tab = 'overview'; MP.afterLoad(); showGame(); } else toast('No saved game found.'); },
  tab: d => { tab = d.t; render(); },
  close: () => closeModal(),
  country: d => profileModal(d.id), mapsel: d => { selId = d.id; render(); },
  layer: d => { mapLayer = d.l; render(); }, intelsel: d => { intelId = d.id; render(); }, nfilter: d => { newsFilter = d.f; render(); },
  news: d => newsModal(+d.id),
  queue: (d, el) => { const r = ACT.queue(d.type, d.to || null, JSON.parse(d.opts || '{}')); if (r.err) toast(r.err); else if (r.item) { toast('Queued: ' + r.item.label); renderSide(); } else toast('Order sent to the host\u2026'); },
  unqueue: d => { ACT.unqueue(+d.id); renderSide(); },
  policy: d => { const c = C(S.player), P = POLICY[d.k]; ACT.policy(d.k, c.pol[d.k] + (+d.d) * P.step); render(); },
  alert: d => { ACT.alert(+d.l); render(); },
  inbox: d => { ACT.inbox(+d.id, d.c); render(); },
  warconfirm: d => { closeModal(); warConfirm(d.id); },
  warpick: () => { const v = $('#warsel'); if (v && v.value) warConfirm(v.value); else toast('No targets within reach.'); },
  declare: d => { const r = ACT.queue('war', d.id, {}); closeModal(); toast(r.err || 'War declaration queued.'); render(); },
  endturn: () => ACT.endturn(),
  save: () => MP.role === 'guest' ? toast('Only the host can save.') : toast(save() ? 'Game saved.' : 'Could not save (storage unavailable).'),
  loadgame: () => { if (MP.role === 'guest') return toast('Only the host can load.'); if (!hasSave()) return toast('No saved game.'); modal('Load saved game?', '<p>Unsaved progress in this session will be lost.</p>', '<button class="btn ghost" data-act="close">Cancel</button><button class="btn" data-act="doload">Load</button>'); },
  doload: () => { closeModal(); $('#modal').dataset.over = ''; if (load()) { MP.afterLoad(); render(); toast('Game loaded.'); } },
  newgame: () => modal('Start a new game?', '<p>Your autosave stays until you begin a new game.</p>', '<button class="btn ghost" data-act="close">Cancel</button><button class="btn" data-act="newgame2">Choose a country</button>'),
  newgame2: () => { closeModal(); $('#modal').dataset.over = ''; showSelect(); },
  reset: () => MP.role === 'guest' ? toast('Only the host can reset.') : modal('Reset the game?', '<p>This deletes your saved game permanently and returns to the country selection screen.</p>', '<button class="btn ghost" data-act="close">Cancel</button><button class="btn danger" data-act="doreset">Delete save and reset</button>'),
  doreset: () => { wipeSave(); S = null; closeModal(); $('#modal').dataset.over = ''; showSelect(); }
};
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el) return; const f = H[el.dataset.act]; if (f) f(el.dataset, el, e); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').dataset.over) closeModal(); });
window.addEventListener('DOMContentLoaded', renderSelect);
