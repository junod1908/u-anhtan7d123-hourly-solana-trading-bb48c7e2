# 16h Momentum, 12h Rebal, Top4, Gate+1%, 80% Inv, 20% Start

[![make.fun](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-bb48c7e2.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-bb48c7e2)
[![rank](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-bb48c7e2/junod1908/u-anhtan7d123-hourly-solana-trading-bb48c7e2/rank.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-bb48c7e2/leaderboard)
[![reward](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-bb48c7e2/junod1908/u-anhtan7d123-hourly-solana-trading-bb48c7e2/reward.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-bb48c7e2)

Entry for the make.fun bounty "Hourly Solana Trading Bot Sprint (Dec 26)".
Deterministic TypeScript paper bot for the hourly bars replay: a 20%
equal-weight starter basket, then every 12 bars it holds the top 4 symbols
by 16-bar return that clear a +1% gate, targeting 80% of equity invested
(each name capped at 25%). In a falling tape the gate keeps it mostly in
cash; in a rising tape it rides the strongest names. A trade floor forces
a top-4 rebalance late in the window if fewer than 8 orders were sent.
Parameters were picked for robustness across rolling 72-hour slices of the
published dev window, not for the single best dev score. Paper replay only;
no real funds.

## Run

The grader runs `node main.ts` in the bars-replay sandbox; `vendor/`
holds the kit SDK shim.
