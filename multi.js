'use strict';
/* WORLD ORDER — multiplayer layer.
   • Hot-seat: several humans share one computer and take turns (a "pass the device" screen hides each player's information).
   • Online: other humans join from their own computers over a direct peer-to-peer (WebRTC) connection. There is no game server:
     the host computer runs the one shared world; guests send orders to it and receive the updated world.
     Players swap two copy-and-paste connection codes to link up (a public STUN server is only used to find a route between the computers). */
const MP = { mode: 'single', active: false, role: null, local: [], queue: [], peers: {}, mySeat: null, setup: null, unseen: {}, spectate: {}, notified: {}, mid: 0, pc: null, ch: null, bt: null };
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
const dec = s => JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/\s+/g, '')))));
const waitIce = pc => new Promise(res => { if (pc.iceGatheringState === 'complete') return res(); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') res(); }); setTimeout(res, 5000); });
function sendBig(ch, obj) { if (!ch || ch.readyState !== 'open') return false; const str = JSON.stringify(obj), id = ++MP.mid, n = Math.max(1, Math.ceil(str.length / 14000)); for (let i = 0; i < n; i++) ch.send(JSON.stringify({ c: id, i, n, d: str.slice(i * 14000, (i + 1) * 14000) })); return true; }
function makeReceiver(cb) { const bufs = {}; return ev => { const m = JSON.parse(ev.data), b = bufs[m.c] || (bufs[m.c] = { n: m.n, p: [], k: 0 }); b.p[m.i] = m.d; if (++b.k === b.n) { delete bufs[m.c]; cb(JSON.parse(b.p.join(''))); } }; }

/* ---------- order dispatch: local engine call, or message to the host when this computer is a guest ---------- */
const ACT = {
  queue(type, to, opts) { if (MP.role === 'guest') { MP.send({ t: 'op', op: 'queue', a: [type, to, opts || {}] }); return { sent: true }; } const r = queueAction(type, to, opts); MP.changed(); return r; },
  unqueue(id) { if (MP.role === 'guest') return MP.send({ t: 'op', op: 'unqueue', a: [id] }); cancelPending(id); MP.changed(); },
  policy(k, v) { if (MP.role === 'guest') return MP.send({ t: 'op', op: 'policy', a: [k, v] }); setPolicy(S.player, k, v); MP.changed(); },
  alert(l) { if (MP.role === 'guest') return MP.send({ t: 'op', op: 'alert', a: [l] }); setAlert(S.player, l); MP.changed(); },
  inbox(id, c) { if (MP.role === 'guest') return MP.send({ t: 'op', op: 'inbox', a: [id, c] }); answerInbox(id, c); MP.changed(); },
  endturn() {
    if (!MP.active) { if (S.gameOver) return; const s = endTurn(); render(); if (s && !S.gameOver) summaryModal(s); return; }
    if (S.gameOver || S.ready.includes(S.player)) return;
    if (MP.role === 'guest') { S.ready.push(S.player); MP.send({ t: 'ready' }); render(); return; }
    S.ready.push(S.player); MP.advance(true);
  }
};
MP.send = m => sendBig(MP.ch, m);
MP.changed = () => { if (MP.role !== 'host' || !Object.keys(MP.peers).length) return; clearTimeout(MP.bt); MP.bt = setTimeout(MP.broadcastNow, 150); };
function snapshotFor(seat) { const real = S; try { S = JSON.parse(JSON.stringify(real)); useSeat(seat); S.seats = {}; S.news = S.news.filter(n => !n.hidden).slice(0, 150); S.history = S.history.slice(0, 120); return JSON.stringify(S); } finally { S = real; } }
MP.broadcastNow = () => { if (!S) return; Object.keys(MP.peers).forEach(seat => { const p = MP.peers[seat]; if (p.ready) sendBig(p.ch, { t: 'state', seat, state: snapshotFor(seat) }); }); };

/* ---------- turn flow ---------- */
MP.advance = fromLocal => {
  const pend = S.humans.filter(h => !S.ready.includes(h));
  if (!pend.length) return MP.runMonth();
  if (fromLocal && MP.queue.length) return MP.curtain(MP.queue.shift());
  MP.changed(); render();
};
MP.runMonth = () => {
  endTurn(); MP.unseen = {}; S.humans.forEach(h => MP.unseen[h] = true);
  const loc = MP.local.filter(h => S.humans.includes(h) || (S.out[h] && !MP.notified[h]));
  loc.forEach(h => { if (S.out[h]) MP.notified[h] = true; });
  MP.queue = loc.slice(); const first = MP.queue.shift();
  MP.broadcastNow();
  if (!first) return render();
  if (MP.local.length > 1) MP.curtain(first); else { useSeat(first); render(); MP.showSummary(); }
};
MP.showSummary = () => { if (MP.unseen[S.player]) { delete MP.unseen[S.player]; if (!S.gameOver && S.lastSummary) summaryModal(S.lastSummary); } };
MP.curtain = seat => { const nm = S.names[seat] || seat, el = $('#curtain'); closeModal(); el.innerHTML = `<div class="cbox"><h2>Pass the device to ${esc(nm)}</h2><p style="font-size:16px">${flag(seat, 44)} &nbsp;${N(seat)}</p><p class="mute">Make sure the previous player can no longer see the screen.</p><button class="btn gold" style="padding:10px 18px;font-size:15px" data-act="curtainok" data-id="${seat}">I am ${esc(nm)} \u2014 continue</button></div>`; el.hidden = false; };
MP.endHTML = () => {
  const me = S.player, ready = S.ready.includes(me), dead = S.humans.indexOf(me) < 0;
  const list = S.humans.map(h => { const p = MP.peers[h], off = p && !p.ready; return `<div class="rd"><span class="${S.ready.includes(h) ? 'pos' : 'mute'}">${S.ready.includes(h) ? '\u2714' : '\u2026'}</span> ${esc(S.names[h] || h)} <small>${N(h)}${h === me ? ' (you)' : ''}${off ? ' \u00b7 <span class="neg">offline</span> <a class="gld" style="cursor:pointer" data-act="takeover" data-id="' + h + '">take over here</a>' : ''}</small></div>`; }).join('');
  const btn = dead && MP.role === 'host' && MP.queue.length ? '<button class="btn" data-act="passnext">Pass to next player</button>' : `<button class="btn" data-act="endturn" ${S.gameOver || ready ? 'disabled' : ''}>${ready ? 'Waiting for other players\u2026' : 'End turn \u2014 ' + dateStr()}</button>`;
  return `<div style="margin-bottom:8px;font-size:12px">${list}</div>${btn}`;
};

/* ---------- host: setup screen ---------- */
MP.initSetup = () => { if (!MP.setup) MP.setup = { seats: [{ name: 'Player 1', country: null, ctl: 'local' }, { name: 'Player 2', country: null, ctl: 'local' }], sel: 0 }; };
MP.takenBy = id => { const s = MP.setup && MP.setup.seats.find(x => x.country === id); return s ? s.name : null; };
MP.setupHTML = () => {
  const st = MP.setup;
  return `<h2>Multiplayer</h2><p class="mute">Each player leads a different country. Select a seat, then click a country card. A seat marked <b>Remote</b> is played from another computer.</p>` +
    st.seats.map((s, i) => `<div class="seat ${st.sel === i ? 'on' : ''}" data-act="seatsel" data-i="${i}"><div class="q"><input data-ch="seatname" data-i="${i}" value="${esc(s.name)}" maxlength="18"><select data-ch="seatctl" data-i="${i}"><option value="local" ${s.ctl === 'local' ? 'selected' : ''}>This computer</option><option value="remote" ${s.ctl === 'remote' ? 'selected' : ''}>Remote computer</option></select></div><div style="margin-top:6px;display:flex;justify-content:space-between;align-items:center"><span>${s.country ? flag(s.country, 24) + ' ' + N(s.country) : '<small>Click a country card\u2026</small>'}</span>${st.seats.length > 2 ? `<button class="btn sm ghost" data-act="delseat" data-i="${i}">Remove</button>` : ''}</div></div>`).join('') +
    `<div class="actgrid" style="margin:10px 0">${st.seats.length < 6 ? '<button class="btn sm ghost" data-act="addseat">+ Add player</button>' : ''}</div>
    <p class="mute" style="font-size:12px">Shared computer: players take turns behind a \u201cpass the device\u201d screen. Remote: you exchange two connection codes; no server is needed.</p>
    <button class="btn gold" style="width:100%;padding:11px;font-size:15px" data-act="mpstart">Start multiplayer game</button>`;
};
MP.assign = id => { const st = MP.setup; if (MP.takenBy(id) && st.seats[st.sel].country !== id) return toast(N(id) + ' is already taken by ' + MP.takenBy(id) + '.'); st.seats[st.sel].country = id; const nx = st.seats.findIndex(s => !s.country); if (nx >= 0) st.sel = nx; renderSelect(); };
MP.validate = () => { const st = MP.setup; if (st.seats.some(s => !s.country)) { toast('Every player needs a country.'); return false; } if (!st.seats.some(s => s.ctl === 'local')) { toast('At least one seat must be on this computer (the host).'); return false; } return true; };
MP.begin = () => {
  const st = MP.setup, sv = $('#seed').value.trim(), seed = sv ? parseInt(sv.replace(/\D/g, '')) || hash(sv) : undefined;
  const pids = st.seats.map(s => s.country); newGame(pids, seed); st.seats.forEach(s => S.names[s.country] = s.name);
  MP.active = true; MP.role = 'host'; MP.local = st.seats.filter(s => s.ctl === 'local').map(s => s.country);
  Object.keys(MP.peers).forEach(k => { if (!st.seats.find(s => s.country === k && s.ctl === 'remote')) delete MP.peers[k]; });
  useSeat(MP.local[0]); MP.queue = MP.local.slice(1); MP.unseen = {}; MP.spectate = {}; MP.notified = {}; S.ready = [];
  closeModal(); tab = 'overview'; selId = null; intelId = null; showGame(); save(); MP.broadcastNow();
};
MP.inviteModal = () => {
  const rem = MP.setup.seats.filter(s => s.ctl === 'remote');
  modal('Invite remote players', `<p class="mute">For each remote player: 1) press <b>Create invite</b> and send them the code (chat, email\u2026). 2) They open the game, choose <b>Join online game</b>, paste it, and send you back a reply code. 3) Paste their reply here and press <b>Connect</b>. The first connection can take a few seconds. Both computers need internet access unless they share a local network.</p>` +
    rem.map(s => `<div class="panel"><div class="q"><b>${flag(s.country, 22)} ${esc(s.name)} <small>(${N(s.country)})</small></b><span id="st-${s.country}" class="mute">Not connected</span></div>
    <div class="pick"><button class="btn sm" data-act="mkinvite" data-s="${s.country}">Create invite</button><button class="btn sm ghost" data-act="copyel" data-e="inv-${s.country}">Copy</button></div>
    <textarea id="inv-${s.country}" rows="2" readonly style="width:100%;margin-top:6px;font-size:11px;background:var(--bg2);color:var(--text);border:1px solid var(--line)"></textarea>
    <small>Their reply code:</small><textarea id="rep-${s.country}" rows="2" style="width:100%;font-size:11px;background:var(--bg2);color:var(--text);border:1px solid var(--line)"></textarea>
    <button class="btn sm" data-act="mpconnect" data-s="${s.country}" style="margin-top:4px">Connect</button></div>`).join(''),
    '<button class="btn ghost" data-act="close">Cancel</button><button class="btn gold" id="mpbegin" data-act="mpbegin" disabled>Start game</button>', true);
  MP.checkReady();
};
MP.status = (seat, txt, ok) => { const e = $('#st-' + seat); if (e) { e.textContent = txt; e.className = ok ? 'pos' : 'mute'; } };
MP.checkReady = () => { const b = $('#mpbegin'); if (!b || !MP.setup) return; b.disabled = !MP.setup.seats.filter(s => s.ctl === 'remote').every(s => MP.peers[s.country] && MP.peers[s.country].ready); };
function wireHost(seat, P) {
  P.ch.onopen = () => { P.ready = true; MP.status(seat, 'Connected \u2714', true); MP.checkReady(); if (MP.active) { MP.broadcastNow(); render(); } };
  P.ch.onclose = () => { P.ready = false; MP.status(seat, 'Disconnected'); MP.checkReady(); if (MP.active) { toast((S.names[seat] || seat) + ' disconnected.'); render(); } };
  P.ch.onmessage = makeReceiver(m => MP.hostMsg(seat, m));
  P.pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(P.pc.connectionState)) { P.ready = false; MP.status(seat, 'Connection failed \u2014 create a new invite'); MP.checkReady(); } };
}
MP.hostMsg = (seat, m) => {
  if (!S || !MP.active || !S.humans.includes(seat)) return;
  if (m.t === 'op') {
    let res = null; const a = m.a || [];
    withSeat(seat, () => { if (m.op === 'queue') res = queueAction(a[0], a[1], a[2]); else if (m.op === 'unqueue') cancelPending(a[0]); else if (m.op === 'policy' && POLICY[a[0]]) setPolicy(seat, a[0], +a[1]); else if (m.op === 'alert') setAlert(seat, clamp(+a[0] | 0, 0, 2)); else if (m.op === 'inbox') answerInbox(a[0], a[1]); });
    sendBig(MP.peers[seat].ch, { t: 'res', err: res && res.err || null }); MP.changed(); render();
  } else if (m.t === 'ready') { if (!S.ready.includes(seat)) { S.ready.push(seat); MP.advance(false); } }
};
MP.afterLoad = () => { MP.reset(true); if (S.humans.length > 1) { MP.active = true; MP.role = 'host'; MP.local = S.humans.slice(); if (S.humans.indexOf(S.player) < 0) useSeat(S.humans[0]); MP.queue = MP.local.filter(h => h !== S.player && !S.ready.includes(h)); } };
MP.reset = keepMode => { Object.values(MP.peers).forEach(p => { try { p.pc.close(); } catch (e) { } }); try { if (MP.pc) MP.pc.close(); } catch (e) { } MP.peers = {}; MP.pc = null; MP.ch = null; MP.active = false; MP.role = null; MP.local = []; MP.queue = []; MP.unseen = {}; MP.spectate = {}; MP.notified = {}; MP.mySeat = null; };

/* ---------- guest ---------- */
MP.joinModal = () => modal('Join an online game', `<p class="mute">Paste the invite code the host sent you, press <b>Create reply</b>, then send the reply code back to the host. Keep this page open until the game begins.</p>
  <small>Invite code from the host:</small><textarea id="join-in" rows="3" style="width:100%;font-size:11px;background:var(--bg2);color:var(--text);border:1px solid var(--line)"></textarea>
  <div class="pick"><button class="btn sm" data-act="mkreply">Create reply</button><button class="btn sm ghost" data-act="copyel" data-e="join-out">Copy reply</button><span id="join-st" class="mute"></span></div>
  <textarea id="join-out" rows="3" readonly style="width:100%;margin-top:6px;font-size:11px;background:var(--bg2);color:var(--text);border:1px solid var(--line)"></textarea>`, '<button class="btn ghost" data-act="leavejoin">Cancel</button>');
MP.guestMsg = m => {
  if (m.t === 'state') {
    const first = !MP.active, prevTurn = S && MP.active ? S.turn : -1;
    S = JSON.parse(m.state); MP.mySeat = m.seat; S.player = m.seat; MP.active = true; MP.role = 'guest';
    if (first) { closeModal(); tab = 'overview'; selId = null; intelId = null; showGame(); } else render();
    if (!first && S.turn !== prevTurn && S.lastSummary && !S.gameOver) summaryModal(S.lastSummary);
  } else if (m.t === 'res') { if (m.err) toast(m.err); else toast('Order accepted by the host.'); }
};

/* ---------- handlers ---------- */
Object.assign(H, {
  mode: d => { MP.mode = d.m; if (d.m === 'multi') MP.initSetup(); renderSelect(); },
  seatsel: (d, el, e) => { if (e && e.target.closest('input,select,button')) return; MP.setup.sel = +d.i; renderSelect(); },
  addseat: () => { const st = MP.setup; if (st.seats.length < 6) st.seats.push({ name: 'Player ' + (st.seats.length + 1), country: null, ctl: 'local' }); renderSelect(); },
  delseat: d => { const st = MP.setup; st.seats.splice(+d.i, 1); st.sel = Math.min(st.sel, st.seats.length - 1); renderSelect(); },
  mpstart: () => { if (!MP.validate()) return; if (MP.setup.seats.some(s => s.ctl === 'remote')) MP.inviteModal(); else MP.begin(); },
  mpbegin: () => MP.begin(),
  mkinvite: async d => {
    const seat = d.s, s = MP.setup.seats.find(x => x.country === seat); try {
      if (MP.peers[seat]) { try { MP.peers[seat].pc.close(); } catch (e) { } } MP.status(seat, 'Creating invite\u2026');
      const pc = new RTCPeerConnection(ICE), ch = pc.createDataChannel('wo'), P = MP.peers[seat] = { pc, ch, ready: false }; wireHost(seat, P);
      await pc.setLocalDescription(await pc.createOffer()); await waitIce(pc);
      $('#inv-' + seat).value = enc({ seat, name: s.name, d: pc.localDescription }); MP.status(seat, 'Invite ready \u2014 send it, then paste the reply');
    } catch (e) { MP.status(seat, 'Error: ' + e.message); }
  },
  mpconnect: async d => { const seat = d.s, P = MP.peers[seat]; try { if (!P) return MP.status(seat, 'Create an invite first'); const r = dec($('#rep-' + seat).value); await P.pc.setRemoteDescription(r.d); MP.status(seat, 'Connecting\u2026'); } catch (e) { MP.status(seat, 'Invalid reply code'); } },
  copyel: d => { const e = $('#' + d.e); if (!e || !e.value) return toast('Nothing to copy yet.'); e.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (x) { } if (!ok && navigator.clipboard) navigator.clipboard.writeText(e.value); toast('Copied.'); },
  joinui: () => MP.joinModal(),
  leavejoin: () => { MP.reset(); closeModal(); },
  mkreply: async () => {
    const st = t => { const e = $('#join-st'); if (e) e.textContent = t; };
    try {
      const inv = dec($('#join-in').value); MP.reset(); const pc = new RTCPeerConnection(ICE); MP.pc = pc;
      pc.ondatachannel = e => { MP.ch = e.channel; MP.ch.onmessage = makeReceiver(MP.guestMsg); MP.ch.onopen = () => st('Connected \u2714 \u2014 waiting for the host to start\u2026'); MP.ch.onclose = () => { if (MP.role === 'guest') toast('Lost connection to the host.'); }; };
      await pc.setRemoteDescription(inv.d); await pc.setLocalDescription(await pc.createAnswer()); await waitIce(pc);
      $('#join-out').value = enc({ d: pc.localDescription }); st('Reply ready \u2014 send it to the host');
    } catch (e) { st('Invalid invite code'); }
  },
  curtainok: d => { $('#curtain').hidden = true; useSeat(d.id); render(); MP.showSummary(); },
  passnext: () => { if (MP.queue.length) MP.curtain(MP.queue.shift()); },
  takeover: d => { const p = MP.peers[d.id]; if (p) { try { p.pc.close(); } catch (e) { } delete MP.peers[d.id]; } if (!MP.local.includes(d.id)) MP.local.push(d.id); if (!S.ready.includes(d.id)) MP.queue.push(d.id); toast('You now control ' + N(d.id) + ' on this computer.'); render(); },
  spectate: () => { MP.spectate[S.player] = true; closeModal(); $('#modal').dataset.over = ''; render(); }
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-ch]'); if (!el || !MP.setup) return; const s = MP.setup.seats[+el.dataset.i]; if (!s) return;
  if (el.dataset.ch === 'seatname') s.name = el.value.trim() || s.name; else if (el.dataset.ch === 'seatctl') { s.ctl = el.value; renderSelect(); }
});
