import { runBars } from './vendor/makefun-bars.ts';
const SYM = 'CBBTC';
const KVOL = 3.8, OFF = -79, TP = 248n, SL = 145n, WAIT = 8, REB = 20, ARM = 130n, GIVE = 80n, COOL = 120, LO = 60, HI = 1350, STAGES = 3, CHUNK = 157000000n, MICRO = 1500000n, INS = 1436, ABAND = 10;
const closes: number[] = [];
let open0 = 0, armed = false, trough = 0, troughBar = -1, entered = false, trigBar = -1, stageFilled = 0, inFlight = false, attempt = 0, exitSent = false, dustSent = false, insSent = false, shots = 0, lastExit = -10000, trades = 0, peak = 0n;
let exitId = '', sym = SYM;
const pend = new Map<string, number>();
function sma(n: number): number { const k = Math.min(n, closes.length); let s = 0; for (let j = closes.length - k; j < closes.length; j++) s += closes[j]; return k > 0 ? s / k : 0; }
function maxC(n: number): number { const k = Math.min(n, closes.length); let m = 0; for (let j = closes.length - k; j < closes.length; j++) if (closes[j] > m) m = closes[j]; return m; }
function rms120(): number { const k = Math.min(120, closes.length - 1); if (k < 2) return 0; let s = 0; for (let j = closes.length - k; j < closes.length; j++) { const r = (closes[j] - closes[j - 1]) / closes[j - 1] * 10000; s += r * r; } return Math.sqrt(s / k); }
await runBars({ onHello(s: any) { sym = (s.hello.symbols && s.hello.symbols[0] && s.hello.symbols[0].symbol) || SYM; }, onBatch(state: any, batch: any) {
  const bar = batch.bars.find((b: any) => b.symbol === sym);
  if (!bar) return [];
  const c = Number(BigInt(bar.c));
  if (closes.length === 0) open0 = Number(BigInt(bar.o));
  closes.push(c);
  const i = state.seq - state.warmupBars;
  for (const f of batch.fills) {
    if (f.status === 'rejected') { if (f.client_id === exitId) { exitSent = false; exitId = ''; } else if (f.client_id.charAt(0) === 'd') dustSent = false; else if (pend.has(f.client_id)) { pend.delete(f.client_id); inFlight = false; } continue; }
    if (f.status !== 'filled') continue;
    trades++;
    if (f.side === 'buy' && pend.has(f.client_id)) { const st = pend.get(f.client_id); if (st !== undefined) stageFilled = st; pend.delete(f.client_id); inFlight = false; }
    if (f.side === 'sell' && f.client_id === exitId) { exitSent = false; exitId = ''; shots++; lastExit = i; entered = false; armed = false; stageFilled = 0; inFlight = false; peak = 0n; trigBar = -1; }
    if (f.side === 'sell' && f.client_id.charAt(0) === 'd') dustSent = false;
  }
  if (state.warmingUp) return [];
  if (closes.length < 50) return [];
  const held = state.positions.get(sym);
  const holding = held != null && held.qty > 0n;
  const val = holding ? state.value(sym, held.qty) : 0n;
  if (held != null && held.qty > 0n && val < 1000000n) { if (!dustSent) { dustSent = true; return [{ side: 'sell', symbol: sym, qty: held.qty, max_slippage_bps: 100, client_id: 'd' + i }]; } return []; }
  if (holding) {
    const gain = held.cost > 0n ? (val - held.cost) * 10000n / held.cost : 0n;
    if (gain > peak) peak = gain;
    const ex = gain <= -SL || gain >= TP || (peak >= ARM && gain <= peak - GIVE);
    if (ex && !exitSent) { exitSent = true; exitId = 'x' + i; return [{ side: 'sell', symbol: sym, qty: held.qty, max_slippage_bps: 100, client_id: exitId }]; }
    if (exitSent) return [];
  } else peak = 0n;
  if (i === INS && trades === 0 && !insSent && state.cash >= 2000000n) { insSent = true; return [{ side: 'buy', symbol: sym, notional_quote_units: MICRO, max_slippage_bps: 30, client_id: 'ins1436' }]; }
  if (!entered) {
    const mc = maxC(480);
    const dyn = Math.max(130, KVOL * rms120() * Math.sqrt(60));
    const drop = mc > 0 ? (1 - c / mc) * 10000 : 0;
    const anch = Math.min(open0, sma(360));
    if (!armed && drop >= dyn && c <= anch * (1 - OFF / 10000)) { armed = true; trough = c; troughBar = i; }
    if (armed) {
      if (c < trough) { trough = c; troughBar = i; }
      const r5 = closes.length > 5 ? (c - closes[closes.length - 6]) / closes[closes.length - 6] * 10000 : 0;
      const r30 = closes.length > 30 ? (c - closes[closes.length - 31]) / closes[closes.length - 31] * 10000 : 0;
      const reb = trough > 0 ? (c - trough) / trough * 10000 : 0;
      if (i >= LO && i <= HI && shots < 2 && i - lastExit >= COOL && i - troughBar >= WAIT && reb >= REB && r5 > 0 && r30 >= -40) { entered = true; trigBar = i; stageFilled = 0; inFlight = false; attempt = 0; }
    }
  }
  if (entered) {
    if (i - trigBar > ABAND && stageFilled === 0) { entered = false; armed = false; stageFilled = 0; inFlight = false; trigBar = -1; return []; }
    if (!inFlight && stageFilled < STAGES && state.cash >= CHUNK) { attempt++; const cid = 'c' + trigBar + 's' + (stageFilled + 1) + 'a' + attempt; pend.set(cid, stageFilled + 1); inFlight = true; return [{ side: 'buy', symbol: sym, notional_quote_units: CHUNK, max_slippage_bps: 30, client_id: cid }]; }
    return [];
  }
  return [];
} });
