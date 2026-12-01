// Entrypoint bot: grader menjalankan `node /bot/main.ts` dengan repo ini
// ter-mount di /bot. Pola wiring mengikuti baseline kit (buy-and-hold /
// ema-cross): runBars memanggil onBatch sekali per bar; reply berisi order
// yang diputuskan engine untuk bar itu (paling banyak 1, karena decide
// mengembalikan paling banyak 1 order per bar). Bar counter milik sendiri
// (bukan batch.seq) agar indeks bar sama dengan simulator walau ada
// warm-up.
import { runBars } from './vendor/makefun-bars.ts';
import { decide } from './src/engine.ts';

let barIdx = 0;

await runBars({
  onBatch(state, batch) {
    if (state.warmingUp) return [];
    const orders = [];
    // Normalnya 1 bar per batch; loop menjaga paritas bila batch berisi >1 bar.
    for (let i = 0; i < batch.bars.length; i++) {
      const order = decide(state, barIdx);
      barIdx += 1;
      if (order !== null) orders.push(order);
    }
    return orders;
  },
});
