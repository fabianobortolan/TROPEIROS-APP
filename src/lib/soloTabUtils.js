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
  // 6 ou mais cordas é violão (inclusive de 7 cordas), mesmo que o campo diga outra coisa
  if (tabStrings(tab) >= 6) return "violao";
  if (tab?.instrument === "viola" || tab?.instrument === "violao") return tab.instrument;
  return "viola";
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
// Afinação com os mesmos intervalos da padrão, só mais alta ou mais baixa (cebolão Ré, violão
// meio tom abaixo...): a digitação é a mesma, então mantém as casas e troca só a afinação.
function mesmaForma(tuning, padrao) {
  const ks = Object.keys(padrao);
  if (Object.keys(tuning || {}).length !== ks.length || !ks.every((k) => k in (tuning || {}))) return false;
  const d = Number(tuning[ks[0]]) - padrao[ks[0]];
  return d !== 0 && Math.abs(d) <= 5 && ks.every((k) => Number(tuning[k]) - padrao[k] === d);
}
function normalizarAfinacao(raw) {
  if (!raw || typeof raw !== "object" || !raw.tuning) return raw;
  for (const P of [VIOLA, VIOLAO]) {
    if (mesmaForma(raw.tuning, P)) return { ...raw, tuning: { ...P } };
  }
  return raw;
}
function sameTuning(a, b) {
  const ka = Object.keys(a || {}), kb = Object.keys(b);
  return ka.length === kb.length && kb.every((k) => Number(a[k]) === b[k]);
}

// ---------------------------------------------------------------------------
// Digitação a partir das alturas (qualquer afinação de origem), pelo perfil dos Tropeiros.
const CASA_PREF = { 5: 0, 3: 0.1, 7: 0.15, 0: 0.2, 2: 0.2, 4: 0.2, 6: 0.3, 8: 0.35, 9: 0.45, 10: 0.5, 1: 0.5 };
const custoCasa = (f) => CASA_PREF[f] ?? 0.6 + 0.15 * Math.max(0, f - 10);
function custoForma(o, intervalo, viola) {
  if (o.cordas.length < 2) return 0;
  if (o.cordas.length > 2 || !viola) return 0.15 * o.abertura + 0.3 * (Math.max(...o.cordas) - Math.min(...o.cordas) - (o.cordas.length - 1));
  const [a, b] = o.cordas; const [fa, fb] = o.casas;
  const pref = { 3: [[1, 2, 2], [2, 3, 0], [3, 4, 1]], 4: [[1, 2, 1], [2, 3, -1], [3, 4, 0]], 8: [[1, 3, 0]], 9: [[1, 3, -1]] }[intervalo] || [];
  for (let k = 0; k < pref.length; k++) {
    const [pa, pb, d] = pref[k];
    if (b - a === pb - pa && fb - fa === d) return 0.1 * k + (a === pa ? 0 : 0.25);
  }
  return 1;
}
// eventos: [{ alturas: [aguda, ...] }] → [{ cordas, casas }] na mesma ordem das alturas; null se impossível
export function digitarAlturas(eventos, tuning, maxf = 17) {
  const T = Object.fromEntries(Object.entries(tuning).map(([k, v]) => [Number(k), Number(v)]));
  const viola = Object.keys(T).length === 5;
  const seq = eventos.map((e) => {
    let ops = alternativasPosicao(e.alturas, T, null, maxf);
    if (!ops.length) {
      // sem forma "limpa" (abertura > 4 etc.): aceita qualquer combinação de cordas distintas
      ops = permutations(Object.keys(T).map(Number), e.alturas.length)
        .map((ss) => ({ cordas: ss, casas: e.alturas.map((p, i) => p - T[ss[i]]) }))
        .filter((o) => o.casas.every((f) => f >= 0 && f <= maxf))
        .map((o) => ({ ...o, abertura: abertura(o.casas), posicao: posicao(o.casas), forcada: true }));
    }
    return ops.map((o) => ({ ...o, custo: o.casas.reduce((x, f) => x + custoCasa(f), 0) + custoForma(o, e.alturas[0] - (e.alturas[1] ?? e.alturas[0]), viola) + (o.forcada ? 2 + o.abertura : 0) }));
  });
  if (seq.some((x) => !x.length)) return null;
  let V = seq[0].map((o) => o.custo); const B = [];
  for (let i = 1; i < seq.length; i++) {
    const linha = [], br = [];
    for (const o of seq[i]) {
      let melhor = Infinity, bi = 0;
      seq[i - 1].forEach((q, j) => {
        let c = V[j];
        if (o.posicao != null && q.posicao != null) c += 0.35 * Math.abs(o.posicao - q.posicao);
        if (eventos[i].alturas[0] === eventos[i - 1].alturas[0] && o.cordas[0] !== q.cordas[0]) c += 0.5;
        if (c < melhor) { melhor = c; bi = j; }
      });
      linha.push(melhor + o.custo); br.push(bi);
    }
    V = linha; B.push(br);
  }
  let k = V.indexOf(Math.min(...V)); const caminho = [k];
  for (let i = B.length - 1; i >= 0; i--) { k = B[i][k]; caminho.push(k); }
  caminho.reverse();
  return caminho.map((c, i) => seq[i][c]);
}

// Refaz a tablatura em viola (cebolão Mi) ou violão (padrão) a partir das alturas, vinda de qualquer
// afinação (violão de 7 cordas, drop D...). Notas fora da extensão sobem/descem uma oitava.
// Mantém a ordem das notas (as correções do editor dependem dela).
export function redigitarPorAltura(raw, destino) {
  if (!raw || !Array.isArray(raw.measures)) return null;
  const DE = Object.fromEntries(Object.entries(raw.tuning || {}).map(([k, v]) => [Number(k), Number(v)]));
  const PARA = destino === "violao" ? VIOLAO : VIOLA;
  const maxf = 17;
  const minP = Math.min(...Object.values(PARA)), maxP = Math.max(...Object.values(PARA)) + maxf;
  const dobra = (p) => { while (p < minP) p += 12; while (p > maxP) p -= 12; return p; };
  const out = JSON.parse(JSON.stringify(raw));
  out.tuning = { ...PARA };
  out.instrument = destino;
  out.octavePairs = destino === "viola" ? [3, 4, 5] : [];
  const grupos = [];
  out.measures.forEach((m) => {
    const g = new Map();
    (m.notes || []).forEach((n) => {
      const k = `${n[0]}|${info(n).grace ? 0 : 1}`;
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(n);
    });
    [...g.entries()].sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]) || a[0].localeCompare(b[0])).forEach(([, ns]) => grupos.push(ns));
  });
  const eventos = grupos.map((ns) => {
    const alt = ns.map((n) => dobra(DE[n[2]] + n[3]));
    // duas notas iguais no mesmo ataque (uníssono) ficam uma oitava acima na de cima
    for (let i = 1; i < alt.length; i++) if (alt.slice(0, i).includes(alt[i])) alt[i] = dobra(alt[i] + 12);
    const ordem = alt.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]);
    return { ns, ordem, alturas: ordem.map(([p]) => p) };
  });
  const escolha = digitarAlturas(eventos, PARA, maxf);
  if (!escolha) return null;
  eventos.forEach((e, i) => {
    e.ordem.forEach(([, idx], j) => { e.ns[idx][2] = escolha[i].cordas[j]; e.ns[idx][3] = escolha[i].casas[j]; });
  });
  return out;
}

// Converte a tab para o outro instrumento; devolve null se não for possível.
export function converterTab(raw, destino) {
  if (!raw || !Array.isArray(raw.measures)) return null;
  const DE = destino === "violao" ? VIOLA : VIOLAO, PARA = destino === "violao" ? VIOLAO : VIOLA;
  if (!sameTuning(raw.tuning, DE)) return redigitarPorAltura(raw, destino);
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

// ---------------------------------------------------------------------------
// Editor de digitação (administrador): posições possíveis para as mesmas notas.
// Devolve [{ cordas:[...], casas:[...], abertura, posicao }] ordenado pela proximidade de refPos.
export function alternativasPosicao(pitches, tuning, refPos = null, maxf = 17) {
  const T = Object.fromEntries(Object.entries(tuning || {}).map(([k, v]) => [Number(k), Number(v)]));
  const strings = Object.keys(T).map(Number);
  const out = [];
  for (const ss of permutations(strings, pitches.length)) {
    const frets = pitches.map((p, i) => p - T[ss[i]]);
    if (frets.some((f) => f < 0 || f > maxf) || abertura(frets) > 4) continue;
    // voz aguda na corda mais aguda (não cruza cordas)
    const ordem = pitches.map((p, i) => [p, ss[i]]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    if (ordem.join() !== [...ss].sort((a, b) => a - b).join()) continue;
    const pos = posicao(frets);
    out.push({ cordas: ss, casas: frets, abertura: abertura(frets), posicao: pos });
  }
  const dist = (o) => (o.posicao == null || refPos == null ? 0 : Math.abs(o.posicao - refPos)) + 0.2 * o.abertura;
  return out.sort((a, b) => dist(a) - dist(b));
}

// Aplica correções de nota ({"compasso:nota": semitons}) numa tablatura (mesma ordem de notas).
// Mantém a corda quando a casa nova cabe (0–17); senão, usa a corda mais próxima onde caiba.
export function aplicarCorrecoes(raw, correcoes) {
  if (!raw || !correcoes || !Object.keys(correcoes).length) return raw;
  const out = JSON.parse(JSON.stringify(raw));
  const T = Object.fromEntries(Object.entries(out.tuning || {}).map(([k, v]) => [Number(k), Number(v)]));
  for (const [chave, delta] of Object.entries(correcoes)) {
    const [m, k] = chave.split(":").map(Number);
    const n = out.measures?.[m]?.notes?.[k];
    if (!n || !delta) continue;
    const p = T[n[2]] + n[3] + delta;
    if (p - T[n[2]] >= 0 && p - T[n[2]] <= 17) { n[3] = p - T[n[2]]; continue; }
    const s = Object.keys(T).map(Number).filter((c) => p - T[c] >= 0 && p - T[c] <= 17)
      .sort((a, b) => Math.abs(a - n[2]) - Math.abs(b - n[2]))[0];
    if (s != null) { n[2] = s; n[3] = p - T[s]; }
  }
  return out;
}

// Assinatura por classe de altura (ignora oitava e digitação) — confere se uma edição ainda é do mesmo solo.
function assinaturaClasse(raw) {
  const T = raw?.tuning || {};
  return (raw?.measures || []).map((m) =>
    (m.notes || []).map((n) => `${n[0]}:${n[1]}:${(((Number(T[n[2]]) + n[3]) % 12) + 12) % 12}`).sort().join(",")
  ).join("|");
}

// ---------------------------------------------------------------------------
// Transposição do solo: o solo segue o tom da cifra.
// song.solo_key = tom em que a tablatura foi escrita (vazio = mesmo tom da cifra).
const NOMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const NOMES_B = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const BEMOL = { Db: 1, Eb: 3, Gb: 6, Ab: 8, Bb: 10, Cb: 11, Fb: 4 };
function lerTom(k) {
  const m = String(k || "").trim().match(/^([A-Ga-g])([#b]?)\s*(.*)$/);
  if (!m) return null;
  const raiz = m[1].toUpperCase() + m[2];
  const idx = raiz in BEMOL ? BEMOL[raiz] : NOMES.indexOf(raiz.replace("E#", "F").replace("B#", "C"));
  if (idx < 0) return null;
  return { idx, menor: /^m(?!aj)/i.test(m[3] || "") && !/^maior/i.test(m[3] || "") };
}
// Semitons para levar o solo do seu tom ao tom da cifra (-5..+6). Mesma tônica = 0.
export function semitonsSolo(soloKey, cifraKey) {
  const a = lerTom(soloKey), b = lerTom(cifraKey);
  if (!a || !b || a.idx === b.idx) return 0;
  const ra = a.menor && !b.menor ? (a.idx + 3) % 12 : a.idx;   // modos diferentes: compara pelos relativos
  const rb = b.menor && !a.menor ? (b.idx + 3) % 12 : b.idx;
  let d = (((rb - ra) % 12) + 12) % 12;
  if (d > 6) d -= 12;
  return d;
}
function nomeTom(k, semis, bemois) {
  const t = lerTom(k); if (!t) return k;
  const i = (((t.idx + semis) % 12) + 12) % 12;
  return (bemois ? NOMES_B : NOMES)[i] + (t.menor ? "m" : "");
}
function transporAcorde(nome, semis, bemois) {
  return String(nome).replace(/(^|\/)([A-G])([#b]?)/g, (_, pre, l, ac) => {
    const r = l + ac; const idx = r in BEMOL ? BEMOL[r] : NOMES.indexOf(r);
    if (idx < 0) return pre + r;
    return pre + (bemois ? NOMES_B : NOMES)[(((idx + semis) % 12) + 12) % 12];
  });
}
// Transpõe a tablatura (já normalizada) e refaz a digitação no mesmo instrumento.
export function transporSoloTab(tab, semis, { bemois = false } = {}) {
  if (!tab || !semis) return tab;
  const T = Object.fromEntries(Object.entries(tab.tuning || {}).map(([k, v]) => [Number(k), Number(v)]));
  const maxf = 17;   // as tabs do app chegam à casa 17 na viola e no violão
  const notas = (tab.measures || []).flatMap((m) => (m.notes || []).map((n) => T[n[2]] + n[3]));
  const minP = Math.min(...Object.values(T)), maxP = Math.max(...Object.values(T)) + maxf;
  let melhor = null;
  for (const c of [semis, semis - 12, semis + 12]) {
    if (Math.abs(c) > 12) continue;
    // nota que sair da extensão do instrumento é dobrada de oitava (conta como penalidade)
    const ajusta = (p) => { let q = p + c; while (q < minP) q += 12; while (q > maxP) q -= 12; return q; };
    const dobradas = notas.filter((p) => p + c < minP || p + c > maxP).length;
    if (dobradas > notas.length * 0.15) continue;
    const out = JSON.parse(JSON.stringify(tab));
    let refeitos = dobradas, ok = true, lastPos = null, somaCasas = 0, nCasas = 0;
    for (const m of out.measures || []) {
      const grupos = new Map();
      for (const n of m.notes || []) {
        const k = `${n[0]}|${info(n).grace ? "g" : "n"}`;
        if (!grupos.has(k)) grupos.set(k, []);
        grupos.get(k).push(n);
      }
      for (const [k, ns] of [...grupos.entries()].sort((x, y) => parseFloat(x[0]) - parseFloat(y[0]))) {
        const pitches = ns.map((n) => ajusta(T[n[2]] + n[3]));
        const frets = ns.map((n, i) => pitches[i] - T[n[2]]);
        if (frets.every((f) => f >= 0 && f <= maxf) && abertura(frets) <= 4) {
          ns.forEach((n, i) => { n[3] = frets[i]; });
        } else {
          const r = redigitar(pitches, T, maxf, lastPos);
          if (!r) { ok = false; break; }
          ns.forEach((n, i) => { n[2] = r.ss[i]; n[3] = r.frets[i]; });
          refeitos += ns.length;
        }
        const pos = posicao(ns.map((n) => n[3]));
        if (pos != null && !k.endsWith("g")) lastPos = pos;
        ns.forEach((n) => { somaCasas += n[3]; nCasas++; });
      }
      if (!ok) break;
      m.chords = (m.chords || []).map(([t, nome]) => [t, transporAcorde(nome, c, bemois)]);
    }
    if (!ok) continue;
    const media = nCasas ? somaCasas / nCasas : 0;
    // prefere o deslocamento mais curto (mantém a região da melodia); casas altas e redigitação pesam
    const custo = media + 0.5 * Math.max(0, media - 8) + 6 * (refeitos / Math.max(1, nCasas)) + 40 * (dobradas / Math.max(1, notas.length)) + (c === semis ? 0 : 3);
    if (!melhor || custo < melhor.custo) melhor = { custo, out };
  }
  return melhor ? melhor.out : tab;
}

// { viola, violao, original } — cada uma já normalizada por parseSoloTab (ou null).
export function soloTabVersoes(song, semitonsCifra = 0, { bemois = false } = {}) {
  const bruta = normalizarAfinacao(typeof song?.solo_tab === "string" ? (() => { try { return JSON.parse(song.solo_tab); } catch { return song.solo_tab; } })() : song?.solo_tab);
  let base = parseSoloTab(bruta);
  if (!base) return { viola: null, violao: null, original: null, transposicao: null, editadas: {}, tomAlvo: null };
  const original = tabInstrument(base);
  // afinação fora do padrão (violão de 7 cordas, drop D...): mostra na afinação padrão do instrumento
  if (!sameTuning(base.tuning, original === "viola" ? VIOLA : VIOLAO)) base = parseSoloTab(redigitarPorAltura(bruta, original)) || base;
  const outro = original === "viola" ? "violao" : "viola";
  const gravada = song?.[outro === "violao" ? "solo_tab_violao" : "solo_tab_viola"];
  let convertida = null;
  if (gravada && assinatura(gravada) === assinatura(song.solo_tab)) convertida = parseSoloTab(gravada);
  if (!convertida) convertida = parseSoloTab(converterTab(bruta, outro));
  const v = { [original]: base, [outro]: convertida };
  // o solo segue o tom da cifra (e o ± da tela)
  const tomSolo = song?.solo_key || song?.main_key;
  const semis = semitonsSolo(tomSolo, song?.main_key) + (semitonsCifra || 0);
  let transposicao = null;
  const norm = ((semis % 12) + 18) % 12 - 6;
  if (norm !== 0 && tomSolo) {
    for (const k of ["viola", "violao"]) if (v[k]) v[k] = transporSoloTab(v[k], norm, { bemois });
    transposicao = { de: tomSolo, para: nomeTom(song.main_key, semitonsCifra || 0, bemois), semitons: norm };
  }
  // digitação ajustada pelo administrador (song.solo_edicoes[instrumento] = { tom, tab })
  const editadas = {};
  const tomAlvo = nomeTom(song?.main_key, semitonsCifra || 0, bemois);
  for (const k of ["viola", "violao"]) {
    const ed = song?.solo_edicoes?.[k];
    if (!ed?.tab || !v[k]) continue;
    const tabEd = parseSoloTab(ed.tab);
    if (!tabEd) continue;
    const d = semitonsSolo(ed.tom, tomAlvo);
    const candidato = d ? transporSoloTab(tabEd, d, { bemois }) : tabEd;
    if (assinaturaClasse(candidato) === assinaturaClasse(v[k])) { v[k] = candidato; editadas[k] = d ? "transposta" : "exata"; }
    else editadas[k] = "desatualizada";   // a tablatura original mudou depois da edição
  }
  return { ...v, original, transposicao, editadas, tomAlvo };
}
