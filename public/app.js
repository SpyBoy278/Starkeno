// Fast Keno frontend
(function () {
  'use strict';

  // ---------- Telegram WebApp init ----------
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    try {
      tg.ready();
      tg.expand();
      tg.setHeaderColor('#0a1410');
      tg.setBackgroundColor('#0a1410');
    } catch (e) { /* ignore */ }
  }

  const tgInitData = tg && tg.initData ? tg.initData : '';

  // ---------- State ----------
  const state = {
    me: null,
    draw: null,
    drawIntervalMs: 180000,
    picked: new Set(),
    bet: 2,
    payouts: null,
    feed: [],
    tickets: [],
    draws: [],
  };

  // ---------- API helpers ----------
  async function api(path, opts = {}) {
    const headers = Object.assign(
      { 'Content-Type': 'application/json' },
      tgInitData ? { 'X-Telegram-Init-Data': tgInitData } : {},
      opts.headers || {}
    );
    // Dev fallback: if no initData, allow X-Dev-User-Id from localStorage
    if (!tgInitData) {
      let devId = localStorage.getItem('dev_user_id');
      if (!devId) { devId = String(Math.floor(100000000 + Math.random() * 900000000)); localStorage.setItem('dev_user_id', devId); }
      headers['X-Dev-User-Id'] = devId;
      headers['X-Dev-First-Name'] = localStorage.getItem('dev_first_name') || 'Player';
      headers['X-Dev-Username'] = 'dev' + devId;
    }
    const res = await fetch(path, Object.assign({}, opts, { headers }));
    if (!res.ok) {
      let body = {};
      try { body = await res.json(); } catch (e) { /* ignore */ }
      const err = new Error(body.error || ('HTTP ' + res.status));
      err.body = body; err.status = res.status;
      throw err;
    }
    return res.json();
  }

  // ---------- DOM helpers ----------
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const el = (tag, props = {}, children = []) => {
    const n = document.createElement(tag);
    for (const k in props) {
      if (k === 'class') n.className = props[k];
      else if (k === 'style') Object.assign(n.style, props[k]);
      else if (k.startsWith('on') && typeof props[k] === 'function') n.addEventListener(k.slice(2).toLowerCase(), props[k]);
      else if (k === 'html') n.innerHTML = props[k];
      else n.setAttribute(k, props[k]);
    }
    for (const c of [].concat(children)) {
      if (c == null) continue;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return n;
  };

  // ---------- Toast ----------
  let toastTimer = null;
  function toast(msg, kind = '') {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show ' + kind;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = 'toast ' + kind; }, 2200);
  }

  // ---------- Haptics ----------
  function haptic(style) {
    try {
      if (tg && tg.HapticFeedback) {
        if (style === 'success') tg.HapticFeedback.notificationOccurred('success');
        else if (style === 'error') tg.HapticFeedback.notificationOccurred('error');
        else if (style === 'warning') tg.HapticFeedback.notificationOccurred('warning');
        else tg.HapticFeedback.impactOccurred(style || 'light');
      } else if (navigator.vibrate) {
        navigator.vibrate(style === 'success' ? [30, 30, 60] : 15);
      }
    } catch (e) { /* ignore */ }
  }

  // ---------- Render: number grid ----------
  function renderGrid() {
    const g = $('#grid');
    g.innerHTML = '';
    const drawn = new Set((state.draw && state.draw.numbers) || []);
    for (let i = 1; i <= 80; i++) {
      const isPicked = state.picked.has(i);
      const isDrawn = drawn.has(i);
      const b = el('div', {
        class: 'ball' + (isPicked ? ' picked' : '') + (isDrawn ? ' drawn' : '') + (!isDrawn && state.draw ? ' miss' : ''),
        'data-num': i,
      }, [String(i)]);
      b.addEventListener('click', () => onPick(i));
      g.appendChild(b);
    }
  }

  function updatePickedCount() {
    const n = state.picked.size;
    $('#pick-title').textContent = n === 0 ? 'Choose 1 to 10 numbers' : `You picked ${n} number${n > 1 ? 's' : ''}`;
    $('#pick-sub').textContent = n === 0 ? 'From 1 to 80' : (n >= 10 ? 'Max picks reached' : `Pick up to ${10 - n} more`);
    $('#btn-bet').disabled = !(n >= 1 && n <= 10 && state.bet > 0 && state.bet <= (state.me?.balance || 0));
    renderPayoutsForPick(n);
  }

  function onPick(n) {
    if (state.picked.has(n)) { state.picked.delete(n); haptic('light'); }
    else {
      if (state.picked.size >= 10) { toast('Max 10 picks', 'lose'); haptic('warning'); return; }
      state.picked.add(n); haptic('light');
    }
    renderGrid();
    updatePickedCount();
  }

  // ---------- Render: payouts strip ----------
  function renderPayoutsForPick(numPicks) {
    if (!state.payouts) return;
    const grid = $('#payouts-grid');
    grid.innerHTML = '';
    const table = state.payouts[String(numPicks)] || state.payouts[String(Math.max(1, Math.min(10, numPicks)))];
    const strip = $('.payouts-label');
    if (strip) strip.textContent = `PICK ${numPicks || 1} · Match / Pays`;
    const maxMatch = numPicks || 10;
    for (let m = 0; m <= maxMatch; m++) {
      const mult = table ? (table[m] || 0) : 0;
      const p = el('div', { class: 'p' + (mult === 0 ? ' zero' : '') }, [
        el('div', { class: 'm' }, [m + (numPicks > 0 ? '' : '+')]),
        el('div', { class: 'x' }, [mult > 0 ? 'x' + mult : '—']),
      ]);
      grid.appendChild(p);
    }
  }

  // ---------- Render: countdown ----------
  function tickCountdown() {
    if (!state.draw) return;
    const remain = state.draw.drawn_at - Date.now();
    const total = state.drawIntervalMs;
    const pct = Math.max(0, Math.min(100, ((total - remain) / total) * 100));
    $('#draw-progress-bar').style.width = pct + '%';
    if (remain <= 0) {
      $('#countdown').textContent = '00:00';
      return;
    }
    const s = Math.floor(remain / 1000);
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    $('#countdown').textContent = mm + ':' + ss;
  }

  // ---------- Render: recent balls (top banner) ----------
  function renderRecentBalls() {
    const wrap = $('#recent-balls');
    wrap.innerHTML = '';
    if (!state.draw) return;
    const drawn = new Set(state.draw.numbers || []);
    for (let i = 1; i <= 80; i++) {
      if (drawn.has(i)) {
        const m = el('div', { class: 'mini' }, [String(i)]);
        wrap.appendChild(m);
      }
    }
  }

  // ---------- Render: results / tickets ----------
  function renderTickets() {
    const list = $('#ticket-list');
    list.innerHTML = '';
    const myTickets = state.tickets.filter(t => t.status === 'settled' || t.status === 'waiting');
    $('#my-tickets').textContent = myTickets.length;
    $('#my-bets').textContent = state.tickets.length;
    if (state.tickets.length === 0) {
      list.appendChild(el('div', { class: 'ticket', style: { textAlign: 'center', color: 'var(--dim)' } }, ['No tickets yet. Place a bet above!']));
      return;
    }
    for (const t of state.tickets.slice(0, 50)) {
      list.appendChild(renderTicket(t));
    }
  }

  function renderTicket(t) {
    const picks = t.picks || [];
    const drawn = new Set();
    // If ticket is settled, we may not have draws in state yet — fall back to all
    const node = el('div', { class: 'ticket' });
    const top = el('div', { class: 'top' }, [
      el('div', { class: 'name' }, [state.me ? 'You' : (t.first_name || 'Player')]),
      el('div', { class: 'status ' + t.status }, [t.status === 'waiting' ? 'Waiting' : 'Settled']),
    ]);
    node.appendChild(top);
    const picksRow = el('div', { class: 'picks' });
    for (let i = 0; i < 10; i++) {
      const val = picks[i];
      if (val == null) {
        picksRow.appendChild(el('div', { class: 'b empty' }, ['']));
      } else {
        const b = el('div', { class: 'b pick' }, [String(val)]);
        picksRow.appendChild(b);
      }
    }
    node.appendChild(picksRow);
    const bot = el('div', { class: 'bot' }, [
      el('div', {}, ['Bet ' + t.bet]),
      el('div', { class: t.payout > 0 ? 'win' : 'payout' }, [t.status === 'settled' ? (t.payout > 0 ? '+' + t.payout : '—') : '—']),
    ]);
    node.appendChild(bot);
    return node;
  }

  // ---------- Render: feed ----------
  function renderFeed() {
    // Feed is shown in the GAME tab bottom? For MVP we keep it simple.
  }

  // ---------- Render: history ----------
  function renderHistory() {
    const list = $('#draw-list');
    list.innerHTML = '';
    if (!state.draws.length) {
      list.appendChild(el('div', { class: 'draw-row', style: { color: 'var(--dim)' } }, ['No draws yet — first draw coming soon.']));
      return;
    }
    for (const d of state.draws) {
      const row = el('div', { class: 'draw-row' });
      const meta = el('div', { class: 'meta' }, [
        el('div', { class: 'id' }, ['#' + d.id]),
        el('div', { class: 't' }, [new Date(d.drawn_at).toLocaleTimeString()]),
      ]);
      const balls = el('div', { class: 'balls' });
      for (let i = 1; i <= 80; i++) {
        balls.appendChild(el('div', { class: 'b' + ((d.numbers || []).includes(i) ? '' : ''), style: ((d.numbers || []).includes(i) ? { background: 'var(--cyan)', color: '#07241d' } : { background: '#0a1a14', opacity: 0.4 }) }, [(d.numbers || []).includes(i) ? String(i) : '']));
      }
      row.appendChild(meta);
      row.appendChild(balls);
      list.appendChild(row);
    }
  }

  // ---------- Render: leaderboard ----------
  async function loadLeaderboard() {
    try {
      const { leaderboard } = await api('/api/leaderboard?limit=20');
      const wrap = $('#leaderboard');
      wrap.innerHTML = '';
      leaderboard.forEach((u, i) => {
        wrap.appendChild(el('div', { class: 'lb-row' }, [
          el('div', { class: 'rank' }, ['#' + (i + 1)]),
          el('div', { class: 'name' }, [u.first_name || u.username || 'Player']),
          el('div', { class: 'bal' }, [String(u.balance) + ' ⭐']),
        ]));
      });
    } catch (e) { /* ignore */ }
  }

  // ---------- Render: me ----------
  function renderMe() {
    if (!state.me) return;
    $('#bal-amount').textContent = state.me.balance;
    $('#user-id').textContent = state.me.telegram_id;
  }

  // ---------- Render: draw ----------
  function renderDraw() {
    if (!state.draw) {
      $('#draw-id').textContent = '#—';
      $('#countdown').textContent = '--:--';
      $('#draw-progress-bar').style.width = '0%';
      $('#recent-balls').innerHTML = '';
      return;
    }
    $('#draw-id').textContent = '#' + state.draw.id;
    renderRecentBalls();
    tickCountdown();
  }

  // ---------- Bet controls ----------
  function setBet(v) {
    v = Math.max(1, Math.floor(v));
    const max = state.me ? state.me.balance : 999999;
    if (v > max) v = max;
    state.bet = v;
    $('#bet-input').value = v;
    updatePickedCount();
  }

  $('#bet-inc').addEventListener('click', () => setBet(state.bet + 1));
  $('#bet-dec').addEventListener('click', () => setBet(state.bet - 1));
  $('#bet-x2').addEventListener('click', () => setBet(state.bet * 2));
  $('#bet-max').addEventListener('click', () => setBet(state.me ? state.me.balance : 1000));
  $('#bet-input').addEventListener('input', (e) => {
    const v = parseInt(e.target.value || '0', 10);
    if (!Number.isNaN(v)) state.bet = v;
    updatePickedCount();
  });

  // ---------- Place bet ----------
  async function placeBet() {
    if (state.picked.size < 1) { toast('Pick at least 1 number', 'lose'); return; }
    if (state.bet < 1 || state.bet > (state.me?.balance || 0)) { toast('Invalid bet', 'lose'); return; }
    $('#btn-bet').disabled = true;
    try {
      const { ticket, user } = await api('/api/bet', {
        method: 'POST',
        body: JSON.stringify({ picks: [...state.picked], bet: state.bet }),
      });
      state.me = user;
      renderMe();
      state.tickets.unshift(ticket);
      renderTickets();
      haptic('success');
      toast(`Ticket placed · ${ticket.picks.length} picks · ${ticket.bet} ⭐`, 'win');
      state.picked.clear();
      renderGrid();
      updatePickedCount();
      loadFeed();
    } catch (e) {
      haptic('error');
      toast(e.message || 'Bet failed', 'lose');
    } finally {
      $('#btn-bet').disabled = false;
    }
  }
  $('#btn-bet').addEventListener('click', placeBet);

  // ---------- Tabs ----------
  $$('.tab').forEach((t) => t.addEventListener('click', () => {
    $$('.tab').forEach((x) => x.classList.toggle('active', x === t));
    const target = t.dataset.tab;
    $$('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + target));
    if (target === 'history') loadDrawHistory();
    if (target === 'results') loadMyTickets();
    if (target === 'stats') loadLeaderboard();
  }));

  // ---------- Header buttons ----------
  $('#btn-close').addEventListener('click', () => { if (tg) tg.close(); });
  $('#btn-hamburger').addEventListener('click', () => toast('Menu coming soon', ''));

  // ---------- Modal ----------
  function showResultModal(draw) {
    $('#modal-draw-id').textContent = '#' + draw.id;
    const ballsWrap = $('#modal-balls'); ballsWrap.innerHTML = '';
    const picksWrap = $('#modal-picks'); picksWrap.innerHTML = '';
    const myTicket = state.tickets.find(t => t.draw_id === draw.id);
    const drawn = new Set(draw.numbers);
    const picks = myTicket ? new Set(myTicket.picks) : new Set();
    for (let i = 1; i <= 80; i++) {
      const isDraw = drawn.has(i);
      const isPick = picks.has(i);
      ballsWrap.appendChild(el('div', { class: 'b' + (isDraw && isPick ? ' hit' : ''), style: isDraw ? { background: 'var(--cyan)', color: '#07241d' } : {} }, [isDraw ? String(i) : '']));
      picksWrap.appendChild(el('div', { class: 'b picked' + (isDraw && isPick ? ' hit' : '') }, [isPick ? String(i) : '']));
    }
    const matches = myTicket ? myTicket.matches : 0;
    const payout = myTicket ? myTicket.payout : 0;
    $('#modal-match-summary').textContent = matches + ' / ' + (myTicket ? myTicket.picks.length : 0);
    const payEl = $('#modal-payout');
    if (payout > 0) {
      payEl.textContent = `WIN +${payout} ⭐`;
      payEl.className = 'modal-payout';
    } else {
      payEl.textContent = 'No win this round';
      payEl.className = 'modal-payout lose';
    }
    $('#result-modal').classList.add('show');
    if (payout > 0) haptic('success'); else haptic('warning');
  }
  $('#modal-close').addEventListener('click', () => $('#result-modal').classList.remove('show'));

  // ---------- Loaders ----------
  async function loadMe() {
    try {
      const { user, draw, economy, payouts } = await api('/api/me');
      state.me = user;
      state.draw = draw;
      state.drawIntervalMs = parseInt(((draw && (draw.drawn_at - Date.now() + 180000)) || 180000), 10);
      state.payouts = payouts;
      renderMe();
      renderDraw();
      renderGrid();
      updatePickedCount();
    } catch (e) {
      console.error(e);
      toast('Failed to load: ' + e.message, 'lose');
    }
  }

  async function loadDrawCurrent() {
    try {
      const { draw } = await api('/api/draw/current');
      const wasNewDraw = state.draw && draw && state.draw.id !== draw.id;
      state.draw = draw;
      if (wasNewDraw) {
        // new draw started — settle modal if we had a ticket on the old one
        const oldDrawId = state.draw ? state.draw.id - 1 : null;
        if (oldDrawId != null) {
          try {
            const { tickets } = await api('/api/tickets?status=settled&limit=20');
            const mine = tickets.find(t => t.draw_id === oldDrawId);
            if (mine) {
              // we already have numbers for current draw; show old draw result using the previous numbers
              // simpler: just refetch history and pick the just-finished draw
              await loadDrawHistory();
              const just = state.draws.find(d => d.id === oldDrawId);
              if (just) showResultModal(just);
            }
          } catch (e) { /* ignore */ }
        }
      }
      renderDraw();
      renderGrid();
    } catch (e) { /* ignore */ }
  }

  async function loadMyTickets() {
    try {
      const { tickets } = await api('/api/tickets?limit=50');
      state.tickets = tickets;
      $('#total-tickets').textContent = tickets.length;
      renderTickets();
    } catch (e) { /* ignore */ }
  }

  async function loadDrawHistory() {
    try {
      const { draws } = await api('/api/draw/history?limit=20');
      state.draws = draws;
      renderHistory();
    } catch (e) { /* ignore */ }
  }

  async function loadFeed() {
    try {
      const { feed } = await api('/api/feed?limit=30');
      state.feed = feed;
      renderFeed();
    } catch (e) { /* ignore */ }
  }

  // ---------- Polling ----------
  setInterval(() => { tickCountdown(); }, 1000);
  setInterval(() => { loadDrawCurrent(); }, 5000);
  setInterval(() => { loadFeed(); }, 8000);

  // ---------- Init ----------
  loadMe().then(() => { loadDrawHistory(); loadMyTickets(); loadFeed(); });
})();
