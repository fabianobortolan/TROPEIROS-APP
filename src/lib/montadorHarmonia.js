// =====================================================================
// MONTADOR DE PROGRESSÕES — teoria por trás da tela:
// campo harmônico com funções (T/S/D), preparações típicas do sertanejo,
// sugestão do próximo acorde, levadas e geração do som (cordas).
// =====================================================================
import { noteName } from "./motorHarmonico";
import { INSTRUMENTOS, melhorDesenho } from "./acordesInstrumento";

const mod12 = (n) => ((n % 12) + 12) % 12;
export const TONICAS = [0, 7, 2, 9, 4, 11, 6, 1, 5, 10, 3, 8]; // ordem do ciclo: C G D A E B F# C# F Bb Eb Ab

export const FUNCOES = {
  T: { nome: "Tônica", cor: "#3F7A3A", claro: "#E3F0DC", desc: "repouso, casa" },
  S: { nome: "Subdominante", cor: "#2F6690", claro: "#DCE9F3", desc: "afastamento" },
  D: { nome: "Dominante", cor: "#B0412E", claro: "#F6DFDA", desc: "tensão, pede a tônica" },
  P: { nome: "Preparação", cor: "#7A4A92", claro: "#EBDFF2", desc: "dominante secundária / empréstimo" },
};

// sufixo do acorde (padrão brasileiro) por qualidade
const SUF = {
  M: { tri: "", set: "7M" }, m: { tri: "m", set: "m7" }, dim: { tri: "°", set: "m7(b5)" },
  dom: { tri: "7", set: "7" }, // dominante: sempre com 7
};

// graus do campo: [intervalo, qualidade, romano, função]
const CAMPO = {
  maior: [
    [0, "M", "I", "T"], [2, "m", "ii", "S"], [4, "m", "iii", "T"], [5, "M", "IV", "S"],
    [7, "M", "V", "D", "dom"], [9, "m", "vi", "T"], [11, "dim", "vii°", "D"],
  ],
  menor: [
    [0, "m", "i", "T"], [2, "dim", "ii°", "S"], [3, "M", "III", "T"], [5, "m", "iv", "S"],
    [7, "M", "V", "D", "dom"], [8, "M", "VI", "S"], [10, "M", "VII", "D"],
  ],
};

// preparações / empréstimos comuns no sertanejo e na moda de viola
const PREPARACOES = {
  maior: [
    [0, "dom", "I7", "prepara o IV"], [2, "dom", "II7", "prepara o V"],
    [4, "dom", "III7", "prepara o vi"], [9, "dom", "VI7", "prepara o ii"],
    [5, "m", "iv", "caída (IV menor)"], [10, "M", "bVII", "empréstimo"],
  ],
  menor: [
    [0, "dom", "I7", "prepara o iv"], [10, "dom", "VII7", "prepara o III"],
    [3, "dom", "III7", "prepara o VI"], [5, "M", "IV", "IV maior (dórico)"],
    [2, "dom", "II7", "prepara o V"],
  ],
};

// caminhos mais comuns depois de cada grau
const PROXIMOS = {
  maior: {
    I: ["IV", "V", "vi", "I7"], ii: ["V", "II7"], iii: ["vi", "IV"], IV: ["V", "I", "ii", "iv"],
    V: ["I", "vi"], vi: ["IV", "ii", "V"], "vii°": ["I"], I7: ["IV"], II7: ["V"], III7: ["vi"],
    VI7: ["ii"], iv: ["I"], bVII: ["I"],
  },
  menor: {
    i: ["iv", "V", "VI", "I7"], "ii°": ["V"], III: ["VI", "iv"], iv: ["V", "i"], V: ["i", "VI"],
    VI: ["iv", "V", "ii°"], VII: ["III", "i"], I7: ["iv"], VII7: ["III"], III7: ["VI"], IV: ["i", "V"],
    II7: ["V"],
  },
};

const nomeAcorde = (pc, q, comSetima, tonica, menor) => {
  const raiz = noteName(pc, tonica, menor);
  if (q === "dom") return raiz + "7";
  return raiz + (comSetima ? SUF[q].set : SUF[q].tri);
};

// Campo harmônico + preparações do tom
export function campoHarmonico(tonica, menor, comSetima) {
  const modo = menor ? "menor" : "maior";
  const graus = CAMPO[modo].map(([iv, q, rom, f, especial]) => {
    const qual = especial === "dom" && comSetima ? "dom" : q;
    const pc = mod12(tonica + iv);
    return { grau: rom, funcao: f, acorde: nomeAcorde(pc, qual, comSetima, tonica, menor), pc };
  });
  const preps = PREPARACOES[modo].map(([iv, q, rom, desc]) => {
    const pc = mod12(tonica + iv);
    return { grau: rom, funcao: "P", desc, acorde: nomeAcorde(pc, q, comSetima && q !== "dom", tonica, menor), pc };
  });
  return { graus, preps };
}

export function sugestoes(ultimoGrau, menor) {
  if (!ultimoGrau) return [];
  return PROXIMOS[menor ? "menor" : "maior"][ultimoGrau] || [];
}

export const nomeDoTom = (tonica, menor) => noteName(tonica, tonica, menor) + (menor ? "m" : "");

// Progressões prontas (em graus) para começar
export const MODELOS = [
  { nome: "Sertanejo básico", maior: ["I", "IV", "V", "I"], menor: ["i", "iv", "V", "i"] },
  { nome: "Com preparação", maior: ["I", "I7", "IV", "V", "I"], menor: ["i", "I7", "iv", "V", "i"] },
  { nome: "Caída", maior: ["I", "IV", "iv", "I"], menor: ["i", "VI", "V", "i"] },
  { nome: "Ciclo das relativas", maior: ["I", "VI7", "ii", "V", "I"], menor: ["i", "VII7", "III", "V", "i"] },
  { nome: "Balada", maior: ["I", "vi", "IV", "V"], menor: ["i", "VI", "III", "VII"] },
  { nome: "Moda (I–V)", maior: ["I", "V", "V", "I"], menor: ["i", "V", "V", "i"] },
];

// ----------------------------------------------------------------- levadas
// Grade em semicolcheias. b = baixo (tônica do acorde), v = batida para baixo,
// ^ = batida para cima (cordas agudas), 1..4 = dedilhado (corda da mais grave
// p/ mais aguda, entre as tocadas), . = pausa. São aproximações para estudo.
export const LEVADAS = [
  { id: "simples", nome: "Batida simples", compasso: 4, grade: "v...v...v...v...", bpm: 80 },
  { id: "toada", nome: "Toada", compasso: 2, grade: "b.v^.^v.", bpm: 90 },
  { id: "cururu", nome: "Cururu", compasso: 2, grade: "b.^vb.v^", bpm: 100 },
  { id: "pagode", nome: "Pagode de viola", compasso: 2, grade: "b..v..v^", bpm: 110 },
  { id: "guarania", nome: "Guarânia", compasso: 3, grade: "b...v.^.v.^.", bpm: 70 },
  { id: "valsa", nome: "Valsa / Rasqueado", compasso: 3, grade: "b...v...v...", bpm: 100 },
  { id: "balada", nome: "Balada", compasso: 4, grade: "b...v.^.^.v.^...", bpm: 72 },
  { id: "dedilhado", nome: "Dedilhado", compasso: 4, grade: "b.1.2.3.b.1.2.3.", bpm: 72 },
  { id: "cheio", nome: "Só o acorde", compasso: 4, grade: "v...............", bpm: 70 },
];

// notas (MIDI) de um acorde no instrumento, da mais grave para a mais aguda
export function vozesDoAcorde(acorde, instId) {
  const inst = INSTRUMENTOS[instId];
  const d = melhorDesenho(acorde, instId);
  if (!inst || !d) return null;
  const vozes = [];
  d.trastes.forEach((f, i) => {
    if (f === null || f === undefined) return;
    // viola: os 3 pares mais graves (5º, 4º, 3º) são oitavados
    vozes.push({ midi: inst.cordas[i] + f, dobra: instId === "viola" && i <= 2, corda: i });
  });
  return { vozes, desenho: d };
}

const ESPALHA = 0.035; // separação entre cordas na batida (em tempos)

// eventos de som p/ uma progressão: [{ midi, tempo, dobra }]
// itens: [{ acorde, compassos, pc (raiz) }]
export function eventosDaProgressao(itens, levada, instId) {
  const eventos = [];
  const marcas = []; // início (em tempos) de cada acorde
  let t = 0;
  const passosPorCompasso = levada.compasso * 4;
  for (const it of itens) {
    marcas.push(t);
    const v = vozesDoAcorde(it.acorde, instId);
    const passos = Math.round(passosPorCompasso * it.compassos);
    if (v) {
      const notas = v.vozes;
      const raizPc = it.pc;
      const baixo = notas.find((n) => raizPc !== undefined && mod12(n.midi) === raizPc) || notas[0];
      const agudas = notas.slice(-3);
      for (let p = 0; p < passos; p++) {
        const s = levada.grade[p % levada.grade.length];
        const tp = t + p / 4;
        if (s === "b") eventos.push({ midi: baixo.midi, tempo: tp, dobra: baixo.dobra });
        else if (s === "v") notas.forEach((n, k) => eventos.push({ midi: n.midi, tempo: tp + k * ESPALHA, dobra: n.dobra }));
        else if (s === "^") [...agudas].reverse().forEach((n, k) => eventos.push({ midi: n.midi, tempo: tp + k * ESPALHA, dobra: false }));
        else if (/[1-4]/.test(s)) {
          const n = notas[Math.min(notas.length - 1, Number(s))];
          eventos.push({ midi: n.midi, tempo: tp, dobra: n.dobra });
        }
      }
    }
    t += passos / 4;
  }
  return { eventos, marcas, totalTempos: t };
}

// acorde "batido" uma vez (para ouvir ao tocar no cartão)
export function eventosDoAcorde(acorde, instId) {
  const v = vozesDoAcorde(acorde, instId);
  if (!v) return [];
  return v.vozes.map((n, k) => ({ midi: n.midi, tempo: k * 0.06, dobra: n.dobra }));
}

// ----------------------------------------------------------------- salvar
const CHAVE = "tropeiros_progressoes_montadas";
export const lerSalvas = () => { try { return JSON.parse(localStorage.getItem(CHAVE) || "[]"); } catch { return []; } };
export const gravarSalvas = (l) => { try { localStorage.setItem(CHAVE, JSON.stringify(l)); } catch { /* sem espaço */ } };

export function textoDaProgressao(tomNome, itens) {
  return `Tom ${tomNome}: ${itens.map((i) => i.acorde).join(" – ")}\n(${itens.map((i) => i.grau).join(" – ")})`;
}
