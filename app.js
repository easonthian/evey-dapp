/* EVER DApp — 纯前端，直接读写合约。没有后端，没有私钥。 */
(function () {
'use strict';
const { ethers } = window;
const CFG = window.EVER_CONFIG;
const NET = CFG.networks[CFG.active];
const A = NET.a;
const CHAIN_ID = parseInt(NET.chainIdHex, 16);
const ZERO = ethers.ZeroAddress;
const MAX = ethers.MaxUint256;
const E18 = 10n ** 18n;

// ------------------------------------------------------------------ ABI
const ERC20 = ['function balanceOf(address) view returns (uint256)', 'function allowance(address,address) view returns (uint256)', 'function approve(address,uint256) returns (bool)', 'function totalSupply() view returns (uint256)'];
const ABI = {
  entry: ['function register(address sponsor)', 'function buy(address sponsor,uint256 amount,uint256 minEver,uint256 deadline)'],
  ledger: [
    'function isMember(address) view returns (bool)', 'function sponsorOf(address) view returns (address)',
    'function members(address) view returns (address sponsor,bool registered,bool hasBought,bool exited,uint32 round,uint32 activeOrders,uint256 invested,uint256 income)',
    'event Registered(address indexed user,address indexed sponsor)',
  ],
  factory: ['function ordersOf(address) view returns (address[])'],
  order: [
    'function daysDone() view returns (uint32)', 'function startDay() view returns (uint32)', 'function perDay() view returns (uint256)',
    'function tracked() view returns (uint256)', 'function closed() view returns (bool)', 'function settled() view returns (bool)', 'function round() view returns (uint32)',
    'function buyToday()', 'function sell(uint256 amount,bool toUsdt,uint256 minOut,uint256 deadline)',
  ],
  dist: [
    'function pendingOf(uint8,address) view returns (uint256)', 'function weight(uint8,address) view returns (uint256)',
    'function nodes(address) view returns (uint256)', 'function nodeEarnedUsdt(address) view returns (uint256)',
    'function claimLP()', 'function claimHold()', 'function claimNode()',
  ],
  bonus: [
    'function currentMonth() view returns (uint256)', 'function nextToSettle() view returns (uint256)',
    'function refs(uint256,address) view returns (uint256)', 'function pending(uint256,address) view returns (uint256 shares,uint256 amount)',
    'function claim(uint256 month)',
  ],
  nodes: ['function buy(uint256 count)'],
  lpm: ['function units(address) view returns (uint256)', 'function add(uint256 amount,bool useUsdt,uint256 minUnits,uint256 deadline)', 'function remove(uint256 u,uint256 minVaultOut,uint256 deadline)'],
  guard: [
    'function twapPrice() view returns (uint256)', 'function obsMainTime() view returns (uint256)', 'function observe()',
    'function lpValueUsdt(uint256) view returns (uint256)', 'function everValueUsdt(uint256) view returns (uint256)',
    'function minEverForVault(uint256) view returns (uint256)', 'function minVaultForEver(uint256) view returns (uint256)',
  ],
  pair: ['function getReserves() view returns (uint112,uint112,uint32)', 'function token0() view returns (address)', 'function totalSupply() view returns (uint256)'],
  router: ['function getAmountsOut(uint256,address[]) view returns (uint256[])'],
};

// ------------------------------------------------------------------ 状态
const S = {
  lang: 'zh', page: 'home', account: null, signer: null, bp: null,
  d: {}, ready: false, loading: false,
  sellIdx: -1, sellUsdt: true, sellPct: 100,
  mode: 'auto', slip: 5,
  lpTab: 'add', lpUseUsdt: false, lpPct: 100,
  buyAmt: '100', lpAmt: '100', nodeQty: 3,
  team: null, bonusModal: null,
  toasts: [],
};
try { S.mode = localStorage.getItem('ever_mode') || 'auto'; } catch (e) {}

const $ = (s, r) => (r || document).querySelector(s);
const configured = !!(A.ever && A.entry && A.ledger && A.guard && A.dist && A.factory && A.bonus && A.lpm && A.nodes && A.pair);

// ------------------------------------------------------------------ 语言
function detectLang() {
  let l = null;
  try { l = localStorage.getItem('ever_lang'); } catch (e) {}
  if (l && I18N[l]) return l;
  const n = (navigator.language || 'en').toLowerCase();
  if (n.startsWith('zh')) return /tw|hk|hant/.test(n) ? 'tw' : 'zh';
  const m = { en: 'en', ms: 'ms', hi: 'hi', vi: 'vi', th: 'th', ja: 'ja', ko: 'ko', id: 'id' };
  return m[n.slice(0, 2)] || 'en';
}
function t(k, p) {
  let s = (I18N[S.lang] && I18N[S.lang][k]) || I18N.en[k] || k;
  if (p) for (const x in p) s = s.split('{' + x + '}').join(p[x]);
  return s;
}
const LOCALES = { zh: 'zh-CN', en: 'en-US', ms: 'ms-MY', hi: 'hi-IN', vi: 'vi-VN', th: 'th-TH', ja: 'ja-JP', ko: 'ko-KR', id: 'id-ID', tw: 'zh-TW' };

// ------------------------------------------------------------------ 工具
function num(wei, dp) {
  const v = Number(ethers.formatUnits(wei || 0n, 18));
  return v.toLocaleString(LOCALES[S.lang] || 'en-US', { maximumFractionDigits: dp == null ? 2 : dp });
}
const short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function safe(p, def) { try { return await p; } catch (e) { return def; } }
function errMsg(e) {
  if (!e) return '';
  if (e.code === 'ACTION_REJECTED' || e.code === 4001) return 'rejected';
  let m = e.reason || (e.info && e.info.error && e.info.error.message) || e.shortMessage || e.message || String(e);
  m = String(m).replace(/^execution reverted:?\s*/i, '').replace(/\(action=.*$/s, '');
  return m.slice(0, 140);
}
function dl() { return Math.floor(Date.now() / 1000) + 20 * 60; }
function toast(msg, kind, ms) {
  const id = Math.random();
  S.toasts.push({ id, msg, kind: kind || 'info' });
  drawToasts();
  if (ms !== 0) setTimeout(() => { S.toasts = S.toasts.filter((x) => x.id !== id); drawToasts(); }, ms || 4500);
  return id;
}
function clearToast(id) { S.toasts = S.toasts.filter((x) => x.id !== id); drawToasts(); }
function drawToasts() {
  const el = $('#toasts');
  if (el) el.innerHTML = S.toasts.map((x) => `<div class="toast ${x.kind}">${esc(x.msg)}</div>`).join('');
}

// ------------------------------------------------------------------ 合约对象
let rp, R = {}, W = {};
function initContracts() {
  rp = new ethers.JsonRpcProvider(NET.rpc, CHAIN_ID, { staticNetwork: true, batchMaxCount: 20 });
  const mk = (addr, abi, runner) => new ethers.Contract(addr, abi, runner);
  R = {
    usdt: mk(A.usdt, ERC20, rp), vault: mk(A.vault, ERC20, rp), ever: mk(A.ever || ZERO, ERC20, rp),
    router: mk(A.router, ABI.router, rp),
  };
  if (configured) {
    R.entry = mk(A.entry, ABI.entry, rp); R.ledger = mk(A.ledger, ABI.ledger, rp); R.factory = mk(A.factory, ABI.factory, rp);
    R.dist = mk(A.dist, ABI.dist, rp); R.bonus = mk(A.bonus, ABI.bonus, rp); R.nodes = mk(A.nodes, ABI.nodes, rp);
    R.lpm = mk(A.lpm, ABI.lpm, rp); R.guard = mk(A.guard, ABI.guard, rp); R.pair = mk(A.pair, ABI.pair, rp);
  }
}
function initSigner() {
  const mk = (addr, abi) => new ethers.Contract(addr, abi, S.signer);
  W = {
    usdt: mk(A.usdt, ERC20), vault: mk(A.vault, ERC20),
    entry: mk(A.entry, ABI.entry), dist: mk(A.dist, ABI.dist), bonus: mk(A.bonus, ABI.bonus), nodes: mk(A.nodes, ABI.nodes),
    lpm: mk(A.lpm, ABI.lpm), guard: mk(A.guard, ABI.guard),
  };
}
const orderW = (addr) => new ethers.Contract(addr, ABI.order, S.signer);
const orderR = (addr) => new ethers.Contract(addr, ABI.order, rp);

// ------------------------------------------------------------------ 钱包
async function ensureChain() {
  const eth = window.ethereum;
  const cur = await eth.request({ method: 'eth_chainId' });
  if (parseInt(cur, 16) === CHAIN_ID) return true;
  try {
    await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: NET.chainIdHex }] });
  } catch (e) {
    if (e && (e.code === 4902 || /Unrecognized|not added|unknown chain/i.test(e.message || ''))) {
      await eth.request({
        method: 'wallet_addEthereumChain',
        params: [{ chainId: NET.chainIdHex, chainName: NET.name, nativeCurrency: NET.currency, rpcUrls: [NET.rpc], blockExplorerUrls: [NET.explorer] }],
      });
    } else throw e;
  }
  return true;
}
async function afterConnect(accs) {
  if (!accs || !accs.length) return;
  S.bp = new ethers.BrowserProvider(window.ethereum, 'any');
  S.signer = await S.bp.getSigner(accs[0]);
  S.account = ethers.getAddress(accs[0]);
  initSigner();
  try { localStorage.setItem('ever_conn', '1'); } catch (e) {}
  await refresh();
}
async function connect() {
  if (!window.ethereum) { toast(t('need_wallet'), 'err', 8000); return; }
  try {
    S.connecting = true; render();
    const accs = await window.ethereum.request({ method: 'eth_requestAccounts' });
    await ensureChain();
    await afterConnect(accs);
  } catch (e) {
    const m = errMsg(e); if (m !== 'rejected') toast(t('tx_fail', { e: m }), 'err');
  } finally { S.connecting = false; render(); }
}
async function tryRestore() {
  if (!window.ethereum) return;
  let was = false; try { was = localStorage.getItem('ever_conn') === '1'; } catch (e) {}
  if (!was) return;
  try {
    const accs = await window.ethereum.request({ method: 'eth_accounts' });
    const cur = await window.ethereum.request({ method: 'eth_chainId' });
    if (accs.length && parseInt(cur, 16) === CHAIN_ID) await afterConnect(accs);
  } catch (e) {}
}
function hookWallet() {
  if (!window.ethereum || !window.ethereum.on) return;
  window.ethereum.on('accountsChanged', (a) => { if (!a.length) { S.account = null; S.signer = null; S.d = {}; render(); } else afterConnect(a); });
  window.ethereum.on('chainChanged', () => { location.reload(); });
}

// ------------------------------------------------------------------ 交易辅助
async function runTx(fn) {
  let id = toast(t('tx_confirm'), 'info', 0);
  try {
    await ensureChain();
    const r = await fn();
    clearToast(id); id = toast(t('tx_pending'), 'info', 0);
    await r.wait();
    clearToast(id); toast(t('tx_ok'), 'ok');
    return true;
  } catch (e) {
    clearToast(id);
    const m = errMsg(e); if (m !== 'rejected') toast(t('tx_fail', { e: m }), 'err', 9000);
    return false;
  }
}
async function ensureFresh() {
  const bad = async () => {
    try {
      await R.guard.twapPrice();
      await R.guard.minEverForVault(E18);
      await R.guard.minVaultForEver(E18);
      return false;
    } catch (e) { return true; }
  };
  if (await bad()) {
    const id = toast(t('refresh_price'), 'info', 0);
    try { const r = await W.guard.observe(); await r.wait(); } catch (e) {}
    clearToast(id);
  }
}
async function ensureAllowance(token, spender, need) {
  const cur = await token.allowance(S.account, spender);
  if (cur >= need) return true;
  const id = toast(t('approving'), 'info', 0);
  try {
    const c = new ethers.Contract(await token.getAddress(), ERC20, S.signer);
    const r = await c.approve(spender, MAX); await r.wait(); clearToast(id); return true;
  } catch (e) {
    clearToast(id); const m = errMsg(e); if (m !== 'rejected') toast(t('tx_fail', { e: m }), 'err', 9000); return false;
  }
}

// ------------------------------------------------------------------ 数据
const todayNum = () => Math.floor(Date.now() / 1000 / 86400);
async function loadPublic() {
  if (!configured) return;
  const d = S.d;
  d.obs = Number(await safe(R.guard.obsMainTime(), 0n));
  d.botOk = Math.floor(Date.now() / 1000) - d.obs < 30 * 60;
  d.price = await safe(R.guard.twapPrice(), 0n);
}
async function loadUser() {
  if (!configured || !S.account) return;
  const d = S.d, u = S.account;
  const [m, usdtBal, vaultBal, nodes, earned, pLP, pHold, pNode, wLP, wHold, units, orders, month, nextSettle] = await Promise.all([
    safe(R.ledger.members(u), null), safe(R.usdt.balanceOf(u), 0n), safe(R.vault.balanceOf(u), 0n),
    safe(R.dist.nodes(u), 0n), safe(R.dist.nodeEarnedUsdt(u), 0n),
    safe(R.dist.pendingOf(0, u), 0n), safe(R.dist.pendingOf(1, u), 0n), safe(R.dist.pendingOf(2, u), 0n),
    safe(R.dist.weight(0, u), 0n), safe(R.dist.weight(1, u), 0n),
    safe(R.lpm.units(u), 0n), safe(R.factory.ordersOf(u), []), safe(R.bonus.currentMonth(), 0n), safe(R.bonus.nextToSettle(), 0n),
  ]);
  d.m = m; d.usdtBal = usdtBal; d.vaultBal = vaultBal; d.nodes = nodes; d.nodeEarned = earned;
  d.pLP = pLP; d.pHold = pHold; d.pNode = pNode; d.units = units; d.month = Number(month); d.nextSettle = Number(nextSettle);
  const [lpVal, holdVal, lpTotal] = await Promise.all([
    units > 0n ? safe(R.guard.lpValueUsdt(units), 0n) : 0n,
    wHold > 0n ? safe(R.guard.everValueUsdt(wHold), 0n) : 0n,
    safe(R.pair.totalSupply(), 0n),
  ]);
  d.lpVal = lpVal; d.holdVal = holdVal; d.lpTotal = lpTotal;
  // 订单
  const today = todayNum();
  d.orders = await Promise.all(orders.map(async (addr, i) => {
    const o = orderR(addr);
    const [days, start, perDay, tracked, closed, settled, round] = await Promise.all([
      safe(o.daysDone(), 0n), safe(o.startDay(), 0n), safe(o.perDay(), 0n), safe(o.tracked(), 0n),
      safe(o.closed(), false), safe(o.settled(), false), safe(o.round(), 0n),
    ]);
    const due = Math.min(365, today - Number(start) + 1);
    return { addr, n: i + 1, days: Number(days), start: Number(start), size: perDay * 365n, tracked, closed, settled, round: Number(round), boughtToday: Number(days) >= due };
  }));
  // 活跃奖金：最近 6 个已结算的月份
  d.bonusMonths = [];
  for (let k = d.nextSettle - 1; k >= Math.max(0, d.nextSettle - 6); k--) {
    const p = await safe(R.bonus.pending(k, u), [0n, 0n]);
    if (p[1] > 0n) d.bonusMonths.push({ month: k, shares: Number(p[0]), amount: p[1] });
  }
  d.bonusTotal = d.bonusMonths.reduce((a, x) => a + x.amount, 0n);
  d.refsNow = Number(await safe(R.bonus.refs(d.month, u), 0n));
  d.sponsor = m && m.registered ? m.sponsor : ZERO;
}
async function refresh() {
  if (S.loading) return;
  S.loading = true;
  try { await Promise.all([loadPublic(), loadUser()]); S.ready = true; }
  finally { S.loading = false; }
  render();
  maybeBonusModal();
}

// ---- 团队（读 Registered 事件，本地缓存）
async function loadTeam(force) {
  if (!configured || !S.account) return;
  const key = 'ever_team_' + CHAIN_ID + '_' + A.ledger;
  let cache = { last: NET.startBlock - 1, regs: [] };
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && c.regs && !force) cache = c; } catch (e) {}
  const head = await rp.getBlockNumber();
  const STEP = 4000;
  const jobs = [];
  for (let f = cache.last + 1; f <= head; f += STEP) jobs.push([f, Math.min(head, f + STEP - 1)]);
  const out = [];
  for (let i = 0; i < jobs.length; i += 6) {
    const part = await Promise.all(jobs.slice(i, i + 6).map((j) => safe(R.ledger.queryFilter(R.ledger.filters.Registered(), j[0], j[1]), null)));
    if (part.some((x) => x === null)) { return S.team ? null : (S.team = { err: true }); }
    part.forEach((p) => p.forEach((l) => out.push([l.args.user, l.args.sponsor])));
  }
  cache.regs = cache.regs.concat(out); cache.last = head;
  try { localStorage.setItem(key, JSON.stringify(cache)); } catch (e) {}
  const kids = {};
  cache.regs.forEach(([u, s]) => { (kids[s] = kids[s] || []).push(u); });
  const me = S.account;
  const direct = kids[me] || [];
  let total = 0; const seen = new Set([me]); const q = [me];
  while (q.length) { const x = q.shift(); (kids[x] || []).forEach((c) => { if (!seen.has(c)) { seen.add(c); total++; q.push(c); } }); }
  const members = await Promise.all(direct.map((u) => safe(R.ledger.members(u), null)));
  S.team = { direct: direct.map((u, i) => ({ u, bought: !!(members[i] && members[i].hasBought) })), total };
  render();
}

// ------------------------------------------------------------------ 渲染
function nav() {
  const items = [['home', 'nav_home'], ['buy', 'nav_buy'], ['lp', 'nav_lp'], ['team', 'nav_team'], ['rules', 'nav_rules']];
  return `<nav>${items.map(([k, l]) => `<a data-act="go" data-p="${k}" class="${S.page === k || (k === 'buy' && S.page === 'node') ? 'on' : ''}">${t(l)}</a>`).join('')}</nav>`;
}
function header() {
  const net = S.account ? `<span class="pill">${short(S.account)}</span>` : '';
  return `<header><img src="logo.png" alt="EVER" class="logo"><div class="hr">${net}
    <button class="globe" data-act="langmenu" aria-label="language"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F5B942" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg></button></div></header>
    <div id="langmenu" class="langmenu" hidden>${LANGS.map(([c, n]) => `<div data-act="lang" data-l="${c}" class="${c === S.lang ? 'sel' : ''}">${n}</div>`).join('')}</div>`;
}
function connectCard() {
  if (!configured) return `<div class="card"><div class="warn">${t('not_ready')}</div></div>`;
  return `<div class="card center"><button class="btn gold big" data-act="connect" ${S.connecting ? 'disabled' : ''}>${S.connecting ? t('connecting') : t('connect')}</button></div>`;
}
function bar(pct, col) { return `<div class="bar"><div style="width:${Math.max(0, Math.min(100, pct))}%;background:${col || '#F5B942'}"></div></div>`; }

function pageHome() {
  if (!S.account) return connectCard();
  const d = S.d; if (!S.ready || !d.m) return `<div class="card center muted">${t('loading')}</div>`;
  const m = d.m; let h = '';
  if (!m.registered) h += `<div class="card"><div class="muted sm">${t('register_hint')}</div><button class="btn dark" data-act="register" style="margin-top:10px">${t('register_btn')}</button></div>`;
  const cap = m.invested * 2n;
  const pct = cap > 0n ? Number((m.income * 10000n) / cap) / 100 : 0;
  h += `<div class="card"><div class="row muted sm"><span>${t('quota_title')}</span><span>${t('round', { n: m.round })}</span></div>
    <div class="big-n">${num(m.income)} <small>/ ${num(cap)} U</small></div>${bar(pct)}
    <div class="row sm"><span class="muted">${t('invested', { x: num(m.invested) })}</span><span class="teal">${t('remain', { x: num(cap > m.income ? cap - m.income : 0n) })}</span></div></div>`;
  if (d.nodes > 0n) {
    const ncap = d.nodes * 200n * E18;
    h += `<div class="card"><div class="row muted sm"><span>${t('node_quota', { n: d.nodes })}</span><span>${t('dividend')}</span></div>
      <div class="big-n m">${num(d.nodeEarned)} <small>/ ${num(ncap)} U</small></div>${bar(ncap > 0n ? Number((d.nodeEarned * 10000n) / ncap) / 100 : 0, '#5EEAD4')}</div>`;
  }
  const manual = S.mode === 'manual' || !d.botOk;
  h += `<div class="row" style="margin-top:4px"><div class="h2">${t('my_orders')}</div><span class="chip">${manual ? t('daily_manual') : t('daily_auto')}</span></div>`;
  const live = (d.orders || []).filter((o) => !o.settled).reverse();
  if (!live.length) h += `<div class="card muted center">${t('no_orders')}</div>`;
  live.forEach((o) => { h += orderCard(o, manual); });
  h += `<div class="card"><div class="h3">${t('my_div')}</div>
    ${divRow(t('lp_div'), d.pLP, d.units > 0n && d.lpVal < 200n * E18)}${divRow(t('hold_div'), d.pHold, false)}${divRow(t('node_div'), d.pNode, false)}
    <div class="row"><span class="muted">${t('bonus_last')}</span><span class="teal">${num(d.bonusTotal || 0n)} U</span></div>
    <button class="btn dark" data-act="claimall" style="margin-top:6px">${t('claim_all')}</button></div>`;
  const link = location.origin + location.pathname + '?ref=' + S.account;
  h += `<div class="card"><div class="h3">${t('invite_link')}</div><div class="row g8"><div class="link">${esc(link)}</div><button class="btn dark sm-b" data-act="copy" data-v="${esc(link)}">${t('copy')}</button></div></div>`;
  return h;
}
function divRow(label, amt, warn) {
  return `<div class="row"><span class="muted">${label}</span><span>${num(amt, 4)} VAULT${warn ? `<div class="xs muted">${t('need200')}</div>` : ''}</span></div>`;
}
function orderCard(o, manual) {
  const isSell = S.sellIdx === o.n;
  let h = `<div class="card ${isSell ? 'gold-b' : ''}"><div class="row"><b>${t('order_n', { n: o.n, x: num(o.size, 0) })}</b><span class="teal">${t('days_bought', { d: o.days })}</span></div>
    ${bar((o.days / 365) * 100)}
    <div class="row sm muted"><span>${t('holding', { x: num(o.tracked, 0) })}</span><span>${o.closed ? t('order_done') : o.boughtToday ? t('today_done') : t('today_pending')}</span></div>
    <div class="row g10">`;
  if (!o.closed) h += `<button class="btn dark" data-act="buytoday" data-o="${o.addr}" ${o.boughtToday ? 'disabled' : ''}>${t('btn_buy_today')}</button>`;
  h += `<button class="btn gold" data-act="sellopen" data-n="${o.n}" ${o.tracked > 0n ? '' : 'disabled'}>${t('btn_sell')}</button></div></div>`;
  if (isSell) h += sellPanel(o);
  return h;
}
function sellPanel(o) {
  return `<div class="card gold-b" id="sellpanel"><div class="h3">${t('sell_order', { n: o.n })}</div>
    <div class="row g8"><span class="tab ${S.sellUsdt ? 'on' : ''}" data-act="sellto" data-v="1">${t('to_usdt')}</span><span class="tab ${S.sellUsdt ? '' : 'on'}" data-act="sellto" data-v="0">${t('to_vault')}</span></div>
    <div class="row g8">${[25, 50, 75, 100].map((p) => `<span class="tab sm-t ${S.sellPct === p ? 'on' : ''}" data-act="sellpct" data-v="${p}">${p}%</span>`).join('')}</div>
    <div class="row"><span class="muted">${t('sell_amount')}</span><span id="sellamt">${num((o.tracked * BigInt(S.sellPct)) / 100n, 0)} EVER</span></div>
    <div class="row"><span class="muted">${t('est_out')}</span><span class="teal" id="sellest">…</span></div>
    ${slipRow()}
    <div class="xs muted">${t('sell_note')}</div>
    <button class="btn gold big" data-act="sellgo" data-o="${o.addr}">${t('confirm_sell')}</button></div>`;
}
function slipRow() {
  return `<div class="row"><span class="muted">${t('slippage')}</span><span class="row g8" style="gap:6px">${[1, 3, 5, 10].map((p) => `<span class="tab sm-t ${S.slip === p ? 'on' : ''}" data-act="slip" data-v="${p}">${p}%</span>`).join('')}</span></div>`;
}
function pageBuy() {
  const tabs = `<div class="row g8"><span class="tab ${S.page === 'buy' ? 'on' : ''}" data-act="go" data-p="buy">${t('buy_ever')}</span><span class="tab ${S.page === 'node' ? 'on' : ''}" data-act="go" data-p="node">${t('buy_node')}</span></div>`;
  if (!S.account) return tabs + connectCard();
  const d = S.d; if (!S.ready) return tabs + `<div class="card center muted">${t('loading')}</div>`;
  if (S.page === 'node') return tabs + pageNode();
  const amt = parseFloat(S.buyAmt) || 0;
  const fx = (p) => (amt * p) / 100;
  const member = d.m && d.m.registered;
  const ref = getRef();
  const spon = member ? d.sponsor : ref || ZERO;
  const manual = S.mode === 'manual' || !d.botOk;
  return tabs + `<div class="card"><label class="muted sm" for="amt">${t('amount_usdt')}</label>
    <div class="inp"><input id="amt" inputmode="decimal" value="${esc(S.buyAmt)}"><span class="muted">USDT</span></div>
    <div class="xs muted">${t('balance', { x: num(d.usdtBal) })}</div></div>
    <div class="card" id="alloc">${allocHtml(amt)}</div>
    <div class="card"><div class="row"><span class="muted">${t('sponsor')}</span><span>${spon === ZERO ? t('none') : short(spon)}</span></div>${slipRow()}</div>
    <div class="card"><div class="row"><b>${t('mode_title')}</b><span class="${d.botOk ? 'teal' : 'warn'} sm">${d.botOk ? t('bot_ok') : t('bot_down')}</span></div>
      <div class="row g8"><span class="tab ${S.mode === 'auto' && d.botOk ? 'on' : ''}" data-act="mode" data-v="auto">${t('auto')}</span><span class="tab ${manual ? 'on' : ''}" data-act="mode" data-v="manual">${t('manual')}</span></div>
      <div class="xs muted">${t('mode_note')}</div></div>
    <div class="xs muted">${t('tax_note')}</div>
    <button class="btn gold big" data-act="buygo">${t('confirm_buy')}</button>`;
}
function allocHtml(amt) {
  const f = (p) => ((amt * p) / 100).toLocaleString(LOCALES[S.lang] || 'en-US', { maximumFractionDigits: 2 });
  return `<div class="h3">${t('alloc', { x: amt.toLocaleString(LOCALES[S.lang] || 'en-US', { maximumFractionDigits: 2 }) })}</div>
    ${[['a1', 20], ['a2', 20], ['a3', 30], ['a4', 10], ['a5', 20]].map(([k, p]) => `<div class="row"><span>${t(k)}</span><span>${f(p)} U</span></div>`).join('')}`;
}
function pageNode() {
  const d = S.d; const q = Math.max(1, parseInt(S.nodeQty) || 1);
  const ncap = d.nodes * 200n * E18;
  return `<div class="card"><div class="h3">${t('become_node')}</div><div class="muted sm" style="line-height:1.6">${t('node_desc')}</div>
    <div class="row"><span class="muted">${t('qty')}</span><span class="row g8" style="gap:10px"><button class="btn dark sq" data-act="nodeq" data-v="-1">−</button><b id="nq">${q}</b><button class="btn dark sq" data-act="nodeq" data-v="1">+</button></span><span id="nt">${t('total', { x: q * 100 })}</span></div>
    <div class="xs muted">${t('balance', { x: num(d.usdtBal) })}</div>
    <button class="btn gold big" data-act="nodego">${t('confirm_node')}</button></div>
    <div class="card"><div class="h3">${t('my_node', { n: d.nodes })}</div>
    <div class="row"><span class="muted">${t('claimable')}</span><span>${num(d.pNode, 4)} VAULT</span></div>
    <div class="row"><span class="muted">${t('quota')}</span><span>${num(d.nodeEarned)} / ${num(ncap)} U</span></div>
    ${bar(ncap > 0n ? Number((d.nodeEarned * 10000n) / ncap) / 100 : 0, '#5EEAD4')}
    <button class="btn dark" data-act="claimnode" ${d.pNode > 0n ? '' : 'disabled'}>${t('claim_node')}</button></div>
    <div class="xs muted">${t('node_note')}</div>`;
}
function pageLp() {
  if (!S.account) return `<div class="h2">${t('lp_title')}</div>` + connectCard();
  const d = S.d; if (!S.ready) return `<div class="card center muted">${t('loading')}</div>`;
  const reg = d.m && d.m.registered;
  let h = `<div class="h2">${t('lp_title')}</div>
  <div class="row g8"><span class="tab ${S.lpTab === 'add' ? 'on' : ''}" data-act="lptab" data-v="add">${t('add')}</span><span class="tab ${S.lpTab === 'rem' ? 'on' : ''}" data-act="lptab" data-v="rem">${t('remove')}</span></div>`;
  if (!reg) h += `<div class="card"><div class="muted sm">${t('register_hint')}</div><button class="btn dark" data-act="register" style="margin-top:10px">${t('register_btn')}</button></div>`;
  if (S.lpTab === 'add') {
    h += `<div class="card"><div class="row g8"><span class="tab ${S.lpUseUsdt ? '' : 'on'}" data-act="lptoken" data-v="0">${t('with_vault')}</span><span class="tab ${S.lpUseUsdt ? 'on' : ''}" data-act="lptoken" data-v="1">${t('with_usdt')}</span></div>
      <label class="muted sm" for="lpamt">${t('lp_amount')}</label>
      <div class="inp"><input id="lpamt" inputmode="decimal" value="${esc(S.lpAmt)}"><span class="muted">${S.lpUseUsdt ? 'USDT' : 'VAULT'}</span></div>
      <div class="xs muted">${t('balance', { x: num(S.lpUseUsdt ? d.usdtBal : d.vaultBal) }).replace('USDT', S.lpUseUsdt ? 'USDT' : 'VAULT')}</div>
      <div class="xs muted">${t('lp_add_note')}</div>${slipRow()}
      <button class="btn gold big" data-act="lpadd" ${reg ? '' : 'disabled'}>${t('confirm_add')}</button></div>`;
  } else if (d.units > 0n) {
    h += `<div class="card"><div class="row g8">${[25, 50, 75, 100].map((p) => `<span class="tab sm-t ${S.lpPct === p ? 'on' : ''}" data-act="lppct" data-v="${p}">${p}%</span>`).join('')}</div>
      <div class="row"><span class="muted">${t('remove_pct')}</span><b>${S.lpPct}%</b></div>${slipRow()}
      <div class="xs muted">${t('min_note')}</div>
      <button class="btn gold big" data-act="lprem">${t('confirm_remove')}</button></div>`;
  } else h += `<div class="card muted center">${t('no_lp')}</div>`;
  h += `<div class="card"><div class="h3">${t('my_lp')}</div>
    <div class="row"><span class="muted">${t('lp_value')}</span><span>${t('about')} ${num(d.lpVal)} U</span></div>
    <div class="row"><span class="muted">${t('lp_div2')}</span><span>${num(d.pLP, 4)} VAULT</span></div>
    <button class="btn dark" data-act="claimlp" ${d.pLP > 0n ? '' : 'disabled'}>${t('claim_lp')}</button></div>
    <div class="xs muted" style="line-height:1.7">${t('lp_note')}</div>`;
  return h;
}
function pageTeam() {
  if (!S.account) return `<div class="h2">${t('team_title')}</div>` + connectCard();
  const d = S.d; if (!S.ready) return `<div class="card center muted">${t('loading')}</div>`;
  const tm = S.team;
  const have = d.refsNow % 3;
  let h = `<div class="h2">${t('team_title')}</div>
    <div class="card"><div class="muted sm">${t('my_sponsor')}</div><div class="h3">${d.sponsor && d.sponsor !== ZERO ? esc(short(d.sponsor)) : t('none')}</div></div>
    <div class="row g10"><div class="card flex1"><div class="muted sm">${t('direct_cnt')}</div><div class="big-n m">${tm && tm.direct ? tm.direct.length : '…'} <small>${t('people')}</small></div></div>
    <div class="card flex1"><div class="muted sm">${t('team_cnt')}</div><div class="big-n m">${tm && tm.direct ? tm.total + tm.direct.length : '…'} <small>${t('people')}</small></div></div></div>
    <div class="card"><div class="h3">${t('month_bonus')}</div><div class="muted sm" style="line-height:1.6">${t('bonus_rule')}</div>
    <div class="big-n m">${have} <small>${t('progress', { a: have, b: 3 - have }).replace(/^\d+ \/ 3/, '/ 3')}</small></div>${bar((have / 3) * 100, '#5EEAD4')}
    <div class="xs muted">${Math.floor(d.refsNow / 3)} share</div></div>`;
  if (tm && tm.err) h += `<div class="card muted center sm">${t('loading')}</div>`;
  else if (tm && tm.direct) {
    h += `<div class="card"><div class="h3">${t('direct_list', { n: tm.direct.length })}</div>${tm.direct.map((x) => `<div class="row"><span>${short(x.u)}</span><span class="${x.bought ? 'teal' : 'muted'} sm">${x.bought ? t('bought') : t('registered')}</span></div>`).join('')}</div>`;
  } else h += `<div class="card muted center sm">${t('loading')}</div>`;
  return h;
}
function pageRules() {
  const b = (h, p) => `<div class="card"><div class="h3">${t(h)}</div><div class="muted sm" style="line-height:1.7">${t(p)}</div></div>`;
  return `<div class="h2">${t('rules_title')}</div>${b('r1h', 'r1')}${b('r2h', 'r2')}${b('r3h', 'r3')}${b('r4h', 'r4')}<div class="xs muted" style="line-height:1.7">${t('r5')}</div>`;
}
function bonusModalHtml() {
  const b = S.bonusModal; if (!b) return '';
  return `<div class="modal"><div class="sheet"><div class="h3">${t('bonus_title')}</div>
    <div class="big-n">${num(b.amount)} <small>USDT</small></div><div class="muted sm">${t('bonus_detail', { s: b.shares })}</div>
    <button class="btn gold big" data-act="bonusclaim" data-m="${b.month}">${t('claim')}</button><button class="btn dark" data-act="bonuslater" style="margin-top:8px">${t('later')}</button></div></div>`;
}
function render() {
  const app = $('#app'); if (!app) return;
  const ae = document.activeElement; const keep = ae && ae.id ? { id: ae.id, s: ae.selectionStart } : null;
  let body = '';
  const wrongChain = S.account && S.chainOk === false;
  if (S.page === 'home') body = pageHome();
  else if (S.page === 'buy' || S.page === 'node') body = pageBuy();
  else if (S.page === 'lp') body = pageLp();
  else if (S.page === 'team') body = pageTeam();
  else body = pageRules();
  app.innerHTML = header() + `<main>${body}</main>` + nav() + bonusModalHtml() + '<div id="toasts"></div>';
  drawToasts();
  if (keep) { const el = document.getElementById(keep.id); if (el) { el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch (e) {} } }
  if (S.sellIdx > 0) estSell();
}

// ------------------------------------------------------------------ 估算
function getRef() {
  let r = null; try { r = localStorage.getItem('ever_ref'); } catch (e) {}
  if (r && ethers.isAddress(r) && (!S.account || r.toLowerCase() !== S.account.toLowerCase())) return ethers.getAddress(r);
  return null;
}
async function amountsOut(amountIn, path) {
  try { const r = await R.router.getAmountsOut(amountIn, path); return r[r.length - 1]; } catch (e) { return null; }
}
const pctMul = (x, f) => (x * BigInt(Math.floor(f * 10000))) / 10000n;
async function sellMinOut(amount, toUsdt) {
  const inAfterTax = (amount * 95n) / 100n;
  const est = await amountsOut(inAfterTax, toUsdt ? [A.ever, A.vault, A.wbnb, A.usdt] : [A.ever, A.vault]);
  if (est === null) return { est: null, min: 1n };
  const min = pctMul(est, NET.sellAdj * (1 - S.slip / 100));
  return { est, min: min > 0n ? min : 1n };
}
let sellTimer;
function estSell() {
  clearTimeout(sellTimer);
  sellTimer = setTimeout(async () => {
    const o = (S.d.orders || []).find((x) => x.n === S.sellIdx); if (!o) return;
    const amt = (o.tracked * BigInt(S.sellPct)) / 100n;
    const r = await sellMinOut(amt, S.sellUsdt);
    const el = $('#sellest'); if (el) el.textContent = r.est === null ? '—' : t('about') + ' ' + num(pctMul(r.est, NET.sellAdj), S.sellUsdt ? 2 : 4) + (S.sellUsdt ? ' U' : ' VAULT');
  }, 150);
}

// ------------------------------------------------------------------ 操作
async function doRegister() {
  if (!(await runTx(() => W.entry.register(getRef() || ZERO)))) return;
  await refresh();
}
async function doBuy() {
  let amt; try { amt = ethers.parseUnits(String(S.buyAmt || '0'), 18); } catch (e) { return toast(t('bad_amount'), 'err'); }
  if (amt < 50n * E18) return toast(t('min_buy_err'), 'err');
  if (amt > S.d.usdtBal) return toast(t('no_balance'), 'err');
  if (!(await ensureAllowance(R.usdt, A.entry, amt))) return;
  await ensureFresh();
  const est = await amountsOut((amt * 50n) / 100n, [A.usdt, A.wbnb, A.vault, A.ever]);
  const minEver = est === null ? 1n : pctMul(est, NET.buyAdj * (1 - S.slip / 100) * 0.95);
  const member = S.d.m && S.d.m.registered;
  const sponsor = member ? ZERO : getRef() || ZERO;
  if (await runTx(() => W.entry.buy(sponsor, amt, minEver, dl()))) { await refresh(); }
}
async function doBuyToday(addr) {
  await ensureFresh();
  if (await runTx(() => orderW(addr).buyToday())) await refresh();
}
async function doSell(addr) {
  const o = (S.d.orders || []).find((x) => x.addr === addr); if (!o) return;
  const amt = (o.tracked * BigInt(S.sellPct)) / 100n;
  if (amt <= 0n) return;
  await ensureFresh();
  const r = await sellMinOut(amt, S.sellUsdt);
  if (await runTx(() => orderW(addr).sell(amt, S.sellUsdt, r.min, dl()))) { S.sellIdx = -1; await refresh(); }
}
async function doNode() {
  const q = BigInt(Math.max(1, parseInt(S.nodeQty) || 1));
  const cost = q * 100n * E18;
  if (cost > S.d.usdtBal) return toast(t('no_balance'), 'err');
  if (!(await ensureAllowance(R.usdt, A.nodes, cost))) return;
  if (await runTx(() => W.nodes.buy(q))) await refresh();
}
async function doClaimAll() {
  const d = S.d; let any = false;
  if (d.pLP > 0n && (await runTx(() => W.dist.claimLP()))) any = true;
  if (d.pHold > 0n && (await runTx(() => W.dist.claimHold()))) any = true;
  if (d.pNode > 0n && (await runTx(() => W.dist.claimNode()))) any = true;
  for (const b of d.bonusMonths || []) if (await runTx(() => W.bonus.claim(b.month))) any = true;
  if (!any) toast(t('nothing'), 'info');
  await refresh();
}
async function lpEstUnits(amt, useUsdt) {
  const [res, t0, ts, price] = await Promise.all([R.pair.getReserves(), R.pair.token0(), R.pair.totalSupply(), R.guard.twapPrice()]);
  const rV = t0.toLowerCase() === A.vault.toLowerCase() ? res[0] : res[1];
  const vaultVal = useUsdt ? (amt * E18) / price : amt;
  return (ts * vaultVal) / (2n * rV);
}
async function doLpAdd() {
  let amt; try { amt = ethers.parseUnits(String(S.lpAmt || '0'), 18); } catch (e) { return toast(t('bad_amount'), 'err'); }
  if (amt <= 0n) return toast(t('bad_amount'), 'err');
  const tok = S.lpUseUsdt ? R.usdt : R.vault;
  if (amt > (S.lpUseUsdt ? S.d.usdtBal : S.d.vaultBal)) return toast(t('no_balance'), 'err');
  if (!(await ensureAllowance(tok, A.lpm, amt))) return;
  await ensureFresh();
  let minUnits = 1n;
  try { minUnits = pctMul(await lpEstUnits(amt, S.lpUseUsdt), 0.5 * (1 - S.slip / 100)); if (minUnits < 1n) minUnits = 1n; } catch (e) {}
  if (await runTx(() => W.lpm.add(amt, S.lpUseUsdt, minUnits, dl()))) await refresh();
}
async function doLpRemove() {
  const d = S.d; const u = (d.units * BigInt(S.lpPct)) / 100n; if (u <= 0n) return;
  await ensureFresh();
  let min = 1n;
  try {
    const [res, t0, ts] = await Promise.all([R.pair.getReserves(), R.pair.token0(), R.pair.totalSupply()]);
    const vIs0 = t0.toLowerCase() === A.vault.toLowerCase();
    const rV = vIs0 ? res[0] : res[1], rE = vIs0 ? res[1] : res[0];
    const vPart = (rV * u) / ts, ePart = (rE * u) / ts;
    const sold = await amountsOut((ePart * 95n) / 100n, [A.ever, A.vault]);
    const est = vPart + (sold || 0n);
    min = pctMul(est, NET.removeAdj * (1 - S.slip / 100)); if (min < 1n) min = 1n;
  } catch (e) {}
  if (await runTx(() => W.lpm.remove(u, min, dl()))) await refresh();
}
function maybeBonusModal() {
  if (S.bonusShown || !S.d.bonusMonths || !S.d.bonusMonths.length || S.page === 'rules') return;
  S.bonusShown = true; S.bonusModal = S.d.bonusMonths[0]; render();
}

// ------------------------------------------------------------------ 事件
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]');
  const menu = $('#langmenu');
  if (!el) { if (menu && !menu.hidden && !ev.target.closest('.langmenu')) menu.hidden = true; return; }
  const a = el.dataset.act, v = el.dataset.v;
  if (a === 'langmenu') { menu.hidden = !menu.hidden; return; }
  if (a === 'lang') { S.lang = v; try { localStorage.setItem('ever_lang', v); } catch (e) {} document.documentElement.lang = LOCALES[v]; render(); return; }
  if (a === 'go') { S.page = el.dataset.p; S.sellIdx = -1; location.hash = '#' + S.page; render(); window.scrollTo(0, 0); if (S.page === 'team' && S.account && !S.team) loadTeam(); return; }
  if (a === 'connect') return connect();
  if (a === 'copy') { try { await navigator.clipboard.writeText(el.dataset.v); } catch (e) {} toast(t('copied'), 'ok', 1500); return; }
  if (a === 'register') return doRegister();
  if (a === 'buytoday') return doBuyToday(el.dataset.o);
  if (a === 'sellopen') { const n = +el.dataset.n; S.sellIdx = S.sellIdx === n ? -1 : n; S.sellPct = 100; render(); return; }
  if (a === 'sellto') { S.sellUsdt = v === '1'; render(); return; }
  if (a === 'sellpct') { S.sellPct = +v; render(); return; }
  if (a === 'sellgo') return doSell(el.dataset.o);
  if (a === 'slip') { S.slip = +v; render(); return; }
  if (a === 'mode') { S.mode = v; try { localStorage.setItem('ever_mode', v); } catch (e) {} render(); return; }
  if (a === 'buygo') return doBuy();
  if (a === 'nodeq') { S.nodeQty = Math.max(1, (parseInt(S.nodeQty) || 1) + +v); render(); return; }
  if (a === 'nodego') return doNode();
  if (a === 'claimnode') { if (await runTx(() => W.dist.claimNode())) await refresh(); return; }
  if (a === 'claimlp') { if (await runTx(() => W.dist.claimLP())) await refresh(); return; }
  if (a === 'claimall') return doClaimAll();
  if (a === 'lptab') { S.lpTab = v; render(); return; }
  if (a === 'lptoken') { S.lpUseUsdt = v === '1'; render(); return; }
  if (a === 'lppct') { S.lpPct = +v; render(); return; }
  if (a === 'lpadd') return doLpAdd();
  if (a === 'lprem') return doLpRemove();
  if (a === 'bonusclaim') { S.bonusModal = null; render(); if (await runTx(() => W.bonus.claim(+el.dataset.m))) await refresh(); return; }
  if (a === 'bonuslater') { S.bonusModal = null; render(); return; }
});
document.addEventListener('input', (ev) => {
  const id = ev.target.id;
  if (id === 'amt') { S.buyAmt = ev.target.value; const al = $('#alloc'); if (al) al.innerHTML = allocHtml(parseFloat(S.buyAmt) || 0); }
  else if (id === 'lpamt') S.lpAmt = ev.target.value;
});

// ------------------------------------------------------------------ 启动
async function boot() {
  S.lang = detectLang(); document.documentElement.lang = LOCALES[S.lang];
  const q = new URLSearchParams(location.search).get('ref');
  if (q && ethers.isAddress(q)) { try { localStorage.setItem('ever_ref', ethers.getAddress(q)); } catch (e) {} }
  const h = (location.hash || '').replace('#', '');
  if (['home', 'buy', 'node', 'lp', 'team', 'rules'].includes(h)) S.page = h;
  initContracts();
  render();
  hookWallet();
  await loadPublic().catch(() => {});
  render();
  await tryRestore();
  if (S.page === 'team' && S.account) loadTeam();
  setInterval(() => { if (S.account && !document.hidden) refresh(); }, 30000);
  window.__ever = { S, refresh, loadTeam };
}
window.addEventListener('DOMContentLoaded', boot);
})();
