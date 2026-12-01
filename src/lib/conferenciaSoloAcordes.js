// Conferência dos acordes do solo (Tocar junto) com a introdução da cifra.
//
// Compara, no tom da cifra, os acordes escritos na tablatura do solo com os
// acordes da seção [INTRO] (ou [BASE]) e aponta divergências:
//   - acorde da intro que não aparece no solo;
//   - acorde do solo que não está na intro (separando os que existem em outra
//     parte da cifra dos que não existem em lugar nenhum);
//   - ordem dos acordes muito diferente;
//   - acordes da tablatura que não combinam com as notas do próprio solo
//     (sinal de "tom do solo" errado ou de acordes escritos em outro tom).
// Só a "cor" do acorde conta (maior, menor, diminuto, aumentado): B e B7 são o
// mesmo acorde para esta conferência; C# e C#m não.
import { parseSoloTab, semitonsSolo } from "./soloTabUtils";

const NOTA = { C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, Fb: 4, "E#": 5, F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11, Cb: 11, "B#": 0 };
const NOMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const NOMES_B = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const COR = { maior: "", menor: "m", dim: "°", aum: "+" };

// "C#m7/G#" -> { raiz: 1, cor: "menor", setima: true } | null
export function lerAcorde(token) {
  const t = String(token || "").trim().replace(/^[([{\-–]+|[)\]},.;:]+$/g, "");
  const m = t.match(/^([A-G][#b]?)([^/\s]*)(?:\/([A-G][#b]?|\d+))?$/);
  if (!m || !(m[1] in NOTA)) return null;
  const resto = m[2] || "";
  // sufixo precisa parecer sufixo de acorde (evita palavras como "Eu", "Dó")
  if (!/^(m|maj|min|dim|aug|sus|add|M|°|º|ø|\+|-|\d|\(|\)|#|b)*$/.test(resto)) return null;
  let cor = "maior";
  if (/dim|°|º|ø|m7b5|m7-5/i.test(resto)) cor = "dim";
  else if (/aug|\+/.test(resto)) cor = "aum";
  else if (/^(m(?!aj)|min|-)/.test(resto)) cor = "menor";
  return { raiz: NOTA[m[1]], cor, setima: /7/.test(resto), maj7: /maj7|7M|M7/.test(resto) };
}
const chave = (a) => `${a.raiz}${COR[a.cor]}`;
const nomeDe = (a, bemois) => (bemois ? NOMES_B : NOMES)[a.raiz] + COR[a.cor];

function normalizaSecao(nome) {
  return String(nome || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s0-9]/g, "");
}

// Seções da cifra: [{ nome, texto }]
function secoes(cifra) {
  const out = [];
  let atual = { nome: "", linhas: [] };
  for (const linha of String(cifra || "").split(/\r?\n/)) {
    const mk = linha.match(/^\s*\[([^\]]*)\]?(.*)$/);
    if (mk) {
      out.push(atual);
      atual = { nome: normalizaSecao(mk[1]), linhas: [mk[2] || ""] };
    } else atual.linhas.push(linha);
  }
  out.push(atual);
  return out.filter((s) => s.nome || s.linhas.some((l) => l.trim())).map((s) => ({ nome: s.nome, texto: s.linhas.join("\n") }));
}

// Acordes de um trecho de cifra, em ordem. "%" repete o anterior.
// Só considera linhas que são majoritariamente de acordes (ignora letra).
function acordesDoTexto(texto) {
  const seq = [];
  for (const linha of String(texto || "").split(/\r?\n/)) {
    const toks = linha.split(/[\s|]+/).map((t) => t.trim()).filter((t) => t && !/^[-–—.()…]+$/.test(t));
    if (!toks.length) continue;
    const lidos = toks.map((t) => (t === "%" ? "%" : lerAcorde(t)));
    const validos = lidos.filter(Boolean).length;
    if (validos / toks.length < 0.6) continue;
    for (const a of lidos) {
      if (a === "%") { if (seq.length) seq.push(seq[seq.length - 1]); }
      else if (a) seq.push(a);
    }
  }
  return seq;
}

const ehIntro = (n) => n.startsWith("intro") || n.startsWith("base");

export function acordesDaIntro(cifra) {
  const sec = secoes(cifra).find((s) => ehIntro(s.nome));
  return sec ? acordesDoTexto(sec.texto) : null;   // null = cifra sem [INTRO]
}

function colapsa(seq) {
  const o = [];
  for (const x of seq) if (!o.length || chave(o[o.length - 1]) !== chave(x)) o.push(x);
  return o;
}

function lcs(a, b) {
  const dp = Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

function tonsDoAcorde(a) {
  const t = new Set([a.raiz, (a.raiz + 7) % 12, (a.raiz + (a.cor === "menor" ? 3 : 4)) % 12]);
  if (a.cor === "dim") { t.delete((a.raiz + 7) % 12); t.add((a.raiz + 6) % 12); t.add((a.raiz + 3) % 12); t.delete((a.raiz + 4) % 12); }
  if (a.cor === "aum") { t.delete((a.raiz + 7) % 12); t.add((a.raiz + 8) % 12); }
  if (a.setima) t.add((a.raiz + (a.maj7 ? 11 : 10)) % 12);
  return t;
}

// Quanto as notas do solo caem dentro do acorde escrito sobre elas.
// Retorna { ajuste, melhorDesloc, ajusteMelhor } ou null se houver pouco material.
function notasContraAcordes(tab) {
  const tun = {};
  for (const [k, v] of Object.entries(tab.tuning || {})) tun[Number(k)] = Number(v);
  const seg = [];
  let atual = null;
  for (const m of tab.measures || []) {
    const ch = (m.chords || []).map((c) => [Number(c[0]) || 0, lerAcorde(c[1])]).filter((c) => c[1]).sort((x, y) => x[0] - y[0]);
    const notas = [...(m.notes || [])].sort((x, y) => x[0] - y[0]);
    for (const n of notas) {
      while (ch.length && ch[0][0] <= n[0] + 1e-6) atual = ch.shift()[1];
      const dur = Number(n[1]) || 0;
      if (atual && dur > 0 && tun[n[2]] != null) seg.push([atual, (tun[n[2]] + Number(n[3])) % 12, dur]);
    }
    for (const c of ch) atual = c[1];
  }
  if (seg.length < 6) return null;
  const total = seg.reduce((s, x) => s + x[2], 0);
  const fit = [];
  for (let d = 0; d < 12; d++) {
    let f = 0;
    for (const [a, pc, w] of seg) if (tonsDoAcorde({ ...a, raiz: (a.raiz + d) % 12 }).has(pc)) f += w;
    fit.push(f / total);
  }
  let melhor = 0;
  for (let d = 1; d < 12; d++) if (fit[d] > fit[melhor]) melhor = d;
  return { ajuste: fit[0], melhorDesloc: melhor > 6 ? melhor - 12 : melhor, ajusteMelhor: fit[melhor] };
}

// Resultado:
// { status: 'ok' | 'divergente' | 'ordem' | 'sem_intro' | 'intro_sem_acordes' | 'solo_sem_acordes' | 'sem_solo',
//   intro: [nomes], solo: [nomes], soNaIntro, soNoSolo, foraDaCifra, emOutraParte, semelhancaOrdem, notas }
export function conferirAcordesSolo(song, { bemois = false } = {}) {
  let raw = song?.solo_tab;
  if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { raw = null; } }
  const tab = parseSoloTab(raw);
  if (!tab) return { status: "sem_solo" };

  const tomSolo = song?.solo_key || song?.main_key;
  const desloc = semitonsSolo(tomSolo, song?.main_key);
  const soloSeq = [];
  for (const m of tab.measures) for (const c of m.chords || []) {
    const a = lerAcorde(c[1]);
    if (a) soloSeq.push({ ...a, raiz: (((a.raiz + desloc) % 12) + 12) % 12 });
  }
  const notas = notasContraAcordes(tab);
  const notasSuspeitas = !!(notas && notas.melhorDesloc !== 0 && notas.ajusteMelhor - notas.ajuste > 0.15 && notas.ajuste < 0.55);
  const base = { notas: notas && { ...notas, suspeito: notasSuspeitas }, deslocSolo: desloc };

  const introSeq = acordesDaIntro(song?.cifra_text);
  const solo = colapsa(soloSeq).map((a) => nomeDe(a, bemois));
  if (introSeq == null) return { ...base, status: "sem_intro", solo };
  const intro = colapsa(introSeq).map((a) => nomeDe(a, bemois));
  if (!introSeq.length) return { ...base, status: "intro_sem_acordes", solo };
  if (!soloSeq.length) return { ...base, status: "solo_sem_acordes", intro };

  const kI = new Set(introSeq.map(chave)), kS = new Set(soloSeq.map(chave));
  const todaCifra = new Set(acordesDoTexto(song?.cifra_text).map(chave));
  const porChave = new Map([...introSeq, ...soloSeq].map((a) => [chave(a), nomeDe(a, bemois)]));
  const soNaIntro = [...kI].filter((k) => !kS.has(k)).map((k) => porChave.get(k));
  const soNoSoloK = [...kS].filter((k) => !kI.has(k));
  const foraDaCifra = soNoSoloK.filter((k) => !todaCifra.has(k)).map((k) => porChave.get(k));
  const emOutraParte = soNoSoloK.filter((k) => todaCifra.has(k)).map((k) => porChave.get(k));

  const cI = colapsa(introSeq).map(chave), cS = colapsa(soloSeq).map(chave);
  // a intro costuma repetir a frase (B E B E B E) e o solo trazer uma vez só, ou o contrário
  const semelhancaOrdem = Math.min(cI.length, cS.length) ? lcs(cI, cS) / Math.min(cI.length, cS.length) : 1;

  let status = "ok";
  if (soNaIntro.length || foraDaCifra.length) status = "divergente";
  else if (semelhancaOrdem < 0.7) status = "ordem";
  return { ...base, status, intro, solo, soNaIntro, soNoSolo: [...foraDaCifra, ...emOutraParte], foraDaCifra, emOutraParte, semelhancaOrdem: Math.round(semelhancaOrdem * 100) / 100 };
}

// Itens no formato da auditoria de cifras (validarCifra).
export function issuesAcordesSolo(song) {
  const r = conferirAcordesSolo(song);
  const issues = [];
  if (["sem_solo", "sem_intro", "intro_sem_acordes", "solo_sem_acordes"].includes(r.status) && !r.notas?.suspeito) return issues;
  const lista = (xs) => xs.join(", ");
  if (r.status === "divergente") {
    const partes = [];
    if (r.soNaIntro.length) partes.push(`na intro e não no solo: ${lista(r.soNaIntro)}`);
    if (r.foraDaCifra.length) partes.push(`no solo e em nenhuma parte da cifra: ${lista(r.foraDaCifra)}`);
    if (r.emOutraParte.length) partes.push(`no solo e só em outra parte da cifra: ${lista(r.emOutraParte)}`);
    issues.push({
      type: "solo_acordes", section: "(solo)", line: null, severity: "medio",
      message: `Acordes do solo diferentes da introdução — ${partes.join("; ")}. Intro: ${r.intro.join(" ")} | Solo: ${r.solo.join(" ")}.`,
      detail: { intro: r.intro, solo: r.solo, soNaIntro: r.soNaIntro, foraDaCifra: r.foraDaCifra, emOutraParte: r.emOutraParte },
    });
  } else if (r.status === "ordem") {
    issues.push({
      type: "solo_acordes", section: "(solo)", line: null, severity: "baixo",
      message: `Os acordes do solo são os mesmos da introdução, mas em outra ordem. Intro: ${r.intro.join(" ")} | Solo: ${r.solo.join(" ")}.`,
      detail: { intro: r.intro, solo: r.solo, ordem: r.semelhancaOrdem },
    });
  }
  if (r.notas?.suspeito) {
    const d = r.notas.melhorDesloc;
    issues.push({
      type: "solo_notas_acordes", section: "(solo)", line: null, severity: "alto",
      message: `As notas do solo não combinam com os acordes escritos na tablatura (só ${Math.round(r.notas.ajuste * 100)}% das notas caem no acorde). `
        + `Eles combinariam ${d > 0 ? d + " semitom(ns) acima" : -d + " semitom(ns) abaixo"} — confira o "Tom do solo" ou os acordes da tablatura.`,
      detail: { ...r.notas },
    });
  }
  return issues;
}
