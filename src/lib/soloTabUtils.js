// Utilitários para o formato "tropeiros-tab-v1" usado pelo player "Tocar junto".

// Normaliza e valida o objeto solo_tab. Retorna null se inválido.
export function parseSoloTab(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.format && raw.format !== "tropeiros-tab-v1") return null;
  const bpm = Number(raw.bpm);
  const beatsPerBar = Number(raw.beatsPerBar) || Number(raw.time?.split("/")[0]) || 4;
  if (!bpm || bpm <= 0) return null;
  const measures = Array.isArray(raw.measures) ? raw.measures : [];
  if (measures.length === 0) return null;
  const tuning = raw.tuning || {};
  const octavePairs = Array.isArray(raw.octavePairs) ? raw.octavePairs.map(Number) : [];
  return {
    format: raw.format || "tropeiros-tab-v1",
    bpm,
    time: raw.time || `${beatsPerBar}/4`,
    beatsPerBar,
    tuning,
    octavePairs,
    measures,
    // 'viola' | 'violao'; se não informado, o player decide pelo nº de cordas (6 = violão)
    ...(raw.instrument === "viola" || raw.instrument === "violao" ? { instrument: raw.instrument } : {}),
  };
}
// Nº de cordas da tablatura (pela afinação) e instrumento efetivo.
export function tabStrings(tab) {
  const ks = Object.keys(tab?.tuning || {}).map(Number).filter((n) => n > 0);
  return ks.length ? Math.max(...ks) : 5;
}
export function tabInstrument(tab) {
  if (tab?.instrument === "viola" || tab?.instrument === "violao") return tab.instrument;
  return tabStrings(tab) >= 6 ? "violao" : "viola";
}

// ---------------------------------------------------------------------------
// Duas versões do solo: viola (cebolão Mi) e violão (afinação padrão).
// A versão gravada no banco (solo_tab_violao / solo_tab_viola) é usada quando
// tem exatamente as mesmas notas da tab original; senão (a original foi editada
// depois), a outra versão é gerada aqui mesmo, com a mesma regra do conversor
// (claude/transcricao/viola_para_violao.py): "mesma corda, mesma mão".
const VIOLA = { 1: 64, 2: 59, 3: 56, 4: 52, 5: 47 };
const VIOLAO = { 1: 64, 2: 59, 3: 55, 4: 50, 5: 45, 6: 40 };

function info(n) { return n.length > 4 && n[4] && typeof n[4] === "object" ? n[4] : {}; }
function abertura(frets) {
  const f = frets.filter((x) => x > 0);
  return f.length ? Math.max(...f) - Math.min(...f) : 0;
}
function posicao(frets) {
  const f = frets.filter((x) => x > 0);
  return f.length ? f.reduce((a, b) => a + b, 0) / f.length : null;
}
function permutations(arr, k) {
  if (k === 0) return [[]];
  const out = [];
  arr.forEach((x, i) => {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    for (const p of permutations(rest, k - 1)) out.push([x, ...p]);
  });
  return out;
}
function redigitar(pitches, T, maxf, refPos) {
  let best = null;
  const strings = Object.keys(T).map(Number);
  for (const ss of permutations(strings, pitches.length)) {
    const frets = pitches.map((p, i) => p - T[ss[i]]);
    if (frets.some((f) => f < 0 || f > maxf) || abertura(frets) > 4) continue;
    const pos = posicao(frets);
    let c = abertura(frets) * 0.3 + (pos != null && refPos != null ? Math.abs(pos - refPos) : 0);
    const ordem = pitches.map((p, i) => [p, ss[i]]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    if (ordem.join() !== [...ss].sort((a, b) => a - b).join()) c += 3;
    c += 0.5 * (Math.max(...ss) - Math.min(...ss) - (ss.length - 1));
    if (!best || c < best.c) best = { c, ss, frets };
  }
  return best;
}
function sameTuning(a, b) {
  const ka = Object.keys(a || {}), kb = Object.keys(b);
  return ka.length === kb.length && kb.every((k) => Number(a[k]) === b[k]);
}

// Converte a tab para o outro instrumento; devolve null se não for possível.
export function converterTab(raw, destino) {
  if (!raw || !Array.isArray(raw.measures)) return null;
  const DE = destino === "violao" ? VIOLA : VIOLAO, PARA = destino === "violao" ? VIOLAO : VIOLA;
  if (!sameTuning(raw.tuning, DE)) return null;
  const maxf = destino === "violao" ? 17 : 15;
  const out = JSON.parse(JSON.stringify(raw));
  out.tuning = Object.fromEntries(Object.entries(PARA).map(([k, v]) => [k, v]));
  out.instrument = destino;
  out.octavePairs = destino === "viola" ? [3, 4, 5] : [];
  let lastPos = null;
  for (const m of out.measures) {
    const grupos = new Map();
    for (const n of m.notes || []) {
      const k = `${n[0]}|${info(n).grace ? "g" : "n"}`;
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(n);
    }
    const chaves = [...grupos.keys()].sort((a, b) => parseFloat(a) - parseFloat(b));
    for (const k of chaves) {
      const ns = grupos.get(k);
      const pitches = ns.map((n) => {
        let p = DE[n[2]] + n[3];
        if (destino === "viola" && p < 47) p += 12;
        return p;
      });
      const direto = ns.map((n, i) => [n[2], PARA[n[2]] != null ? pitches[i] - PARA[n[2]] : -1]);
      const frets = direto.map((d) => d[1]);
      if (frets.every((f) => f >= 0 && f <= maxf) && abertura(frets) <= 4) {
        ns.forEach((n, i) => { n[3] = direto[i][1]; });
      } else {
        const r = redigitar(pitches, PARA, maxf, lastPos);
        if (!r) return null;
        ns.forEach((n, i) => { n[2] = r.ss[i]; n[3] = r.frets[i]; });
      }
      const pos = posicao(ns.map((n) => n[3]));
      if (pos != null && !k.endsWith("g")) lastPos = pos;
    }
  }
  return out;
}

// Sequência de notas (tempo, duração, altura) — para saber se duas tabs tocam o mesmo.
function assinatura(raw) {
  const T = raw?.tuning || {};
  return (raw?.measures || []).map((m) =>
    (m.notes || []).map((n) => `${n[0]}:${n[1]}:${Number(T[n[2]]) + n[3]}`).sort().join(",")
  ).join("|");
}

// { viola, violao, original } — cada uma já normalizada por parseSoloTab (ou null).
export function soloTabVersoes(song) {
  const base = parseSoloTab(song?.solo_tab);
  if (!base) return { viola: null, violao: null, original: null };
  const original = tabInstrument(base);
  const outro = original === "viola" ? "violao" : "viola";
  const gravada = song?.[outro === "violao" ? "solo_tab_violao" : "solo_tab_viola"];
  let convertida = null;
  if (gravada && assinatura(gravada) === assinatura(song.solo_tab)) convertida = parseSoloTab(gravada);
  if (!convertida) convertida = parseSoloTab(converterTab(song.solo_tab, outro));
  return { [original]: base, [outro]: convertida, original };
}
