# btc-race-4h-20261201

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/intemu2/btc-race-4h-20261201/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/intemu2/btc-race-4h-20261201/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

Paper-trading bot for the [make.fun](https://make.fun/bounty/btc-race-4h-20261201-1000) BTC scalp race (1-minute bars, cbBTC/USDC,
$1,000 starting capital, 4-hour window). Deterministic, standard library
only, no network, no wall clock, no file I/O.

## Strategy

- Bar 0-7: buy an $800 core position in 8 chunks of $100, one per bar,
  then hold it to the end of the window. Buying at the open captures the
  window drift; splitting the entry cuts the price-impact cost of one
  $800 buy.
- Sleeve: while fewer than 8 cycles are done and before bar 200, buy one
  extra $100 chunk whenever the close dips 15 bps below the 30-bar high,
  and sell that chunk when it gains 20 bps or after 5 bars, with a
  5-bar cooldown between cycles. The sleeve exists to satisfy the race's
  20-trade guardrail with the least churn: the 8 core fills already
  supply 8 of the 20 required fills, so 8 sleeve cycles supply the rest.
- Safety: if equity draws down more than 10% from its peak, sell
  everything and stop trading.

## Layout

- `main.ts` — entrypoint (`node /bot/main.ts`); wires the kit SDK to the engine.
- `src/engine.ts` — the decision state machine.
- `src/params.ts` — all constants.
- `vendor/makefun-bars.ts` — byte-identical copy of the kit SDK.

## Local grading

```sh
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

Dev window (1,440 bars, 30 Nov 10:00 UTC – 1 Dec 10:00 UTC):
net PnL +$19.45, 24 trades, max drawdown 2.71%, 0 rejected.
Grade-local run twice, byte-identical; simulator agrees (+$19.01).

Self-test on six non-overlapping 240-bar windows of the dev data:
net PnL -$5.85, -$3.99, +$0.11, +$3.01, +$10.16, +$4.37 (median +$1.56),
24 trades in every window, 4 of 6 windows positive.
Rolling 240-bar windows, stride 60 (21 windows): 12 of 21 positive,
median +$1.23.

## License

MIT — see `LICENSE`.
