// Algo G chunk (grid4 winner): core $800 in 8x$100 chunks from bar 0,
// hold to end; sleeve $100 chunks on 15bps dip from 30-bar high,
// sold 1 chunk on +20bps TP or after 5 bars, max 8 cycles, stop bar 200.
// All money in quote units (1 USDC = 1_000_000); close scale 1e5;
// qty scale 1e-8; VALUE_DIV = 10_000_000.
export const SYMBOL = 'CBBTC';
export const CORE_CHUNKS = 8; // $800 core, $100 per chunk
export const CHUNK_UNITS = 100_000_000n; // $100 per chunk
export const DIP2_BPS = 15; // sleeve buy: close <= high30 * (1 - 15bps)
export const TP2_BPS = 20; // sleeve sell: close >= avgEntry * (1 + 20bps)
export const HOLD_BARS = 5; // sleeve sell: time-stop after 5 bars
export const COOLDOWN_BARS = 5; // bars after a sleeve sell before next buy
export const MAX_CYCLES = 8; // max sleeve cycles per window
export const SLEEVE_STOP_BAR = 200; // no sleeve buys at/after bar 200
export const MAX_SLIP = 100; // max_slippage_bps per order
export const MIN_NOTIONAL = 100_000_000n; // buy minimum $100
export const VALUE_DIV = 10_000_000n; // value(qty, price) = qty * price / VALUE_DIV
