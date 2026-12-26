// 16h Momentum, 12h Rebal, Top4, Gate+1%, 80% Inv, 20% Start
//
// Deterministic hourly paper bot for the make.fun solana-bars-1h replay.
// Strategy, chosen on the published dev window for robustness across rolling
// 72-hour slices rather than for the single best dev score:
//   - Starter sleeve: on the first tradable bar, buy an equal basket of the
//     whole universe worth 20% of capital, so the bot is never flat while
//     momentum history builds and the trade count clears the guardrail.
//   - Every 12 bars after a 16-bar lookback, rank symbols by 16-bar return
//     and hold the top 4 whose return beats a +1% gate; in a falling tape
//     the gate keeps the bot mostly in cash, which is how it can beat
//     buy-and-hold, and in a rising tape it rides the strongest names.
//   - Target exposure is 80% of equity split over the held names, each
//     position capped at 25% of equity by the harness cap.
//   - Trade floor: if fewer than 8 orders have been sent by bar 60 of the
//     scored window, rebalance into the top 4 regardless of the gate.
// Sells are sent on the rebalance bar; buys follow on the next bar, when
// the sale proceeds have landed. No clock, no randomness, no network.

import { BPS, runBars, type BarsState, type BuyInput, type OrderInput } from './vendor/makefun-bars.ts';

// Lookback/rebalance/gate are the audited parameters; see README.
const LOOKBACK = 16;
const REBALANCE = 12;
const TOP_N = 4;
const GATE_NUM = 101n; // +1%: now * 100 > then * 101
const GATE_DEN = 100n;
const INVESTED_BPS = 8000n; // 80% of equity
const STARTER_BPS = 2000n; // 20% of capital
const MAX_SLIPPAGE_BPS = 10_000;

const history = new Map<string, (bigint | null)[]>();
let started = false;
let nextRebalance = -1;
let entering: string[] | null = null;
let ordersSent = 0;

function ranked(state: BarsState, seq: number): { symbol: string; now: bigint; then: bigint }[] {
  const rows: { symbol: string; now: bigint; then: bigint }[] = [];
  for (const { symbol } of state.hello.symbols) {
    const closes = history.get(symbol)!;
    const now = closes[seq];
    const then = closes[seq - LOOKBACK];
    if (now != null && then != null) rows.push({ symbol, now, then });
  }
  rows.sort((a, b) => {
    const l = a.now * b.then;
    const r = b.now * a.then;
    return l > r ? -1 : l < r ? 1 : 0;
  });
  return rows;
}

function buys(state: BarsState, symbols: readonly string[]): BuyInput[] {
  if (symbols.length === 0) return [];
  const targetTotal = (state.equity * INVESTED_BPS) / BPS;
  const perName = targetTotal / BigInt(symbols.length);
  const byWeight = (BigInt(state.hello.caps.max_weight_bps) * state.equity) / BPS;
  const slice = perName < byWeight ? perName : byWeight;
  const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
  const orders: BuyInput[] = [];
  for (const symbol of symbols) {
    if (state.close(symbol) === null) continue;
    const held = state.positions.get(symbol);
    const heldValue = held ? state.value(symbol, held.qty) : 0n;
    const topUp = slice - heldValue;
    if (topUp < minNotional) continue;
    const spend = topUp < state.cash ? topUp : state.cash;
    if (spend < minNotional) continue;
    orders.push({ side: 'buy', symbol, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS });
  }
  ordersSent += orders.length;
  return orders;
}

await runBars({
  onBatch(state, batch) {
    for (const { symbol } of state.hello.symbols) {
      const closes = history.get(symbol) ?? [];
      closes.push(state.close(symbol));
      history.set(symbol, closes);
    }
    if (state.warmingUp) return [];
    const scoredSeq = batch.seq - state.warmupBars;
    if (!started) {
      started = true;
      nextRebalance = Math.max(LOOKBACK, state.warmupBars);
      const names = state.hello.symbols.map((s) => s.symbol).filter((s) => state.close(s) !== null);
      if (names.length === 0) return [];
      const each = ((state.equity * STARTER_BPS) / BPS) / BigInt(names.length);
      const orders: BuyInput[] = names.map((symbol) => ({
        side: 'buy', symbol, notional_quote_units: each, max_slippage_bps: MAX_SLIPPAGE_BPS,
      }));
      ordersSent += orders.length;
      return orders;
    }
    if (entering !== null) {
      const orders = buys(state, entering);
      entering = null;
      return orders;
    }
    if (batch.seq < nextRebalance) return [];
    nextRebalance = batch.seq + REBALANCE;
    const rows = ranked(state, batch.seq);
    let want = rows
      .filter((r) => r.now * GATE_DEN > r.then * GATE_NUM)
      .slice(0, TOP_N)
      .map((r) => r.symbol);
    if (want.length === 0 && ordersSent < 8 && scoredSeq >= 60) {
      want = rows.slice(0, TOP_N).map((r) => r.symbol);
    }
    const sells: OrderInput[] = [...state.positions]
      .filter(([symbol]) => !want.includes(symbol))
      .map(([symbol, p]) => ({ side: 'sell', symbol, qty: p.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }));
    ordersSent += sells.length;
    if (sells.length === 0) return buys(state, want);
    entering = want;
    return sells;
  },
});
