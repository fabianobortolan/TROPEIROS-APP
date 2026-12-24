// =====================================================================
// motorHarmonico.js — Motor de análise de progressões harmônicas
// App Tropeiros do Bebedouro  ·  versão 2.2 (dez/2026)
//
// 2.2: ii–V–I (CADÊNCIA PREPARATÓRIA) nunca é central; é variação da RAIZ.
//
// 2.1: uma PROGRESSÃO CENTRAL por música; as mudanças de acordes nas seções são variações dela.
//
// 2.0 (o que mudou em relação à 1.2):
//   · LEITURA: gramática única e rígida de acorde (palavras como DE, DA, BEM não são
//     mais lidas como acorde); linhas com anotação ("REMATE:", "(ULTIMA PARTE)", "2X",
//     "E!", "D ↓", "E7-D", "GD") deixam de ser descartadas ou lidas pela metade.
//   · TOM: o cadastrado vale sempre que a música começa nele ou o sustenta; a modulação
//     é localizada ACORDE A ACORDE (uma seção pode ter dois tons).
//   · PROGRESSÕES: a seção é dividida em trechos e escolhe-se a combinação que explica
//     mais acordes. Antes bastava um acorde a mais para a seção ficar sem nome, ou um
//     ii–V–I de 3 acordes dava nome a uma seção inteira.
//   · CONFIANÇA: cada seção diz quanto dos acordes foi explicado (coverage) e o nível
//     (alta, média, baixa). Abaixo da metade o motor não dá nome: mostra o ciclo real.
//
// Sem dependências. Testes: node scripts/teste_motor.mjs
// Entrada : texto da cifra (cifra_text) + tom cadastrado (main_key, opcional)
// =====================================================================

// ---------------------------------------------------------------- notas
const NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FLAT_KEYS = new Set([5, 10, 3, 8, 1]); // F Bb Eb Ab Db (maiores)
const mod12 = (n) => ((n % 12) + 12) % 12;

function parsePitch(s) {
  const m = /^([A-G])([#b]?)/.exec(s);
  if (!m) return null;
  let pc = NOTE_PC[m[1].toUpperCase()];
  if (m[2] === '#') pc += 1;
  if (m[2] === 'b') pc -= 1;
  return { pc: mod12(pc), len: m[0].length };
}

export function noteName(pc, keyPc = 0, keyMinor = false) {
  const ref = keyMinor ? mod12(keyPc + 3) : keyPc;
  return (FLAT_KEYS.has(ref) ? FLAT_NAMES : SHARP_NAMES)[mod12(pc)];
}

// -------------------------------------------------------------- acordes
// qualidade: 'M' maior, 'm' menor, 'dim', 'hdim' (meio-diminuto), 'aug', 'sus'
// seventh  : null | 'b7' | 'maj7' | 'dim7' | '6'
const CHORD_RE = /^([A-G])([#b]?)((?:maj7|min|dim|aug|sus|add|°|º|ø|\+|-(?=\d)|M|m|o|\/?[#b]?(?:13|11|9|7|6|5|4|2)(?:M|\+|-(?!\d))?)*)(?:\/([A-G][#b]?))?$/;
export function parseChord(raw) {
  if (!raw) return null;
  // "BB7M", "EB/G": bemol escrito em caixa alta
  const m = CHORD_RE.exec(String(raw).trim().replace(/[()]/g, '').replace(/^([A-G])B(?![a-z])/, '$1b'));
  if (!m) return null;
  const root = parsePitch(m[1] + m[2]).pc;
  const bass = m[4] ? parsePitch(m[4]).pc : null;
  // Cifras em CAIXA ALTA (padrão do app): "BM", "C#M", "AM7" = menor. "7M" continua = maj7.
  let r = m[3].replace(/^MIN/i, 'm').replace(/^M/, 'm').replace(/^-/, 'm');
  let quality = 'M', seventh = null;
  if (/^(m.*(b5|5-|-5)|ø)/.test(r)) { quality = 'hdim'; seventh = 'b7'; }
  else if (/^(°|º|o|dim)/.test(r)) { quality = 'dim'; if (/7/.test(r)) seventh = 'dim7'; }
  else if (/^(aug|5\+|#5|\+)/.test(r)) { quality = 'aug'; if (/7/.test(r)) seventh = 'b7'; }
  else if (/^m(?!aj)/.test(r)) {
    quality = 'm';
    if (/^m(7M|maj7|\+7)/.test(r)) seventh = 'maj7';
    else if (/^m6/.test(r)) seventh = '6';
    else if (/^m(7|9|11|13)/.test(r)) seventh = 'b7';
  } else {
    if (/^4|sus|\/4/.test(r)) quality = 'sus';
    if (/(7M|maj7|M7|7\+)/.test(r)) seventh = 'maj7';
    else if (/^6/.test(r)) seventh = '6';
    else if (/^(sus\d?|4)?(7|9|11|13)/.test(r)) seventh = 'b7';
  }
  return { raw: String(raw).trim(), root, quality, seventh, ext: r, bass: bass ?? root, hasSlash: bass !== null };
}

const isDominantQuality = (c) => (c.quality === 'M' && c.seventh !== 'maj7' && c.seventh !== '6') || (c.quality === 'sus' && c.seventh === 'b7');
const isMinorish = (c) => c.quality === 'm' || c.quality === 'hdim';
const isDim = (c) => c.quality === 'dim';

// ------------------------------------------------------------- parse da cifra
// sinais que podem aparecer entre os acordes sem mudar a harmonia
const NEUTRO = /^([-–—.:,;/\\|*!↓↑~_"']+|\(?\d+\s*[xX]\)?|[xX]\d+|\d+)$/;
// palavras de roteiro que o acervo escreve na linha dos acordes
const ANOTACAO = /^(BIS|REMATES?|ARRANJO|SOLO|PONTEADO|RECORTADO|INTROD?U?[CÇ]?[AÃ]?O?|FINAL|FIM|PARTE|[UÚ]LTIMA|PRIMEIRA|SEGUNDA|FRASE|REPETE|REPETIR|IGUAL|EM|BRANCO|ARPEJO|DO|DA|VEZ(ES)?|VOLTA|PAUSA|PARADA?|RITMO|DEDILHADO)$/i;
const FORTE = /^[A-G]([#b]|m|7|9|°|º|dim|sus|\/)/; // acorde que não se confunde com letra ("A", "E", "EM")

// token colado ("E7-D", "GD", "BDm", "...F#7") → lista de acordes, ou null se for palavra
function lerToken(t) {
  let u = t.replace(/[!↓↑*,;:"'.]+$/g, '').replace(/^[.\-–:"'↓↑]+/, '');
  if (!u) return [];
  const c = parseChord(u);
  if (c && !/^[A-G][#b]?-$/.test(u)) return [c];
  if (/^[A-G][#b]?-$/.test(u)) return [parseChord(u.slice(0, -1))];
  const hif = u.split(/[-–]/).filter(Boolean);
  if (hif.length > 1) { const cs = hif.map(parseChord); return cs.every(Boolean) ? cs : null; }
  // dois acordes sem espaço: só aceita quando não forma palavra (DE, DA, BEM… ficam de fora)
  const dois = /^([A-G][#b]?[m7]?)([A-G][#b]?[m7]?)$/.exec(u);
  if (dois && !/^(DE|DA|FE|BE|CE|GE|AE|EA|FA|BA|CA|GA|AC|AD|AF|AB|AG|EG|EF|ED|EB|EC|DAM|DEM)$/.test(u)) return [parseChord(dois[1]), parseChord(dois[2])];
  return null;
}

export function tokenizeChordLine(line) {
  if (/-{4,}/.test(line)) return null; // linha de tablatura
  const limpa = line.replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*PREPARA[^)]*\)/gi, ' ').replace(/[|()]/g, ' ');
  const toks = limpa.split(/\s+/).filter(Boolean);
  const out = []; let palavras = 0, notas = 0, fortes = 0, estranhas = 0;
  for (const t of toks) {
    if (t === '%') { out.push('%'); continue; }
    if (NEUTRO.test(t)) continue;
    if (/^EM$/.test(t) && toks.some((x) => /^BRANCO/i.test(x))) { notas++; continue; }
    const cs = lerToken(t);
    if (cs) { cs.forEach((c) => { out.push(c); if (FORTE.test(c.raw)) fortes++; }); continue; }
    palavras++;
    if (ANOTACAO.test(t.replace(/[.:,;!]+$/, ''))) notas++; else estranhas++;
  }
  if (!out.some((x) => x !== '%')) return out.length && !palavras ? out : null;
  if (!palavras) return out;
  // com palavras: precisa ter acorde inconfundível e só anotação de roteiro
  if (fortes && !estranhas) return out;
  if (fortes >= 3 && fortes > estranhas * 2) return out;
  return null;
}

const ROTULO_SOLTO = /^\s*(INTRO[A-ZÇÃ]*\.?|SOLO|FINAL|REFR[AÃ]O|VERSO|PONTE)\s*:\s*(.*)$/i;
export function parseCifra(text) {
  const sections = [];
  let cur = null, auto = 0, pendingSplit = false;
  const lines = String(text || '').split(/\r?\n/);
  const open = (name, isAuto = false) => {
    cur = { name: name.trim() || 'Seção', events: [], auto: isAuto };
    sections.push(cur);
  };
  for (let line of lines) {
    const tag = /^\s*\[\s*([^\]]+?)\s*\]\s*(.*)$/.exec(line);
    if (tag) {
      open(tag[1]);
      pendingSplit = false;
      line = tag[2] || '';
      if (!line.trim()) continue;
    } else {
      const solto = ROTULO_SOLTO.exec(line);
      if (solto && tokenizeChordLine(solto[2])) { open(solto[1]); pendingSplit = false; line = solto[2]; }
    }
    if (!line.trim()) { if (cur && cur.events.length && cur.auto) pendingSplit = true; continue; }
    const toks = tokenizeChordLine(line);
    if (!toks) {
      // letra dentro de uma INTRO = a intro acabou; o que vem depois é outra parte
      if (cur && /intro/i.test(cur.name) && cur.events.length) { open(`Parte ${++auto}`, true); }
      continue;
    }
    if (!cur) open(`Parte ${++auto}`, true);
    // linha em branco só separa partes automáticas que já têm conteúdo (≥ 3 acordes)
    else if (pendingSplit && cur.events.length >= 3) { open(`Parte ${++auto}`, true); }
    pendingSplit = false;
    for (const t of toks) {
      if (t === '%') { const last = cur.events[cur.events.length - 1]; if (last) cur.events.push(last); }
      else cur.events.push(t);
    }
  }
  return sections.filter((s) => s.events.length);
}

const collapse = (evs) => evs.filter((c, i) => i === 0 || !(c.root === evs[i - 1].root && c.quality === evs[i - 1].quality && c.seventh === evs[i - 1].seventh && c.bass === evs[i - 1].bass));

// ---------------------------------------------------------------- campo harmônico
// cada grau: [intervalo, qualidade de tríade esperada]
const MAJOR_FIELD = [[0, 'M'], [2, 'm'], [4, 'm'], [5, 'M'], [7, 'M'], [9, 'm'], [11, 'dim']];
const MINOR_FIELD = [[0, 'm'], [2, 'dim'], [3, 'M'], [5, 'm'], [7, 'm'], [7, 'M'], [8, 'M'], [10, 'M'], [11, 'dim']];
// empréstimos modais usuais
const MAJOR_BORROW = [[5, 'm', 'iv (do menor homônimo)'], [8, 'M', 'bVI (do menor homônimo)'], [10, 'M', 'bVII (mixolídio/menor)'], [3, 'M', 'bIII (do menor homônimo)'], [0, 'm', 'i (menor homônimo)'], [2, 'dim', 'ii° (do menor homônimo)'], [2, 'hdim', 'iiø (do menor homônimo)'], [7, 'm', 'v (mixolídio)'], [1, 'M', 'bII (napolitano)']];
const MINOR_BORROW = [[5, 'M', 'IV (dórico)'], [0, 'M', 'I (terça de picardia / maior homônimo)'], [1, 'M', 'bII (napolitano)'], [2, 'm', 'ii (dórico)']];

const ROMAN = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
const ROMAN_MINOR_CTX = ['I', 'bII', 'II', 'III', '#III', 'IV', '#IV', 'V', 'VI', '#VI', 'VII', '#VII'];

function triadQ(c) { return c.quality === 'hdim' ? 'dim' : c.quality === 'sus' ? 'M' : c.quality; }

export function degreeLabel(c, key) {
  const iv = mod12(c.root - key.tonic);
  let r = (key.minor ? ROMAN_MINOR_CTX : ROMAN)[iv];
  if (isMinorish(c) || isDim(c)) r = r.toLowerCase().replace(/^b/, 'b').replace(/^#/, '#');
  let suf = '';
  if (c.quality === 'dim') suf = '°';
  else if (c.quality === 'hdim') suf = 'ø';
  else if (c.quality === 'aug') suf = '+';
  if (c.seventh === 'b7' && c.quality !== 'hdim') suf += '7';
  else if (c.seventh === 'maj7') suf += '7M';
  else if (c.seventh === '6') suf += '6';
  else if (c.seventh === 'dim7') suf = '°7';
  if (c.quality === 'sus') suf += 'sus';
  let lbl = r + suf;
  if (c.hasSlash && c.bass !== c.root) lbl += '/' + bassDegree(c.bass, key);
  return lbl;
}
function bassDegree(pc, key) {
  const iv = mod12(pc - key.tonic);
  return ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'][iv];
}

function inField(c, key) {
  const iv = mod12(c.root - key.tonic), q = triadQ(c);
  const field = key.minor ? MINOR_FIELD : MAJOR_FIELD;
  return field.some(([i, fq]) => i === iv && (fq === q || (q === 'sus' && fq === 'M')));
}
function borrowed(c, key) {
  const iv = mod12(c.root - key.tonic);
  const list = key.minor ? MINOR_BORROW : MAJOR_BORROW;
  const hit = list.find(([i, q]) => i === iv && (q === c.quality || q === triadQ(c)));
  return hit ? hit[2] : null;
}
// sétima diatônica esperada no grau (para diferenciar I7 = V7/IV de I7M)
function diatonicSeventhIsMinor7(c, key) {
  const iv = mod12(c.root - key.tonic);
  if (!key.minor) return iv === 7; // só o V tem sétima menor sobre tríade maior
  return iv === 7 || iv === 10; // V7 (harmônica) e VII7 (natural)
}

// ---------------------------------------------------------------- tonalidade
export function parseKey(k) {
  if (!k) return null;
  const p = parsePitch(k.trim());
  if (!p) return null;
  const rest = k.trim().slice(p.len);
  return { tonic: p.pc, minor: /^(m(?!aj)|M$)/.test(rest) };
}
export function keyName(key) { return noteName(key.tonic, key.tonic, key.minor) + (key.minor ? 'm' : ''); }

// acorde maior fora do campo cuja quinta abaixo é grau do campo (ex.: E em Dó, V do vi)
const preparaGrau = (c, key) => isDominantQuality(c) && ['m', 'M'].some((q) => inField({ root: mod12(c.root - 7), quality: q }, key));

function scoreKey(evs, key) {
  let s = 0;
  evs.forEach((c, i) => {
    const n = evs[i + 1];
    if (inField(c, key)) s += 1;
    else if (n && isDominantQuality(c) && mod12(c.root - n.root) === 7) s += 0.5; // dominante secundária
    else if (borrowed(c, key)) s += 0.25;
    else if (preparaGrau(c, key)) s += 0.25; // dominante secundária que não resolve no alvo
    else s -= 0.75;
    // cadência na tônica
    // cadência V→I: V7 é marca forte do tom; tríade maior → tônica é fraca (I→IV também tem esse desenho)
    if (n && mod12(n.root - key.tonic) === 0 && triadQ(n) === (key.minor ? 'm' : 'M') && mod12(c.root - key.tonic) === 7 && isDominantQuality(c)) s += c.seventh === 'b7' ? 1.5 : 0.5;
  });
  const first = evs[0], last = evs[evs.length - 1];
  const isTonic = (c) => c && mod12(c.root - key.tonic) === 0 && triadQ(c) === (key.minor ? 'm' : 'M');
  if (isTonic(last)) s += 2.5;
  else if (key.minor && last && mod12(last.root - key.tonic) === 0 && triadQ(last) === 'M') s += 2.0; // terça de picardia
  if (isTonic(first)) s += 1.5;
  return s;
}

export function detectKey(evs, hint, opts = {}) {
  const cands = [];
  // tom cadastrado pesa mais quando é plausível (≥ 60% dos acordes no campo ou preparando um grau dele)
  let hintWeight = 1.0;
  if (hint) {
    const ok = evs.filter((c, i) => inField(c, hint) || borrowed(c, hint) || (evs[i + 1] && isDominantQuality(c) && mod12(c.root - evs[i + 1].root) === 7)).length;
    if (evs.length && ok / evs.length >= 0.6) hintWeight = 2.5;
  }
  for (let t = 0; t < 12; t++) for (const minor of [false, true]) {
    const key = { tonic: t, minor };
    let sc = scoreKey(evs, key);
    if (hint && hint.tonic === t && hint.minor === minor) sc += hintWeight; // tom cadastrado desempata
    cands.push({ key, score: sc });
  }
  cands.sort((a, b) => b.score - a.score);
  // tom cadastrado plausível só é contrariado com folga clara (evita trocar I por IV ou maior por menor)
  if (opts.cadastrado && hint && hintWeight > 1) {
    const h = cands.find((x) => x.key.tonic === hint.tonic && x.key.minor === hint.minor);
    const best = cands[0];
    // homônimo (Em × E): mesmo centro tonal; o modo cadastrado prevalece e as seções no outro modo viram "troca de modo"
    const homonimo = best.key.tonic === hint.tonic && best.key.minor !== hint.minor;
    // a música abre na tônica cadastrada: o cadastro prevalece (ex.: Tocando em Frente, Sol mixolídio)
    const abre = evs[0] && evs[0].root === hint.tonic && triadQ(evs[0]) === (hint.minor ? 'm' : 'M');
    if (h !== best && (homonimo || abre || h.score >= best.score - Math.max(3, 0.12 * Math.abs(best.score)))) {
      return { key: h.key, score: h.score, runnerUp: best, hintKept: true };
    }
  }
  return { key: cands[0].key, score: cands[0].score, runnerUp: cands[1] };
}

// Caminho de tons acorde a acorde (Viterbi): devolve o tom de cada acorde da música.
// Mudar de tom custa caro dentro da seção e menos na virada de seção; só fica a mudança
// que se afirma (tônica presente + cadência ou repouso nela) e explica melhor o trecho.
function emissao(c, n, key) {
  const tq = key.minor ? 'm' : 'M';
  const iv = mod12(c.root - key.tonic);
  let e;
  if (inField(c, key)) e = iv === 0 && triadQ(c) === tq ? 1.3 : 1;
  else if (n && isDominantQuality(c) && mod12(c.root - n.root) === 7 && inField(n, key)) e = 0.6;
  else if (isDim(c)) e = 0.3;
  else if (borrowed(c, key)) e = 0.1;
  else if (preparaGrau(c, key)) e = 0.1;
  else e = -1;
  if (n && iv === 7 && isDominantQuality(c) && mod12(n.root - key.tonic) === 0 && triadQ(n) === tq) e += c.seventh === 'b7' ? 1 : 0.4;
  return e;
}
export function caminhoDeTons(secs, home) {
  const evs = [], sec = [];
  secs.forEach((seq, i) => seq.forEach((c) => { evs.push(c); sec.push(i); }));
  const K = [];
  for (let t = 0; t < 12; t++) for (const minor of [false, true]) K.push({ tonic: t, minor });
  const h = K.findIndex((k) => k.tonic === home.tonic && k.minor === home.minor);
  // abrir e, sobretudo, fechar a seção na tônica é marca de tom
  const N = evs.length, em = evs.map((c, i) => K.map((k, j) => {
    const t = c.root === k.tonic && triadQ(c) === (k.minor ? 'm' : 'M');
    return emissao(c, evs[i + 1], k) + (j === h ? 0.15 : 0) + (k.minor === home.minor ? 0.05 : 0) + (t && sec[i] !== sec[i - 1] ? 0.6 : 0) + (t && sec[i] !== sec[i + 1] ? 1 : 0);
  }));
  let v = K.map((_, j) => em[0][j] - (j === h ? 0 : 1.8));
  const back = [];
  for (let i = 1; i < N; i++) {
    const custo = sec[i] !== sec[i - 1] ? 1.8 : 5;
    let b = 0; for (let j = 1; j < K.length; j++) if (v[j] > v[b]) b = j;
    const nv = [], bk = [];
    for (let j = 0; j < K.length; j++) {
      const muda = v[b] - custo;
      if (v[j] >= muda) { nv[j] = v[j] + em[i][j]; bk[j] = j; } else { nv[j] = muda + em[i][j]; bk[j] = b; }
    }
    v = nv; back.push(bk);
  }
  let j = v.indexOf(Math.max(...v)); const path = [j];
  for (let i = N - 2; i >= 0; i--) { j = back[i][j]; path.unshift(j); }
  // valida cada trecho fora do tom principal
  for (let a = 0; a < N;) {
    let z = a; while (z + 1 < N && path[z + 1] === path[a]) z++;
    if (path[a] !== h) {
      const k = K[path[a]], tq = k.minor ? 'm' : 'M';
      const isT = (c) => c && c.root === k.tonic && triadQ(c) === tq;
      const cad = evs.slice(a, z).some((c, i) => isT(evs[a + i + 1]) && mod12(c.root - k.tonic) === 7 && isDominantQuality(c));
      let ganho = 0; for (let i = a; i <= z; i++) ganho += em[i][path[a]] - em[i][h];
      
      if (z - a + 1 < 4 || !(cad || isT(evs[z])) || !evs.slice(a, z + 1).some(isT) || ganho < 3) for (let i = a; i <= z; i++) path[i] = h;
    }
    a = z + 1;
  }
  const out = secs.map(() => []);
  path.forEach((p, i) => out[sec[i]].push(p === h ? home : K[p]));
  return out;
}

// ---------------------------------------------------------------- análise funcional
// Para cada acorde: grau, função e papel (preparação, empréstimo, passagem…)
export function analyzeFunctions(seq, key, nextAfter = null) {
  const out = seq.map((c) => ({ chord: c.raw, c, degree: degreeLabel(c, key), raw: degreeLabel(c, key), role: null, func: null, target: null, transparent: false }));
  for (let i = 0; i < out.length; i++) {
    const a = out[i], c = a.c;
    const n = (out[i + 1] || (nextAfter ? { c: nextAfter } : null))?.c || null;
    const iv = mod12(c.root - key.tonic);
    const diat = inField(c, key);
    const targetLbl = n ? degreeLabel({ ...n, seventh: null, hasSlash: false, quality: triadQ(n) === 'dim' ? 'dim' : n.quality === 'hdim' ? 'dim' : n.quality === 'sus' ? 'M' : n.quality }, key) : null;

    // 1) dominante (principal ou secundária) — resolve uma quinta abaixo
    if (n && isDominantQuality(c) && mod12(c.root - n.root) === 7 && !isDim(n)) {
      const toTonic = mod12(n.root - key.tonic) === 0;
      if (iv === 7 && toTonic) {
        a.func = 'Dprin'; a.role = 'dominante principal (V→I)';
      } else if (diat && !c.seventh && !(key.minor && iv === 7)) {
        // tríade diatônica sem sétima (ex.: I→IV): é grau do campo, não preparação
        a.func = funcOf(iv, key);
      } else if (diat && c.seventh === 'b7' && diatonicSeventhIsMinor7(c, key) && !(iv === 7)) {
        a.func = funcOf(iv, key);
      } else if (!c.seventh && borrowed(c, key) && !inField(n, key)) {
        a.func = 'emp'; a.role = 'empréstimo modal — ' + borrowed(c, key);
      } else {
        a.func = 'Dsec'; a.target = targetLbl;
        a.transparent = !(iv === 0 && !key.minor); // I7 continua sendo o I (e prepara o IV)
        a.degree = (c.seventh ? 'V7/' : 'V/') + targetLbl;
        a.role = `dominante secundária — prepara o ${targetLbl}` + (iv === 0 && !key.minor ? ' (I com sétima vira V7/IV)' : '');
      }
    }
    // 1b) acorde maior/dominante FORA do campo cujo alvo natural (uma 5ª abaixo) é grau do campo,
    //     mas que não resolve nele: dominante secundária com resolução deceptiva/irregular
    else if (isDominantQuality(c) && !diat && !borrowed(c, key) && inField({ root: mod12(c.root - 7), quality: 'm', seventh: null }, key) | inField({ root: mod12(c.root - 7), quality: 'M', seventh: null }, key)) {
      const tgtPc = mod12(c.root - 7);
      const tq = inField({ root: tgtPc, quality: 'm' }, key) ? 'm' : 'M';
      const natural = degreeLabel({ root: tgtPc, quality: tq, seventh: null, hasSlash: false }, key);
      a.func = 'DsecDec'; a.target = natural; a.transparent = true;
      a.degree = (c.seventh ? 'V7/' : 'V/') + natural;
      a.role = `dominante secundária do ${natural} com resolução ${n ? 'deceptiva (vai para ' + targetLbl + ' em vez do ' + natural + ')' : 'adiada'}`;
    }
    // 2) SubV — dominante meio-tom acima do alvo
    else if (n && isDominantQuality(c) && c.seventh === 'b7' && mod12(c.root - n.root) === 1) {
      a.func = 'SubV'; a.target = targetLbl; a.transparent = true;
      a.degree = 'SubV7/' + targetLbl; a.role = `dominante substituta (trítono) — prepara o ${targetLbl}`;
    }
    // 3) diminutos
    else if (isDim(c) && n) {
      const d = mod12(n.root - c.root);
      a.transparent = true; a.target = targetLbl;
      if (d === 1) { a.func = 'dimPass'; a.degree = 'vii°/' + targetLbl; a.role = `diminuto de passagem ascendente — leva ao ${targetLbl}`; }
      else if (d === 0) { a.func = 'dimAux'; a.role = `diminuto auxiliar (bordadura) do ${targetLbl}`; }
      else if (d === 11) { a.func = 'dimDesc'; a.role = `diminuto de passagem descendente — leva ao ${targetLbl}`; }
      else { a.transparent = false; a.func = diat ? funcOf(iv, key) : 'crom'; a.role = diat ? null : 'diminuto cromático'; }
    }
    // 4) diatônico
    else if (diat) {
      a.func = funcOf(iv, key);
      if (key.minor && iv === 7 && triadQ(c) === 'M') a.role = 'V maior (menor harmônica)';
    }
    // 5) empréstimo modal
    else if (borrowed(c, key)) {
      a.func = 'emp'; a.role = 'empréstimo modal — ' + borrowed(c, key);
    }
    else { a.func = 'crom'; a.role = 'acorde cromático (fora do campo, sem resolução por quinta)'; }
  }
  // 6) ii cadencial: menor uma quinta acima de uma dominante que resolve
  for (let i = 0; i < out.length - 1; i++) {
    const a = out[i], b = out[i + 1];
    if (isMinorish(a.c) && (b.func === 'Dprin' || b.func === 'Dsec') && mod12(a.c.root - b.c.root) === 7) {
      const alvo = b.func === 'Dprin' ? (key.minor ? 'i' : 'I') : b.target;
      a.prepRole = `ii cadencial do ${alvo} (ii–V)`;
      if (b.func === 'Dsec') { a.degree = `ii/${alvo}`; a.transparent = !inField(a.c, key); a.func = inField(a.c, key) ? a.func : 'iiSec'; }
      a.role = a.role ? a.role + '; ' + a.prepRole : a.prepRole;
    }
  }
  for (let i = 0; i < out.length - 1; i++) {
    const a = out[i], b = out[i + 1];
    const cN = out[i + 2]?.c || (i + 2 === out.length ? nextAfter : null);
    if (a.prepRole || !cN || !isMinorish(a.c) || !isDominantQuality(b.c) || b.func === 'Dprin' || b.func === 'Dsec') continue;
    if (mod12(a.c.root - b.c.root) === 7 && mod12(b.c.root - cN.root) === 7 && mod12(cN.root - key.tonic) !== 0) {
      const alvo = degreeLabel({ root: cN.root, quality: triadQ(cN) === 'm' ? 'm' : 'M', seventh: null, hasSlash: false }, key);
      a.prepRole = `ii cadencial do ${alvo} (ii–V)`;
      if (!inField(a.c, key)) { a.degree = `ii/${alvo}`; a.func = 'iiSec'; a.transparent = true; }
      a.role = (a.role && !/empréstimo/.test(a.role) ? a.role + '; ' : '') + a.prepRole;
      b.role = `${b.degree} atua como V do ${alvo} (preparação)`;
      b.pivot = alvo;
    }
  }
  return out;
}
function funcOf(iv, key) {
  if (key.minor) return ({ 0: 'T', 3: 'T', 8: 'S', 5: 'S', 2: 'S', 7: 'D', 10: 'D', 11: 'D' })[iv] || 'T';
  return ({ 0: 'T', 9: 'T', 4: 'T', 5: 'S', 2: 'S', 7: 'D', 11: 'D' })[iv] || 'T';
}

// ---------------------------------------------------------------- preparações (relatório)
export function findPreparations(an) {
  const preps = [];
  an.forEach((a, i) => {
    if (a.func === 'Dsec' || a.func === 'DsecDec' || a.pivot || a.func === 'SubV' || a.func === 'Dprin' || a.func === 'dimPass' || a.func === 'dimDesc' || a.func === 'dimAux') {
      const tgt = an[i + 1];
      const prev = an[i - 1];
      const ii = prev && prev.prepRole && /ii cadencial/.test(prev.prepRole) ? prev : null;
      preps.push({
        type: a.pivot ? 'ii–V (pivô)' : ({ DsecDec: 'dominante secundária (resolução deceptiva)', Dprin: 'dominante', Dsec: 'dominante secundária', SubV: 'SubV', dimPass: 'diminuto de passagem', dimDesc: 'diminuto de passagem', dimAux: 'diminuto auxiliar' })[a.func],
        chords: [ii?.chord, a.chord, tgt?.chord].filter(Boolean),
        degrees: [ii?.degree, a.degree, tgt?.degree].filter(Boolean),
        target: tgt?.degree || a.target,
        text: a.pivot
          ? `${ii ? ii.chord + '–' : ''}${a.chord} → ${tgt ? tgt.chord : 'início da próxima seção'}: ii–V do ${a.pivot} (o ${a.chord}, ${a.degree} do tom, atua como V do ${a.pivot})`
          : (ii ? `${ii.chord}–` : '') + `${a.chord} → ${tgt ? tgt.chord : 'início da próxima seção'}: ` + (ii ? 'ii–V — ' : '') + (a.role || ''),
      });
    }
  });
  // só dominante principal sem ii não é "preparação" relevante: mantém só se tiver ii
  return preps.filter((p) => p.type !== 'dominante' || p.chords.length === 3);
}

// ---------------------------------------------------------------- cadências
export function findCadences(an, key, isSectionEnd = true) {
  const cad = [];
  for (let i = 0; i < an.length - 1; i++) {
    const a = an[i], b = an[i + 1];
    const ivB = mod12(b.c.root - key.tonic), ivA = mod12(a.c.root - key.tonic);
    const tonicB = ivB === 0 && triadQ(b.c) === (key.minor ? 'm' : 'M') && !b.transparent;
    if (a.func === 'Dprin' && tonicB) cad.push({ at: i, type: 'autêntica', text: `${a.chord}→${b.chord} (V→I)` });
    else if (tonicB && ivA === 5) cad.push({ at: i, type: 'plagal', text: `${a.chord}→${b.chord} (${a.degree}→${b.degree})` + (isMinorish(a.c) && !key.minor ? ' — plagal menor (iv emprestado)' : '') });
    else if (ivA === 7 && isDominantQuality(a.c) && ivB === (key.minor ? 8 : 9)) cad.push({ at: i, type: 'deceptiva', text: `${a.chord}→${b.chord} (V→${b.degree}, interrompida)` });
  }
  const last = an[an.length - 1];
  if (isSectionEnd && last && mod12(last.c.root - key.tonic) === 7 && isDominantQuality(last.c)) cad.push({ at: an.length - 1, type: 'semicadência', text: `seção termina no ${last.degree} (suspensa, pede continuação)` });
  return cad;
}

// ---------------------------------------------------------------- linhas (caída / subida)
export function findLines(seq, key) {
  const lines = [];
  const scale = key.minor ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11];
  const inScale = (pc) => scale.includes(mod12(pc - key.tonic));
  const name = (pc) => noteName(pc, key.tonic, key.minor);
  // (a) linha do baixo (baixo invertido ou fundamental)
  const scan = (getPc, label) => {
    let i = 0;
    while (i < seq.length - 2) {
      const d0 = signedStep(getPc(seq[i]), getPc(seq[i + 1]));
      if (!d0 || Math.abs(d0) > 2) { i++; continue; }
      const dir = Math.sign(d0);
      let j = i + 1;
      while (j < seq.length - 1) {
        const d = signedStep(getPc(seq[j]), getPc(seq[j + 1]));
        if (!d || Math.sign(d) !== dir || Math.abs(d) > 2) break;
        j++;
      }
      if (j - i >= 2) {
        const pcs = seq.slice(i, j + 1).map(getPc);
        const steps = pcs.slice(1).map((p, k) => Math.abs(signedStep(pcs[k], p)));
        const allChrom = steps.every((s) => s === 1);
        const hasChrom = steps.some((s) => s === 1) && pcs.some((p) => !inScale(p));
        const kind = allChrom ? 'cromática' : hasChrom ? 'diatônica com passagem cromática' : 'diatônica (melódica)';
        const usesSlash = seq.slice(i, j + 1).some((c) => c.hasSlash);
        lines.push({
          type: dir < 0 ? 'caída' : 'subida', kind, voice: label, slash: usesSlash,
          at: i, chords: seq.slice(i, j + 1).map((c) => c.raw), notes: pcs.map(name),
          text: `${dir < 0 ? 'Caída' : 'Subida'} ${kind} ${label === 'baixo' ? 'no baixo' : 'nas fundamentais'}: ${pcs.map(name).join(' → ')} (${seq.slice(i, j + 1).map((c) => c.raw).join(' ')})`,
        });
        i = j;
      } else i++;
    }
  };
  const anySlash = seq.some((c) => c.hasSlash);
  scan((c) => c.bass, anySlash ? 'baixo' : 'fundamental');
  // (b) clichê de voz interna sobre o mesmo baixo: C C+ C6 C7  /  Am Am7M Am7 Am6
  for (let i = 0; i < seq.length - 2; i++) {
    const run = [seq[i]];
    let j = i + 1;
    while (j < seq.length && seq[j].root === seq[i].root && seq[j].quality === seq[i].quality || (j < seq.length && seq[j].root === seq[i].root && ['aug', 'M'].includes(seq[j].quality) && seq[i].quality === 'M')) { run.push(seq[j]); j++; }
    if (run.length >= 3) {
      const v = run.map(innerVoice);
      if (v.every((x) => x !== null)) {
        const dir = Math.sign(v[v.length - 1] - v[0]);
        if (dir) lines.push({ type: dir < 0 ? 'caída' : 'subida', kind: 'cromática', voice: 'voz interna', chords: run.map((c) => c.raw), text: `Linha cromática ${dir < 0 ? 'descendente' : 'ascendente'} na voz interna sobre ${run[0].raw}: ${run.map((c) => c.raw).join(' → ')}` });
      }
      i = j - 1;
    }
  }
  return lines;
}
function signedStep(a, b) { const d = mod12(b - a); if (d === 0) return 0; return d <= 6 ? d : d - 12; }
function innerVoice(c) { // nota que caminha acima da tríade: 5ª,#5,6,b7,7M (maiores) / 8,7M,7,6 (menores)
  if (c.quality === 'aug') return 8;
  if (c.quality === 'M' || c.quality === 'm') {
    if (!c.seventh) return c.quality === 'M' ? 7 : 12;
    return ({ '6': 9, b7: 10, maj7: 11 })[c.seventh];
  }
  return null;
}

// ---------------------------------------------------------------- cadeias de quintas
// elo de trítono do ciclo diatônico: IV→vii(°) no maior, VI→ii(°) no menor (ambos do campo)
function tritoneLink(a, b) {
  return mod12(a.c.root - b.c.root) === 6 && triadQ(a.c) === 'M' && !a.transparent && (isMinorish(b.c) || isDim(b.c)) && a.func !== 'crom' && a.func !== 'emp';
}
export function findFifthChains(an) {
  const chains = [];
  let i = 0;
  while (i < an.length - 1) {
    let j = i;
    // a cadeia termina ao chegar na tônica (resolução); só pode começar nela
    const isTon = (x) => !x.transparent && /^(I|i)$/.test(normDeg(x.degree));
    while (j < an.length - 1 && (j === i || !isTon(an[j])) && (mod12(an[j].c.root - an[j + 1].c.root) === 7 || tritoneLink(an[j], an[j + 1]))) j++;
    const links = j - i;
    if (links >= 3) {
      const seg = an.slice(i, j + 1);
      const withSec = seg.some((x) => x.func === 'Dsec');
      chains.push({ anStart: i, anEnd: j, chords: seg.map((x) => x.chord), degrees: seg.map((x) => x.degree), links, withSecondary: withSec, text: `Ciclo das quintas (${links} elos)${withSec ? ' com dominantes secundárias' : ' diatônico'}: ${seg.map((x) => x.chord).join(' → ')}` });
    }
    i = Math.max(j, i + 1);
  }
  return chains;
}

// ---------------------------------------------------------------- catálogo
// tipo 'vocab'  : identifica pelo VOCABULÁRIO de graus (todos obrigatórios presentes, nada além do permitido)
// tipo 'loop'   : ciclo de N graus em ORDEM; qualquer rotação é a mesma progressão ("partindo do X")
// tipo 'linear' : sequência em ORDEM, sem rotação
// Graus aceitam sétima opcional (V = V ou V7). Acordes "transparentes" (preparações) são
// removidos antes do casamento e registrados como variação.
export const CATALOGO_PADRAO = [
  { name: 'TERRA', mode: 'major', type: 'vocab', required: ['I', 'V'], allowed: ['I', 'V'], priority: 1 },
  { name: 'CHÃO', mode: 'major', type: 'vocab', required: ['I', 'IV'], allowed: ['I', 'IV'], priority: 1 },
  { name: 'RAIZ', mode: 'major', type: 'vocab', required: ['I', 'IV', 'V'], allowed: ['I', 'IV', 'V'], priority: 2 },
  { name: 'TERRA MENOR', mode: 'minor', type: 'vocab', required: ['i', 'V'], allowed: ['i', 'V', 'v'], priority: 1 },
  { name: 'CHÃO MENOR', mode: 'minor', type: 'vocab', required: ['i', 'iv'], allowed: ['i', 'iv'], priority: 1 },
  { name: 'RAIZ MENOR', mode: 'minor', type: 'vocab', required: ['i', 'iv', 'V'], allowed: ['i', 'iv', 'V', 'v'], priority: 2 },
  { name: 'QUADRADINHO', mode: 'major', type: 'loop', pattern: ['I', 'vi', 'ii', 'V'], priority: 5 },
  { name: 'ANOS 60', mode: 'major', type: 'loop', pattern: ['I', 'vi', 'IV', 'V'], priority: 5 },
  { name: 'BOMBADONA', mode: 'major', type: 'loop', pattern: ['I', 'V', 'vi', 'IV'], priority: 5 },
  { name: 'TRISTEZA', mode: 'major', type: 'loop', pattern: ['ii', 'vi', 'IV', 'V'], priority: 5 },
  { name: 'EMOCIONAL', mode: 'major', type: 'loop', pattern: ['I', 'vi', 'iii', 'IV'], priority: 5 },
  { name: 'HARMÔNICA', mode: 'major', type: 'loop', pattern: ['I', 'V', 'iii', 'IV'], priority: 5 },
  { name: 'SINONIMOS', mode: 'major', type: 'loop', pattern: ['I', 'V', 'ii', 'IV'], priority: 5 },
  { name: 'POP EXPANSIVO', mode: 'major', type: 'loop', pattern: ['I', 'IV', 'vi', 'V'], priority: 5 },
  { name: 'POP MELODICO', mode: 'major', type: 'loop', pattern: ['I', 'iii', 'IV', 'V'], priority: 5 },
  { name: 'CANÇAO', mode: 'major', type: 'loop', pattern: ['I', 'ii', 'IV', 'V'], priority: 5 },
  { name: 'ROCK FOLK', mode: 'major', type: 'loop', pattern: ['I', 'V', 'IV', 'V'], priority: 4 },
  { name: 'POP ALTERNATIVO', mode: 'major', type: 'loop', pattern: ['I', 'III', 'vi', 'IV'], priority: 6 },
  { name: 'POP DRAMATICO', mode: 'major', type: 'linear', pattern: ['I', 'III', 'IV', 'iv'], priority: 6 },
  { name: 'Pachelbel', mode: 'major', type: 'linear', pattern: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'], partial: 5, priority: 7 },
  { name: 'FLAMENCO', mode: 'major', type: 'linear', pattern: ['vi', 'V', 'IV', 'iii'], priority: 6 },
  { name: 'CICLO DAS QUINTAS', mode: 'major', type: 'linear', pattern: ['iii', 'vi', 'ii', 'V', 'I'], partial: 4, priority: 6 },
  { name: 'CADÊNCIA PREPARATÓRIA', mode: 'any', type: 'linear', pattern: ['ii', 'V', 'I'], priority: 3 },
  { name: 'Ciclo Menor', mode: 'minor', type: 'loop', pattern: ['i', 'VII', 'III'], priority: 4 },
  { name: 'CADÊNCIA ANDALUZA', mode: 'minor', type: 'linear', pattern: ['i', 'VII', 'VI', 'V'], priority: 6 },
];

// normaliza grau para casamento: tira sétima/inversão; V/x continua V/x
function normDeg(d) { return d.replace(/\/[0-9b#]+$/, '').replace(/(7M|7|6|sus|9)$/g, '').replace(/7$/, ''); }
// ° e ø não mudam o grau para casamento (ii° do menor = ii da cadência; vii° = vii)
const cmpDeg = (d) => normDeg(d).replace(/[°ø]/g, '');
function degEq(a, b) { return cmpDeg(a) === cmpDeg(b); }
// padrão 'ambos' aplicado em tom menor: a tônica I vira i (ii–V–I → ii–V–i)
const toMinorTok = (t) => (t === 'I' ? 'i' : t);
const PRIMARIOS = ['I', 'IV', 'V', 'i', 'iv', 'v'];

// Converte o padrão do catálogo do app ("I – V – vi – iii", "I-V7-I", "IV vi V I") em tokens
export function patternTokens(p) {
  return String(p || '').replace(/[–—]/g, '-').split(/[\s,\-]+/).map((t) => t.trim()).filter((t) => t && t !== 'N/A');
}

// Elementos da seção: cada acorde com o grau real (raw) e se é preparação (transparente).
function elementos(an, key) {
  return an.map((a, i) => {
    let deg = cmpDeg(a.raw);
    // terça de picardia: I maior no fim de trecho menor vale como i
    const picardia = key.minor && deg === 'I' && !a.transparent && i === an.length - 1;
    if (picardia) deg = 'i';
    return { deg, t: a.transparent, i, picardia, dom: a.func === 'Dsec' };
  });
}

// Anda no padrão a partir do elemento i0. Preparações e repetições do mesmo grau não quebram.
// Devolve, para cada quantidade de graus consumidos, onde termina e quantas substituições houve.
function andar(els, i0, tokAt, max, aceitaSub) {
  const fins = []; let i = i0, k = 0, prev = null, sub = 0, dentro = 0; // dentro: preparações que ocupam grau do padrão
  while (i < els.length && k < max) {
    const e = els[i], tok = tokAt(k);
    if (e.deg === tok) { k++; prev = tok; if (e.t) dentro++; fins.push({ k, end: i, sub, dentro }); i++; continue; }
    // vi trocado por VI7 (V7/ii) etc.: a dominante secundária ocupa o lugar do grau menor
    if (aceitaSub && e.dom && sub <= Math.floor(k / aceitaSub) && prev !== null && /^(ii|iii|vi)$/.test(tok) && e.deg === tok.toUpperCase() && tokAt(k + 1) === ({ vi: 'ii', ii: 'V', iii: 'vi' })[tok]) { k++; prev = tok; sub++; fins.push({ k, end: i, sub, dentro }); i++; continue; }
    if (prev !== null && (e.t || e.deg === prev)) { if (!e.t) fins[fins.length - 1].end = i; i++; continue; }
    break;
  }
  return fins;
}

// graus do tom menor contados pelo relativo maior
const DO_MENOR = { i: 'vi', ii: 'vii', III: 'I', iv: 'ii', v: 'iii', V: 'III', VI: 'IV', VII: 'V' };
const canonico = (toks) => toks.map((_, r) => toks.slice(r).concat(toks.slice(0, r)).join('-')).sort()[0];
// o trecho dá ao menos duas voltas completas no ciclo?
const temVoltas = (graus, ciclo) => ciclo.some((_, r) => { for (let i = 0; i + 2 * ciclo.length <= graus.length; i++) if (Array.from({ length: 2 * ciclo.length }, (_x, k) => graus[i + k] === ciclo[(r + k) % ciclo.length]).every(Boolean)) return true; return false; });

// Seções que alternam I e i (tônica maior e menor) no mesmo trecho: se a leitura normal
// explica pouco, lê as duas tônicas como o mesmo centro e registra a mistura.
export function matchProgressions(an, key, catalogo = CATALOGO_PADRAO) {
  const r = casar(elementos(an, key), an, key, catalogo);
  const graus = new Set(an.map((a) => cmpDeg(a.raw)));
  if (r.coverage >= 0.7 || !graus.has('I') || !graus.has('i')) return r;
  const M = { tonic: key.tonic, minor: false };
  const an2 = analyzeFunctions(an.map((a) => a.c), M);
  const els = elementos(an2, M).map((e) => (e.deg === 'i' ? { ...e, deg: 'I' } : e));
  const r2 = casar(els, an2, M, catalogo);
  if (r2.coverage < r.coverage + 0.2) return r;
  r2.matches.forEach((m) => { m.variation = ['alternando tônica maior e menor', ...(m.variation || '').split('; ').filter((v) => v && v !== 'com empréstimo i')].join('; '); });
  return { ...r2, skeleton: r.skeleton };
}

function casar(els, an, key, catalogo) {
  // núcleo: graus que contam para a cobertura (sem preparações nem repetição imediata)
  const nuc = [];
  els.forEach((e) => { if (!e.t && !(nuc.length && nuc[nuc.length - 1].deg === e.deg)) nuc.push({ deg: e.deg, a: e.i }); });
  const skel = nuc.map((n) => n.deg);
  if (!nuc.length) return { skeleton: skel, matches: [], coverage: 0 };
  const nucDe = els.map((e) => { let r = -1; nuc.forEach((n, j) => { if (n.a <= e.i) r = j; }); return r; }); // núcleo a que cada acorde pertence
  const ultimoDe = (n) => { let r = nuc[n].a; els.forEach((e) => { if (!e.t && nucDe[e.i] === n) r = e.i; }); return r; };
  const segs = [];
  const add = (o, s, e) => { // s,e em índices de acorde
    const n0 = els[s].t ? nucDe[s] + 1 : nucDe[s], n1 = nucDe[e];
    if (n0 > n1 || n0 < 0) return;
    segs.push({ ...o, s, e, n0, n1 });
  };
  const relKey = key.minor ? { tonic: mod12(key.tonic + 3), minor: false } : null;
  const relEls = relKey ? els.map((e) => ({ ...e, deg: cmpDeg(degreeLabel(an[e.i].c, relKey)) })) : null;
  const inicio = (E, i) => i === 0 || E[i].t || E[i - 1].t || E[i - 1].deg !== E[i].deg;

  for (const e of catalogo) {
    const doModo = e.mode === 'any' || (e.mode === 'minor') === key.minor;
    if (e.type === 'vocab') {
      if (!doModo) continue;
      for (let i = 0; i < els.length; i++) {
        if (els[i].t || !inicio(els, i)) continue;
        const vistos = new Set();
        for (let j = i; j < els.length; j++) {
          if (els[j].t) continue;
          if (!e.allowed.includes(els[j].deg)) break;
          vistos.add(els[j].deg);
          if (!e.required.every((r) => vistos.has(r))) continue;
          const n = nucDe[j] - nucDe[i] + 1;
          if (n >= 3 || n === nuc.length) add({ name: e.name, type: 'vocab', entry: e, w: 0.9 }, i, j);
        }
      }
      continue;
    }
    if (!doModo && !(e.mode === 'major' && key.minor)) continue;
    const rel = !doModo;
    // ciclo só de I/IV/V (ROCK FOLK) já é RAIZ: o vocabulário prevalece e o ciclo vira variação
    if (e.pattern.every((d) => PRIMARIOS.includes(d))) continue;
    const E = rel ? relEls : els;
    for (const forma of [{ pattern: e.pattern, nome: null, type: e.type }, ...(e.formas || [])]) {
      const pat = e.mode === 'any' && key.minor ? forma.pattern.map(toMinorTok) : forma.pattern;
      const n = pat.length, loop = forma.type === 'loop';
      const min = loop ? n : (n >= 7 ? 5 : n === 5 ? 4 : n);
      for (let r = 0; r < (loop ? n : 1); r++) for (let i = 0; i < E.length; i++) {
        if (!inicio(E, i) || (E[i].t && E[i].deg !== pat[r])) continue;
        const fins = andar(E, i, (k) => pat[(r + k) % n], loop ? Infinity : n, loop && n >= 4 && !rel ? n : 0);
        for (const f of fins) if (f.k >= min) add({ name: e.name, type: forma.type, entry: e, pat, forma, rotation: r, len: f.k, sub: f.sub, relative: rel ? keyName(relKey) : null, extra: 0.8 * (f.sub + f.dentro) - (f.sub ? 0.1 : 0), w: 1 - (rel ? 0.03 : 0) - (forma.fundida ? 0.08 : forma.nome ? 0.01 : 0) }, i, f.end);
      }
    }
  }
  // ii–V–I na forma em que o sertanejo usa: pode abrir no I (e no V) e repetir o par ii–V
  // antes de resolver; no fim da seção pode ficar suspenso no V
  const cp = catalogo.find((c) => c.type === 'linear' && c.pattern.join('-') === (key.minor && c.mode === 'minor' ? 'ii-V-i' : 'ii-V-I') && (c.mode === 'any' || (c.mode === 'minor') === key.minor));
  if (cp) {
    const T = key.minor ? 'i' : 'I';
    for (let a = 0; a < nuc.length; a++) {
      let j = a;
      if (skel[j] === T) j++;
      if (skel[j] === 'V') j++;
      let pares = 0;
      while (skel[j] === 'ii' && skel[j + 1] === 'V') { pares++; j += 2; }
      if (!pares) continue;
      const resolve = skel[j] === T, fim = resolve ? j : j - 1;
      if ((!resolve && j < nuc.length) || fim - a + 1 < 3) continue;
      add({ name: cp.name, type: 'linear', entry: cp, pat: cp.pattern, len: 3, w: 0.97, cadencia: [pares > 1 && `ii–V repetido ${pares}×`, !resolve && 'suspensa no V'].filter(Boolean).join('; ') }, nuc[a].a, fim + 1 < nuc.length ? ultimoDe(fim) : an.length - 1);
    }
  }
  for (const ch of findFifthChains(an)) {
    if (!ch.withSecondary && ch.links < 4) continue; // diatônico só com 4+ elos
    const e = catalogo.find((x) => x.name === 'CICLO DAS QUINTAS') || { name: 'CICLO DAS QUINTAS' };
    // com dominantes secundárias o valor é o nº de acordes da cadeia (as preparações SÃO a progressão)
    add({ name: e.name, type: 'chain', entry: e, chain: ch, w: 1, extra: an.slice(ch.anStart, ch.anEnd + 1).filter((x) => x.transparent).length * 0.8 }, ch.anStart, ch.anEnd);
  }
  for (const ln of findLines(an.map((a) => a.c), key)) {
    if (ln.voice === 'voz interna' || (ln.type === 'subida' && ln.kind !== 'cromática')) continue;
    const name = ln.type === 'subida' ? 'Subida Cromática' : ln.kind === 'cromática' ? 'Descida Cromática' : 'Queda Melódica';
    const so1ario = an.slice(ln.at, ln.at + ln.chords.length).every((a) => PRIMARIOS.includes(cmpDeg(a.raw)));
    if (so1ario && ln.chords.length < 4) continue;
    add({ name, type: 'line', entry: { name }, line: ln, w: 0.65 }, ln.at, ln.at + ln.chords.length - 1);
  }

  // escolhe a combinação de trechos que explica mais graus (programação dinâmica);
  // um trecho pode começar no grau em que o anterior terminou (o I que fecha e abre)
  const PEN = 1, VAGO = 0.25, N = nuc.length; // custo de cada trecho e de cada grau sem explicação
  const best = Array.from({ length: N + 1 }, () => ({ v: 0, prev: null, seg: null }));
  const porFim = Array.from({ length: N }, () => []);
  segs.forEach((g) => porFim[g.n1].push(g));
  for (let k = 1; k <= N; k++) {
    best[k] = { v: best[k - 1].v - VAGO, prev: k - 1, seg: null };
    for (const g of porFim[k - 1]) {
      const novos = g.n1 - g.n0 + 1;
      const val = (x) => x * g.w - PEN + (g.extra || 0);
      const a = best[g.n0].v + val(novos);
      if (a > best[k].v + 1e-9) best[k] = { v: a, prev: g.n0, seg: g };
      if (novos > 2 && g.n0 + 1 < k && best[g.n0 + 1].seg) { // divide o grau de virada
        const b = best[g.n0 + 1].v + val(novos - 1);
        if (b > best[k].v + 1e-9) best[k] = { v: b, prev: g.n0 + 1, seg: g };
      }
    }
  }
  let escolha = [];
  for (let k = N; k > 0;) { const b = best[k]; if (b.seg) escolha.unshift({ ...b.seg }); k = b.prev; }

  // TERRA/CHÃO/RAIZ vizinhos com no máximo 1 grau estranho no meio são a mesma progressão
  const vocabs = catalogo.filter((c) => c.type === 'vocab' && (c.mode === 'minor') === key.minor);
  const juntas = [];
  for (const g of escolha) {
    const p = juntas[juntas.length - 1];
    if (p && p.type === 'vocab' && g.type === 'vocab' && g.n0 - p.n1 <= 2) {
      const fora = [...(p.fora || []), ...nuc.slice(p.n1 + 1, g.n0).map((x) => x.deg)];
      const tam = g.n1 - p.n0 + 1;
      const graus = new Set(skel.slice(p.n0, g.n1 + 1).filter((d) => !fora.includes(d)));
      const v = vocabs.filter((c) => c.required.every((r) => graus.has(r)) && [...graus].every((d) => c.allowed.includes(d)))[0];
      if (v && fora.length / tam <= 0.2) { Object.assign(p, { n1: g.n1, e: g.e, fora, name: v.name, entry: v }); continue; }
    }
    juntas.push(g);
  }
  escolha = juntas;
  const cob = new Array(N).fill(false);
  escolha.forEach((g) => { for (let k = g.n0; k <= g.n1; k++) if (!(g.fora || []).includes(skel[k])) cob[k] = true; });
  const ciclosPrim = catalogo.filter((c) => c.type === 'loop' && c.pattern.every((d) => PRIMARIOS.includes(d)) && (c.mode === 'minor') === key.minor);
  escolha.forEach((g) => {
    if (g.type === 'vocab') g.ciclo = ciclosPrim.find((c) => temVoltas(skel.slice(g.n0, g.n1 + 1), c.pattern))?.name;
    if (key.minor && g.type === 'loop' && !g.relative && g.pat.length >= 4) {
      const maior = canonico(g.pat.map((d) => DO_MENOR[d] || d));
      const eq = catalogo.find((c) => c.mode === 'major' && c.type === 'loop' && [c, ...(c.formas || [])].some((f) => canonico(f.pattern) === maior));
      if (eq) g.equivale = `equivale a ${eq.name} no relativo maior (${keyName(relKey)})`;
    }
  });
  return { skeleton: skel, matches: escolha.map((g) => describeMatch(g, an, skel)), coverage: cob.filter(Boolean).length / N };
}

function describeMatch(m, an, skel) {
  const e = m.entry;
  const seg = an.slice(m.s, m.e + 1);
  const parts = [];
  if (m.relative) parts.push(`no relativo maior (${m.relative})`);
  if (m.forma?.nome) parts.push(m.forma.nome);
  if (m.type === 'loop' && m.rotation && !/partindo/i.test(m.forma?.nome || '')) parts.push(`partindo do ${m.pat[m.rotation]}`);
  if (m.equivale) parts.push(m.equivale);
  if (m.cadencia) parts.push(m.cadencia);
  if (m.ciclo) parts.push(`na volta do ${m.ciclo}`);
  if (m.type === 'linear' && m.len < m.pat.length) parts.push(`parcial (${m.len} de ${m.pat.length} graus)`);
  if (m.type === 'vocab' && m.fora?.length) parts.push(`com ${[...new Set(m.fora)].join(', ')} de passagem`);
  if (m.type === 'chain') parts.push(`${m.chain.links} elos, ${m.chain.withSecondary ? 'com dominantes secundárias' : 'diatônico'}`);
  if (m.type === 'line') parts.push(`${m.line.kind} ${m.line.voice === 'baixo' ? 'no baixo' : 'nas fundamentais'}: ${m.line.notes.join(' → ')}`);
  const tags = new Set();
  if (m.type !== 'chain' && m.type !== 'line') seg.forEach((x) => {
    if (x.func === 'Dsec' || x.func === 'DsecDec') tags.add('com preparação ' + x.degree);
    if (x.func === 'SubV') tags.add('com SubV ' + x.degree);
    if (x.func?.startsWith('dim')) tags.add('com diminuto de passagem');
    if (x.func === 'iiSec') tags.add('com ii–V secundário ' + x.degree);
    if (x.func === 'emp' && !(m.fora || []).includes(cmpDeg(x.raw))) tags.add(cmpDeg(x.raw) === 'I' ? 'com terça de picardia' : 'com empréstimo ' + x.degree);
  });
  const variation = [...parts, ...tags].join('; ') || null;
  const segment = m.type === 'chain' || m.type === 'line' ? seg.map((x) => x.degree).join('-') : skel.slice(m.n0, m.n1 + 1).join('-');
  return { name: e.name, type: m.type, start: m.s, end: m.e, weight: m.n1 - m.n0 + 1 - (m.fora || []).length, segment, variation };
}

// menor ciclo que gera o esqueleto (com resto parcial), ex.: ii-IV-I-ii-IV-I → "ii-IV-I ×2"
function celula(skel) {
  for (let n = 2; n <= skel.length / 2; n++) if (skel.every((d, i) => d === skel[i % n])) return `${skel.slice(0, n).join('-')} ×${Math.floor(skel.length / n)}`;
  return null;
}

// ---------------------------------------------------------------- análise completa
export function analisarMusica(cifraText, mainKey, catalogo = CATALOGO_PADRAO, opts = {}) {
  const secs = parseCifra(cifraText);
  const all = secs.flatMap((s) => s.events);
  const warnings = [];
  if (!all.length) return { ok: false, warnings: ['Cifra sem acordes reconhecíveis'], sections: [] };
  const hint = parseKey(mainKey);
  const det = detectKey(collapse(all), hint, { cadastrado: true });
  const key = det.key;
  if (hint && (hint.tonic !== key.tonic || hint.minor !== key.minor)) {
    const rel = hint.minor !== key.minor && mod12(hint.tonic + (hint.minor ? 3 : -3)) === key.tonic;
    warnings.push(`Tom cadastrado ${mainKey} × tom detectado ${keyName(key)}${rel ? ' (relativo — conferir onde a música repousa)' : ''}`);
  }
  const seqs = secs.map((s) => collapse(s.events));
  const tons = caminhoDeTons(seqs, key);
  const seen = new Map();
  const sections = [];
  secs.forEach((s, idx) => {
    const seq = seqs[idx];
    const base = s.name.replace(/\s*\d+$/, '').trim();
    const sigKey = base + '|' + seq.map((c) => c.raw).join(' ');
    if (seen.has(sigKey)) { seen.get(sigKey).repeats++; return; }
    const nextSec = secs[idx + 1]?.events[0] || null;
    // rabo curto no homônimo (verso em Lm que fecha em Lá) é terça de picardia, não modulação
    const tz = tons[idx], fim = tz[tz.length - 1];
    let ini = tz.length; while (ini > 0 && tz[ini - 1] === fim) ini--;
    if (ini > 0 && tz.length - ini < 4 && tz[ini - 1].tonic === fim.tonic && tz[ini - 1].minor) for (let i = ini; i < tz.length; i++) tz[i] = tz[ini - 1];
    // trechos de tom constante dentro da seção
    const regs = [];
    seq.forEach((c, i) => { const k = tons[idx][i]; const r = regs[regs.length - 1]; if (r && r.key === k) r.seq.push(c); else regs.push({ key: k, seq: [c], at: i }); });
    const partes = regs.map((r, i) => {
      const depois = regs[i + 1]?.seq[0] || nextSec;
      const an = analyzeFunctions(r.seq, r.key, depois);
      return { ...r, an, prog: matchProgressions(an, r.key, catalogo) };
    });
    const an = partes.flatMap((p) => p.an);
    const progressions = partes.flatMap((p) => p.prog.matches.map((m) => ({ ...m, start: m.start + p.at, end: m.end + p.at })));
    const fora = partes.filter((p) => p.key !== key).sort((a, b) => b.seq.length - a.seq.length)[0];
    const nNuc = partes.reduce((t, p) => t + p.prog.skeleton.length, 0);
    const coverage = nNuc ? partes.reduce((t, p) => t + p.prog.coverage * p.prog.skeleton.length, 0) / nNuc : 0;
    const sec = {
      section: s.name,
      key: keyName(key),
      modulated_key: fora ? keyName(fora.key) : null,
      modulation_type: fora ? modulationType(key, fora.key) : null,
      regions: partes.map((p) => ({ key: keyName(p.key), from: p.seq[0].raw, to: p.seq[p.seq.length - 1].raw, start: p.at, end: p.at + p.seq.length - 1 })),
      chords: seq.map((c) => c.raw),
      degrees: an.map((a) => a.degree),
      pattern: an.map((a) => a.degree).join(' – '),
      functions: an.map((a) => ({ chord: a.chord, degree: a.degree, func: a.func, role: a.role })),
      preparations: partes.flatMap((p) => findPreparations(p.an)),
      borrowed: an.filter((a) => a.func === 'emp').map((a) => ({ chord: a.chord, degree: a.degree, text: a.role })),
      chromatic: an.filter((a) => a.func === 'crom').map((a) => ({ chord: a.chord, degree: a.degree })),
      lines: partes.flatMap((p) => findLines(p.seq, p.key)),
      fifth_chains: partes.flatMap((p) => findFifthChains(p.an)),
      cadences: partes.flatMap((p, i) => findCadences(p.an, p.key, i === partes.length - 1)),
      skeleton: partes.map((p) => p.prog.skeleton.join('-')).join(' | '),
      cell: partes.length === 1 ? celula(partes[0].prog.skeleton) : null,
      single_chord: nNuc <= 1,
      progressions,
      coverage: Math.round(coverage * 100) / 100,
      repeats: 1,
    };
    // nome da seção = progressão que explica mais acordes (somando os trechos de mesmo nome);
    // com menos da metade explicada o motor não arrisca nome
    const soma = {};
    progressions.forEach((p) => { soma[p.name] = (soma[p.name] || 0) + p.weight * (p.type === 'line' ? 0.6 : 1); });
    const [nome] = Object.entries(soma).sort((a, b) => b[1] - a[1])[0] || [];
    // TERRA/CHÃO/RAIZ são definidas pelos graus que usam: exigem um pouco mais de cobertura
    const vocab = progressions.some((p) => p.name === nome && p.type === 'vocab');
    const principal = nome && coverage >= (vocab ? 0.6 : 0.5) ? progressions.filter((p) => p.name === nome).sort((a, b) => b.weight - a.weight)[0] : null;
    sec.progression_name = principal?.name || null;
    sec.variation_name = principal?.variation || null;
    sec.confidence = sec.single_chord ? null : !principal ? 'fora do catálogo' : coverage >= 0.85 ? 'alta' : coverage >= 0.6 ? 'média' : 'baixa';
    seen.set(sigKey, sec);
    sections.push(sec);
  });
  const central = escolherCentral(sections, catalogo, key, opts.central);
  sections.forEach((s) => { relacionar(s, central); s.notes = buildNotes(s); });
  return {
    ok: true,
    key: keyName(key),
    key_confidence: +(det.score - det.runnerUp.score).toFixed(2),
    warnings,
    sections,
    predominant_progression: central?.name || null,
    predominant_progression_pattern: central?.pattern.join('-') || null,
    summary: summarize(sections),
  };
}

// ---------------------------------------------------------------- progressão central
// Regra da casa (dez/2026): cada música tem UMA progressão central. O que muda de uma seção
// para outra (falta o IV, entra um ii–V–I, uma queda melódica, um vi de passagem) é VARIAÇÃO
// dela. Só é "segunda progressão" um verso/refrão inteiro construído sobre outro ciclo.
const PRIM = /^(TERRA|CHÃO|RAIZ)( MENOR)?$/i;
const ENFEITE = /^(QUEDA MEL|DESCIDA CROM|SUBIDA CROM|CAD[ÊE]NCIA PREP)/i;
const familia = (n) => (PRIM.test(n) ? 'RAIZ' : n);
const pesoDe = (p) => p.weight * (p.type === 'line' ? 0.6 : 1);

function escolherCentral(sections, catalogo, key, fixa) {
  const daLista = (n) => { const e = catalogo.find((c) => c.name.toUpperCase() === n.toUpperCase()); return e ? { name: e.name, mode: e.mode, vocab: e.type === 'vocab', pattern: e.type === 'vocab' ? e.required : e.pattern, formas: (e.formas || []).map((f) => f.pattern) } : null; };
  if (fixa) return daLista(fixa);
  const fam = {}, prim = {};
  sections.forEach((s) => s.progression_name && s.progressions.forEach((p) => {
    const w = pesoDe(p) * s.repeats;
    fam[familia(p.name)] = (fam[familia(p.name)] || 0) + w;
    if (PRIM.test(p.name)) prim[p.name.toUpperCase()] = (prim[p.name.toUpperCase()] || 0) + w;
  }));
  // queda melódica e afins nunca são a progressão central
  const ord = Object.entries(fam).filter(([n]) => !/^(QUEDA|DESCIDA|SUBIDA)/i.test(n)).sort((a, b) => b[1] - a[1]);
  if (!ord.length) return null;
  // ii–V–I é um jeito de chegar ao I (o ii no lugar do IV): a central é a RAIZ, com essa variação
  const cadencia = /^CAD[ÊE]NCIA PREP/i.test(ord[0][0]);
  if (ord[0][0] !== 'RAIZ' && !cadencia) return daLista(ord[0][0]);
  const soma = (re) => Object.entries(prim).filter(([n]) => re.test(n)).reduce((t, [, w]) => t + w, 0);
  const total = soma(/./), menor = (total ? soma(/MENOR/) > total * (key.minor ? 0.25 : 0.5) : key.minor) ? ' MENOR' : '';
  const chao = soma(/^CHÃO/), terra = soma(/^TERRA/);
  // o IV faz parte da central quando aparece em pelo menos um quarto da música
  const nome = cadencia ? 'RAIZ' : terra === 0 && chao === total ? 'CHÃO' : (total - terra) / total >= 0.25 ? 'RAIZ' : 'TERRA';
  return daLista(nome + menor) || daLista(ord[0][0]);
}

const MAIOR_DE = { i: 'I', iv: 'IV', v: 'V' };
const listar = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1] : a[0]);

function relacionar(s, central) {
  s.role = null;
  if (!central || s.single_chord) return;
  const nuc = s.skeleton.split(' | ').flatMap((t) => t.split('-')).filter(Boolean);
  const curta = /intro|final|fim|solo|passagem|arranjo|ponteado/i.test(s.section);
  const propria = s.progression_name;
  const mesma = propria && familia(propria) === familia(central.name);
  if (propria && !mesma && !curta && nuc.length >= 6 && !ENFEITE.test(propria)) {
    const parte = s.progressions.filter((p) => p.name === propria).reduce((t, p) => t + p.weight, 0) / nuc.length;
    if (parte >= 0.7 && (!PRIM.test(propria) || /^RAIZ/i.test(propria))) { s.role = 'segunda'; return; }
  }
  // compara os graus da seção com os da central (maior × menor contam pelo mesmo grau)
  const secMenor = /m$/.test(s.modulated_key || s.key);
  const usaRelativo = secMenor && central.mode === 'major' && !central.vocab;
  const norm = (d) => { const x = d.replace(/[°ø]/g, ''); return usaRelativo ? DO_MENOR[x] || x : central.vocab ? MAIOR_DE[x] || x : x; };
  const graus = [...new Set(nuc.map(norm))];
  const formas = [central.pattern, ...central.formas].map((p) => [...new Set(p.map(norm))]);
  // entre as ordens da mesma família, usa a que mais se parece com a seção
  const base = formas.sort((a, b) => b.filter((d) => graus.includes(d)).length - a.filter((d) => graus.includes(d)).length)[0];
  const extras = graus.filter((d) => !base.includes(d));
  // VI7 no lugar do vi, II7 no lugar do ii, III7 no lugar do iii: o grau está lá, como preparação
  const PREP = { vi: 'ii', ii: 'V', iii: 'vi' };
  const faltam = base.filter((d) => !graus.includes(d) && !(PREP[d] && s.degrees.some((g) => g === `V/${PREP[d]}` || g === `V7/${PREP[d]}`)));
  const tem = (re) => s.progressions.some((p) => re.test(p.name));
  const v = [];
  const iiVI = tem(/^CAD[ÊE]NCIA PREP/i) && !/^CAD[ÊE]NCIA PREP/i.test(central.name);
  if (iiVI) v.push('com ii–V–I');
  if (tem(/^CICLO DAS QUINTAS/i) && !/^CICLO DAS/i.test(central.name)) v.push('com ciclo das quintas');
  if (tem(/^QUEDA/i)) v.push('com queda melódica');
  if (tem(/^DESCIDA/i)) v.push('com descida cromática');
  if (tem(/^SUBIDA/i)) v.push('com subida cromática');
  const soltos = extras.filter((d) => !(iiVI && d === 'ii') && !(tem(/^QUEDA/i) && /^(ii|iii|vi|vii)$/.test(d)));
  if (soltos.length) v.push(`com ${listar(soltos)}`);
  const falta = faltam.filter((d) => !(iiVI && d === 'IV')); // o ii ocupa o lugar do IV
  if (falta.length) v.push(`sem ${listar(falta)}`);
  if (central.vocab && secMenor !== (central.mode === 'minor')) v.push(secMenor ? 'em tom menor' : 'em tom maior');
  s.role = v.length ? 'variação' : 'central';
  // na central, o detalhe útil é de onde o ciclo parte ou qual ordem usa
  const det = !v.length && !central.vocab && s.variation_name ? s.variation_name.split('; ').filter((x) => /^(ordem|partindo)/i.test(x)).join('; ') : '';
  s.progression_name = central.name;
  s.variation_name = v.join('; ') || det || null;
  if (s.confidence === 'fora do catálogo') s.confidence = 'média';
}

function modulationType(a, b) {
  if (a.tonic === b.tonic && a.minor !== b.minor) return 'troca de modo (homônimo)';
  if (a.minor !== b.minor && mod12(a.tonic + (a.minor ? 3 : -3)) === b.tonic) return 'tom relativo';
  const iv = mod12(b.tonic - a.tonic);
  if (iv === 1 || iv === 2) return `modulação ascendente de ${iv === 1 ? 'meio tom' : 'um tom'}`;
  if (iv === 7 || iv === 5) return 'modulação para tom vizinho (quinta)';
  return 'modulação';
}

function buildNotes(s) {
  const out = [];
  if (s.progression_name && s.role && s.role !== 'segunda') out.push(`Progressão central: ${s.progression_name}` + (s.variation_name ? ` — ${s.role === 'variação' ? 'variação ' : ''}${s.variation_name}` : ''));
  else if (s.role === 'segunda') out.push(`Segunda progressão da música: ${s.progression_name}` + (s.variation_name ? ` — ${s.variation_name}` : ''));
  if (s.progressions.length) {
    const g = new Map();
    s.progressions.forEach((p) => { const k = `${p.name} [${p.segment}]` + (p.variation ? ` — ${p.variation}` : ''); g.set(k, (g.get(k) || 0) + 1); });
    out.push('Trechos: ' + [...g].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join(' + '));
  }
  else if (!s.progression_name) out.push(s.single_chord ? `Acorde único (${s.skeleton}): não há progressão` : 'Fora do catálogo. ' + (s.cell ? `Ciclo que se repete: ${s.cell}` : `Graus: ${s.skeleton}`));
  if (s.preparations.length) out.push('Preparações: ' + [...new Set(s.preparations.map((p) => p.text))].join(' | '));
  if (s.borrowed.length) out.push('Empréstimos: ' + [...new Set(s.borrowed.map((b) => `${b.chord} (${b.text.replace('empréstimo modal — ', '')})`))].join(', '));
  if (s.lines.length) out.push('Linhas: ' + [...new Set(s.lines.map((l) => l.text))].join(' | '));
  if (s.fifth_chains.length) out.push([...new Set(s.fifth_chains.map((c) => c.text))].join(' | '));
  if (s.cadences.length) out.push('Cadências: ' + s.cadences.map((c) => `${c.type} ${c.text}`).join('; '));
  if (s.regions.length > 1) out.push('Tons na seção: ' + s.regions.map((r) => `${r.key} (${r.from} a ${r.to})`).join(' → '));
  else if (s.modulated_key) out.push(`Tom local ${s.modulated_key} (${s.modulation_type})`);
  return out.join('\n');
}

function summarize(sections) {
  const prep = sections.flatMap((s) => s.preparations);
  const lines = sections.flatMap((s) => s.lines);
  const emp = sections.flatMap((s) => s.borrowed);
  return {
    preparations: prep.length, secondary_dominants: [...new Set(prep.filter((p) => p.type === 'dominante secundária').map((p) => p.degrees.find((d) => /^V/.test(d))))],
    lines: lines.length, borrowed: [...new Set(emp.map((e) => e.degree))],
  };
}

// Converte o resultado no formato do campo Song.progressions do app
export function paraSongProgressions(res) {
  return res.sections.map((s) => ({
    section: s.section,
    chords: s.chords,
    pattern: s.pattern,
    progression_name: s.progression_name,
    variation_name: s.variation_name,
    key: s.key,
    modulated_key: s.modulated_key,
    notes: s.notes,
  }));
}


// ---------------------------------------------------------------- catálogo vindo do app
const VOCAB_NAMES = { 'TERRA': ['I', 'V'], 'CHÃO': ['I', 'IV'], 'RAIZ': ['I', 'IV', 'V'], 'TERRA MENOR': ['i', 'V'], 'CHÃO MENOR': ['i', 'iv'], 'RAIZ MENOR': ['i', 'iv', 'V'] };
const tokNorm = (t) => normDeg(t.replace(/^(b|♭)/, 'b'));
const isMinorPattern = (toks) => toks[0] && /^i(?!i)/.test(toks[0]) || toks.includes('i');

// Em 06/11/2026 quatro progressões foram fundidas em outras no catálogo, como se fossem
// rotações. Não são: a ORDEM dos graus é outra. O motor respeita a fusão no nome, mas
// reconhece cada ordem e diz qual foi. Se a progressão voltar ao catálogo com registro
// próprio, o registro próprio prevalece automaticamente.
const FORMAS_FUNDIDAS = {
  BOMBADONA: [['ordem Anos 60 (I-vi-IV-V)', ['I', 'vi', 'IV', 'V']], ['ordem Pop Expansivo (I-IV-vi-V)', ['I', 'IV', 'vi', 'V']]],
  'CANÇAO': [['ordem Sinônimos (I-V-ii-IV)', ['I', 'V', 'ii', 'IV']]],
  'POP MELODICO': [['ordem Harmônica (I-V-iii-IV)', ['I', 'V', 'iii', 'IV']]],
};
const GRAU_VALIDO = /^[#b]?(I|II|III|IV|V|VI|VII|i|ii|iii|iv|v|vi|vii)$/;

// Converte registros da entidade Progression em catálogo do motor.
// (1) TERRA/CHÃO/RAIZ e versões menores = vocabulário; (2) ciclo = qualquer rotação é a mesma
// progressão; (3) linear = só na ordem escrita. Variações cadastradas que NÃO são rotação do
// padrão principal (outra ordem dos graus) também são reconhecidas, com o nome da variação.
export function catalogoDoApp(registros) {
  const cat = [];
  for (const r of registros || []) {
    const toks = patternTokens(r.pattern).map(tokNorm);
    if (!toks.length || !r.name || r.alias_de || r.tipo === 'linha') continue;
    const name = r.name.trim();
    const up = name.toUpperCase();
    if (VOCAB_NAMES[up]) {
      const v = VOCAB_NAMES[up], menor = /MENOR/.test(up);
      cat.push({ name, id: r.id, mode: menor ? 'minor' : 'major', type: 'vocab', required: v, allowed: menor && v.includes('V') ? v.concat(['v']) : v });
      continue;
    }
    const uniq = new Set(toks).size === toks.length;
    const type = r.tipo ? (r.tipo === 'ciclo' ? 'loop' : 'linear') : uniq && toks.length >= 3 && toks.length <= 4 && !/CAD[ÊE]NCIA/.test(up) ? 'loop' : 'linear';
    const mode = r.modo ? (r.modo === 'menor' ? 'minor' : r.modo === 'ambos' ? 'any' : 'major') : isMinorPattern(toks) ? 'minor' : 'major';
    const formas = [];
    for (const v of r.variations || []) {
      if (!v || /7/.test(v.pattern || '')) continue; // com sétima = preparação, já detectada
      const vt = patternTokens(v.pattern).map(tokNorm);
      if (vt.length < 3 || !vt.every((t) => GRAU_VALIDO.test(t))) continue;
      if (mode === 'major' && vt.some((t) => t === 'i' || t === 'iv' || t.startsWith('b'))) continue; // variação de outro modo
      if (vt.length === toks.length && canonico(vt) === canonico(toks)) continue; // só rotação
      if (vt.length > toks.length && vt.join('-').includes(toks.join('-'))) continue; // contém o principal
      formas.push({ pattern: vt, nome: String(v.name || vt.join('-')), type: type === 'loop' && vt.length >= 4 ? 'loop' : 'linear' });
    }
    cat.push({ name, id: r.id, mode, type, pattern: toks, formas });
  }
  const existe = (p) => cat.some((c) => c.pattern && canonico(c.pattern) === canonico(p));
  for (const c of cat) for (const [nome, p] of FORMAS_FUNDIDAS[c.name.toUpperCase()] || []) if (!existe(p)) c.formas.push({ pattern: p, nome, type: 'loop', fundida: true });
  // uma ordem que é a progressão principal de outro registro não vale como variação
  for (const c of cat) if (c.formas) c.formas = c.formas.filter((f) => !cat.some((o) => o !== c && o.mode === c.mode && o.type === 'loop' && canonico(o.pattern) === canonico(f.pattern)));
  // ii–V–i em tom menor: usa a Cadência Preparatória se não houver registro próprio
  const cp = cat.find((c) => c.mode === 'major' && c.pattern?.join('-') === 'ii-V-I');
  if (cp && !cat.some((c) => c.mode === 'minor' && c.pattern?.join('-') === 'ii-V-i')) cp.mode = 'any';
  return cat;
}

