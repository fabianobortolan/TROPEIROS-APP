// Importa MusicXML (ex.: transcrição do Moises) para tablatura tropeiros-tab-v1 de viola (cebolão Mi).
// Mesmo processo do musicxml_para_tab.py do projeto: pauta de cima = melodia (nota de cima + 2ª voz
// em terça/sexta quando o arquivo traz), ligaduras somadas, oitava que cabe na viola e digitação
// pelo perfil dos Tropeiros (terças nos pares 1-2, sextas nos pares 1-3, casas 0–10, pouca mudança de posição).
import { alternativasPosicao } from "@/lib/soloTabUtils";

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const VIOLA = { 1: 64, 2: 59, 3: 56, 4: 52, 5: 47 };
const NOMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const NOMES_B = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

const txt = (el, sel) => el?.querySelector(sel)?.textContent?.trim();

// ---------------------------------------------------------------- leitura
export function lerMusicXml(texto) {
  const doc = new DOMParser().parseFromString(texto, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("arquivo MusicXML inválido");
  if (doc.documentElement.nodeName === "score-timewise") throw new Error("MusicXML no formato 'timewise' não é suportado");
  const part = doc.querySelector("part");
  if (!part) throw new Error("o arquivo não tem nenhuma parte (part)");
  const titulo = txt(doc, "work-title") || txt(doc, "movement-title") || "";
  let div = 24, beats = 4, beatType = 4, fifths = 0, bpm = null, pautas = 1;
  const compassos = [];
  for (const m of part.querySelectorAll(":scope > measure")) {
    const a = m.querySelector(":scope > attributes");
    if (a) {
      if (txt(a, "divisions")) div = Number(txt(a, "divisions"));
      if (txt(a, "time > beats")) { beats = Number(txt(a, "time > beats")); beatType = Number(txt(a, "time > beat-type")) || 4; }
      if (txt(a, "key > fifths") != null && compassos.length === 0) fifths = Number(txt(a, "key > fifths"));
      if (txt(a, "staves")) pautas = Number(txt(a, "staves"));
    }
    if (bpm == null) {
      const s = m.querySelector("sound[tempo]");
      if (s) bpm = Number(s.getAttribute("tempo"));
      else if (txt(m, "metronome > per-minute")) bpm = Number(txt(m, "metronome > per-minute"));
    }
    let t = 0, ultimoInicio = 0; const notas = [];
    for (const el of m.children) {
      if (el.nodeName === "backup") t -= Number(txt(el, "duration") || 0);
      else if (el.nodeName === "forward") t += Number(txt(el, "duration") || 0);
      else if (el.nodeName === "note") {
        const d = Number(txt(el, ":scope > duration") || 0);
        const acorde = !!el.querySelector(":scope > chord");
        const grace = !!el.querySelector(":scope > grace");
        const inicio = acorde ? ultimoInicio : t;
        if (!acorde && !grace) t += d;
        ultimoInicio = inicio;
        const p = el.querySelector(":scope > pitch");
        if (!p || grace) continue;
        const midi = (Number(txt(p, "octave")) + 1) * 12 + STEP[txt(p, "step")] + Math.round(Number(txt(p, "alter") || 0));
        const ties = [...el.querySelectorAll(":scope > tie")].map((x) => x.getAttribute("type"));
        notas.push({ inicio: inicio / div, dur: d / div, midi, pauta: txt(el, ":scope > staff") || "1", ligaIni: ties.includes("start"), ligaFim: ties.includes("stop") });
      }
    }
    compassos.push(notas);
  }
  const quartos = (beats * 4) / beatType;   // tamanho do compasso em semínimas
  return { titulo, bpm: bpm || 90, beats, beatType, quartos, fifths, pautas, compassos };
}

// junta notas ligadas: [{ m, inicio, dur, midi, pauta }]
function juntarLigaduras(compassos, quartos) {
  const out = []; const abertas = new Map();
  compassos.forEach((notas, mi) => {
    for (const n of [...notas].sort((a, b) => a.inicio - b.inicio)) {
      const chave = `${n.pauta}|${n.midi}`;
      if (n.ligaFim && abertas.has(chave)) {
        const ev = abertas.get(chave); ev.dur += n.dur;
        if (!n.ligaIni) abertas.delete(chave);
        continue;
      }
      const ev = { m: mi, inicio: n.inicio, dur: n.dur, midi: n.midi, pauta: n.pauta };
      out.push(ev);
      if (n.ligaIni) abertas.set(chave, ev);
    }
  });
  // nota que passa do fim do compasso fica só até a barra (a tablatura não liga compassos)
  for (const e of out) e.dur = Math.min(e.dur, quartos - e.inicio);
  return out;
}

// por ataque: nota de cima + 2ª voz se houver terça/sexta logo abaixo
function melodia(eventos, pautaMelodia) {
  const g = new Map();
  for (const e of eventos) {
    if (e.pauta !== pautaMelodia) continue;
    const k = `${e.m}|${e.inicio.toFixed(4)}`;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(e);
  }
  const res = [];
  for (const ns of g.values()) {
    ns.sort((a, b) => b.midi - a.midi);
    const top = ns[0];
    const seg = ns.slice(1).find((n) => [3, 4, 8, 9].includes(top.midi - n.midi));
    res.push({ m: top.m, inicio: top.inicio, dur: top.dur, alturas: seg ? [top.midi, seg.midi] : [top.midi] });
  }
  return res.sort((a, b) => a.m - b.m || a.inicio - b.inicio);
}

// ---------------------------------------------------------------- tom
const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function corr(a, b) {
  const ma = a.reduce((x, y) => x + y, 0) / 12, mb = b.reduce((x, y) => x + y, 0) / 12;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? n / Math.sqrt(da * db) : 0;
}
export function detectarTom(eventos, fifths = 0) {
  const h = new Array(12).fill(0);
  for (const e of eventos) for (const p of e.alturas) h[((p % 12) + 12) % 12] += Math.max(e.dur, 0.25);
  let best = null;
  for (let t = 0; t < 12; t++) {
    for (const [perfil, menor] of [[MAJ, false], [MIN, true]]) {
      const c = corr(h, perfil.map((_, i) => perfil[(i - t + 12) % 12]));
      if (!best || c > best.c) best = { c, t, menor };
    }
  }
  const nomes = fifths < 0 ? NOMES_B : NOMES;
  return best ? nomes[best.t] + (best.menor ? "m" : "") : null;
}

// ---------------------------------------------------------------- digitação (Viterbi)
const CASA = { 5: 0, 3: 0.1, 7: 0.15, 0: 0.2, 2: 0.2, 4: 0.2, 6: 0.3, 8: 0.35, 9: 0.45, 10: 0.5, 1: 0.5 };
const custoCasa = (f) => CASA[f] ?? 0.6 + 0.15 * Math.max(0, f - 10);
function custoForma(o, intervalo) {
  if (o.cordas.length < 2) return 0;
  const [a, b] = o.cordas; const [fa, fb] = o.casas;
  const pref = { 3: [[1, 2, 2], [2, 3, 0], [3, 4, 1]], 4: [[1, 2, 1], [2, 3, -1], [3, 4, 0]], 8: [[1, 3, 0]], 9: [[1, 3, -1]] }[intervalo] || [];
  for (let k = 0; k < pref.length; k++) {
    const [pa, pb, d] = pref[k];
    if (b - a === pb - pa && fb - fa === d) return 0.1 * k + (a === pa ? 0 : 0.25);
  }
  return 1;
}
function digitar(melo, desloc) {
  const seq = melo.map((e) => {
    const alt = e.alturas.map((p) => p + desloc);
    return alternativasPosicao(alt, VIOLA, null, 15).map((o) => ({
      ...o, custo: o.casas.reduce((s, f) => s + custoCasa(f), 0) + custoForma(o, alt[0] - (alt[1] ?? alt[0])),
    }));
  });
  if (seq.some((s) => !s.length)) return null;
  let V = seq[0].map((o) => o.custo); const B = [];
  for (let i = 1; i < seq.length; i++) {
    const linha = [], br = [];
    for (const o of seq[i]) {
      let melhor = Infinity, bi = 0;
      seq[i - 1].forEach((q, j) => {
        let c = V[j];
        if (o.posicao != null && q.posicao != null) c += 0.35 * Math.abs(o.posicao - q.posicao);
        if (melo[i].alturas[0] === melo[i - 1].alturas[0] && o.cordas[0] !== q.cordas[0]) c += 0.5;
        if (c < melhor) { melhor = c; bi = j; }
      });
      linha.push(melhor + o.custo); br.push(bi);
    }
    V = linha; B.push(br);
  }
  let k = V.indexOf(Math.min(...V)); const caminho = [k];
  for (let i = B.length - 1; i >= 0; i--) { k = B[i][k]; caminho.push(k); }
  caminho.reverse();
  return { custo: Math.min(...V) / seq.length, escolha: caminho.map((c, i) => seq[i][c]) };
}

// ---------------------------------------------------------------- conversão
export function musicXmlParaTab(lido, { de = 1, ate = null } = {}) {
  const avisos = [];
  const total = lido.compassos.length;
  const m0 = Math.max(1, de) - 1, m1 = Math.min(total, ate || total) - 1;
  const pautaMelodia = "1";
  const eventos = juntarLigaduras(lido.compassos, lido.quartos).filter((e) => e.m >= m0 && e.m <= m1);
  const melo = melodia(eventos, pautaMelodia);
  if (!melo.length) throw new Error("nenhuma nota no trecho escolhido");
  if (lido.pautas > 1) avisos.push("O arquivo tem 2 pautas (teclado): usei a de cima como melodia.");
  // oitava: a que cabe na viola com menor custo, perto da região típica de solo
  const alturas = melo.flatMap((e) => e.alturas).sort((a, b) => a - b);
  const mediana = alturas[Math.floor(alturas.length / 2)];
  let melhor = null;
  for (const d of [-24, -12, 0, 12]) {
    const r = digitar(melo, d);
    if (!r) continue;
    const total2 = r.custo + 0.04 * Math.abs(mediana + d - 66);
    if (!melhor || total2 < melhor.total) melhor = { total: total2, d, r };
  }
  if (!melhor) throw new Error("as notas não cabem na viola em nenhuma oitava");
  if (melhor.d) avisos.push(`Melodia ${melhor.d > 0 ? "subiu" : "desceu"} ${Math.abs(melhor.d / 12)} oitava(s) para caber na região da viola.`);
  const measures = [];
  for (let m = m0; m <= m1; m++) measures.push({ notes: [], chords: [] });
  melo.forEach((e, i) => {
    const o = melhor.r.escolha[i];
    o.cordas.forEach((c, j) => measures[e.m - m0].notes.push([Number(e.inicio.toFixed(4)), Number(e.dur.toFixed(4)), c, o.casas[j]]));
  });
  const tab = {
    format: "tropeiros-tab-v1", bpm: Math.round(lido.bpm), time: `${lido.beats}/${lido.beatType}`,
    beatsPerBar: lido.quartos, tuning: { ...VIOLA }, octavePairs: [3, 4, 5], instrument: "viola", measures,
  };
  const tom = detectarTom(melo, lido.fifths);
  return {
    tab,
    tom,
    report: {
      title: lido.titulo, bpm: tab.bpm, time: tab.time, bars: measures.length, originalBars: total,
      notes: measures.reduce((s, m) => s + m.notes.length, 0), chords: 0,
      duasVozes: melo.filter((e) => e.alturas.length > 1).length,
      warnings: [...avisos, "O MusicXML do Moises não traz cifras: se a música já tiver tablatura do mesmo trecho e tom, as cifras dela são mantidas."],
    },
  };
}
