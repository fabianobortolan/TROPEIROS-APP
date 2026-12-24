// Treino "Tocar de ouvido": trechos dos playbacks da biblioteca, com a hora de cada troca,
// e os acordes montados em qualquer tom.
import { noteName } from "./motorHarmonico";

// Cada grau com o nome da SENSAÇÃO (é ela que o ouvido reconhece, antes do número)
export const SENSACOES = {
  I: { nome: "Casa", dica: "repouso: a música poderia acabar aqui", menor: false, st: 0 },
  IV: { nome: "Saída", dica: "abre e se afasta, sem pressa de voltar", menor: false, st: 5 },
  V: { nome: "Tensão", dica: "pede para voltar para casa", menor: false, st: 7 },
  vi: { nome: "Casa triste", dica: "quase repouso, mas com melancolia (relativo menor)", menor: true, st: 9 },
  ii: { nome: "Saída triste", dica: "afasta como o IV, só que menor; costuma ir para a tensão", menor: true, st: 2 },
};

export const ETAPAS = [
  { id: 1, nome: "Casa e tensão", desc: "Só I e V", graus: ["I", "V"] },
  { id: 2, nome: "Entra a saída", desc: "I, IV e V", graus: ["I", "IV", "V"] },
  { id: 3, nome: "Entram os menores", desc: "I, IV, V, vi e ii", graus: ["I", "IV", "V", "vi", "ii"] },
];

const mod12 = (n) => ((n % 12) + 12) % 12;

// Trechos reais dos playbacks: src/data/ouvidoTrechos.json, gerado por scripts/ouvido.
// O áudio foi analisado e só ficou o trecho cuja sequência de graus é igual à da cifra.
//   u arquivo do playback · e etapa · t tônica (0–11) · g graus · c início de cada acorde (s) · f fim · d desvio da afinação (semitons)
export function musicasDaEtapa(songs, etapa, trechos) {
  const por = new Map((songs || []).map((s) => [s.id, s]));
  return trechos
    .filter((t) => t.e === etapa.id)
    .map((t) => ({ song: por.get(t.id), trecho: t }))
    // playback trocado depois da análise: os tempos não valem mais
    .filter((x) => x.song?.playback_url && x.song.playback_url.split("/").pop() === x.trecho.u);
}

// Etapa 1: confere os toques do aluno. Cada troca vale se ele marcou o acorde certo perto da hora.
const ANTES = 0.7, DEPOIS = 1.3;
export function corrigirToques(trecho, toques) {
  const usados = new Set();
  return trecho.g.slice(1).map((g, k) => {
    const t = trecho.c[k + 1], fim = trecho.c[k + 2] ?? trecho.f;
    const achar = (a, b) => toques.findIndex((x, i) => !usados.has(i) && x.g === g && x.t >= a && x.t <= b);
    let i = achar(t - ANTES, t + DEPOIS);
    if (i >= 0) { usados.add(i); return { certo: g, dado: g, ok: true, quando: "na hora" }; }
    i = achar(t + DEPOIS, Math.max(t + DEPOIS, fim - 0.2));
    if (i >= 0) { usados.add(i); return { certo: g, dado: g, ok: false, quando: "atrasou" }; }
    return { certo: g, dado: null, ok: false, quando: "passou" };
  });
}

// Acorde de um grau num tom maior (tônica 0–11): 7, "V" → "D7"
export function acordeDoGrau(tonica, grau) {
  const s = SENSACOES[grau];
  return noteName(mod12(tonica + s.st), tonica) + (s.menor ? "m" : grau === "V" ? "7" : "");
}

// "Qual é a casa?": a casa e os acordes com que ela mais se confunde
export function opcoesDaCasa(trecho) {
  const ordem = ["I", "V", "IV", "vi", "ii"];
  const usados = ordem.filter((g) => trecho.includes(g));
  return [...usados, ...ordem.filter((g) => !usados.includes(g))].slice(0, Math.max(3, Math.min(4, usados.length)));
}
