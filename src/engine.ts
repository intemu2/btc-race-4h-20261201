// Algo G chunk — port dari tools/grid4.py make_decide (Python, integer
// eksak), dengan dua penyesuaian yang dipaksakan harness asli:
//  1. sell_qty memakai CEILING division: qty terkecil dengan value(qty,
//     close) >= $100. Floor memberi $99,99995 dan harness menolak partial
//     sell di bawah min notional (sim/bars/engine.ts:1030); estimasi
//     0.999x juga macet (nilai $99,90 < $100 bila harga tak naik).
//  2. Order yang ditolak harness (max_slippage / alasan lain) TIDAK boleh
//     membekukan bot: chunk/siklus hanya dihitung SETELAH fill terkonfirmasi
//     dari state bar berikutnya; bila tidak terisi, order dikirim ulang di
//     bar berikut (pola baseline ema-cross + repo race 4h/24h).
// Semua aritmetika qty x harga memakai BigInt: qty ~1,7e6 x close ~6e9 =
// ~1e16 melebihi Number.MAX_SAFE_INTEGER.
import {
  CHUNK_UNITS,
  COOLDOWN_BARS,
  CORE_CHUNKS,
  DIP2_BPS,
  HOLD_BARS,
  MAX_CYCLES,
  MAX_SLIP,
  MIN_NOTIONAL,
  SLEEVE_STOP_BAR,
  SYMBOL,
  TP2_BPS,
  VALUE_DIV,
} from './params.ts';
import type { BarsState, BuyInput, SellInput } from '../vendor/makefun-bars.ts';

export type Order = BuyInput | SellInput;

// State machine internal; hidup selama satu window (proses grader baru =
// state baru, jadi bot selalu dingin seperti di simulator).
const closes: bigint[] = [];
let coreChunksDone = 0;
let coreDone = false;
let entriesStopped = false;
let ddSold = false;
let equityPeak = 0n;

let chunksOut = 0;
// Antrean FIFO close beli tiap chunk sleeve yang masih dipegang, agar
// harga rata-rata sisa posisi selalu dari chunk yang benar-benar masih
// ada. Versi sebelumnya mengurangi entryClosesSum dengan avgEntry saat
// jual, sehingga rata-rata melenceng setelah beberapa siklus beli/jual
// pada close berbeda (chunk yang tersisa bukan chunk rata-rata).
let chunkEntries: bigint[] = [];
let lastChunkBuyIdx = -1;
let cycles = 0;
let cooldownUntil = -1;

// Order yang sudah dikirim tapi belum terkonfirmasi dari state bar berikut.
let pendingBuy: { kind: 'core' | 'sleeve'; qtyBefore: bigint; entryClose: bigint } | null = null;
let pendingSell: { kind: 'chunk' | 'all'; qtyBefore: bigint; qty: bigint; entryClose: bigint } | null = null;

/** High 30 bar terakhir SEBELUM close saat ini (closes sudah berisi close ini). */
function high30Before(): bigint {
  let h = 0n;
  const end = closes.length - 1; // eksklusif: jangan sertakan close saat ini
  const start = end > 30 ? end - 30 : 0;
  for (let i = start; i < end; i++) {
    if (closes[i] > h) h = closes[i];
  }
  return h;
}

/** Qty terkecil dengan value(qty, close) >= $100. */
function ceilQtyFor100(close: bigint): bigint {
  return (MIN_NOTIONAL * VALUE_DIV + close - 1n) / close;
}

/** Satu keputusan per bar; mengembalikan paling banyak 1 order. */
export function decide(state: BarsState, idx: number): Order | null {
  const close = state.close(SYMBOL);
  if (close === null) return null;
  closes.push(close);
  const held = state.positions.get(SYMBOL);
  const qty = held === undefined ? 0n : held.qty;
  const cash = state.cash;
  const equity = state.equity;
  if (equity > equityPeak) equityPeak = equity;

  // Rekonsiliasi: cocokkan order yang tertunda dengan state yang teramati.
  if (pendingBuy !== null) {
    if (qty > pendingBuy.qtyBefore) {
      if (pendingBuy.kind === 'core') {
        coreChunksDone += 1;
        if (coreChunksDone >= CORE_CHUNKS) coreDone = true;
      } else {
        chunksOut += 1;
        chunkEntries.push(pendingBuy.entryClose);
        lastChunkBuyIdx = idx;
        cycles += 1;
      }
    }
    // Bila qty tidak berubah, buy ditolak: hitungan tetap, kirim ulang.
    pendingBuy = null;
  }
  if (pendingSell !== null) {
    if (qty <= pendingSell.qtyBefore - pendingSell.qty) {
      if (pendingSell.kind === 'chunk') {
        chunksOut -= 1;
        chunkEntries.shift();
        cooldownUntil = idx + COOLDOWN_BARS;
      } else {
        entriesStopped = true;
      }
    }
    // Bila qty tidak berkurang, sell ditolak: hitungan tetap.
    pendingSell = null;
  }

  // Guard DD 10%: jual semua, stop trading.
  if (!ddSold && equityPeak > 0n && equity * 10n <= equityPeak * 9n) {
    entriesStopped = true;
    if (qty > 0n) {
      ddSold = true;
      pendingSell = { kind: 'all', qtyBefore: qty, qty, entryClose: 0n };
      return { side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIP };
    }
    return null;
  }

  // Core: 1 chunk $100 per bar dari bar 0 sampai 8 chunk.
  if (!coreDone && !entriesStopped) {
    if (pendingBuy === null && coreChunksDone < CORE_CHUNKS && cash >= CHUNK_UNITS) {
      pendingBuy = { kind: 'core', qtyBefore: qty, entryClose: close };
      return { side: 'buy', symbol: SYMBOL, notional_quote_units: CHUNK_UNITS, max_slippage_bps: MAX_SLIP };
    }
    return null;
  }
  if (!coreDone || entriesStopped) return null;

  // Sleeve sell: 1 chunk bila TP kena atau time-stop habis.
  if (chunksOut > 0) {
    let entriesSum = 0n;
    for (const e of chunkEntries) entriesSum += e;
    const avgEntry = entriesSum / BigInt(chunksOut);
    const tpHit = avgEntry > 0n && close * 10000n >= avgEntry * (10000n + BigInt(TP2_BPS));
    const timeHit = lastChunkBuyIdx >= 0 && idx - lastChunkBuyIdx >= HOLD_BARS;
    if (tpHit || timeHit) {
      if (pendingSell !== null) return null;
      let sellQty = ceilQtyFor100(close);
      if (sellQty > qty) sellQty = qty;
      if (sellQty > 0n && (sellQty * close) / VALUE_DIV >= MIN_NOTIONAL) {
        pendingSell = { kind: 'chunk', qtyBefore: qty, qty: sellQty, entryClose: avgEntry };
        return { side: 'sell', symbol: SYMBOL, qty: sellQty, max_slippage_bps: MAX_SLIP };
      }
      return null;
    }
    return null;
  }

  // Sleeve buy: dip 15bps dari high 30 bar, sebelum bar 200, cooldown habis.
  if (
    pendingBuy === null &&
    cycles < MAX_CYCLES &&
    idx >= cooldownUntil &&
    idx < SLEEVE_STOP_BAR &&
    idx > 0 &&
    cash >= CHUNK_UNITS
  ) {
    const high30 = high30Before();
    if (high30 > 0n && close * 10000n <= high30 * (10000n - BigInt(DIP2_BPS))) {
      pendingBuy = { kind: 'sleeve', qtyBefore: qty, entryClose: close };
      return { side: 'buy', symbol: SYMBOL, notional_quote_units: CHUNK_UNITS, max_slippage_bps: MAX_SLIP };
    }
  }

  return null;
}
