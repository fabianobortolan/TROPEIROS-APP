// Som de viola para o Treinamento Auditivo: usa o mesmo timbre de cordas do
// "Tocar junto" (somCordas) e os desenhos reais dos acordes na viola.
import { tocarNotas, pararSom } from "./somCordas";
import { vozesDoAcorde } from "./montadorHarmonia";

const NOTA = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// "C#4", "Bb3", 440 (Hz) ou já um número MIDI → MIDI
export function paraMidi(n) {
  if (typeof n === "number") return n > 127 ? Math.round(69 + 12 * Math.log2(n / 440)) : n;
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(String(n).trim());
  if (!m) return 60;
  return 12 * (Number(m[3]) + 1) + NOTA[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
}

// Vozes de um acorde na viola (Cebolão); null se não houver desenho
export function vozesViola(nome) {
  return vozesDoAcorde(nome, "viola")?.vozes || null;
}

// Toca uma lista de eventos { midi, t (segundos), dobra? }
export function tocar(eventos) {
  tocarNotas(eventos.map((e) => ({ midi: e.midi, tempo: e.t, dobra: !!e.dobra })), 60);
}

// Batida (todas as notas, da grave para a aguda) a partir de t0
export function batida(notas, t0 = 0, espaco = 0.03) {
  return notas.map((n, k) => (typeof n === "object"
    ? { midi: n.midi, dobra: n.dobra, t: t0 + k * espaco }
    : { midi: paraMidi(n), t: t0 + k * espaco }));
}

// Arpejo (uma nota de cada vez)
export function arpejo(notas, t0 = 0, passo = 0.35) {
  return notas.map((n, k) => ({ midi: typeof n === "object" ? n.midi : paraMidi(n), t: t0 + k * passo }));
}

export { pararSom };
