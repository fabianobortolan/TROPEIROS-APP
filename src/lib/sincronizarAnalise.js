// A análise harmônica escrita (general_notes) é um texto gravado; as progressões vêm do motor.
// Para as duas telas nunca divergirem, o NOME das progressões no texto é sempre o do motor
// (song.predominant_progression e song.progressions), aplicado na hora de mostrar. O resto do
// texto (leitura, graus, cadências, dicas) fica como foi escrito, e nada é gravado no banco.

const GRAUS = {
  // nome no catálogo: [descrição neutra, gênero da descrição, gênero do nome]
  'TERRA MENOR': ['alternância i–V', 'f', 'f'], 'CHÃO MENOR': ['alternância i–iv', 'f', 'm'], 'RAIZ MENOR': ['sequência i–iv–V', 'f', 'f'],
  TERRA: ['alternância I–V', 'f', 'f'], 'CHÃO': ['alternância I–IV', 'f', 'm'], RAIZ: ['sequência I–IV–V', 'f', 'f'],
  'ANOS 60': ['ciclo I–vi–IV–V', 'm', 'm'], BOMBADONA: ['ciclo I–V–vi–IV', 'm', 'f'], QUADRADINHO: ['ciclo I–vi–ii–V', 'm', 'm'],
  'POP EXPANSIVO': ['ciclo I–IV–vi–V', 'm', 'm'], 'POP EMOTIVO': ['ciclo vi–IV–I–V', 'm', 'm'], 'POP ALTERNATIVO': ['ciclo I–III–vi–IV', 'm', 'm'],
  'POP MELÓDICO': ['ciclo I–iii–IV–V', 'm', 'm'], 'POP DRAMÁTICO': ['sequência I–III–IV–iv', 'f', 'm'], 'JAZZ POP': ['ciclo ii–V–I–vi', 'm', 'm'],
  'SINÔNIMOS': ['ciclo I–V–ii–IV', 'm', 'm'], 'HARMÔNICA': ['ciclo I–V–iii–IV', 'm', 'f'], 'CANÇÃO': ['ciclo I–ii–IV–V', 'm', 'f'],
  TRISTEZA: ['ciclo ii–vi–IV–V', 'm', 'f'], 'NOSTÁLGICA': ['ciclo I–iii–vi–IV', 'm', 'f'], EMOCIONAL: ['ciclo I–vi–iii–IV', 'm', 'f'], PACHELBEL: ['sequência de Pachelbel', 'f', 'f'],
  FLAMENCO: ['descida vi–V–IV–iii', 'f', 'm'], 'ROCK FOLK': ['alternância I–V–IV–V', 'f', 'm'], 'CADÊNCIA PREPARATÓRIA': ['cadência ii–V–I', 'f', 'f'],
};
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const POR_CHAVE = new Map(Object.keys(GRAUS).map((n) => [semAcento(n), n]));

const SUFIXO = '(?: (?:SIMPLES|COMPLETA|INVERTIDA|REPETIDA|ALTERNADA|ABERTA|PADRÃO|COM (?:DOMINANTE )?7|COM IV NO MEIO|COM PREPARAÇÃO DO (?:IV|iv)|COM DOMINANTE DA DOMINANTE|COM SUBDOMINANTE|PARTINDO DO (?:iii|ii|iv|IV|vi|VI|V|I)))*';
const NOMES = [...Object.keys(GRAUS), 'SINONIMOS', 'POP MELODICO', 'POP DRAMATICO', 'CANÇAO', 'NOSTALGICA', 'CHAO', 'HARMONICA', 'CADENCIA PREPARATORIA']
  .sort((a, b) => b.length - a.length).join('|');
const NOME_RE = `(?:RESOLUÇÃO )?(?:${NOMES})(?![A-Za-zÀ-ÿ])${SUFIXO}`;
// "a TERRA", "do CHÃO", "TERRA › TERRA REPETIDA COM 7": artigo opcional + nome + variação
const MENCAO = new RegExp(`(?:(?<![A-Za-zÀ-ÿ])(a|o|A|O|da|do|na|no|à|ao|pela|pelo|uma|um|numa|num|Na|No|Da|Do|À|Ao) )?(?<![A-Za-zÀ-ÿ])(${NOME_RE})(?:\\s*›\\s*(?:${NOME_RE}|RESOLUÇÃO COM 7))?`, 'g');
// textos antigos trazem os nomes sem acento
const SEM_ACENTO = { SINONIMOS: 'SINÔNIMOS', 'CANÇAO': 'CANÇÃO', 'POP MELODICO': 'POP MELÓDICO', 'POP DRAMATICO': 'POP DRAMÁTICO' };
const grafia = (l) => (/^\s*#\s/.test(l) ? l : l.replace(/SINONIMOS|CANÇAO|POP MELODICO|POP DRAMATICO/g, (n) => SEM_ACENTO[n]));
const FEM = { a: 'o', da: 'do', na: 'no', 'à': 'ao', pela: 'pelo', uma: 'um', numa: 'num', A: 'O', Na: 'No', Da: 'Do', 'À': 'Ao' };
const MASC = Object.fromEntries(Object.entries(FEM).map(([f, m]) => [m, f]));

const chaveDo = (nome) => {
  const n = semAcento(nome).replace(/^RESOLUCAO /, '');
  return [...POR_CHAVE.keys()].filter((k) => n === k || n.startsWith(k + ' ')).sort((a, b) => b.length - a.length)[0] || null;
};

// "Verso 1 (l. 5–20)", "Versos – frases 1/3", "Refrão · 2ª parte" → seção gravada pelo motor
function secaoDaLinha(rotulo, progs) {
  const limpo = (s) => semAcento(s).replace(/[*_]/g, '');
  const base = (s) => (/PRE.?-?.?REF/.exec(s) ? 'PRE' : /INTRO/.test(s) ? 'INTRO' : /V[EO]R?S/.test(s) ? 'VERSO' : /REFR/.test(s) ? 'REFRAO' : /PONTE/.test(s) ? 'PONTE' : /FINA|FIM|CODA/.test(s) ? 'FINAL' : /SOLO|PONTEAD/.test(s) ? 'SOLO' : null);
  // só o começo do rótulo diz a seção ("Intro / Final", "Verso 1 · frase 7")
  const r = limpo(rotulo).split(/[(·—:]/)[0];
  const b = base(r); if (!b) return null;
  const doTipo = progs.filter((p) => base(limpo(p.section)) === b);
  const n = /(\d+)/.exec(r)?.[1];
  return doTipo.find((p) => n && new RegExp(`(^|\\D)${n}(\\D|$)`).test(p.section)) || doTipo[0] || null;
}

const listar = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1] : a[0]);
const padraoDe = (nome) => (GRAUS[POR_CHAVE.get(chaveDo(nome) || '')]?.[0].match(/[#b]?[IViv]+/g) || []);
const VOCAB = /^(TERRA|CHAO|RAIZ)( MENOR)?$/;

// Linha que cobre a seção inteira: exatamente o que a tela mostra para ela.
const rotuloDaSecao = (p) => {
  if (!p.progression_name) return 'fora do catálogo';
  if (p.role === 'segunda') return `${p.progression_name} (2ª progressão${p.variation_name ? ', ' + p.variation_name : ''})`;
  return p.progression_name + (p.variation_name ? ` (${p.role === 'variação' ? 'variação: ' : ''}${p.variation_name})` : '');
};

// Linha que é só um pedaço da seção: progressão da seção + os graus estranhos DESTE pedaço.
function rotuloDoTrecho(graus, p, central, original) {
  const nome = p?.role === 'segunda' && p.progression_name ? p.progression_name : central;
  const vocab = VOCAB.test(chaveDo(nome) || '');
  const norm = (g) => (vocab ? { i: 'I', iv: 'IV', v: 'V' }[g] || g : g);
  const base = new Set(padraoDe(nome).map(norm));
  if (!base.size) return nome;
  // "V7/IV", "ii/V" são preparações: não contam como grau novo
  const lidos = String(graus || '').replace(/[*_()]/g, ' ').split(/[\s–—,·→|+×-]+/).filter((g) => g && !/\/[IVivb#]/.test(g))
    .map((g) => /^([#b]?(?:VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i))(?![A-Za-z])/.exec(g.replace(/(sus|add|M|m|maj).*$/, ''))?.[1]).filter(Boolean).map(norm);
  if (new Set(lidos).size < 2 && !lidos.some((g) => !base.has(g))) return original; // fala, breque ou acorde isolado
  const extras = [...new Set(lidos.filter((g) => !base.has(g)))];
  if (!extras.length) return nome;
  const fora = lidos.filter((g) => !base.has(g)).length / lidos.length;
  return fora > 0.5 ? `passagem fora da ${nome} (${listar(extras)})` : `${nome} (variação: com ${listar(extras)})`;
}

export function sincronizarAnalise(texto, song) {
  const t = String(texto || '');
  if (song?.escala_duetada) {
    return t.replace(/Sem cifra cadastrada\s*[—–-]\s*an[áa]lise pendente\.?/i, 'Moda de viola tocada em **escala duetada**: a melodia é feita em duas vozes nas cordas, sem acordes. Por isso não há progressão harmônica a analisar.');
  }
  const central = song?.predominant_progression;
  const progs = Array.isArray(song?.progressions) ? song.progressions : [];
  if (!central || !progs.length || !/an[áa]lise harm[ôo]nica/i.test(t)) return t;
  const segundas = [...new Set(progs.filter((p) => p.role === 'segunda' && p.progression_name).map((p) => p.progression_name))];
  const aceitos = new Set([central, ...segundas].map((n) => chaveDo(n) || semAcento(n)));
  const padrao = song.predominant_progression_pattern ? ` (${song.predominant_progression_pattern})` : '';

  const trocarNomes = (linha) => grafia(linha).replace(MENCAO, (tudo, art, nome) => {
    const k = chaveDo(nome);
    if (!k || aceitos.has(k)) return tudo;
    const [desc, gd, gn] = GRAUS[POR_CHAVE.get(k)];
    const a = !art ? '' : (gd === gn ? art : gd === 'm' ? FEM[art] || art : MASC[art] || art) + ' ';
    return a + desc;
  });

  // quantas linhas da tabela caem em cada seção
  const linhasPorSecao = new Map();
  t.split('\n').forEach((l) => { if (/^\s*\|/.test(l)) { const p = secaoDaLinha(l.trim().replace(/^\|/, '').split('|')[0], progs); if (p) linhasPorSecao.set(p, (linhasPorSecao.get(p) || 0) + 1); } });

  let colProg = -1, colGraus = -1; // coluna "Progressão" da tabela do mapa
  return t.split('\n').map((linha) => {
    const ficha = /^(\s*(?:[-*]\s*)?\*{0,2})Progress[ãa]o (?:predominante|central):?(\*{0,2}):?\s*(.*)$/i.exec(linha);
    if (ficha) {
      const resto = grafia(ficha[3]);
      const outros = (resto.match(new RegExp(NOME_RE, 'g')) || []).map(chaveDo);
      const combina = outros.length > 0 && outros.every((k) => aceitos.has(k)) && outros[0] === (chaveDo(central) || semAcento(central));
      const dois = segundas.map((n) => `${n} em ${[...new Set(progs.filter((p) => p.role === 'segunda' && p.progression_name === n).map((p) => p.section))].join(', ')}`);
      return `${ficha[1]}Progressão central:${ficha[2]} ` + (combina ? resto : central + padrao) + (dois.length ? ` · 2ª progressão: ${dois.join('; ')}` : '');
    }
    // ficha escrita em linha corrida: "**Predominante:** X"
    if (/\*\*Predominante:\*\*/i.test(linha)) return linha.replace(/\*\*Predominante:\*\*\s*[^·\n]*/i, `**Progressão central:** ${central}${padrao}`);
    if (/^\s*\|/.test(linha)) {
      const cel = linha.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      if (/^\**se[çc][ãa]o/i.test(cel[0])) { colProg = cel.findIndex((c) => /progress/i.test(c)); colGraus = cel.findIndex((c) => /graus/i.test(c)); if (colProg >= 0) cel[colProg] = 'Progressão'; return `| ${cel.join(' | ')} |`; }
      if (colProg >= 0 && !/^[-:\s]*$/.test(cel[0]) && cel.length > colProg) {
        const p = secaoDaLinha(cel[0], progs);
        const inteira = p && linhasPorSecao.get(p) === 1 && !/frase|parte|metade|fecho/i.test(cel[0]);
        cel[colProg] = inteira ? rotuloDaSecao(p) : rotuloDoTrecho(cel[colGraus], p, central, trocarNomes(cel[colProg]));
        return `| ${cel.join(' | ')} |`;
      }
      return linha;
    }
    colProg = -1;
    return trocarNomes(linha);
  }).join('\n');
}
