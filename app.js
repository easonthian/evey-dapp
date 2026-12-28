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
  factory: ['function ordersOf(address) view returns (address[])', 'function sellMany(address[] orders,uint256[] amounts,uint256[] minOuts,bool toUsdt,uint256 deadline)'],
  order: [
    'function daysDone() view returns (uint32)', 'function startDay() view returns (uint32)', 'function perDay() view returns (uint256)',
    'function tracked() view returns (uint256)', 'function closed() view returns (bool)', 'function settled() view returns (bool)', 'function round() view returns (uint32)',
    'function buyToday()', 'function sell(uint256 amount,bool toUsdt,uint256 minOut,uint256 deadline)',
  ],
  dist: [
    'function pendingOf(uint8,address) view returns (uint256)', 'function weight(uint8,address) view returns (uint256)',
    'function nodes(address) view returns (uint256)', 'function nodeEarnedUsdt(address) view returns (uint256)',
    'function claimLP()', 'function claimHold()', 'function claimNode()', 'function claimAll()',
  ],
  bonus: [
    'function currentMonth() view returns (uint256)', 'function nextToSettle() view returns (uint256)',
    'function refs(uint256,address) view returns (uint256)', 'function pending(uint256,address) view returns (uint256 shares,uint256 amount)',
    'function claim(uint256 month)', 'function claimMany(uint256[] months)',
  ],
  nodes: ['function buy(uint256 count)'],
  market: [
    'function count() view returns (uint256)',
    'function page(uint256 from,uint256 n) view returns (address[] sellers,uint256[] lefts)', 'function quote(uint256 amount,bool useVault) view returns (uint256)',
    'function list(uint256 amount) returns (uint256)',
    'function buy(uint256 id,uint256 amount,bool useVault,uint256 maxTotal)',
    'function cancel(uint256 id)',
  ],
  lpm: ['function units(address) view returns (uint256)', 'function recU(address) view returns (uint256)', 'function add(uint256 amount,bool useUsdt,uint256 minUnits,uint256 deadline)', 'function remove(uint256 u,uint256 minVaultOut,uint256 deadline)'],
  guard: [
    'function twapPrice() view returns (uint256)', 'function spotPrice() view returns (uint256)', 'function s1() view returns (uint256 c1,uint256 c2,uint32 t32,uint256 t)', 'function observe()',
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
  sellOpen: false, hOpen: {}, sellUsdt: true, sellPct: 100, histOpen: false,
  mode: 'auto', slip: 30,
  lpTab: 'add', lpUseUsdt: true, lpPct: 100, lpRemU: '',
  buyAmt: '', lpAmt: '', nodeQty: 1,
  team: null, bonusModal: null,
  toasts: [],
};
try { S.mode = localStorage.getItem('ever_mode') || 'auto'; } catch (e) {}
const HK = () => 'ever_hist_' + CHAIN_ID + '_' + (S.account || '');
function histGet() { try { return JSON.parse(localStorage.getItem(HK()) || '[]'); } catch (e) { return []; } }
function histAdd(label, hash) { try { const h = histGet(); h.unshift({ t: Date.now(), l: label, h: hash }); localStorage.setItem(HK(), JSON.stringify(h.slice(0, 100))); } catch (e) {} }

const $ = (s, r) => (r || document).querySelector(s);
// 底池还浅的时候，限制单笔金额（项目方自己加厚底池时，网址后面加 ?nolimit=1 即可不限）
const NOLIMIT = /[?&]nolimit=1/.test(location.search);
function poolU() { const d = S.d; return d.rVault && d.spot ? Number(ethers.formatUnits((2n * d.rVault * d.spot) / E18, 18)) : 0; }
function maxBuyU() { return Infinity; }
function maxLpU() { return Infinity; }
function lpAmtU() { const a = parseFloat(S.lpAmt) || 0, p = S.d.spot ? Number(ethers.formatUnits(S.d.spot, 18)) : 0; return S.lpUseUsdt ? a : a * p; }
const fmtU = (x) => Math.floor(x * 100) / 100;
const configured = !!(A.ever && A.entry && A.ledger && A.guard && A.dist && A.factory && A.bonus && A.lpm && A.nodes && A.pair && A.market);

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
// ---- 快要出局提醒的文字（10 种语言）
try { const XW = {"zh": {"exit_warn": "⚠️ 你的收入快到 2 倍上限了，只剩 {x} U。满了就会出局，订单里的币会被销毁。现在复投或加投入，可以避免出局。", "exit_btn": "去复投"}, "en": {"exit_warn": "⚠️ You are close to the 2x income cap, only {x} U left. When it is full you exit and the tokens in your orders are burned. Reinvest or add more now to avoid exit.", "exit_btn": "Reinvest"}, "th": {"exit_warn": "⚠️ รายได้ของคุณใกล้ถึงเพดาน 2 เท่าแล้ว เหลืออีกเพียง {x} U เมื่อเต็มคุณจะออกจากรอบ และโทเคนในออเดอร์จะถูกเผา ลงทุนซ้ำหรือเพิ่มเงินลงทุนตอนนี้เพื่อหลีกเลี่ยงการออก", "exit_btn": "ลงทุนซ้ำ"}, "ja": {"exit_warn": "⚠️ 収入が上限の2倍に近づいています。残りは {x} U だけです。上限に達すると終了となり、注文内のトークンは焼却されます。今すぐ再投資または追加投資をすれば終了を避けられます。", "exit_btn": "再投資へ"}, "ko": {"exit_warn": "⚠️ 수입이 2배 한도에 거의 도달했습니다. 남은 금액은 {x} U 입니다. 가득 차면 종료되며 주문 안의 토큰은 소각됩니다. 지금 재투자하거나 추가 투자하면 종료를 피할 수 있습니다.", "exit_btn": "재투자하기"}, "hi": {"exit_warn": "⚠️ आपकी आय 2 गुना सीमा के करीब है, सिर्फ़ {x} U बाकी है। भर जाने पर आप बाहर हो जाएँगे और ऑर्डर के टोकन जला दिए जाएँगे। बाहर होने से बचने के लिए अभी री-इन्वेस्ट करें या और निवेश जोड़ें।", "exit_btn": "री-इन्वेस्ट करें"}, "tw": {"exit_warn": "⚠️ 你的收入快到 2 倍上限了，只剩 {x} U。滿了就會出局，訂單裡的幣會被銷毀。現在複投或加投入，可以避免出局。", "exit_btn": "去複投"}, "ms": {"exit_warn": "⚠️ Pendapatan anda hampir mencapai had 2 kali ganda, tinggal {x} U sahaja. Apabila penuh anda keluar dan token dalam pesanan akan dibakar. Labur semula atau tambah pelaburan sekarang untuk mengelak keluar.", "exit_btn": "Labur semula"}, "id": {"exit_warn": "⚠️ Pendapatan Anda hampir mencapai batas 2x, tinggal {x} U. Jika penuh, Anda keluar dan token di dalam order akan dibakar. Reinvest atau tambah investasi sekarang untuk menghindari keluar.", "exit_btn": "Reinvest"}, "vi": {"exit_warn": "⚠️ Thu nhập của bạn sắp chạm giới hạn gấp 2, chỉ còn {x} U. Khi đầy bạn sẽ bị loại và token trong lệnh sẽ bị đốt. Hãy tái đầu tư hoặc đầu tư thêm ngay để tránh bị loại.", "exit_btn": "Tái đầu tư"}}; Object.keys(XW).forEach((l) => { if (I18N[l]) Object.assign(I18N[l], XW[l]); }); } catch (e) {}
function t(k, p) {
  let s = (I18N[S.lang] && I18N[S.lang][k]) || I18N.en[k] || k;
  if (p) for (const x in p) s = s.split('{' + x + '}').join(p[x]);
  return s;
}
const LOCALES = { zh: 'zh-CN', en: 'en-US', ms: 'ms-MY', hi: 'hi-IN', vi: 'vi-VN', th: 'th-TH', ja: 'ja-JP', ko: 'ko-KR', id: 'id-ID', tw: 'zh-TW' };

// ------------------------------------------------------------------ 工具
function num(wei, dp) {
  // 只截断，不四舍五入。一般最多 3 位小数；很小的数（<0.01）才多显示几位，免得显示成 0
  wei = BigInt(wei || 0n);
  let d = dp == null ? 3 : dp;
  if (d > 3) d = wei > 0n && wei < 10n ** 16n ? d : 3;
  const sc = 10n ** BigInt(18 - d), f = (wei / sc) * sc;
  const v = Number(ethers.formatUnits(f, 18));
  return v.toLocaleString(LOCALES[S.lang] || 'en-US', { maximumFractionDigits: d });
}
const flN = (x, d = 3) => { const k = 10 ** d; return Math.floor(x * k + 1e-9) / k; };
// 数字输入容错：1,000 / 1,000.5 / 0,5 / 全角数字 都能认
function nn(v) {
  let x = String(v == null ? '' : v).trim().replace(/\s/g, '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/。/g, '.').replace(/，/g, ',');
  if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(x)) x = x.replace(/,/g, '');
  else x = x.replace(/,/g, '.');
  const i = x.indexOf('.'); if (i >= 0) x = x.slice(0, i + 1) + x.slice(i + 1).replace(/\./g, '');
  const j = x.indexOf('.'); if (j >= 0) x = x.slice(0, j + 4); // 小数最多 3 位，多的直接丢掉（不进位）
  return x;
}
function numS(v, dp) { return v > 0n && v < 10n ** 16n ? num(v, 8) : num(v, dp == null ? 3 : dp); }
const short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function safe(p, def) { try { return await p; } catch (e) { return def; } }
function errMsg(e) {
  if (!e) return '';
  if (e.code === 'ACTION_REJECTED' || e.code === 4001) return 'rejected';
  let raw = ''; try { raw = JSON.stringify(e, (k, v) => (typeof v === 'bigint' ? v.toString() : v)); } catch (x) {} raw += String(e.message || '');
  const hx = raw.match(/0x08c379a0[0-9a-fA-F]+/);
  if (hx) { try { return ethers.AbiCoder.defaultAbiCoder().decode(['string'], '0x' + hx[0].slice(10))[0].slice(0, 140); } catch (x) {} }
  let m = e.reason || (e.error && e.error.message) || (e.info && e.info.error && e.info.error.message) || e.shortMessage || e.message || String(e);
  if (e.shortMessage === 'could not coalesce error' && !(e.error && e.error.message)) { const mm = raw.match(/"message":"([^"]{3,120})"/); if (mm) m = mm[1]; }
  m = String(m).replace(/^execution reverted:?\s*/i, '').replace(/\(action=.*$/s, '');
  m = m.replace(/:?\s*0x[0-9a-fA-F]{20,}/g, '').trim();
  return m.slice(0, 140);
}
let TOFF = 0; // 链上时间和手机时间的差（手机时钟不准也不会误报"过期"）
async function syncTime() { const b = await safe(rp.getBlock('latest'), null); if (b) TOFF = b.timestamp - Math.floor(Date.now() / 1000); }
function dl() { return Math.floor(Date.now() / 1000) + TOFF + 20 * 60; }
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
  // 多个节点备用：第一个失败或太慢，自动换下一个
  const urls = NET.rpcs && NET.rpcs.length ? NET.rpcs : [NET.rpc];
  const mkp = (u) => new ethers.JsonRpcProvider(u, CHAIN_ID, { staticNetwork: true, batchMaxCount: 10 });
  rp = urls.length > 1
    ? new ethers.FallbackProvider(urls.map((u, i) => ({ provider: mkp(u), priority: i + 1, weight: 1, stallTimeout: 2000 })), CHAIN_ID, { quorum: 1 })
    : mkp(urls[0]);
  const mk = (addr, abi, runner) => new ethers.Contract(addr, abi, runner);
  R = {
    usdt: mk(A.usdt, ERC20, rp), vault: mk(A.vault, ERC20, rp), ever: mk(A.ever || ZERO, ERC20, rp),
    router: mk(A.router, ABI.router, rp),
  };
  if (configured) {
    R.entry = mk(A.entry, ABI.entry, rp); R.ledger = mk(A.ledger, ABI.ledger, rp); R.factory = mk(A.factory, ABI.factory, rp);
    R.dist = mk(A.dist, ABI.dist, rp); R.bonus = mk(A.bonus, ABI.bonus, rp); R.nodes = mk(A.nodes, ABI.nodes, rp);
    R.market = mk(A.market, ABI.market, rp); R.lpm = mk(A.lpm, ABI.lpm, rp); R.guard = mk(A.guard, ABI.guard, rp); R.pair = mk(A.pair, ABI.pair, rp);
  }
}
// 写交易前，先用我们自己的节点算好 gas（并提前发现会失败的原因）。
// 手机钱包自带的节点常常慢半拍或报 "could not coalesce error"，这样就不依赖它。
// 直接让钱包发交易（不经过 ethers 的包装，错误原样拿到）。
// 手机钱包自己的节点有时慢半拍，头一两次会直接报错但并没发出交易：没弹确认就失败的，自动再试；点了"拒绝"的不再试。
async function sendRaw(to, data, gas) {
  const eth = window.ethereum, from = S.account;
  let last;
  for (let i = 0; i < 4; i++) {
    try { return await eth.request({ method: 'eth_sendTransaction', params: [{ from, to, data, gas: '0x' + gas.toString(16) }] }); }
    catch (e) {
      last = e;
      if (e && (e.code === 4001 || e.code === 'ACTION_REJECTED' || /reject|denied|cancel/i.test(String(e.message || '')))) throw e;
      if (i < 3) await sleep(2500);
    }
  }
  throw last;
}
function wrapW(c) {
  const rc = new ethers.Contract(c.target, c.interface, rp), o = { target: c.target, interface: c.interface, getAddress: () => c.getAddress() };
  c.interface.forEachFunction((f) => {
    const n = f.name; if (o[n]) return;
    if (f.stateMutability === 'view' || f.stateMutability === 'pure') { o[n] = (...a) => c[n](...a); return; }
    const fn = async (...args) => {
      let gas, last;
      for (let i = 0; i < 3 && gas === undefined; i++) {
        try { gas = await rc[n].estimateGas(...args, { from: S.account }); } catch (e) { last = e; if (i < 2) await sleep(2500); }
      }
      if (gas === undefined) throw last;
      // 只让钱包"发出"交易，拿到交易号就算成功；等待结果用我们自己的节点。
      // （以前交给钱包自己的节点去等，它一报 could not coalesce error，就会再弹一次确认。）
      const data = c.interface.encodeFunctionData(n, args);
      const hash = await sendRaw(c.target, data, (gas * 13n) / 10n + 30000n);
      return {
        hash,
        wait: async () => {
          let rc = null;
          for (let i = 0; i < 60 && !rc; i++) {
            try { rc = await rp.getTransactionReceipt(hash); } catch (e) {}
            if (!rc) await sleep(2500);
          }
          if (!rc) throw new Error('等不到确认，请稍后在"记录"里查看');
          if (rc.status === 0) throw new Error('transaction failed');
          return rc;
        },
      };
    };
    fn.staticCall = (...a) => rc[n].staticCall(...a, { from: S.account });
    o[n] = fn;
  });
  return o;
}
function initSigner() {
  const mk = (addr, abi) => new ethers.Contract(addr, abi, S.signer);
  W = {
    usdt: wrapW(mk(A.usdt, ERC20)), vault: wrapW(mk(A.vault, ERC20)),
    entry: wrapW(mk(A.entry, ABI.entry)), dist: wrapW(mk(A.dist, ABI.dist)), bonus: wrapW(mk(A.bonus, ABI.bonus)), nodes: wrapW(mk(A.nodes, ABI.nodes)),
    market: wrapW(mk(A.market, ABI.market)), ever: wrapW(mk(A.ever, ERC20)), lpm: wrapW(mk(A.lpm, ABI.lpm)), guard: wrapW(mk(A.guard, ABI.guard)),
  };
}
const orderW = (addr) => wrapW(new ethers.Contract(addr, ABI.order, S.signer));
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
async function runTx(fn, label) {
  let id = toast(t('tx_confirm'), 'info', 0);
  try {
    await ensureChain();
    await syncTime();
    const r = await fn();   // 不再重发：重发会让钱包再弹一次确认，甚至重复下单
    clearToast(id); id = toast(t('tx_pending'), 'info', 0);
    const rc = await r.wait();
    clearToast(id); toast(t('tx_ok'), 'ok');
    if (label) histAdd(label, r.hash);
    (S.histPend = S.histPend || []).push(rc.blockNumber); // 记下这笔交易，稍后只补这一个区块的记录，不扫链
    return true;
  } catch (e) {
    clearToast(id);
    const m = errMsg(e); if (m !== 'rejected') toast(/INSUFFICIENT_OUTPUT_AMOUNT|price stale|twap/i.test(m) ? t('err_price_moved') : t('tx_fail', { e: m }) + ' [' + VERSION + ']', 'err', 9000);
    return false;
  }
}
async function ensureFresh() { /* 已去掉平均价：报价永远是当前价，不需要刷新 */ }
async function ensureAllowance(token, spender, need) {
  const cur = await token.allowance(S.account, spender);
  if (cur >= need) return true;
  const id = toast(t('approving'), 'info', 0);
  try {
    const c = wrapW(new ethers.Contract(await token.getAddress(), ERC20, S.signer));
    const r = await c.approve(spender, MAX); await r.wait(); clearToast(id); return true;
  } catch (e) {
    clearToast(id); const m = errMsg(e); if (m !== 'rejected') toast(t('tx_fail', { e: m }), 'err', 9000); return false;
  }
}

// ------------------------------------------------------------------ 数据
// 向下取 3 位小数（不进位，不显示一长串），MAX 用
const fl3 = (w) => { const x = ethers.formatUnits(w, 18); const [i, f = ''] = x.split('.'); const r = (i + '.' + f.slice(0, 3).padEnd(3, '0')).replace(/0+$/, '').replace(/\.$/, ''); return r === '' ? '0' : r; };
const todayNum = () => Math.floor(Date.now() / 1000 / 86400);
// ---- 全网销毁：累计 = 死亡地址余额（链上实时）；昨日 = 同步程序存的 burn.json（按马来西亚时间分天）
let BF = { d: null, t: 0 };
// ---- 补最新数据：文件里的数据最多晚几分钟，这里再读链上「文件之后」的日志补上（读不到就用文件的，不影响显示）
const DEADA = '0x000000000000000000000000000000000000dEaD';
async function tailLogs(filter, from, to) {
  if (to - from > 9000 || to < from) return to < from ? [] : null; // 文件太旧，免费节点读不到，就不补了
  const out = [];
  for (let a = from; a <= to; a += 3000) {
    const b = Math.min(to, a + 2999); let got = null;
    for (let k = 0; k < 3 && got === null; k++) { try { got = await rp.getLogs({ ...filter, fromBlock: a, toBlock: b }); } catch (e) { await sleep(500 * (k + 1)); } }
    if (got === null) return null;
    out.push(...got);
  }
  return out;
}
const BLK_TS = {};
async function blockTime(n) { if (BLK_TS[n]) return BLK_TS[n]; const b = await rp.getBlock(n); BLK_TS[n] = b.timestamp; return b.timestamp; }
let BTL = { head: 0, extra: 0n, t: 0 };
async function burnTail(f, day) {
  if (Date.now() - BTL.t < 45000 && BTL.last === f.last) return BTL.extra;
  const head = await rp.getBlockNumber();
  const ls = await tailLogs({ address: A.ever, topics: [ethers.id('Transfer(address,address,uint256)'), null, ethers.zeroPadValue(DEADA, 32)] }, f.last + 1, head - 1);
  let extra = 0n;
  if (ls) for (const g of ls) { const ts = await blockTime(g.blockNumber); if (Math.floor((ts + 28800) / 86400) === day) extra += BigInt(g.data); }
  BTL = { head, extra, t: Date.now(), last: f.last }; return extra;
}
async function burnYesterday() {
  if (!BF.d || Date.now() - BF.t > 300000) {
    const cfg = CFG;
    const urls = (cfg.dataBase ? [cfg.dataBase + 'burn.json'] : []).concat(['burn.json']);
    for (const u of urls) {
      try {
        const r = await fetch(u + (u.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' }); if (!r.ok) continue;
        const f = await r.json();
        if (!f || f.v !== 1 || Number(f.chain) !== CHAIN_ID || !f.days || String(f.token || '').toLowerCase() !== String(A.ever).toLowerCase()) continue;
        BF = { d: f, t: Date.now() }; break;
      } catch (e) {}
    }
  }
  if (!BF.d) return null;
  const day = Math.floor((Date.now() / 1000 + 28800) / 86400) - 1;
  let extra = 0n; try { extra = await burnTail(BF.d, day); } catch (e) {}
  return BigInt(BF.d.days[String(day)] || '0') + extra;
}
function burnCard(d) {
  d = d || S.d || {};
  const v = (x) => (x == null ? '—' : num(x, 0));
  return `<div class="card"><div class="row muted sm"><span>${t('burn_h')}</span></div><div class="row"><div><div class="xs muted">${t('burn_total')}</div><div class="big-n m">${v(d.burned)} <small>${'EVER'}</small></div></div><div style="text-align:right"><div class="xs muted">${t('burn_yest')}</div><div class="big-n m">${v(d.burnYest)} <small>${'EVER'}</small></div></div></div></div>`;
}
async function loadPublic() {
  if (!configured) return;
  const d = S.d;
  const [s1, price, rs, t0, spot, burned0, burnY] = await Promise.all([
    safe(R.guard.s1(), null), safe(R.guard.twapPrice(), 0n), safe(R.pair.getReserves(), null), safe(R.pair.token0(), null), safe(R.guard.spotPrice(), 0n),
    safe(R.ever.balanceOf('0x000000000000000000000000000000000000dEaD'), d.burned), safe(burnYesterday(), null),
  ]);
  d.obs = s1 ? Number(s1.t) : 0;
  d.botOk = Math.floor(Date.now() / 1000) - d.obs < 90 * 60;
  d.price = price; d.burned = burned0; if (burnY !== null) d.burnYest = burnY;
  if (rs && t0) { const v0 = t0.toLowerCase() === A.vault.toLowerCase(); d.rVault = v0 ? rs[0] : rs[1]; d.rEver = v0 ? rs[1] : rs[0]; }
  d.spot = spot;
}
async function loadUser() {
  if (!configured || !S.account) return;
  const d = S.d, u = S.account;
  const [m, usdtBal, vaultBal, nodes, earned, pLP, pHold, pNode, wLP, wHold, units, orders, month, nextSettle, everBal0, lpRec0] = await Promise.all([
    safe(R.ledger.members(u), null), safe(R.usdt.balanceOf(u), 0n), safe(R.vault.balanceOf(u), 0n),
    safe(R.dist.nodes(u), 0n), safe(R.dist.nodeEarnedUsdt(u), 0n),
    safe(R.dist.pendingOf(0, u), 0n), safe(R.dist.pendingOf(1, u), 0n), safe(R.dist.pendingOf(2, u), 0n),
    safe(R.dist.weight(0, u), 0n), safe(R.dist.weight(1, u), 0n),
    safe(R.lpm.units(u), 0n), safe(R.factory.ordersOf(u), []), safe(R.bonus.currentMonth(), 0n), safe(R.bonus.nextToSettle(), 0n),
    safe(R.ever.balanceOf(u), 0n), safe(R.lpm.recU(u), 0n),
  ]);
  d.everBal = everBal0;
  d.lpRec = lpRec0;
  d.m = m; d.usdtBal = usdtBal; d.vaultBal = vaultBal; d.nodes = nodes; d.nodeEarned = earned;
  d.pLP = pLP; d.pHold = pHold; d.pNode = pNode; d.units = units; d.month = Number(month); d.nextSettle = Number(nextSettle);
  const [lpVal, holdVal, lpTotal] = await Promise.all([
    units > 0n ? safe(R.guard.lpValueUsdt(units), 0n) : 0n,
    wHold > 0n ? safe(R.guard.everValueUsdt(wHold), 0n) : 0n,
    safe(R.pair.totalSupply(), 0n),
  ]);
  d.lpValContract = lpVal; d.holdVal = holdVal; d.lpTotal = lpTotal;
  // 订单
  const today = todayNum();
  d.orders = await Promise.all(orders.map(async (addr, i) => {
    const o = orderR(addr);
    const [days, start, perDay, tracked, closed, settled, round] = await Promise.all([
      safe(o.daysDone(), 0n), safe(o.startDay(), 0n), safe(o.perDay(), 0n), safe(o.tracked(), 0n),
      safe(o.closed(), false), safe(o.settled(), false), safe(o.round(), 0n),
    ]);
    const due = Math.min(365, today - Number(start) + 1);
    return { addr, n: i + 1, days: Number(days), start: Number(start), size: perDay * 365n * 5n + 1825n, tracked, closed, settled, round: Number(round), boughtToday: Number(days) >= due };
  }));
  // 活跃奖金：最近 6 个已结算的月份
  d.bonusMonths = [];
  const ks = []; for (let k = d.nextSettle - 1; k >= Math.max(0, d.nextSettle - 6); k--) ks.push(k);
  const [bps, refsN] = await Promise.all([Promise.all(ks.map((k) => safe(R.bonus.pending(k, u), [0n, 0n]))), safe(R.bonus.refs(d.month, u), 0n)]);
  ks.forEach((k, i) => { const p = bps[i]; if (p[1] > 0n) d.bonusMonths.push({ month: k, shares: Number(p[0]), amount: p[1] }); });
  d.bonusTotal = d.bonusMonths.reduce((a, x) => a + x.amount, 0n);
  d.refsNow = Number(refsN);
  d.sponsor = m && m.registered ? m.sponsor : ZERO;
}
// 给用户看的数字：直接按「当前池子 + 当前价格」算，实时的，不用快照
function live() {
  const d = S.d; if (!d.rVault || !d.rEver || !d.spot) return;
  const usd = (v) => (v * d.spot) / E18;
  d.lpVal = d.lpTotal > 0n ? usd((2n * d.rVault * (d.units || 0n)) / d.lpTotal) : 0n;
  d.everVaultOf = (e) => (e * d.rVault) / d.rEver;
  d.everUsd = (e) => usd((e * d.rVault) / d.rEver);
}
const LPIN = () => 'ever_lpin_' + CHAIN_ID + '_' + (S.account || '');
function lpInGet() { try { return parseFloat(localStorage.getItem(LPIN()) || '0') || 0; } catch (e) { return 0; } }
function lpInSet(v) { try { localStorage.setItem(LPIN(), String(Math.max(0, v))); } catch (e) {} }
async function refresh() {
  if (S.loading) return;
  S.loading = true;
  try { await Promise.all([loadPublic(), loadUser()]); live(); S.ready = true; }
  finally { S.loading = false; }
  render();
  maybeBonusModal();
  if (S.account && S.ready && !S.histLoading) {
    const c = histCacheGet();
    if (!c) { if (!S.histTried) { S.histTried = true; loadHistory(); } } // 这台设备第一次：找一轮
    else { try { if (await histFileApply(c, S.account)) { try { localStorage.setItem('ever_hist4_' + CHAIN_ID + '_' + A.ledger + '_' + S.account, JSON.stringify(c)); } catch (e) {} await histShow(c); } } catch (e) {} if (!S.hist) await histShow(c); histApplyNew(); }               // 以后：直接显示本地记录，只补新的
  }
  if (S.page === 'market' && S.account && S.ready && !S.mkt) loadMarket();
}

// ---- 团队（读 Registered 事件，本地缓存）
// ---- 团队名单文件：同步程序把全部「注册」记录存在 GitHub，网站先读它，再只补最近的
async function regsFileGet() {
  const urls = (CFG.dataBase ? [CFG.dataBase + 'regs.json'] : []).concat(['regs.json']);
  let best = null;
  for (const u of urls) {
    try {
      const r = await fetch(u + (u.indexOf('?') < 0 ? '?t=' + Date.now() : ''), { cache: 'no-store' }); if (!r.ok) continue;
      const f = await r.json();
      if (!f || f.v !== 1 || Number(f.chain) !== CHAIN_ID || !Array.isArray(f.regs) || !Number.isFinite(f.last)) continue;
      if (String(f.ledger || '').toLowerCase() !== String(A.ledger).toLowerCase()) continue;
      if (!best || f.regs.length > best.regs.length) best = f;
    } catch (e) {}
  }
  return best;
}
async function loadTeam(force) {
  if (!configured || !S.account) return;
  const key = 'ever_team_' + CHAIN_ID + '_' + A.ledger;
  let cache = { last: NET.startBlock - 1, regs: [] };
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && c.regs && !force) cache = c; } catch (e) {}
  const ff = await regsFileGet();
  if (ff && ff.last > cache.last) cache = { last: ff.last, regs: ff.regs.slice() };
  const haveData = cache.regs.length > 0;
  const head = await rp.getBlockNumber();
  const STEP = 4000;
  const jobs = [];
  for (let f = cache.last + 1; f <= head; f += STEP) jobs.push([f, Math.min(head, f + STEP - 1)]);
  const out = []; let tailFailed = false;
  for (let i = 0; i < jobs.length; i += 6) {
    const part = await Promise.all(jobs.slice(i, i + 6).map((j) => safe(R.ledger.queryFilter(R.ledger.filters.Registered(), j[0], j[1]), null)));
    if (part.some((x) => x === null)) { if (!haveData) return S.team ? null : (S.team = { err: true }); tailFailed = true; break; }
    part.forEach((p) => p.forEach((l) => out.push([l.args.user, l.args.sponsor])));
  }
  if (!tailFailed) { cache.regs = cache.regs.concat(out); cache.last = head; }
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
const ICON = {
  home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>', buy: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9 9.5c0-1 1.3-1.7 3-1.7s3 .7 3 1.8-1.3 1.5-3 1.9-3 .8-3 1.9 1.3 1.8 3 1.8 3-.7 3-1.7"/>',
  lp: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z"/>', team: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.500 2.700-6 6-6s6 2.500 6 6M16 5.500a3 3 0 0 1 0 5.500M18 14.500c2 .8 3 2.700 3 5.500"/>',
  rules: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11"/>' };
function nav() {
  const items = [['home', 'nav_home'], ['buy', 'nav_buy'], ['lp', 'nav_lp'], ['team', 'nav_team'], ['rules', 'nav_rules']];
  return `<nav>${items.map(([k, l]) => `<a data-act="go" data-p="${k}" class="${S.page === k || (k === 'buy' && (S.page === 'node' || S.page === 'market')) ? 'on' : ''}"><svg viewBox="0 0 24 24">${ICON[k]}</svg>${t(l)}</a>`).join('')}</nav>`;
}
function header() {
  const net = S.account ? `<span class="pill">${short(S.account)}</span>` : '';
  return `<header><img src="logo.png" alt="EVER" class="logo"><img src="ever-word.png" alt="EVER" class="wordimg"><div class="hr">${net}
    <button class="globe" data-act="langmenu" aria-label="language"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F5B942" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg></button></div></header>
    <div id="langmenu" class="langmenu" ${S.langOpen ? '' : 'hidden'}>${LANGS.map(([c, n]) => `<div data-act="lang" data-l="${c}" class="${c === S.lang ? 'sel' : ''}">${n}</div>`).join('')}</div>`;
}
function connectCard() {
  if (!configured) return `<div class="card"><div class="warn">${t('not_ready')}</div></div>`;
  return `<div class="card center"><button class="btn gold big" data-act="connect" ${S.connecting ? 'disabled' : ''}>${S.connecting ? t('connecting') : t('connect')}</button></div>`;
}
function bar(pct, col) { return `<div class="bar"><div style="width:${Math.max(0, Math.min(100, pct))}%;background:${col || '#F5B942'}"></div></div>`; }

function landing() {
  const f = [['◎', 'f1h', 'f1p'], ['◆', 'f2h', 'f2p'], ['★', 'f3h', 'f3p'], ['▲', 'f4h', 'f4p']];
  return `<div class="hero-top"><img src="logo.png" alt="EVER" class="hero-ring"><img src="ever-word.png" alt="EVER" class="hero-word"><div class="tag">${t('hero_tag')}</div></div>`
    + f.map(([ic, h, p]) => `<div class="card"><div class="feat"><div class="ic">${ic}</div><div><b>${t(h)}</b><p>${t(p)}</p></div></div></div>`).join('') + burnCard(S.d) + connectCard();
}
const lc = (x) => String(x || '').toLowerCase();
function cpOf(r) { return lc(r.a[0]) === lc(S.account) ? r.a[1] : r.a[0]; }
function cpName(ad) {
  const x = lc(ad);
  if (x === lc(A.entry)) return t('cp_entry');
  if (x === lc(A.lpm)) return t('cp_lpm');
  if (x === lc(A.market)) return t('cp_market');
  if (x === lc(A.nodes)) return t('cp_nodes');
  if (x === lc(A.dist)) return t('cp_dist');
  if (x === lc(A.bonus)) return t('cp_bonus');
  if (x === lc(A.pair)) return t('cp_pair');
  if (x === lc(A.swap || '')) return t('cp_swap');
  if (x === lc(A.factory)) return t('cp_factory');
  if ((S.d.orders || []).some((o) => lc(o.addr) === x)) return t('cp_order');
  return short(ad);
}
function flowCat(r) {
  const x = lc(cpOf(r));
  if (x === lc(A.entry) || x === lc(A.factory) || x === lc(A.swap || '')) return 'f_buy';
  if (x === lc(A.lpm) || x === lc(A.pair)) return 'f_lp';
  if (x === lc(A.nodes)) return 'f_node';
  if (x === lc(A.market)) return 'f_mkt';
  if (x === lc(A.dist) || x === lc(A.bonus)) return 'f_claim';
  if ((S.d.orders || []).some((o) => lc(o.addr) === x)) return 'f_order';
  return 'f_other';
}
function tokSym(ad) { const x = lc(ad); return x === lc(A.usdt) ? 'USDT' : x === lc(A.vault) ? 'VAULT' : x === lc(A.ever) ? 'EVER' : '?'; }
function histCat(r) {
  const [k, n] = r.k.split(':');
  if (k === 'tr') return flowCat(r);
  if (k === 'ledger') return n === 'Invested' ? 'buy' : 'reg';
  if (k === 'entryRef') return 'ref';
  if (k === 'lpm') return 'lp';
  if (k === 'nodes') return 'node';
  if (k === 'dist') return r.a[0] === '0' ? 'lpclaim' : r.a[0] === '2' ? 'nodeclaim' : 'holdclaim';
  if (k === 'bonus') return 'bonus';
  if (k === 'mkt' || k === 'mktbuy' || k === 'mktsell') return 'market';
  if (k === 'order') return n === 'Bought' ? 'daily' : 'sell';
  return '';
}
function histBlock(titleKey, cats) {
  const h = S.hist;
  const rows = h ? h.rows.filter((r) => cats.includes(histCat(r))).map((r) => ({ r, tx: histText(r) })).filter((x) => x.tx) : [];
  const open = S.hOpen[titleKey], lim = open ? 200 : 5;
  const row = ({ r, tx }) => `<div class="hrow"><span style="flex:1">${esc(tx)}<div class="xs muted">${h.ts[r.b] ? new Date(h.ts[r.b] * 1000).toLocaleString(LOCALES[S.lang] || 'en-US') : '#' + r.b}</div></span><a target="_blank" rel="noopener" href="${NET.explorer}/tx/${esc(r.tx)}">${t('view')}</a></div>`;
  return `<div class="card"><div class="row"><div class="h3">${t(titleKey)}</div><span class="tab sm-t" data-act="histrefresh">${t('h_refresh')}</span></div>
    ${S.histLoading && !rows.length ? `<div class="muted center sm">${t('loading')}</div>` : rows.length ? rows.slice(0, lim).map(row).join('') : `<div class="muted center sm">${t('no_history')}</div>`}
    ${rows.length > 5 ? `<div class="center" style="text-align:center"><span class="tab sm-t" data-act="histmore" data-v="${titleKey}">${open ? t('h_less') : t('h_more', { n: rows.length })}</span></div>` : ''}${histOlderBtn()}</div>`;
}
function flowBlock(titleKey, cats, showSum) {
  const h = S.hist, tok = S.flowTok || 'all';
  const all = h ? h.rows.filter((r) => r.k.startsWith('tr:') && cats.includes(flowCat(r)) && BigInt(r.a[2]) > 0n) : [];
  const sum = { USDT: [0n, 0n], VAULT: [0n, 0n], EVER: [0n, 0n] };
  all.forEach((r) => { const s2 = tokSym(r.tk); if (!sum[s2]) return; if (lc(r.a[0]) === lc(S.account)) sum[s2][1] += BigInt(r.a[2]); else sum[s2][0] += BigInt(r.a[2]); });
  const rows = all.filter((r) => tok === 'all' || tokSym(r.tk) === tok.toUpperCase());
  const open = S.hOpen[titleKey], lim = open ? 300 : 8;
  const row = (r) => `<div class="hrow"><span style="flex:1">${esc(histText(r))}<div class="xs muted">${h.ts[r.b] ? new Date(h.ts[r.b] * 1000).toLocaleString(LOCALES[S.lang] || 'en-US') : '#' + r.b}</div></span><a target="_blank" rel="noopener" href="${NET.explorer}/tx/${esc(r.tx)}">${t('view')}</a></div>`;
  const tabs = showSum ? `<div class="row g8">${['all', 'usdt', 'vault', 'ever'].map((k) => `<span class="tab sm-t ${tok === k ? 'on' : ''}" data-act="flowtok" data-v="${k}">${k === 'all' ? t('flow_all') : k.toUpperCase()}</span>`).join('')}</div>` : '';
  const sumH = showSum ? `<div class="xs muted" style="margin:6px 0">${['USDT', 'VAULT', 'EVER'].map((k) => `${k}: <span class="teal">+${num(sum[k][0], k === 'EVER' ? 0 : 4)}</span> / <span class="warn">−${num(sum[k][1], k === 'EVER' ? 0 : 4)}</span>`).join('<br>')}</div>` : '';
  return `<div class="card"><div class="row"><div class="h3">${t(titleKey)}</div><span class="tab sm-t" data-act="histrefresh">${t('h_refresh')}</span></div>
    <div class="xs muted">${t('flow_note')}</div>${tabs}${sumH}
    ${S.histLoading && !rows.length ? `<div class="muted center sm">${t('loading')}</div>` : rows.length ? rows.slice(0, lim).map(row).join('') : `<div class="muted center sm">${t('no_history')}</div>`}
    ${rows.length > 8 ? `<div class="center" style="text-align:center"><span class="tab sm-t" data-act="histmore" data-v="${titleKey}">${open ? t('h_less') : t('h_more', { n: rows.length })}</span></div>` : ''}${histOlderBtn()}</div>`;
}
function exitWarnCard(m) {
  if (!m || !m.registered || !(m.invested > 0n)) return '';
  const left = m.invested * 2n - m.income;
  if (!(left > 0n && left <= 10n * E18)) return '';
  return `<div class="card" style="border:1px solid #ff9f43;background:rgba(80,40,0,.55);color:#ffd9a8"><div class="sm" style="line-height:1.5">${t('exit_warn', { x: num(left, 2) })}</div></div>`;
}
function pageHome() {
  if (!S.account) return landing();
  const d = S.d; if (!S.ready || !d.m) return `<div class="card center muted">${t('loading')}</div>`;
  const m = d.m; let h = '';
  if (!m.registered) h += `<div class="card"><div class="muted sm">${t('register_hint')}</div><button class="btn dark" data-act="register" style="margin-top:10px">${t('register_btn')}</button></div>`;
  h += exitWarnCard(m);
  h += assetsCard(d) + burnCard(d);
  const cap = m.invested * 2n;
  const pct = cap > 0n ? Number((m.income * 10000n) / cap) / 100 : 0;
  h += `<div class="card"><div class="row muted sm"><span>${t('quota_title')}</span><span>${t('round', { n: m.round })}</span></div>
    <div class="big-n">${num(m.income)} <small>/ ${num(cap)} U</small></div>${bar(pct)}
    <div class="row sm"><span class="muted">${t('invested', { x: num(m.invested) })}</span><span class="teal">${t('remain', { x: num(cap > m.income ? cap - m.income : 0n) })}</span></div></div>`;
  if (d.nodes > 0n) {
    const ncap = d.nodes * 300n * E18;
    h += `<div class="card"><div class="row muted sm"><span>${t('node_quota', { n: d.nodes })}</span><span>${t('dividend')}</span></div>
      <div class="big-n m">${num(d.nodeEarned)} <small>/ ${num(ncap)} U</small></div>${bar(ncap > 0n ? Number((d.nodeEarned * 10000n) / ncap) / 100 : 0, '#5EEAD4')}</div>`;
  }
  const manual = S.mode === 'manual';
  const live = (d.orders || []).filter((o) => !o.settled).reverse();
  const totInv = live.reduce((x, o) => x + o.size, 0n), totEver = live.reduce((x, o) => x + o.tracked, 0n);
  h += `<div class="row" style="margin-top:4px"><div class="h2">${t('my_orders')}</div><span class="row g8" style="gap:8px"><span class="chip">${manual ? t('daily_manual') : t('daily_auto')}</span>${live.length ? `<span class="cnt-pill">${t('pill_orders', { n: live.length })}</span>` : ''}</span></div>`;
  if (!live.length) h += `<div class="card muted center">${t('no_orders')}</div>`;
  else {
    h += `<div class="card hero"><div class="row muted sm"><span>${t('total_invest')}</span><span>${t('total_ever')}</span></div>
      <div class="row"><span class="big-n m">${num(totInv, 0)} <small>U</small></span><span class="big-n m w">${num(totEver, 0)}</span></div>
      <div class="row xs"><span></span><span class="teal">${d.everUsd ? t('ever_worth', { x: num(d.everUsd(totEver)) }) : ''}</span></div>
      <div class="btns2"><button class="btn gold big" data-act="sellopen" ${totEver > 0n ? '' : 'disabled'}>${t('sell_all')}</button><button class="btn dark big" data-act="detopen" data-v="orders">${t('detail_label')}</button></div></div>`;
    if (S.sellOpen) h += sellPanel(S.sellOnly ? ((liveOrders().find((o) => o.addr === S.sellOnly) || {}).tracked || 0n) : totEver, S.sellOnly);
    if (manual) { const todo = live.filter((o) => !o.closed && !o.boughtToday); h += `<button class="btn dark big" data-act="buytoday" ${todo.length ? '' : 'disabled'}>${t('btn_buy_today')}</button>`; }
    
  }
  h += `<div class="card"><div class="h3">${t('my_div')}</div>
    ${divRow(t('lp_div'), d.pLP, d.units > 0n && d.lpVal < 200n * E18)}${divRow(t('hold_div'), d.pHold, false)}${divRow(t('node_div'), d.pNode, false)}
    <div class="row"><span class="muted">${t('bonus_last')}</span><span class="teal">${num(d.bonusTotal || 0n)} U</span></div>
    <button class="btn ${(d.pLP > 0n || d.pHold > 0n || d.pNode > 0n || (d.bonusMonths || []).length) ? 'gold' : 'dark'}" data-act="claimall" ${(d.pLP > 0n || d.pHold > 0n || d.pNode > 0n || (d.bonusMonths || []).length) ? '' : 'disabled'} style="margin-top:6px">${t('claim_all')}</button></div>`;
  if (CHAIN_ID === 97) { const zh = S.lang === 'zh' || S.lang === 'tw'; h += `<div class="card"><div class="h3">${zh ? '测试币（仅测试网）' : 'Test tokens (testnet only)'}</div><div class="xs muted">${zh ? '领 10,000 测试 USDT 和 10,000 测试 VAULT。测试 BNB 要去水龙头领。' : 'Get 10,000 test USDT and VAULT. Test BNB comes from a faucet.'}</div><button class="btn dark" data-act="faucet">${zh ? '领取测试币' : 'Get test tokens'}</button></div>`; }
  h += histEntry();
  return h;
}
function assetsCard(d) {
  const spot = d.spot || 0n, uv = (v) => (v * spot) / E18;
  const live = (d.orders || []).filter((o) => !o.settled);
  const everTot = live.reduce((x, o) => x + o.tracked, 0n) + (d.everBal || 0n);
  const everU = d.everUsd ? d.everUsd(everTot) : 0n;
  const vaultU = uv(d.vaultBal || 0n), lpU = d.lpVal || 0n;
  const divV = (d.pLP || 0n) + (d.pHold || 0n) + (d.pNode || 0n), divU = uv(divV);
  const total = (d.usdtBal || 0n) + vaultU + everU + lpU + divU;
  const row = (k, a, u) => `<div class="row"><span class="muted">${t(k)}</span><span>${a}<div class="xs teal" style="text-align:right">≈ ${num(u)} U</div></span></div>`;
  return `<div class="card hero"><div class="row muted sm"><span>${t('asset_title')}</span></div>
    <div class="big-n">${num(total)} <small>U</small></div>
    ${row('asset_usdt', num(d.usdtBal || 0n) + ' USDT', d.usdtBal || 0n)}
    ${row('asset_vault', num(d.vaultBal || 0n) + ' VAULT', vaultU)}
    ${row('asset_ever', num(everTot, 0) + ' EVER', everU)}
    ${row('asset_lp', '', lpU)}
    ${row('asset_div', num(divV, 4) + ' VAULT', divU)}</div>`;
}
function divRow(label, amt, warn) {
  return `<div class="row"><span class="muted">${label}</span><span>${num(amt, 4)} VAULT${warn ? `<div class="xs muted">${t('need200')}</div>` : ''}</span></div>`;
}
function orderCard(o) {
  return `<div class="card"><div class="row"><b>${t('order_n', { n: o.n, x: num(o.size, 0) })}</b><span class="teal">${t('days_bought', { d: o.days })}</span></div>
    ${bar((o.days / 365) * 100)}
    <div class="row sm muted"><span>${t('holding', { x: num(o.tracked, 0) })}${S.d.everUsd ? ' ≈ ' + num(S.d.everUsd(o.tracked)) + ' U' : ''}</span><span>${o.closed ? t('order_done') : o.boughtToday ? t('today_done') : t('today_pending')}</span></div></div>`;
}
function sellPanel(total, only) {
  return `<div class="card gold-b" id="sellpanel"><div class="h3">${only ? t('sell_one', { n: (liveOrders().find((o) => o.addr === only) || {}).n }) : t('sell_all')}</div>
    <div class="row g8"><span class="tab ${S.sellUsdt ? 'on' : ''}" data-act="sellto" data-v="1">${t('to_usdt')}</span><span class="tab ${S.sellUsdt ? '' : 'on'}" data-act="sellto" data-v="0">${t('to_vault')}</span></div>
    <div class="row g8">${[25, 50, 75, 100].map((p) => `<span class="tab sm-t ${S.sellPct === p ? 'on' : ''}" data-act="sellpct" data-v="${p}">${p}%</span>`).join('')}</div>
    <div class="row"><span class="muted">${t('sell_amount')}</span><span id="sellamt">${num((total * BigInt(S.sellPct)) / 100n, 0)} EVER</span></div>
    <div class="row"><span class="muted">${t('est_out')}</span><span class="teal" id="sellest">…</span></div>
    ${slipRow()}
    <div class="xs muted">${t('sell_note')}</div>${NET.batchSell ? `<div class="xs muted">${t('sell_all_note')}</div>` : ''}
    <button class="btn gold big" data-act="sellgo">${t('confirm_sell')}</button></div>`;
}
function slipRow() { return ''; }
function pageBuy() {
  const tabs = `<div class="row g8"><span class="tab ${S.page === 'buy' ? 'on' : ''}" data-act="go" data-p="buy">${t('buy_ever')}</span><span class="tab ${S.page === 'node' ? 'on' : ''}" data-act="go" data-p="node">${t('buy_node')}</span><span class="tab ${S.page === 'market' ? 'on' : ''}" data-act="go" data-p="market">${t('market')}</span></div>`;
  if (!S.account) return tabs + connectCard();
  const d = S.d; if (!S.ready) return tabs + `<div class="card center muted">${t('loading')}</div>`;
  if (S.page === 'node') return tabs + pageNode();
  const amt = parseFloat(S.buyAmt) || 0;
  const fx = (p) => (amt * p) / 100;
  const member = d.m && d.m.registered;
  const ref = getRef();
  const spon = member ? d.sponsor : ref || ZERO;
  const manual = S.mode === 'manual';
  return tabs + `<div class="card"><label class="muted sm" for="amt">${t('amount_usdt')}</label>
    <div class="inp"><input id="amt" inputmode="decimal" placeholder="0" value="${esc(S.buyAmt)}"><span class="muted">USDT</span></div>
    <div class="xs muted">${t('balance', { x: num(d.usdtBal) })}</div>
    <div class="xs warn" id="buylim">${buyLimText()}</div></div>
    <div class="card" id="alloc">${allocHtml(amt)}</div>
    <div class="card"><div class="row"><span class="muted">${t('sponsor')}</span><span>${spon === ZERO ? t('none') : short(spon)}</span></div>${slipRow()}</div>
    <div class="card"><div class="row"><b>${t('mode_title')}</b><span class="${d.botOk ? 'teal' : 'warn'} sm">${d.botOk ? t('bot_ok') : t('bot_down')}</span></div>
      <div class="row g8"><span class="tab ${!manual ? 'on' : ''}" data-act="mode" data-v="auto">${t('auto')}</span><span class="tab ${manual ? 'on' : ''}" data-act="mode" data-v="manual">${t('manual')}</span></div>
      <div class="xs muted">${t('mode_note')}</div></div>
    <div class="xs muted">${t('tax_note')}</div>
    <button class="btn gold big" data-act="buygo">${t('confirm_buy')}</button>` + histBlock('hs_buy', ['buy', 'reg']) + flowBlock('hs_flow_buy', ['f_buy']);
}
function buyLimText() { const a = parseFloat(S.buyAmt) || 0, m = maxBuyU(); return a > m ? t('limit_buy', { x: fmtU(m).toLocaleString(LOCALES[S.lang] || 'en-US') }) : ''; }
function allocHtml(amt) {
  const f = (p) => flN((amt * p) / 100).toLocaleString(LOCALES[S.lang] || 'en-US', { maximumFractionDigits: 3 });
  return `<div class="h3">${t('alloc', { x: flN(amt).toLocaleString(LOCALES[S.lang] || 'en-US', { maximumFractionDigits: 3 }) })}</div>
    ${[['a1', 20], ['a2', 20], ['a3', 30], ['a4', 10], ['a5', 20]].map(([k, p]) => `<div class="row"><span>${t(k)}</span><span>${f(p)} U</span></div>`).join('')}`;
}
function pageNode() {
  const d = S.d; const q = Math.max(1, parseInt(S.nodeQty) || 1);
  const ncap = d.nodes * 300n * E18;
  return `<div class="card"><div class="h3">${t('become_node')}</div><div class="muted sm" style="line-height:1.6">${t('node_desc')}</div>
    <div class="row"><span class="muted">${t('qty')}</span><span class="row g8" style="gap:10px"><button class="btn dark sq" data-act="nodeq" data-v="-1">−</button><b id="nq">${q}</b><button class="btn dark sq" data-act="nodeq" data-v="1">+</button></span><span id="nt">${t('total', { x: q * 100 })}</span></div>
    <div class="xs muted">${t('balance', { x: num(d.usdtBal) })}</div>
    <button class="btn gold big" data-act="nodego">${t('confirm_node')}</button></div>
    <div class="card"><div class="h3">${t('my_node', { n: d.nodes })}</div>
    <div class="row"><span class="muted">${t('claimable')}</span><span>${num(d.pNode, 4)} VAULT</span></div>
    <div class="row"><span class="muted">${t('quota')}</span><span>${num(d.nodeEarned)} / ${num(ncap)} U</span></div>
    ${bar(ncap > 0n ? Number((d.nodeEarned * 10000n) / ncap) / 100 : 0, '#5EEAD4')}
    <button class="btn ${d.pNode > 0n ? 'gold' : 'dark'}" data-act="claimnode" ${d.pNode > 0n ? '' : 'disabled'}>${t('claim_node')}</button></div>
    <div class="xs muted">${t('node_note')}</div>` + histBlock('hs_node', ['node', 'nodeclaim']) + flowBlock('hs_flow_node', ['f_node']);
}
function lpEstText() {
  const d = S.d, a = parseFloat(S.lpAmt) || 0; if (!a || !d.spot) return '';
  const u = lpAmtU(), m = maxLpU();
  if (u > m) return t('limit_lp', { x: fmtU(m).toLocaleString(LOCALES[S.lang] || 'en-US') });
  return t('lp_worth', { x: flN(u).toLocaleString(LOCALES[S.lang] || 'en-US', { maximumFractionDigits: 3 }) }) + ' · ' + t('lp_get', { x: flN(u * (S.lpUseUsdt ? 0.96 : 1)).toLocaleString(LOCALES[S.lang] || 'en-US', { maximumFractionDigits: 2 }) });
}
function lpTotU() { return S.d && S.d.lpVal ? parseFloat(ethers.formatUnits(S.d.lpVal, 18)) : 0; }
function remBps() { const v = parseFloat(S.lpRemU), tot = lpTotU(); if (v > 0 && tot > 0) return Math.min(10000, Math.max(1, Math.round((v / tot) * 10000))); return S.lpPct * 100; }
function remWarn() { const v = parseFloat(S.lpRemU), tot = lpTotU(); return v > tot && tot > 0 ? t('rem_max', { x: flN(tot).toLocaleString(LOCALES[S.lang] || 'en-US', { maximumFractionDigits: 3 }) }) : ''; }
function remEst() {
  const d = S.d; if (!d.lpTotal || !d.rVault || !d.rEver || !d.spot || !d.units) return t('lp_back', { x: '0' });
  const u = (d.units * BigInt(remBps())) / 10000n, v = (d.rVault * u) / d.lpTotal, e = (d.rEver * u) / d.lpTotal;
  const rV2 = d.rVault - v, rE2 = d.rEver - e, ein = (e * 95n) / 100n; // EVER 卖出收 5% 税，再在剩下的池子里卖
  const out = rE2 > 0n && rV2 > 0n ? pcOut(ein, rE2, rV2) : 0n;
  return t('lp_back', { x: num((((v + out) * 96n / 100n) * d.spot) / E18) }); // VAULT 自带约 4% 税（从池子出来时扣）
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
      <div class="inp"><input id="lpamt" inputmode="decimal" placeholder="0" value="${esc(S.lpAmt)}"><span class="muted">${S.lpUseUsdt ? 'USDT' : 'VAULT'}</span></div>
      <div class="xs muted">${t('balance', { x: num(S.lpUseUsdt ? d.usdtBal : d.vaultBal) }).replace('USDT', S.lpUseUsdt ? 'USDT' : 'VAULT')}</div>
      <div class="xs teal" id="lpest">${lpEstText()}</div>
      <div class="xs muted">${t('lp_add_note')}</div>${slipRow()}
      <button class="btn gold big" data-act="lpadd" ${reg ? '' : 'disabled'}>${t('confirm_add')}</button></div>`;
  } else if (d.units > 0n) {
    const totU = lpTotU(), bps = remBps();
    h += `<div class="card"><label class="muted sm" for="lprem">${t('rem_amt')}</label>
      <div class="inp"><input id="lprem" inputmode="decimal" placeholder="0" value="${esc(S.lpRemU)}"><span class="muted">U</span><span class="tab sm-t" data-act="lpmax">MAX</span></div>
      <div class="xs muted">${t('rem_have', { x: num(d.lpVal) })}</div>
      <div class="row g8">${[25, 50, 75, 100].map((p) => `<span class="tab sm-t ${S.lpPct === p ? 'on' : ''}" data-act="lppct" data-v="${p}">${p}%</span>`).join('')}</div>
      <div class="xs warn" id="remwarn">${remWarn()}</div>
      <div class="xs teal" id="remest">${remEst()}</div>
      <div class="xs muted">${t('min_note')}</div>
      <button class="btn gold big" data-act="lprem">${t('confirm_remove')}</button></div>`;
  } else h += `<div class="card muted center">${t('no_lp')}</div>`;
  h += `<div class="card"><div class="h3">${t('my_lp')}</div>
    <div class="row"><span class="muted">${t('lp_in')}</span><span>${d.lpRec > 0n ? num(d.lpRec) + ' U' : '—'}</span></div>
    <div class="row"><span class="muted">${t('lp_now')}</span><span class="teal">${t('about')} ${num(d.lpVal)} U</span></div>
    <div class="row"><span class="muted">${t('lp_div2')}</span><span>${num(d.pLP, 4)} VAULT</span></div>
    <button class="btn ${d.pLP > 0n ? 'gold' : 'dark'}" data-act="claimlp" ${d.pLP > 0n ? '' : 'disabled'}>${t('claim_lp')}</button></div>
    <div class="xs muted" style="line-height:1.7">${t('lp_note')}</div>`;
  h += histBlock('hs_lp', ['lp', 'lpclaim']) + flowBlock('hs_flow_lp', ['f_lp']);
  return h;
}
function pageTeam() {
  if (!S.account) return `<div class="h2">${t('team_title')}</div>` + connectCard();
  const d = S.d; if (!S.ready) return `<div class="card center muted">${t('loading')}</div>`;
  const tm = S.team;
  const have = d.refsNow % 3;
  const link = location.origin + location.pathname + '?ref=' + S.account;
  let h = `<div class="h2">${t('team_title')}</div>
    <div class="card"><div class="h3">${t('invite_link')}</div><div class="row g8"><div class="link">${esc(link)}</div><button class="btn dark sm-b" data-act="copy" data-v="${esc(link)}">${t('copy')}</button></div></div>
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
  h += histBlock('hs_ref', ['ref']);
  return h;
}
function rulesVisual() { try { return window.RULESX ? window.RULESX.html(S.lang) : ''; } catch (e) { return ''; } }
const RXD_DETAIL = { zh: '详细条款', tw: '詳細條款', en: 'Full terms', ms: 'Terma penuh', hi: 'पूरी शर्तें', vi: 'Điều khoản chi tiết', th: 'เงื่อนไขทั้งหมด', ja: '詳細な規約', ko: '상세 약관', id: 'Ketentuan lengkap' };
function rxd(k) { return RXD_DETAIL[S.lang] || RXD_DETAIL.en; }
function pageRules() {
  const b = (h, p) => `<div class="card"><div class="h3">${t(h)}</div><div class="muted sm" style="line-height:1.7">${t(p)}</div></div>`;
  return `<div class="h2">${t('rules_title')}</div>${rulesVisual()}<div class="h3" style="margin-top:6px">${rxd('tit_detail')}</div>${b('r1h', 'r1')}${b('r2h', 'r2')}${b('r3h', 'r3')}${b('r4h', 'r4')}<div class="xs muted" style="line-height:1.7">${t('r5')}</div><div class="xs muted center" style="text-align:center">EVER DApp ${VERSION}</div>`;
}
const VERSION = 'v36';
const HI = {
  ledger: new ethers.Interface(['event Registered(address indexed user,address indexed sponsor)', 'event Invested(address indexed user,uint32 round,uint256 amount,uint256 totalInvested)']),
  entry: new ethers.Interface(['event Bought(address indexed member,address indexed sponsor,uint256 amount,address order,uint256 burned,uint256 toMarketing,uint256 sponsorPaid,uint256 toBonus)']),
  order: new ethers.Interface(['event Bought(uint256 daysCovered,uint256 usdtSpent,uint256 everGot)', 'event Sold(uint256 everSold,bool toUsdt,uint256 gotValueUsdt,uint256 paidToMember)', 'event Settled(uint256 everBurned,uint256 usdtToPlatform)']),
  lpm: new ethers.Interface(['event LiquidityAdded(address indexed member,uint256 vaultIn,uint256 units)', 'event LiquidityRemoved(address indexed member,uint256 units,uint256 vaultOut)']),
  nodes: new ethers.Interface(['event NodeBought(address indexed buyer,uint256 count,uint256 paid)']),
  dist: new ethers.Interface(['event Claimed(uint8 indexed book,address indexed user,uint256 paid,uint256 toPlatform)']),
  bonus: new ethers.Interface(['event Claimed(uint256 indexed month,address indexed member,uint256 paid,uint256 toPlatform)']),
  erc: new ethers.Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']),
  market: new ethers.Interface(['event Listed(uint256 indexed id,address indexed seller,uint256 amount)', 'event Bought(uint256 indexed id,address indexed buyer,address indexed seller,uint256 amount,bool paidVault,uint256 cost,uint256 buyerFee,uint256 sellerFee)', 'event Cancelled(uint256 indexed id,address indexed seller,uint256 returned)']),
};
const pad = (a) => ethers.zeroPadValue(a, 32);
async function histBps(head) { // 每秒多少个区块（测试网和主网不一样）
  try { const a = await rp.getBlock(head - 20000), b = await rp.getBlock(head); const dt = b.timestamp - a.timestamp; if (dt > 0) return 20000 / dt; } catch (e) {}
  return 1 / 3;
}
async function histOlder() {
  if (S.histLoading) return;
  const key = 'ever_hist4_' + CHAIN_ID + '_' + A.ledger + '_' + S.account;
  S.histOlderBusy = true; render();
  try {
    const c = JSON.parse(localStorage.getItem(key) || 'null');
    if (c && c.first != null && c.first > NET.startBlock) {
      const head = await rp.getBlockNumber(), bps = await histBps(head);
      c.pendingFirst = Math.max(NET.startBlock, c.first - Math.round(10 * 86400 * bps));
      localStorage.setItem(key, JSON.stringify(c));
    }
  } catch (e) {}
  S.histOlderBusy = false; S.hist = null; S.histPct = 0; await loadHistory(false, true);
}
const histOlderBtn = () => { const zh = S.lang === 'zh' || S.lang === 'tw'; const c = S.histMore; return `<div class="xs muted center" style="text-align:center;margin-top:6px">${zh ? '默认显示最近 10 天' : 'Showing the last 10 days'}</div><div class="center" style="text-align:center"><span class="tab sm-t" data-act="histolder">${zh ? '查看更早 10 天' : 'Load 10 earlier days'}</span></div>`; };
async function histChunk(f, to, me, orders) {
  const mt = pad(me), ev = (i, n) => i.getEvent(n).topicHash;
      const rows = [];
      const q = (address, topics, iface, kind) => rp.getLogs({ address, topics, fromBlock: f, toBlock: to }).then((ls) => ls.forEach((l) => { try { const p = iface.parseLog(l); rows.push({ b: l.blockNumber, i: l.index, tx: l.transactionHash, tk: l.address, k: kind + ':' + p.name, a: p.args.map((x) => (typeof x === 'bigint' ? x.toString() : String(x))) }); } catch (e) {} }));
      const toks = [A.usdt, A.vault, A.ever];
      const jobsQ = [
        q(toks, [ev(HI.erc, 'Transfer'), mt], HI.erc, 'tr'),
        q(toks, [ev(HI.erc, 'Transfer'), null, mt], HI.erc, 'tr'),
        q(A.ledger, [ev(HI.ledger, 'Registered'), mt], HI.ledger, 'ledger'),
        q(A.ledger, [ev(HI.ledger, 'Invested'), mt], HI.ledger, 'ledger'),
        q(A.entry, [ev(HI.entry, 'Bought'), null, mt], HI.entry, 'entryRef'),
        q(A.lpm, [[ev(HI.lpm, 'LiquidityAdded'), ev(HI.lpm, 'LiquidityRemoved')], mt], HI.lpm, 'lpm'),
        q(A.nodes, [ev(HI.nodes, 'NodeBought'), mt], HI.nodes, 'nodes'),
        q(A.dist, [ev(HI.dist, 'Claimed'), null, mt], HI.dist, 'dist'),
        q(A.bonus, [ev(HI.bonus, 'Claimed'), null, mt], HI.bonus, 'bonus'),
        q(A.market, [ev(HI.market, 'Listed'), null, mt], HI.market, 'mkt'),
        q(A.market, [ev(HI.market, 'Cancelled'), null, mt], HI.market, 'mkt'),
        q(A.market, [ev(HI.market, 'Bought'), null, mt], HI.market, 'mktbuy'),
        q(A.market, [ev(HI.market, 'Bought'), null, null, mt], HI.market, 'mktsell'),
      ];
      if (orders.length) jobsQ.push(q(orders, [[ev(HI.order, 'Bought'), ev(HI.order, 'Sold'), ev(HI.order, 'Settled')]], HI.order, 'order'));
      await Promise.all(jobsQ);
      return rows;
}

async function loadHistory(force, older) {
  if (!configured || !S.account) return;
  S.histLoading = true; render();
  const me = S.account, key = 'ever_hist4_' + CHAIN_ID + '_' + A.ledger + '_' + me;
  let cache = null, old = null;
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && c.rows && c.first != null) { old = c; if (!force) cache = c; } } catch (e) {}
  try {
    const head = await rp.getBlockNumber(), STEP = 9000, orders = (S.d.orders || []).map((o) => o.addr);
    const mt = pad(me);
    const cutoff = Math.max(NET.startBlock, head - Math.round(10 * 86400 * (await histBps(head))));
    if (!cache) { // 第一次，或点了 Refresh 找回：从最近 10 天重新找一轮，已经记下的不会丢
      cache = { first: old ? Math.min(old.first, cutoff) : cutoff, last: cutoff - 1, rows: old ? old.rows : [], ordLast: null };
      if (old && old.older) cache.older = true;
    }
    try { if (await histFileApply(cache, me)) { try { localStorage.setItem(key, JSON.stringify(cache)); } catch (e) {} await histShow(cache); render(); } } catch (e) {}
    const jobs = [];
    for (let f = cache.last + 1; f <= head; f += STEP) jobs.push([f, Math.min(head, f + STEP - 1)]);
    const doChunk = ([f, to]) => histChunk(f, to, me, orders);
    // 更早的 10 天（用户点了「查看更早」）
    if (cache.pendingFirst != null && cache.pendingFirst < cache.first) {
      const oj = []; for (let f = cache.pendingFirst; f < cache.first; f += STEP) oj.push([f, Math.min(cache.first - 1, f + STEP - 1)]);
      let okAll = true;
      for (let j = 0; j < oj.length && okAll; j += 3) {
        const part = oj.slice(j, j + 3);
        const res = await Promise.all(part.map(async (job) => { for (let k = 0; k < 4; k++) { try { return await doChunk(job); } catch (e) { await sleep(800 * (k + 1)); } } return null; }));
        if (res.some((x) => x === null)) { okAll = false; break; }
        res.forEach((x) => { cache.rows = cache.rows.concat(x); });
        S.histPct = Math.round(((j + 3) / oj.length) * 100); try { render(); } catch (e) {}
      }
      if (okAll) { cache.first = cache.pendingFirst; delete cache.pendingFirst; cache.older = true; }
    }
    // 一小段一小段查，失败自动重试；每查完一段就记住进度，下次接着查，不会从头再来
    let failed = false;
    for (let j = 0; j < jobs.length && !failed; j += 3) {
      const part = jobs.slice(j, j + 3);
      const res = await Promise.all(part.map(async (job) => {
        for (let k = 0; k < 4; k++) { try { return await doChunk(job); } catch (e) { await sleep(800 * (k + 1)); } }
        return null;
      }));
      for (let x = 0; x < part.length; x++) {
        if (res[x] === null) { failed = true; break; }
        cache.rows = cache.rows.concat(res[x]); cache.last = part[x][1];
      }
      if (!failed && jobs.length > 6) { S.histPct = Math.round(((j + 3) / jobs.length) * 100); if (S.tab === 'home' || true) { try { render(); } catch (e) {} } }
    }
    if (!failed) { cache.last = head; cache.ordLast = head; }
    const seen = new Set(); cache.rows = cache.rows.filter((r) => { const k = r.tx + ':' + r.i; if (seen.has(k)) return false; seen.add(k); return true; });
    cache.rows.sort((x, y) => y.b - x.b || y.i - x.i);
    try { localStorage.setItem(key, JSON.stringify(cache)); } catch (e) {}
    // 时间
    const tsKey = 'ever_ts_' + CHAIN_ID; let tsMap = {}; try { tsMap = JSON.parse(localStorage.getItem(tsKey) || '{}'); } catch (e) {}
    const need = [...new Set(cache.rows.slice(0, 200).map((r) => r.b))].filter((b) => !tsMap[b]);
    await Promise.all(need.map(async (b) => { const bl = await safe(rp.getBlock(b), null); if (bl) tsMap[b] = bl.timestamp; }));
    try { localStorage.setItem(tsKey, JSON.stringify(tsMap)); } catch (e) {}
    S.hist = { rows: cache.rows, ts: tsMap };
  } catch (e) { S.hist = S.hist || { rows: [], ts: {}, err: true }; }
  S.histLoading = false; render();
}
// ---- 本地记录：打开页面直接显示，不去扫链。只补「我刚做的交易」和「机器人替我买的」
function histCacheGet() { try { const c = JSON.parse(localStorage.getItem('ever_hist4_' + CHAIN_ID + '_' + A.ledger + '_' + S.account) || 'null'); if (c && c.rows && c.first != null) return c; } catch (e) {} return null; }
async function histShow(cache) {
  const tsKey = 'ever_ts_' + CHAIN_ID; let tsMap = {}; try { tsMap = JSON.parse(localStorage.getItem(tsKey) || '{}'); } catch (e) {}
  const need = [...new Set(cache.rows.slice(0, 200).map((r) => r.b))].filter((b) => !tsMap[b]);
  await Promise.all(need.map(async (b) => { const bl = await safe(rp.getBlock(b), null); if (bl) tsMap[b] = bl.timestamp; }));
  try { localStorage.setItem(tsKey, JSON.stringify(tsMap)); } catch (e) {}
  S.hist = { rows: cache.rows, ts: tsMap };
}
// ---- 历史记录文件：同步程序把每个人的操作日志整理成 hist.json / orders.json（免费节点不给翻旧日志）
let HF = { d: null, t: 0, p: null };
async function dataFileGet(name, ok) {
  const urls = (CFG.dataBase ? [CFG.dataBase + name] : []).concat([name]);
  let best = null;
  for (const u of urls) {
    try {
      const r = await fetch(u + (u.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) continue;
      const f = await r.json();
      if (!f || f.v !== 1 || Number(f.chain) !== CHAIN_ID || !Array.isArray(f.ev) || !ok(f)) continue;
      if (!best || f.ev.length > best.ev.length) best = f;
    } catch (e) {}
  }
  return best;
}
async function histFileGet() {
  if (HF.d && Date.now() - HF.t < 300000) return HF.d;
  if (HF.p) return HF.p;
  HF.p = (async () => {
    const best = await dataFileGet('hist.json', (f) => Array.isArray(f.keys) && String(f.ledger || '').toLowerCase() === String(A.ledger).toLowerCase());
    if (best) { HF.d = best; HF.t = Date.now(); }
    HF.p = null; return best;
  })();
  return HF.p;
}
// 返回 true 表示合并进了新记录
async function histFileApply(cache, me) {
  const f = await histFileGet(); if (!f) return false;
  const kinds = { ledger: [HI.ledger, 1, 'ledger'], entry: [HI.entry, 2, 'entryRef'], lpm: [HI.lpm, 1, 'lpm'], nodes: [HI.nodes, 1, 'nodes'], dist: [HI.dist, 2, 'dist'], bonus: [HI.bonus, 2, 'bonus'] };
  const mine = pad(me).toLowerCase(), rows = [];
  for (const e of f.ev) {
    try {
      const [b, i, tx, ai, topics, data] = e, key = f.keys[ai]; if (!key) continue;
      const tp = topics.map((x) => x.toLowerCase());
      let kd = kinds[key[0]], iface, kind, ui;
      if (kd) { iface = kd[0]; ui = kd[1]; kind = kd[2]; }
      else if (key[0] === 'market') {
        iface = HI.market; const nm = iface.getEvent(topics[0]) ? iface.getEvent(topics[0]).name : '';
        if (nm === 'Bought') { if (tp[2] === mine) { ui = 2; kind = 'mktbuy'; } else if (tp[3] === mine) { ui = 3; kind = 'mktsell'; } else continue; }
        else if (nm === 'Listed' || nm === 'Cancelled') { ui = 2; kind = 'mkt'; } else continue;
      } else continue;
      if (tp[ui] !== mine) continue;
      const p = iface.parseLog({ topics, data }); if (!p) continue;
      rows.push({ b, i, tx, tk: ethers.getAddress(key[1]), k: kind + ':' + p.name, a: p.args.map((x) => (typeof x === 'bigint' ? x.toString() : String(x))) });
    } catch (err) {}
  }
  try { const orow = await ordFileRows(); if (orow.length) rows.push(...orow); } catch (e) {}
  if (!rows.length) return false;
  const n0 = cache.rows.length; histMerge(cache, rows);
  return cache.rows.length !== n0;
}
// 订单记录文件：机器人每天买币、卖出、出局销毁
let OF = { d: null, t: 0, p: null };
async function ordFileGet() {
  if (OF.d && Date.now() - OF.t < 300000) return OF.d;
  if (OF.p) return OF.p;
  OF.p = (async () => {
    const best = await dataFileGet('orders.json', (f) => Array.isArray(f.orders) && A.factory && String(f.factory || '').toLowerCase() === String(A.factory).toLowerCase());
    if (best) { OF.d = best; OF.t = Date.now(); }
    OF.p = null; return best;
  })();
  return OF.p;
}
async function ordFileRows() {
  const mine = new Set((S.d.orders || []).map((o) => lc(o.addr))); if (!mine.size) return [];
  const f = await ordFileGet(); if (!f) return [];
  const names = ['Bought', 'Sold', 'Settled'], out = [];
  for (const e of f.ev) {
    const ad = f.orders[e[3]]; if (!ad || !mine.has(lc(ad))) continue;
    const nm = names[e[4]], w = e.slice(5).map((x) => String(x));
    const a = nm === 'Sold' ? [w[0], w[1] === '1' || w[1] === 'true' ? 'true' : 'false', w[2], w[3]] : w;
    out.push({ b: e[0], i: e[1], tx: e[2], tk: ethers.getAddress(ad), k: 'order:' + nm, a });
  }
  return out;
}
function histMerge(cache, rows) {
  const seen = new Set(); cache.rows = cache.rows.concat(rows).filter((r) => { const k = r.tx + ':' + r.i; if (seen.has(k)) return false; seen.add(k); return true; });
  cache.rows.sort((x, y) => y.b - x.b || y.i - x.i);
}
let histBusy = false;
async function histApplyNew() {
  if (histBusy || !configured || !S.account || S.histLoading) return;
  const cache = histCacheGet(); if (!cache) return;
  histBusy = true;
  try {
    let changed = false;
    const me = S.account, orders = (S.d.orders || []).map((o) => o.addr);
    S.histPend = S.histPend || [];
    const pend = S.histPend.splice(0);
    for (const bn of pend) { try { histMerge(cache, await histChunk(bn, bn, me, orders)); changed = true; } catch (e) { S.histPend.push(bn); } }
    // 机器人每天替我买的：只有「订单已买天数」比记录多的时候，才去查这几张订单（不是每次都查）
    const known = {}; cache.rows.forEach((r) => { if (r.k === 'order:Bought') known[lc(r.tk)] = (known[lc(r.tk)] || 0) + 1; });
    const behind = (S.d.orders || []).filter((o) => (known[lc(o.addr)] || 0) < o.days);
    if (behind.length) {
      const head = await rp.getBlockNumber(); let f = cache.ordLast != null ? cache.ordLast + 1 : Math.max(NET.startBlock, cache.first), ok = true;
      const topics = [[HI.order.getEvent('Bought').topicHash, HI.order.getEvent('Sold').topicHash, HI.order.getEvent('Settled').topicHash]];
      for (; f <= head && ok; f += 9000) {
        const to = Math.min(head, f + 8999);
        try {
          const ls = await rp.getLogs({ address: behind.map((o) => o.addr), topics, fromBlock: f, toBlock: to });
          const rows = []; ls.forEach((l) => { try { const p = HI.order.parseLog(l); rows.push({ b: l.blockNumber, i: l.index, tx: l.transactionHash, tk: l.address, k: 'order:' + p.name, a: p.args.map((x) => (typeof x === 'bigint' ? x.toString() : String(x))) }); } catch (e) {} });
          histMerge(cache, rows); changed = true; cache.ordLast = to;
        } catch (e) { ok = false; }
      }
    }
    if (changed) { try { localStorage.setItem('ever_hist4_' + CHAIN_ID + '_' + A.ledger + '_' + me, JSON.stringify(cache)); } catch (e) {} await histShow(cache); render(); }
  } catch (e) {} finally { histBusy = false; }
}

function histText(r) {
  if (r.k.startsWith('tr:')) {
    const out = lc(r.a[0]) === lc(S.account), sym = tokSym(r.tk), v = BigInt(r.a[2]);
    if (v === 0n) return null;
    return (out ? '− ' : '+ ') + num(v, sym === 'EVER' ? 2 : 6) + ' ' + sym + (out ? '  →  ' : '  ←  ') + cpName(cpOf(r));
  }
  const [kind, name] = r.k.split(':'), a = r.a, n = (i, dp) => num(BigInt(a[i]), dp);
  if (kind === 'ledger' && name === 'Registered') return t('h_register');
  if (kind === 'ledger') return t('h_invest', { a: n(2) });
  if (kind === 'entryRef') return BigInt(a[6]) > 0n ? t('h_reward', { a: n(6) }) : null;
  if (kind === 'lpm' && name === 'LiquidityAdded') return '+ ' + t('h_lp_add', { a: n(1) });
  if (kind === 'lpm') return '− ' + t('h_lp_rm', { a: n(2) });
  if (kind === 'nodes') return t('h_node', { a: a[1], b: n(2) });
  if (kind === 'dist') return t('h_claim' + a[0], { a: n(2, 4) });
  if (kind === 'bonus') return t('h_bonus', { a: n(2) });
  if (kind === 'mkt' && name === 'Listed') return t('h_mk_list', { a: n(2, 0) });
  if (kind === 'mkt') return t('h_mk_cancel', { a: n(2, 0) });
  if (kind === 'mktbuy') return t('h_mk_buy', { a: n(3, 0), b: n(5, a[4] === 'true' ? 4 : 2), c: a[4] === 'true' ? 'VAULT' : 'U' });
  if (kind === 'mktsell') return t('h_mk_sell', { a: n(3, 0), b: n(5, a[4] === 'true' ? 4 : 2), c: a[4] === 'true' ? 'VAULT' : 'U' });
  if (kind === 'order' && name === 'Bought') return t('h_daily', { a: n(1, 3), b: n(2, 0) });
  if (kind === 'order' && name === 'Sold') return t('h_sold', { a: n(0, 0), b: n(3, a[1] === 'true' ? 2 : 4), c: a[1] === 'true' ? 'U' : 'VAULT' });
  if (kind === 'order') return '− ' + t('h_settled', { a: n(0, 0) });
  return null;
}
function histModalHtml() {
  if (!S.histOpen) return '';
  const h = S.hist, rows = h ? h.rows.map((r) => ({ r, tx: histText(r) })).filter((x) => x.tx).slice(0, 150) : [];
  return `<div class="modal"><div class="sheet" style="text-align:left;max-height:85vh;overflow:auto"><div class="row"><div class="h3">${t('history')}</div><span class="row g8" style="gap:8px"><span class="tab sm-t" data-act="histrefresh">${t('h_refresh')}</span><span class="tab sm-t" data-act="hist">✕</span></span></div>
    <div class="xs muted">${t('h_note')}</div>
    ${S.histLoading && !rows.length ? `<div class="muted center sm">${t('loading')}</div>` : rows.length ? rows.map(({ r, tx }) => `<div class="row sm" style="border-bottom:1px solid var(--bd);padding:9px 0;align-items:flex-start"><span style="flex:1">${esc(tx)}<div class="xs muted">${h.ts[r.b] ? new Date(h.ts[r.b] * 1000).toLocaleString(LOCALES[S.lang] || 'en-US') : '#' + r.b}</div></span><a class="teal xs" style="text-decoration:underline;margin-left:10px" target="_blank" rel="noopener" href="${NET.explorer}/tx/${esc(r.tx)}">${t('view')}</a></div>`).join('') : `<div class="muted center sm">${t('no_history')}</div>`}</div></div>`;
}
// ---- 历史记录页（和 Bullish 一样：分类按钮 + 点进去看详情）
const HG_ORDER = ['buy', 'sell', 'reinv', 'lock', 'lp', 'node', 'div', 'team', 'reg', 'market', 'flow'];
function hGroup(r) {
  if (r.k.startsWith('tr:')) return 'flow';
  const c = histCat(r);
  if (c === 'buy' || c === 'daily') return 'buy';
  if (c === 'sell') return 'sell';
  if (c === 'reinv' || c === 'reinvadd') return 'reinv';
  if (c === 'lock') return 'lock';
  if (c === 'lp') return 'lp';
  if (c === 'node') return 'node';
  if (c === 'lpclaim' || c === 'holdclaim' || c === 'nodeclaim') return 'div';
  if (c === 'ref' || c === 'bonus') return 'team';
  if (c === 'reg') return 'reg';
  if (c === 'market') return 'market';
  return '';
}
function hRows() {
  const h = S.hist; if (!h) return [];
  const f = S.hf || 'all', days = +(S.hp || 0), q = (S.hq || '').trim().toLowerCase(), now = Date.now() / 1000;
  const out = [];
  h.rows.forEach((r, i) => {
    const g = hGroup(r); if (!g) return;
    if (f === 'all' ? g === 'flow' : g !== f) return;
    const tx = histText(r); if (!tx) return;
    const ts = h.ts[r.b] || 0;
    if (days > 0 && (!ts || now - ts > days * 86400)) return;
    if (q && !(tx.toLowerCase().includes(q) || (hLabel(g)).toLowerCase().includes(q))) return;
    out.push({ r, tx, g, ts, i });
  });
  return out;
}
function hLabel(g) { return t('hg_' + g); }
function hTime(ts, b) { return ts ? new Date(ts * 1000).toLocaleString(LOCALES[S.lang] || 'en-US') : '#' + b; }
function histEntry() {
  return `<div class="card"><button class="btn dark big" data-act="go" data-p="hist">${t('hist_entry')}</button></div>`;
}
function pageHist() {
  if (!S.account) return `<div class="h2">${t('hist_title')}</div>` + connectCard();
  const h = S.hist;
  const present = {}; if (h) h.rows.forEach((r) => { const g = hGroup(r); if (g && histText(r)) present[g] = true; });
  const chips = ['all'].concat(HG_ORDER.filter((g) => present[g]));
  const f = S.hf || 'all', rows = hRows(), lim = S.hn || 20;
  const row = (x) => `<div class="hrow" data-act="hdetail" data-v="${x.i}" style="cursor:pointer"><span style="flex:1"><div class="xs teal">${esc(hLabel(x.g))}</div>${esc(x.tx)}<div class="xs muted">${hTime(x.ts, x.r.b)}</div></span><span class="muted">›</span></div>`;
  return `<div class="row"><div class="h2">${t('hist_title')}</div><span class="tab sm-t" data-act="histrefresh">${t('h_refresh')}</span></div>
    <div class="card"><div class="row g8" style="flex-wrap:wrap;gap:8px">${chips.map((g) => `<span class="tab sm-t ${f === g ? 'on' : ''}" data-act="hgrp" data-v="${g}">${g === 'all' ? t('hist_all') : hLabel(g)}</span>`).join('')}</div>
    <div class="row g8" style="gap:8px;margin-top:10px">${[['0', 'hist_p0'], ['1', 'hist_p1'], ['7', 'hist_p7']].map(([v, k]) => `<span class="tab sm-t ${String(S.hp || 0) === v ? 'on' : ''}" data-act="hper" data-v="${v}">${t(k)}</span>`).join('')}</div>
    <div class="inp" style="margin-top:10px"><input id="hq" type="search" placeholder="${esc(t('hist_search'))}" value="${esc(S.hq || '')}" style="font-size:15px"></div></div>
    <div class="card">${S.histLoading && !rows.length ? `<div class="muted center sm">${t('loading')}</div>` : rows.length ? rows.slice(0, lim).map(row).join('') : `<div class="muted center sm">${t('no_history')}</div>`}
    ${rows.length > lim ? `<div class="center" style="text-align:center;margin-top:8px"><span class="tab sm-t" data-act="hmore2">${t('hist_more')}</span></div>` : ''}${histOlderBtn()}</div>`;
}
function histDetailHtml() {
  const x = S.hd; if (!x) return '';
  const tx = r2tx(x);
  return `<div class="modal" data-act="hbg"><div class="sheet" style="text-align:left"><div class="row"><div class="h3">${t('hist_detail')}</div></div>
    <div class="row sm"><span class="muted">${t('hist_type')}</span><span>${esc(hLabel(x.g))}</span></div>
    <div class="sm" style="line-height:1.5;word-break:break-word">${esc(x.tx)}</div>
    <div class="row sm"><span class="muted">${t('hist_time')}</span><span>${hTime(x.ts, x.r.b)}</span></div>
    <div class="row sm"><span class="muted">${t('hist_hash')}</span><span class="xs" style="word-break:break-all;text-align:right;max-width:70%">${esc(tx)}</span></div>
    <button class="btn dark" data-act="copy" data-v="${esc(tx)}">${t('hist_copy')}</button>
    <a class="btn gold" target="_blank" rel="noopener" href="${NET.explorer}/tx/${esc(tx)}" style="text-align:center;text-decoration:none">${t('hist_scan')}</a>
    <button class="btn dark" data-act="hclose">${t('hist_close')}</button></div></div>`;
}
function r2tx(x) { return x.r.tx || ''; }
document.addEventListener('input', (ev) => {
  if (ev.target && ev.target.id === 'hq') { S.hq = ev.target.value; S.hn = 20; render(); }
});

function bonusModalHtml() {
  const b = S.bonusModal; if (!b) return '';
  return `<div class="modal"><div class="sheet"><div class="h3">${t('bonus_title')}</div>
    <div class="big-n">${num(b.amount)} <small>USDT</small></div><div class="muted sm">${t('bonus_detail', { s: b.shares })}</div>
    <button class="btn gold big" data-act="bonusclaim" data-m="${b.month}">${t('claim')}</button><button class="btn dark" data-act="bonuslater" style="margin-top:8px">${t('later')}</button></div></div>`;
}
// ------------------------------------------------------------------ 市场（挂卖）
const MFEE = 250n; // 2.5%
const M1 = 1_000_000n; // 价格按「每 100 万 EVER」显示
function mktUnit(p) { return p * M1; } // 每 1 EVER 的 wei 价 → 每 100 万 EVER
async function loadMarket() {
  if (!configured) return;
  S.mkt = S.mkt || { items: [], loading: false };
  S.mkt.loading = true; render();
  try {
    const cnt = Number(await R.market.count()), from = Math.max(0, cnt - 200), items = [];
    for (let f = from; f < cnt; f += 100) {
      const r = await R.market.page(f, Math.min(100, cnt - f));
      r.sellers.forEach((sl, i) => items.push({ id: f + i, seller: sl, left: r.lefts[i] }));
    }
    S.mkt.items = items.filter((x) => x.left > 0n).reverse();
  } catch (e) { S.mkt.err = true; }
  S.mkt.loading = false; render();
}
function mkWorth(amtWei, vault) { // 按池子现价估算 amtWei 个 EVER 值多少（VAULT 或 U）
  const d = S.d; if (!d.rVault || !d.rEver || !d.spot) return 0n;
  const v = (amtWei * d.rVault) / d.rEver;
  return vault ? v : (v * d.spot) / E18;
}
function mkCost(it, amtWei, vault) { const c = mkWorth(amtWei, vault); return { cost: c, total: c + (c * MFEE) / 10000n, get: c - (c * MFEE) / 10000n }; }
function mktAmt(id) { try { return ethers.parseUnits(String((S.mbuy || {})['a' + id] || '0') || '0', 18); } catch (e) { return 0n; } }
function mktPayVault(it) { return (S.mbuy || {})['v' + it.id] === 1; }
function mktBuyInfo(it) {
  const a = mktAmt(it.id), vt = mktPayVault(it);
  if (a <= 0n) return '';
  if (a > it.left) return t('mk_too_many');
  const c = mkCost(it, a, vt);
  const base = t('mk_you_pay', { x: numS(c.total, vt ? 4 : 2), c: vt ? 'VAULT' : 'U' });
  if (!vt) return base;
  const uTot = (c.total * (S.d.spot || 0n)) / E18; // VAULT 折成 U，方便对照
  return base + ' ≈ ' + numS(uTot, 4) + ' U';
}
function mktCard(it) {
  const mine = S.account && it.seller.toLowerCase() === S.account.toLowerCase();
  const cp = evPriceM();
  const vt = mktPayVault(it);
  let h = `<div class="card gold-b"><div class="row"><b style="font-size:18px">${num(it.left, 0)} EVER</b><span class="xs muted">#${it.id} · ${mine ? t('mk_mine') : short(it.seller)}</span></div>
    ${cp ? `<div class="xs muted">${t('mk_per_m_now')}: ≈ ${num(cp.u, 6)} U · ≈ ${num(cp.v, 6)} VAULT</div>` : ''}
    <div class="row g8"><span class="tab sm-t ${!vt ? 'on' : ''}" data-act="mkpay" data-id="${it.id}" data-v="0">${t('mk_pay_u')}</span><span class="tab sm-t ${vt ? 'on' : ''}" data-act="mkpay" data-id="${it.id}" data-v="1">${t('mk_pay_v')}</span></div>
    <div class="inp"><input id="mb${it.id}" inputmode="decimal" placeholder="${t('mk_amt_ph')}" value="${esc((S.mbuy || {})['a' + it.id] || '')}"><span class="tab sm-t" data-act="mkall" data-id="${it.id}">MAX</span></div>
    <div class="h3 teal" id="mbi${it.id}">${esc(mktBuyInfo(it))}</div>
    <div class="xs muted">${t('mk_float_buy')}</div>
    <button class="btn gold big" data-act="mkbuy" data-id="${it.id}">${t('mk_buy')}</button>`;
  if (mine) h += `<button class="btn dark" data-act="mkcancel" data-id="${it.id}">${t('mk_cancel')}</button>`;
  return h + '</div>';
}
function mktSellInfo() {
  let a = 0n;
  try { a = ethers.parseUnits(nn(S.msell.a || '0') || '0', 18); } catch (e) {}
  if (a <= 0n) return '';
  const u = mkWorth(a, false), v = mkWorth(a, true);
  return t('mk_sell_get', { gu: numS((u * (10000n - MFEE)) / 10000n, 4), gv: numS((v * (10000n - MFEE)) / 10000n, 4) });
}
function mktSellBoxes() {
  let a = 0n;
  try { a = ethers.parseUnits(nn(S.msell.a || '0') || '0', 18); } catch (e) {}
  const g = (v) => (a > 0n ? numS((v * (10000n - MFEE)) / 10000n, 4) : '0');
  const box = (val, c) => `<div class="card" style="flex:1;text-align:center;margin:0;padding:12px 6px"><div class="xs muted">${c}</div><div style="font-size:20px;font-weight:700" class="teal">≈ ${val}</div></div>`;
  return box(g(mkWorth(a, false)), 'USDT') + box(g(mkWorth(a, true)), 'VAULT');
}
function mktSellRate() {
  let a = 0n;
  try { a = ethers.parseUnits(nn(S.msell.a || '0') || '0', 18); } catch (e) {}
  if (a <= 0n) return '';
  return t('mk_sell_worth', { u: numS(mkWorth(a, false), 4), v: numS(mkWorth(a, true), 4) });
}
function mktAutoV() {
  // VAULT 价 = U 价 ÷ VAULT 的 U 价格（自动算，也可以自己改）
  const sp = S.d.spot; if (!sp || sp === 0n) return;
  try { const pu = ethers.parseUnits(String(S.msell.pu || '0') || '0', 18); if (pu <= 0n) { S.msell.pv = ''; return; } S.msell.pv = ethers.formatUnits((pu * E18) / sp, 18).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''); } catch (e) {}
}
function evPriceM() {
  const d = S.d; if (!d.rVault || !d.rEver || !d.spot) return null;
  const v = (d.rVault * M1 * E18) / d.rEver, u = (v * d.spot) / E18;
  return { u, v };
}
const fmtP = (w) => { let x = ethers.formatUnits(w, 18); if (x.includes('.')) x = x.replace(/0+$/, '').replace(/\.$/, ''); return x; };
function pageMarket() {
  const tabs = `<div class="row g8"><span class="tab" data-act="go" data-p="buy">${t('buy_ever')}</span><span class="tab" data-act="go" data-p="node">${t('buy_node')}</span><span class="tab on" data-act="go" data-p="market">${t('market')}</span></div>`;
  if (!S.account) return tabs + connectCard();
  if (!S.ready) return tabs + `<div class="card center muted">${t('loading')}</div>`;
  S.msell = S.msell || { a: '', pu: '', pv: '', vEdited: false };
  const cp = evPriceM();
  const d = S.d, m = S.mkt || { items: [], loading: false };
  const mt = S.mkTab || 'buy';
  let h = tabs + `<div class="row g8"><span class="tab big-t ${mt === 'buy' ? 'on' : ''}" data-act="mktab" data-v="buy" style="flex:1;text-align:center;padding:12px 0;font-size:16px">${t('mk_tab_buy')}</span><span class="tab big-t ${mt === 'sell' ? 'on' : ''}" data-act="mktab" data-v="sell" style="flex:1;text-align:center;padding:12px 0;font-size:16px">${t('mk_tab_sell')}</span></div>`;
  if (mt === 'sell') {
    h += `<div class="card gold-b"><div class="h3">${t('mk_sell_title')}</div>
    <div class="row sm"><span class="muted">${t('mk_my_ever')}</span><span>${num(d.everBal || 0n, 0)} EVER</span></div>
    <div class="inp"><input id="msa" inputmode="decimal" placeholder="${t('mk_amt_ph')}" value="${esc(S.msell.a)}"><span class="tab sm-t" data-act="mksmax">MAX</span></div>
    <div class="xs muted">${t('mk_get_title')}</div>
    <div class="row g8" id="msbox">${mktSellBoxes()}</div>
    ${cp ? `<div class="sm muted">${t('mk_cur_price', { u: num(cp.u, 6), v: num(cp.v, 6) })}</div>` : ''}
    <div class="xs muted">${t('mk_fee_note')}</div>
    <div class="xs gold">${t('mk_float_sell')}</div>
    <button class="btn gold big" data-act="mklist">${t('mk_list')}</button></div>`;
  } else {
    h += `<div class="row"><div class="h3">${t('mk_open')}</div><span class="tab sm-t" data-act="mkrefresh">${t('h_refresh')}</span></div>`;
    h += m.loading && !m.items.length ? `<div class="card center muted">${t('loading')}</div>` : m.items.length ? m.items.map(mktCard).join('') : `<div class="card center muted">${t('mk_none')}</div>`;
  }
  h += histBlock('hs_market', ['market']) + flowBlock('hs_flow_mkt', ['f_mkt']);
  return h;
}
async function doMkList() {
  const ms = S.msell || {};
  let a = 0n;
  try { a = ethers.parseUnits(nn(ms.a || '0') || '0', 18); } catch (e) { return toast(t('mk_err_amt'), 'err'); }
  if (a <= 0n) return toast(t('mk_err_amt'), 'err');
  if (a > (S.d.everBal || 0n)) return toast(t('no_balance'), 'err');
  if (!(await ensureAllowance(R.ever, A.market, a))) return;
  if (await runTx(() => W.market.list(a), 'Market list ' + num(a, 0) + ' EVER')) { S.msell = { a: '' }; S.mkTab = 'buy'; await refresh(); await loadMarket(); }
}
async function doMkBuy(id) {
  const it = (S.mkt.items || []).find((x) => x.id === id); if (!it) return;
  const a = mktAmt(id), vt = mktPayVault(it);
  if (a <= 0n) return toast(t('mk_err_amt'), 'err');
  if (a > it.left) return toast(t('mk_too_many'), 'err');
  await ensureFresh();
  let q; for (let k = 0; k < 3; k++) { try { q = await R.market.quote(a, vt); break; } catch (e) { await sleep(2500); } }
  if (q === undefined) return toast(t('err_price_moved'), 'err');
  const tot = q + (q * MFEE) / 10000n, maxT = (tot * 110n) / 100n; // 价格浮动，最多允许比现在多 10%
  if (tot > (vt ? S.d.vaultBal : S.d.usdtBal)) return toast(t('no_balance'), 'err');
  if (!(await ensureAllowance(vt ? R.vault : R.usdt, A.market, maxT))) return;
  await sleep(2000); // 刚授权完，等钱包节点同步
  if (await runTx(() => W.market.buy(id, a, vt, maxT), 'Market buy ' + num(a, 0) + ' EVER')) { S.mbuy = {}; await refresh(); await loadMarket(); }
}
async function doMkCancel(id) {
  if (await runTx(() => W.market.cancel(id), 'Market cancel #' + id)) { await refresh(); await loadMarket(); }
}

// ===================================================================== 订单 / 锁币：首页摘要 + 详情页
const XT3 = {"zh": {"detail_label": "详情", "pill_orders": "{n} 笔", "pill_lock": "{n} 笔 · {r} 可卖", "lk_n": "第 {n} 笔", "lk_ready": "已到期，可卖", "lk_left": "还有 {d} 天", "lk_sold": "已卖出", "lk_bought": "买入 {d}", "lk_sel": "已选 {n} 份，共 {a}", "lk_sel_all": "勾选全部已到期的", "lk_sell_sel": "卖出所选", "lk_title": "锁币详情", "ord_title": "订单详情", "lk_note": "每次买入的 1% 单独一份，各自满 1 年才能卖。勾选已到期的，按“卖出所选”，每一份要在钱包确认一次。", "lk_close": "关闭", "lk_range": "到期时间", "lk_all": "全部卖出", "lk_hint": "只卖已到期的，没到期的继续留着", "sell1": "卖出", "sell_one": "卖出订单 #{n}", "lk_total": "总锁币", "lk_title2": "锁币详情"}, "tw": {"detail_label": "詳情", "pill_orders": "{n} 筆", "pill_lock": "{n} 筆 · {r} 可賣", "lk_n": "第 {n} 筆", "lk_ready": "已到期，可賣", "lk_left": "還有 {d} 天", "lk_sold": "已賣出", "lk_bought": "買入 {d}", "lk_sel": "已選 {n} 份，共 {a}", "lk_sel_all": "勾選全部已到期的", "lk_sell_sel": "賣出所選", "lk_title": "鎖幣詳情", "ord_title": "訂單詳情", "lk_note": "每次買入的 1% 單獨一份，各自滿 1 年才能賣。勾選已到期的，按「賣出所選」，每一份要在錢包確認一次。", "lk_close": "關閉", "lk_range": "到期時間", "lk_all": "全部賣出", "lk_hint": "只賣已到期的，沒到期的繼續留著", "sell1": "賣出", "sell_one": "賣出訂單 #{n}", "lk_total": "總鎖幣", "lk_title2": "鎖幣詳情"}, "en": {"detail_label": "Details", "pill_orders": "{n} orders", "pill_lock": "{n} items · {r} ready", "lk_n": "#{n}", "lk_ready": "Ready to sell", "lk_left": "{d} days left", "lk_sold": "Sold", "lk_bought": "Bought {d}", "lk_sel": "{n} selected, {a} total", "lk_sel_all": "Select all ready", "lk_sell_sel": "Sell selected", "lk_title": "Locked coins", "ord_title": "Orders", "lk_note": "1% of each purchase is its own item and unlocks after its own 1 year. Tick the ready ones and press Sell selected; each item needs one wallet confirmation.", "lk_close": "Close", "lk_range": "Unlock dates", "lk_all": "Sell all", "lk_hint": "Only ready ones are sold; the rest stay locked", "sell1": "Sell", "sell_one": "Sell order #{n}", "lk_total": "Total locked", "lk_title2": "Locked coins"}, "ms": {"detail_label": "Butiran", "pill_orders": "{n} pesanan", "pill_lock": "{n} item · {r} sedia", "lk_n": "No. {n}", "lk_ready": "Tamat, boleh dijual", "lk_left": "{d} hari lagi", "lk_sold": "Dijual", "lk_bought": "Dibeli {d}", "lk_sel": "{n} dipilih, jumlah {a}", "lk_sel_all": "Pilih semua yang sedia", "lk_sell_sel": "Jual yang dipilih", "lk_title": "Syiling terkunci", "ord_title": "Pesanan", "lk_note": "1% daripada setiap pembelian ialah satu item sendiri, dibuka selepas 1 tahun masing-masing. Tanda yang sedia dan tekan Jual yang dipilih; setiap item perlu satu pengesahan dompet.", "lk_close": "Tutup", "lk_range": "Tarikh dibuka", "lk_all": "Jual semua", "lk_hint": "Hanya yang sedia dijual; selebihnya kekal terkunci", "sell1": "Jual", "sell_one": "Jual pesanan #{n}", "lk_total": "Jumlah terkunci", "lk_title2": "Syiling terkunci"}, "hi": {"detail_label": "विवरण", "pill_orders": "{n} ऑर्डर", "pill_lock": "{n} · {r} तैयार", "lk_n": "#{n}", "lk_ready": "तैयार, बेच सकते हैं", "lk_left": "{d} दिन बाकी", "lk_sold": "बिक गया", "lk_bought": "खरीद {d}", "lk_sel": "{n} चुने, कुल {a}", "lk_sel_all": "सभी तैयार चुनें", "lk_sell_sel": "चुने हुए बेचें", "lk_title": "लॉक सिक्के", "ord_title": "ऑर्डर", "lk_note": "हर खरीद का 1% अलग आइटम है और अपने 1 साल बाद खुलता है। तैयार वाले चुनें और \"चुने हुए बेचें\" दबाएँ; हर आइटम पर वॉलेट में एक पुष्टि चाहिए।", "lk_close": "बंद करें", "lk_range": "खुलने की तारीख़", "lk_all": "सब बेचें", "lk_hint": "सिर्फ़ तैयार वाले बिकते हैं; बाकी लॉक रहते हैं", "sell1": "बेचें", "sell_one": "ऑर्डर #{n} बेचें", "lk_total": "कुल लॉक", "lk_title2": "लॉक सिक्के"}, "vi": {"detail_label": "Chi tiết", "pill_orders": "{n} đơn", "pill_lock": "{n} lần · {r} bán được", "lk_n": "Lần {n}", "lk_ready": "Đã đến hạn, bán được", "lk_left": "Còn {d} ngày", "lk_sold": "Đã bán", "lk_bought": "Mua {d}", "lk_sel": "Đã chọn {n}, tổng {a}", "lk_sel_all": "Chọn tất cả đã đến hạn", "lk_sell_sel": "Bán mục đã chọn", "lk_title": "Coin đã khóa", "ord_title": "Các đơn", "lk_note": "1% của mỗi lần mua là một mục riêng, mở khóa sau 1 năm của riêng nó. Chọn các mục đã đến hạn rồi bấm Bán mục đã chọn; mỗi mục cần một lần xác nhận trong ví.", "lk_close": "Đóng", "lk_range": "Ngày mở khóa", "lk_all": "Bán tất cả", "lk_hint": "Chỉ bán mục đã đến hạn; phần còn lại vẫn khóa", "sell1": "Bán", "sell_one": "Bán đơn #{n}", "lk_total": "Tổng đã khóa", "lk_title2": "Coin đã khóa"}, "th": {"detail_label": "รายละเอียด", "pill_orders": "{n} ออเดอร์", "pill_lock": "{n} ครั้ง · {r} ขายได้", "lk_n": "ครั้งที่ {n}", "lk_ready": "ครบกำหนด ขายได้", "lk_left": "อีก {d} วัน", "lk_sold": "ขายแล้ว", "lk_bought": "ซื้อ {d}", "lk_sel": "เลือก {n} รายการ รวม {a}", "lk_sel_all": "เลือกทั้งหมดที่ครบกำหนด", "lk_sell_sel": "ขายที่เลือก", "lk_title": "เหรียญที่ล็อก", "ord_title": "ออเดอร์", "lk_note": "1% ของการซื้อแต่ละครั้งเป็นรายการแยก ปลดล็อกเมื่อครบ 1 ปีของแต่ละรายการ เลือกรายการที่ครบกำหนดแล้วกดขายที่เลือก แต่ละรายการต้องยืนยันในกระเป๋าหนึ่งครั้ง", "lk_close": "ปิด", "lk_range": "วันปลดล็อก", "lk_all": "ขายทั้งหมด", "lk_hint": "ขายเฉพาะที่ครบกำหนด ที่เหลือยังล็อกอยู่", "sell1": "ขาย", "sell_one": "ขายออเดอร์ #{n}", "lk_total": "รวมที่ล็อก", "lk_title2": "เหรียญที่ล็อก"}, "ja": {"detail_label": "詳細", "pill_orders": "{n}件", "pill_lock": "{n}件・{r}件売却可", "lk_n": "第{n}回", "lk_ready": "期限到来・売却可", "lk_left": "あと{d}日", "lk_sold": "売却済み", "lk_bought": "購入 {d}", "lk_sel": "{n}件選択、合計 {a}", "lk_sel_all": "売却可を全て選択", "lk_sell_sel": "選択分を売却", "lk_title": "ロックコイン詳細", "ord_title": "注文詳細", "lk_note": "各購入の1%は個別の項目で、それぞれ1年後に解除されます。売却可の項目を選んで「選択分を売却」を押してください。項目ごとにウォレットで1回承認が必要です。", "lk_close": "閉じる", "lk_range": "解除日", "lk_all": "すべて売却", "lk_hint": "売却可のみ売却し、残りはロックのまま", "sell1": "売却", "sell_one": "注文 #{n} を売却", "lk_total": "ロック合計", "lk_title2": "ロックコイン詳細"}, "ko": {"detail_label": "상세", "pill_orders": "{n}건", "pill_lock": "{n}건 · {r}건 매도 가능", "lk_n": "{n}번째", "lk_ready": "만기, 매도 가능", "lk_left": "{d}일 남음", "lk_sold": "매도 완료", "lk_bought": "매수 {d}", "lk_sel": "{n}건 선택, 합계 {a}", "lk_sel_all": "매도 가능 전체 선택", "lk_sell_sel": "선택 항목 매도", "lk_title": "잠금 코인 상세", "ord_title": "주문 상세", "lk_note": "매수할 때마다 1%는 별도 항목이며 각각 1년 후 해제됩니다. 매도 가능한 항목을 선택하고 \"선택 항목 매도\"를 누르세요. 항목마다 지갑 승인이 한 번 필요합니다.", "lk_close": "닫기", "lk_range": "해제일", "lk_all": "전체 매도", "lk_hint": "매도 가능한 것만 매도되고 나머지는 잠금 유지", "sell1": "매도", "sell_one": "주문 #{n} 매도", "lk_total": "총 잠금", "lk_title2": "잠금 코인 상세"}, "id": {"detail_label": "Detail", "pill_orders": "{n} order", "pill_lock": "{n} item · {r} siap", "lk_n": "Ke-{n}", "lk_ready": "Jatuh tempo, bisa dijual", "lk_left": "{d} hari lagi", "lk_sold": "Terjual", "lk_bought": "Dibeli {d}", "lk_sel": "{n} dipilih, total {a}", "lk_sel_all": "Pilih semua yang siap", "lk_sell_sel": "Jual yang dipilih", "lk_title": "Koin terkunci", "ord_title": "Order", "lk_note": "1% dari setiap pembelian adalah item tersendiri dan terbuka setelah 1 tahun masing-masing. Centang yang siap lalu tekan Jual yang dipilih; setiap item perlu satu konfirmasi dompet.", "lk_close": "Tutup", "lk_range": "Tanggal terbuka", "lk_all": "Jual semua", "lk_hint": "Hanya yang siap dijual; sisanya tetap terkunci", "sell1": "Jual", "sell_one": "Jual order #{n}", "lk_total": "Total terkunci", "lk_title2": "Koin terkunci"}};
try { Object.keys(XT3).forEach((l) => { window.I18N[l] = Object.assign(window.I18N[l] || {}, XT3[l]); }); } catch (e) {}
(function () { const st = document.createElement('style'); st.textContent = `
.cnt-pill{display:inline-flex;align-items:center;padding:2px 10px;border-radius:999px;border:1px solid var(--bd);background:rgba(255,255,255,.05);color:var(--teal);font-size:12.5px;white-space:nowrap}
.btns2{display:grid;grid-template-columns:1.2fr 1fr;gap:10px}.btns2 .btn{flex:none}
.lk-rail{position:relative;height:16px;margin:2px 4px 4px}
.lk-rail:before{content:"";position:absolute;left:0;right:0;top:7px;height:2px;background:var(--bd);border-radius:2px}
.lk-rail i.f{position:absolute;left:0;top:6px;height:4px;border-radius:3px;background:var(--gold)}
.lk-rail i.d{position:absolute;top:2px;width:12px;height:12px;border-radius:50%;transform:translateX(-50%);border:2px solid var(--gold);background:var(--bg);box-sizing:border-box}
.lk-rail i.d.on{background:var(--gold);box-shadow:0 0 6px var(--gold)}
.det-back{position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.72);display:flex;align-items:flex-end;justify-content:center}
.det-sheet{width:100%;max-width:460px;max-height:88vh;display:flex;flex-direction:column;border-radius:18px 18px 0 0;border:1px solid var(--bd);border-bottom:0;background:var(--bg);box-shadow:0 -10px 40px #000a}
.det-head{display:flex;align-items:center;gap:8px;padding:14px 16px 6px}.det-head h3{margin:0;flex:1;color:var(--gold);font-size:19px}
.det-note{padding:0 16px 8px;font-size:12.5px;color:var(--mut);line-height:1.45}
.det-body{overflow:auto;padding:0 12px 12px;flex:1;min-height:0;display:flex;flex-direction:column;gap:10px}
.det-all{display:flex;justify-content:flex-end}.det-all span{color:var(--gold);font-size:13.5px;cursor:pointer}
.lk-it{display:grid;grid-template-columns:26px 1fr auto;gap:10px;align-items:center;padding:10px 6px;border-top:1px solid var(--bd)}
.lk-it.sel{background:rgba(255,255,255,.05);border-radius:10px}
.lk-cb{width:22px;height:22px;border-radius:7px;border:2px solid var(--gold);display:flex;align-items:center;justify-content:center;font-weight:900;font-size:15px;color:var(--bg);cursor:pointer}
.lk-cb.on{background:var(--gold)}.lk-cb.off{border-color:var(--mut);opacity:.45;cursor:default}
.lk-n{font-size:15px;font-weight:700}.lk-s{font-size:12.5px;color:var(--mut);margin-top:1px}.lk-w{text-align:right}.lk-d{font-size:15px;font-weight:700}
.lk-tag{display:inline-block;margin-top:2px;font-size:12px;padding:0 9px;border-radius:999px;border:1px solid var(--bd)}
.lk-tag.ok{color:var(--teal);border-color:var(--teal)}.lk-tag.wait{color:var(--gold);border-color:var(--gold)}.lk-tag.done{color:var(--mut)}
.det-foot{padding:10px 16px 16px;border-top:1px solid var(--bd);display:flex;flex-direction:column;gap:8px}
.det-sum{display:flex;justify-content:space-between;font-size:14px}
.det-wrap{display:flex;flex-direction:column;gap:8px}
`; document.head.appendChild(st); })();
S.det = null; S.lkSel = []; S.sellOnly = null;
const TOKSYM = () => (typeof BRAND !== 'undefined' ? BRAND : 'EVER');
function dDate(sec) { return new Date(sec * 1000).toLocaleDateString(LOCALES[S.lang] || 'en-US'); }
function ordersDetailBody() {
  return liveOrders().slice().reverse().map((o) => `<div class="det-wrap">${orderCard(o)}<button class="btn dark" data-act="ordsell" data-v="${o.addr}" ${o.tracked > 0n ? '' : 'disabled'}>${t('sell1')}</button></div>`).join('');
}

function detailHtml() {
  if (!S.det) return '';
  let title, note = '', body = '', foot = '';
  if (S.det === 'orders') { title = t('ord_title'); body = ordersDetailBody(); }
  
  return `<div class="det-back" data-act="detbg"><div class="det-sheet"><div class="det-head"><h3>${title}</h3><button class="btn dark sm-b" data-act="detclose">${t('lk_close')}</button></div>${note ? `<div class="det-note">${note}</div>` : ''}<div class="det-body">${body}</div>${foot}</div></div>`;
}

function render() {
  const app = $('#app'); if (!app) return;
  const ae = document.activeElement; const keep = ae && ae.id ? { id: ae.id, s: ae.selectionStart } : null;
  let body = ''; let isRules = false;
  const wrongChain = S.account && S.chainOk === false;
  if (S.page === 'home') body = pageHome();
  else if (S.page === 'market') body = pageMarket();
  else if (S.page === 'buy' || S.page === 'node') body = pageBuy();
  else if (S.page === 'hist') body = pageHist();
  else if (S.page === 'lp') body = pageLp();
  else if (S.page === 'team') body = pageTeam();
  else { body = pageRules(); isRules = true; }
  const ds0 = (document.querySelector('.det-body') || {}).scrollTop || 0;
  app.innerHTML = header() + `<main>${body}</main>` + nav() + bonusModalHtml() + histDetailHtml() + detailHtml() + '<div id="toasts"></div>';
  { const nb = document.querySelector('.det-body'); if (nb) nb.scrollTop = ds0; }
  drawToasts();
  if (isRules && window.RULESX) { try { window.RULESX.after(); } catch (e) {} }
  if (keep) { const el = document.getElementById(keep.id); if (el) { el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch (e) {} } }
  if (S.sellOpen) estSell();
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
function sellEstNet(est) { // 路由算出来的数 减去 VAULT 自己的税（离开池子一次；卖到 USDT 还要再进池子一次）
  const o = NET.vTaxOut == null ? 0.04 : NET.vTaxOut, i = NET.vTaxIn == null ? 0.04 : NET.vTaxIn;
  return pctMul(est, (1 - o) * (S.sellUsdt ? 1 - i : 1));
}
function sellEstText(est) {
  const net = sellEstNet(est);
  if (S.sellUsdt) return t('about') + ' ' + num(net, 2) + ' U';
  const u = S.d.price ? (net * S.d.price) / E18 : 0n;
  return t('about') + ' ' + num(net, 4) + ' VAULT' + (u > 0n ? ' (≈ ' + num(u, 2) + ' U)' : '');
}
let sellTimer;
const liveOrders = () => (S.d.orders || []).filter((o) => !o.settled);
function estSell() {
  clearTimeout(sellTimer);
  sellTimer = setTimeout(async () => {
    const tot = liveOrders().filter((o) => !S.sellOnly || o.addr === S.sellOnly).reduce((x, o) => x + o.tracked, 0n);
    const amt = (tot * BigInt(S.sellPct)) / 100n;
    const r = await sellMinOut(amt, S.sellUsdt);
    const el = $('#sellest'); if (el) el.textContent = r.est === null ? '—' : sellEstText(r.est);
  }, 150);
}

// ------------------------------------------------------------------ 操作
// 推荐人必须已经是会员；不是（比如浏览器里留着测试网的旧推荐人）就忽略并清掉，改用没有推荐人
async function validRef() {
  const r = getRef(); if (!r) return null;
  try {
    const m = await R.ledger.members(r);
    if (m && m.registered) return r;
    try { localStorage.removeItem('ever_ref'); } catch (e) {}
    return null;
  } catch (e) { return r; }
}
async function doRegister() {
  const rf = await validRef();
  if (!(await runTx(() => W.entry.register(rf || ZERO), 'Register'))) return;
  await refresh();
}
async function doBuy() {
  let amt; try { amt = ethers.parseUnits(String(S.buyAmt || '0'), 18); } catch (e) { return toast(t('bad_amount'), 'err'); }
  if (amt < 50n * E18) return toast(t('min_buy_err'), 'err');
  if (amt > S.d.usdtBal) return toast(t('no_balance'), 'err');
  if (parseFloat(S.buyAmt) > maxBuyU()) return toast(buyLimText(), 'err', 7000);
  if (!(await ensureAllowance(R.usdt, A.entry, amt))) return;
  await ensureFresh();
  const est = await amountsOut((amt * 50n) / 100n, [A.usdt, A.wbnb, A.vault, A.ever]);
  const minEver = est === null ? 1n : pctMul(est, NET.buyAdj * (1 - S.slip / 100) * 0.95);
  const member = S.d.m && S.d.m.registered;
  const sponsor = member ? ZERO : (await validRef()) || ZERO;
  if (await runTx(() => W.entry.buy(sponsor, amt, minEver, dl()), 'Buy EVER ' + num(amt) + ' U')) { await refresh(); }
}
async function doBuyToday() {
  await ensureFresh();
  for (const o of liveOrders().filter((x) => !x.closed && !x.boughtToday)) {
    if (!(await runTx(() => orderW(o.addr).buyToday(), 'Buy today #' + o.n))) break;
  }
  await refresh();
}
async function doSell() {
  await ensureFresh();
  const tok = S.sellUsdt ? R.usdt : R.vault, b0 = await safe(tok.balanceOf(S.account), 0n);
  const list = liveOrders().filter((x) => x.tracked > 0n && (x.tracked * BigInt(S.sellPct)) / 100n > 0n && (!S.sellOnly || x.addr === S.sellOnly));
  if (NET.batchSell && list.length > 1) {
    // 新版合约：所有订单一次卖，只需要确认 1 次
    const addrs = [], amts = [], mins = [];
    let cum = 0n, prevEst = 0n; // 订单是一个接一个卖的，后一个的价格已被前一个推动，所以按累计量算每一单的最低到手
    for (const o of list) {
      const amt = (o.tracked * BigInt(S.sellPct)) / 100n; cum += amt;
      const r = await sellMinOut(cum, S.sellUsdt);
      let mn = 1n;
      if (r.est !== null) { const part = r.est - prevEst; prevEst = r.est; const m = pctMul(part > 0n ? part : 0n, NET.sellAdj * (1 - S.slip / 100)); mn = m > 0n ? m : 1n; }
      addrs.push(o.addr); amts.push(amt); mins.push(mn);
    }
    const fw = wrapW(new ethers.Contract(A.factory, ABI.factory, S.signer));
    await runTx(() => fw.sellMany(addrs, amts, mins, S.sellUsdt, dl()), 'Sell ' + list.length + ' orders');
  } else {
    for (const o of list) {
      const amt = (o.tracked * BigInt(S.sellPct)) / 100n;
      const r = await sellMinOut(amt, S.sellUsdt);
      if (!(await runTx(() => orderW(o.addr).sell(amt, S.sellUsdt, r.min, dl()), 'Sell #' + o.n + ' ' + num(amt, 0) + ' EVER'))) break;
    }
  }
  const b1 = await safe(tok.balanceOf(S.account), 0n);
  if (b1 > b0) toast(t('got_' + (S.sellUsdt ? 'u' : 'vault'), { a: num(b1 - b0, S.sellUsdt ? 2 : 4) }), 'ok', 9000);
  S.sellOpen = false; S.sellOnly = null; await refresh();
}
async function doNode() {
  const q = BigInt(Math.max(1, parseInt(S.nodeQty) || 1));
  const cost = q * 100n * E18;
  if (cost > S.d.usdtBal) return toast(t('no_balance'), 'err');
  if (!(await ensureAllowance(R.usdt, A.nodes, cost))) return;
  if (await runTx(() => W.nodes.buy(q), 'NODE x' + q)) await refresh();
}
async function doClaimAll() {
  const d = S.d; let any = false;
  const bm = d.bonusMonths || [];
  if (NET.batchSell) { // 新版合约：分红一次领完，奖金一次领完，各只确认 1 次
    if ((d.pLP > 0n || d.pHold > 0n || d.pNode > 0n) && (await runTx(() => W.dist.claimAll(), 'Claim all dividends'))) any = true;
    if (bm.length && (await runTx(() => W.bonus.claimMany(bm.map((b) => b.month)), 'Claim bonus'))) any = true;
  } else {
    if (d.pLP > 0n && (await runTx(() => W.dist.claimLP(), 'Claim LP'))) any = true;
    if (d.pHold > 0n && (await runTx(() => W.dist.claimHold(), 'Claim hold'))) any = true;
    if (d.pNode > 0n && (await runTx(() => W.dist.claimNode(), 'Claim NODE'))) any = true;
    for (const b of bm) if (await runTx(() => W.bonus.claim(b.month), 'Claim bonus')) any = true;
  }
  if (!any) toast(t('nothing'), 'info');
  await refresh();
}
// 和合约 LPManager 同一套算法：先算能拿到多少 VAULT，再用二分法分出一半去买 EVER，最后算铸出多少 LP。
// 小池子价格冲击很大，不能用「按比例估」。
const pcOut = (i, rI, rO) => { if (i <= 0n || rI <= 0n || rO <= 0n) return 0n; const f = i * 9975n; return (f * rO) / (rI * 10000n + f); };
async function lpEstUnits(amt, useUsdt) {
  const [res, t0, ts] = await Promise.all([R.pair.getReserves(), R.pair.token0(), R.pair.totalSupply()]);
  const v0 = t0.toLowerCase() === A.vault.toLowerCase();
  const rV = v0 ? res[0] : res[1], rE = v0 ? res[1] : res[0];
  let v = amt;
  if (useUsdt) { const o = await amountsOut(amt, [A.usdt, A.wbnb, A.vault]); if (o === null) return 1n; v = (o * 96n) / 100n; }
  let lo = 0n, hi = v;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2n, midIn = (mid * 96n) / 100n, e = pcOut(midIn, rV, rE), rest = ((v - mid) * 96n) / 100n;
    if (rest * (rE - e) > e * (rV + midIn)) lo = mid; else hi = mid;
  }
  const sp = (lo + hi) / 2n, rV2 = rV + (sp * 96n) / 100n, rest = ((v - sp) * 96n) / 100n;
  return (ts * rest) / rV2;
}
async function doLpAdd() {
  let amt; try { amt = ethers.parseUnits(String(S.lpAmt || '0'), 18); } catch (e) { return toast(t('bad_amount'), 'err'); }
  if (amt <= 0n) return toast(t('bad_amount'), 'err');
  const tok = S.lpUseUsdt ? R.usdt : R.vault;
  if (amt > (S.lpUseUsdt ? S.d.usdtBal : S.d.vaultBal)) return toast(t('no_balance'), 'err');
  if (lpAmtU() > maxLpU()) return toast(lpEstText(), 'err', 7000);
  if (!(await ensureAllowance(tok, A.lpm, amt))) return;
  await ensureFresh();
  let minUnits = 1n;
  try { minUnits = pctMul(await lpEstUnits(amt, S.lpUseUsdt), 0.8 * (1 - S.slip / 100)); if (minUnits < 1n) minUnits = 1n; } catch (e) {}
  if (await runTx(() => W.lpm.add(amt, S.lpUseUsdt, minUnits, dl()), 'LP add ' + num(amt) + (S.lpUseUsdt ? ' USDT' : ' VAULT'))) {
    const uAmt = Number(ethers.formatUnits(S.lpUseUsdt ? amt : (amt * (S.d.spot || 0n)) / E18, 18)); lpInSet(lpInGet() + uAmt); await refresh();
  }
}
async function doLpRemove() {
  const d = S.d; const u = (d.units * BigInt(remBps())) / 10000n; if (u <= 0n) return;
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
  const vb = await safe(R.vault.balanceOf(S.account), 0n);
  if (await runTx(() => W.lpm.remove(u, min, dl()), 'LP remove ' + (remBps() / 100) + '%')) {
    const va = await safe(R.vault.balanceOf(S.account), 0n); if (va > vb) toast(t('got_vault', { a: num(va - vb) }), 'ok', 9000); lpInSet(lpInGet() * (1 - remBps() / 10000)); S.lpRemU = ''; await refresh(); }
}
function maybeBonusModal() {
  if (S.bonusShown || !S.d.bonusMonths || !S.d.bonusMonths.length || S.page === 'rules') return;
  S.bonusShown = true; S.bonusModal = S.d.bonusMonths[0]; render();
}

// ------------------------------------------------------------------ 事件
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]');
  const menu = $('#langmenu');
  if (!el) { if (menu && !menu.hidden && !ev.target.closest('.langmenu')) { menu.hidden = true; S.langOpen = false; } return; }
  const a = el.dataset.act, v = el.dataset.v;
  if (a === 'langmenu') { menu.hidden = !menu.hidden; S.langOpen = !menu.hidden; return; }
  if (a === 'lang') { const v = el.dataset.l; S.lang = v; S.langOpen = false; try { localStorage.setItem('ever_lang', v); } catch (e) {} document.documentElement.lang = LOCALES[v]; render(); return; }
  if (a === 'go') { S.page = el.dataset.p; S.sellOpen = false; location.hash = '#' + S.page; render(); window.scrollTo(0, 0); if (S.page === 'team' && S.account && !S.team) loadTeam(); if (S.page === 'hist' && S.account && !S.hist) loadHistory(); if (S.page === 'market') loadMarket(); return; }
  if (a === 'connect') return connect();
  if (a === 'copy') { try { await navigator.clipboard.writeText(el.dataset.v); } catch (e) {} toast(t('copied'), 'ok', 1500); return; }
  if (a === 'faucet') {
    const mk = (ad) => wrapW(new ethers.Contract(ad, ['function mint(address,uint256)'], S.signer));
    if (await runTx(() => mk(A.usdt).mint(S.account, 10000n * E18), 'Faucet USDT')) { await runTx(() => mk(A.vault).mint(S.account, 10000n * E18), 'Faucet VAULT'); await refresh(); }
    return;
  }
  if (a === 'register') return doRegister();
  if (a === 'buytoday') return doBuyToday();
  if (a === 'detopen') { S.det = v; S.lkSel = []; render(); return; }
  if (a === 'detclose') { S.det = null; render(); return; }
  if (a === 'detbg') { if (ev.target === el) { S.det = null; render(); } return; }
  if (a === 'ordsell') { S.sellOnly = el.dataset.v; S.sellOpen = true; S.sellPct = 100; S.det = null; render(); const sp = $('#sellpanel'); if (sp) sp.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  if (a === 'sellopen') { S.sellOpen = !S.sellOpen; S.sellPct = 100; S.sellOnly = null; render(); return; }
  if (a === 'hist') { S.histOpen = !S.histOpen; render(); if (S.histOpen && !S.hist) loadHistory(); return; }
  if (a === 'hgrp') { S.hf = v; S.hn = 20; render(); return; }
  if (a === 'hper') { S.hp = v; S.hn = 20; render(); return; }
  if (a === 'hmore2') { S.hn = (S.hn || 20) + 20; render(); return; }
  if (a === 'hdetail') { S.hd = hRows().find((x) => String(x.i) === v) || null; render(); return; }
  if (a === 'hclose') { S.hd = null; render(); return; }
  if (a === 'hbg') { if (ev.target === el) { S.hd = null; render(); } return; }
  if (a === 'histrefresh') { loadHistory(true); return; }
  if (a === 'flowtok') { S.flowTok = v; render(); return; }
  if (a === 'histmore') { S.hOpen[el.dataset.v] = !S.hOpen[el.dataset.v]; render(); return; }
  if (a === 'sellto') { S.sellUsdt = v === '1'; render(); return; }
  if (a === 'sellpct') { S.sellPct = +v; render(); return; }
  if (a === 'sellgo') return doSell();
  if (a === 'slip') { S.slip = +v; render(); return; }
  if (a === 'mode') { S.mode = v; try { localStorage.setItem('ever_mode', v); } catch (e) {} render(); return; }
  if (a === 'buygo') return doBuy();
  if (a === 'nodeq') { S.nodeQty = Math.max(1, (parseInt(S.nodeQty) || 1) + +v); render(); return; }
  if (a === 'nodego') return doNode();
  if (a === 'claimnode') { if (await runTx(() => W.dist.claimNode(), 'Claim NODE')) await refresh(); return; }
  if (a === 'claimlp') { if (await runTx(() => W.dist.claimLP(), 'Claim LP')) await refresh(); return; }
  if (a === 'histolder') return histOlder();
  if (a === 'claimall') return doClaimAll();
  if (a === 'mktab') { S.mkTab = el.dataset.v; render(); if (S.mkTab === 'buy') loadMarket(); return; }
  if (a === 'mkrefresh') return loadMarket();
  if (a === 'mklist') return doMkList();
  if (a === 'mkbuy') return doMkBuy(+el.dataset.id);
  if (a === 'mkcancel') return doMkCancel(+el.dataset.id);
  if (a === 'mkpay') { S.mbuy = S.mbuy || {}; S.mbuy['v' + el.dataset.id] = +v; render(); return; }
  if (a === 'mkall') { const it = (S.mkt.items || []).find((x) => x.id === +el.dataset.id); if (it) { S.mbuy = S.mbuy || {}; S.mbuy['a' + it.id] = fl3(it.left); render(); } return; }
  if (a === 'mksmax') { S.msell = S.msell || {}; S.msell = S.msell || {}; S.msell.a = fl3(S.d.everBal || 0n); render(); return; }
  if (a === 'lptab') { S.lpTab = v; render(); return; }
  if (a === 'lptoken') { S.lpUseUsdt = v === '1'; render(); return; }
  if (a === 'lppct') { S.lpPct = +v; S.lpRemU = lpTotU() > 0 ? String(Math.floor((lpTotU() * +v) / 100 * 1000) / 1000) : ''; render(); return; }
  if (a === 'lpmax') { S.lpPct = 100; S.lpRemU = lpTotU() > 0 ? String(Math.floor(lpTotU() * 1000) / 1000) : ''; render(); return; }
  if (a === 'lpadd') return doLpAdd();
  if (a === 'lprem') return doLpRemove();
  if (a === 'bonusclaim') { S.bonusModal = null; render(); if (await runTx(() => W.bonus.claim(+el.dataset.m), 'Claim bonus')) await refresh(); return; }
  if (a === 'bonuslater') { S.bonusModal = null; render(); return; }
});
document.addEventListener('input', (ev) => {
  const id = ev.target.id;
  if (ev.target.tagName === 'INPUT' && ev.target.inputMode === 'decimal') { const raw = ev.target.value, cut = nn(raw); if (/\d/.test(raw) && cut !== raw && raw.replace(/,/g, '') !== cut && /\.\d{4,}/.test(raw.replace(',', '.'))) ev.target.value = cut; }
  if (id === 'amt') { S.buyAmt = nn(ev.target.value); const al = $('#alloc'); if (al) al.innerHTML = allocHtml(parseFloat(S.buyAmt) || 0); const bl = $('#buylim'); if (bl) bl.textContent = buyLimText(); }
  else if (id === 'lprem') { S.lpRemU = nn(ev.target.value); const w = $('#remwarn'), e3 = $('#remest'); if (w) w.textContent = remWarn(); if (e3) e3.textContent = remEst(); document.querySelectorAll('[data-act=lppct]').forEach((x) => x.classList.remove('on')); }
  else if (id === 'msa') { S.msell.a = nn(ev.target.value); const e4 = $('#msbox'); if (e4) e4.innerHTML = mktSellBoxes(); }
  else if (/^mb\d+$/.test(id)) { S.mbuy = S.mbuy || {}; const n = id.slice(2); S.mbuy['a' + n] = nn(ev.target.value); const it = (S.mkt.items || []).find((x) => x.id === +n); const e5 = $('#mbi' + n); if (e5 && it) e5.textContent = mktBuyInfo(it); }
  else if (id === 'lpamt') { S.lpAmt = nn(ev.target.value); const e2 = $('#lpest'); if (e2) e2.textContent = lpEstText(); }
});

// ------------------------------------------------------------------ 启动
async function boot() {
  S.lang = detectLang(); document.documentElement.lang = LOCALES[S.lang];
  const q = new URLSearchParams(location.search).get('ref');
  if (q && ethers.isAddress(q)) { try { localStorage.setItem('ever_ref', ethers.getAddress(q)); } catch (e) {} }
  const h = (location.hash || '').replace('#', '');
  if (['home', 'buy', 'node', 'market', 'lp', 'team', 'rules', 'hist'].includes(h)) S.page = h;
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
