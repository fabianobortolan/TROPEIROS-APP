// Testes do motor harmônico. Rodar antes de publicar qualquer mudança no motor:
//   node scripts/teste_motor.mjs
// Cada caso: [descrição, tom, acordes (ou cifra), nome esperado (null = fora do catálogo), graus esperados?]
import fs from "node:fs";
const alvo = process.argv[2] || new URL("../src/lib/motorHarmonico.js", import.meta.url).href;
const M = await import(alvo);
const cat = M.catalogoDoApp(JSON.parse(fs.readFileSync(new URL("./catalogo_teste.json", import.meta.url))));

const CASOS = [
  // vocabulário
  ["Terra", "E", "E B7 E B7 E", "TERRA"],
  ["Chão com I7", "E", "E E7 A E", "CHÃO"],
  ["Raiz", "E", "E A B7 E A B7 E", "RAIZ"],
  ["Raiz com V7/V", "E", "E A F#7 B7 E", "RAIZ"],
  ["Raiz com um grau de passagem", "A", "A D A E7 A D Bm A E7 A", "RAIZ"],
  ["Terra menor", "Am", "Am E7 Am E7 Am", "Terra Menor"],
  ["Raiz menor com V7/iv", "Am", "Am A7 Dm Am E7 Am", "RAIZ MENOR"],
  ["Raiz menor com picardia", "Dm", "A7 Dm D7 Gm Dm A7 D", "RAIZ MENOR"],
  ["Chão menor", "Am", "Am Dm Am Dm Am", "Chão Menor"],
  ["Raiz: V7 cai em I7", "B", "B7 E F#7 B7 E F#7 B7", "RAIZ"],
  // ciclos, em qualquer rotação
  ["Bombadona", "C", "C G Am F C G Am F", "BOMBADONA"],
  ["Bombadona a partir do vi", "G", "Em C G D Em C G D", "BOMBADONA"],
  ["Bombadona com sobra no fim", "G", "G D Em C G D Em C G D G", "BOMBADONA"],
  ["Anos 60", "D", "D Bm G A D Bm G A D", "ANOS 60"],
  ["Anos 60 com V7/vi", "G", "G B7 Em B7 C D7 G", "ANOS 60"],
  ["Pop Expansivo", "G", "G C Em D G C Em D", "POP EXPANSIVO"],
  ["Sinônimos", "G", "G D Am C G D Am C G D Am C", "SINÔNIMOS"],
  ["Harmônica", "C", "C G Em F C G Em F", "HARMÔNICA"],
  ["Canção", "G", "G Am C D G Am C D", "CANÇÃO"],
  ["Pop Melódico", "E", "E G#m A B7 E G#m A B7", "POP MELÓDICO"],
  ["Quadradinho", "A", "A F#m Bm E7 A F#m Bm E7", "QUADRADINHO"],
  ["Quadradinho com VI7", "A", "A F#7 Bm E7 A F#7 Bm E7 A", "QUADRADINHO"],
  ["Quadradinho a partir do ii", "C", "Dm G7 C Am Dm G7 C", "QUADRADINHO"],
  ["Tristeza", "C", "Dm Am F G Dm Am F G", "TRISTEZA"],
  ["Emocional", "D", "D Bm F#m G D Bm F#m G", "EMOCIONAL"],
  ["Pop Alternativo", "C", "C E Am F C E Am F", "POP ALTERNATIVO"],
  ["Pop Dramático", "C", "C E F Fm", "POP DRAMÁTICO"],
  // lineares
  ["Pachelbel", "D", "D A Bm F#m G D G A", "PACHELBEL"],
  ["ii–V–I", "G", "G Am D7 G", "RAIZ"],
  ["ii–V repetido", "E", "E B7 F#m B7 F#m B7 F#m B7 E", "RAIZ"],
  ["ii–V–i em menor", "Am", "Am Bm7b5 E7 Am", "RAIZ MENOR"],
  ["Ciclo das quintas", "G", "Bm Em Am D G", "CICLO DAS QUINTAS"],
  ["Ciclo com dominantes", "C", "E7 A7 D7 G7 C", "CICLO DAS QUINTAS"],
  ["Ciclo diatônico menor", "Am", "Dm G C F Bm7b5 E7 Am", "CICLO DAS QUINTAS"],
  ["Andaluza", "Am", "Am G F E Am G F E", "CADÊNCIA ANDALUZA"],
  ["Ciclo Menor", "Bm", "Bm A D Bm A D", "Ciclo Menor"],
  ["Ciclo Menor a partir do VI", "Bm", "G D A Bm G D A Bm", "Ciclo Menor"],
  // não inventar
  ["Acorde único", "E", "E E E", null],
  ["Vaivém I–vi", "G", "G Em G Em", null],
  ["Mixolídio", "G", "G F C G F C G", null],
  ["ii–IV–I", "G", "Am C G Am C G Am C G", null],
  ["ii–V–I curto não nomeia seção longa", "C", "C Am Em Bb Ab Em F Am Bb Dm G C", null],
  // tom e modulação
  ["Verso menor, refrão maior", "Em", "[VERSO]\nEm B7 Em Am B7 Em\n[REFRAO]\nE B7 E A E B7 E", ["RAIZ MENOR", "RAIZ MENOR"], [null, "E"]],
  ["Sobe um tom", "E", "[VERSO]\nE A B7 E A B7 E\n[FINAL]\nF#7 B7 E A B7 E\n[FINAL]\nF Bb C7 F Bb C7 F", ["RAIZ", "RAIZ", "RAIZ"], [null, null, "F"]],
  ["Dominante secundária não é modulação", "C", "C A7 Dm G7 C", "QUADRADINHO", [null]],
  // leitura da cifra
  ["Caixa alta EM = Em", "G", "G EM C D G", "ANOS 60"],
  ["Linha com anotação", "B", "B - F#7 B - em branco F#7 B", "TERRA"],
  ["Linha com remate", "B", "F# (remate: B F#7) B", "TERRA"],
  ["Repetição e parada", "G", "D7 % G % D7 % G! (ULTIMA PARTE) 2X", "TERRA"],
  ["Acordes colados", "D", "D GD G D A", "RAIZ"],
  ["Hífen", "A", "A7 D E7 A E7-D A", "RAIZ"],
];
let ok = 0; const falhas = [];
// uma progressão central por música; o resto é variação (ou segunda progressão, se for um ciclo inteiro)
const CENTRAL = [
  ["só falta o IV", "E", "[INTRO]\nE B7 E\n[VERSO]\nE A B7 E A B7 E\n[REFRAO]\nB7 E B7 E B7 E", "RAIZ", ["variação", "central", "variação"]],
  ["ii–V–I no refrão", "E", "[VERSO]\nE A B7 E A B7 E A B7 E\n[REFRAO]\nE F#m B7 E F#m B7 E", "RAIZ", ["central", "variação"]],
  ["ii–V–I é variação da Raiz", "G", "[VERSO]\\nG Am D7 G Am D7 G", "RAIZ", ["variação"]],
  ["queda melódica", "A", "[VERSO]\nA D E7 A D E7 A D E7 A\n[PONTE]\nA G#m F#m E7 A", "RAIZ", ["central", "variação"]],
  ["maior e menor", "Em", "[VERSO]\nEm B7 Em Am B7 Em Am B7 Em\n[REFRAO]\nE B7 E A E B7 E", "RAIZ MENOR", ["central", "variação"]],
  ["IV raro não faz da Terra uma Raiz", "E", "[VERSO]\nE B7 E B7 E B7 E B7 E B7 E\n[VERSO 2]\nE B7 E B7 E B7 E B7 E\n[FINAL]\nE A E", "TERRA", ["central", "central", "variação"]],
  ["refrão inteiro em outro ciclo", "G", "[VERSO]\nG C D G C D G C D G C D G\n[REFRAO]\nG D Em C G D Em C", "RAIZ", ["central", "segunda"]],
  ["vaivém I–vi numa Anos 60", "G", "[VERSO]\nG Em G Em\n[REFRAO]\nC D G Em C D G Em C D G", "ANOS 60", ["variação", "central"]],
  ["VI7 no lugar do vi", "A", "[VERSO]\nA F#m Bm E7 A F#m Bm E7\n[REFRAO]\nA F#7 Bm E7 A F#7 Bm E7", "QUADRADINHO", ["central", "central"]],
];
for (const [d, tom, txt, c, papeis] of CENTRAL) {
  const r = M.analisarMusica(txt, tom, cat), p = r.sections.map((s) => s.role);
  r.predominant_progression === c && JSON.stringify(p) === JSON.stringify(papeis) ? ok++ : falhas.push(`✗ central (${d}): esperado ${c} ${papeis}, veio ${r.predominant_progression} ${p} ${JSON.stringify(r.sections.map((s) => s.variation_name))}`);
}
for (const [desc, tom, txt, esp, mods] of CASOS) {
  const r = M.analisarMusica(txt.includes("[") ? txt : `[VERSO]\n${txt}`, tom, cat);
  const nomes = r.sections.map((s) => s.progression_name), e = Array.isArray(esp) ? esp : [esp];
  const bom = JSON.stringify(nomes) === JSON.stringify(e) && (!mods || JSON.stringify(r.sections.map((s) => s.modulated_key)) === JSON.stringify(mods));
  bom ? ok++ : falhas.push(`✗ ${desc}: esperado ${JSON.stringify(e)}${mods ? " tons " + JSON.stringify(mods) : ""}, veio ${JSON.stringify(nomes)} ${JSON.stringify(r.sections.map((s) => s.modulated_key))} (${r.sections.map((s) => s.skeleton).join(" / ")})`);
}
// letra nunca vira acorde
for (const l of ["E A DAMA DA NOITE QUE ESTAVA COMIGO", "DE MIM", "BEM VIVO", "EM MIM", "A FELICIDADE", "DE DA", "E DE REPENTE VI,", "E|--0--2--0--2-----|"]) {
  M.parseCifra("[X]\n" + l).length ? falhas.push(`✗ letra lida como acorde: "${l}"`) : ok++;
}
// repetições coladas no acorde e extensões entre parênteses
for (const [l, e] of [["Em-2X   Bm-2X   Am   B7", "Em Bm Am B7"], ["A---C(2X)", "A C"], ["C - 4x", "C"], ["(2x) G D", "G D"], ["D/F#-2X G", "D/F# G"], ["F7M(9/11) (2x) C", "F7M C"]]) {
  const v = (M.tokenizeChordLine(l) || []).map((c) => c.raw ?? c).join(" "); v === e ? ok++ : falhas.push(`✗ repetição "${l}": ${v}`);
}
// moda em escala duetada: só tablatura; cifra com solo em tablatura não é
const TAB = "[MODA]\n1|---5-5-7---\n2|---4-4-5---\n3|---------\n4|---2-2-0---\n5|---1-3-0---\nLETRA DA MODA";
M.ehEscalaDuetada(TAB) && !M.ehEscalaDuetada(TAB + "\nG      D7      G\nletra") ? ok++ : falhas.push("✗ escala duetada");
// o III maior (V/vi) está presente: não pode dizer "sem III"
for (const l of ["C E Am F C E Am F", "C E F Fm C E F Fm"]) {
  const v = M.analisarMusica("[VERSO]\n" + l, "C", cat).sections[0].variation_name; /sem/.test(v || "") ? falhas.push(`✗ "${l}": ${v}`) : ok++;
}
// I-iii-vi-IV não é EMOCIONAL (I-vi-iii-IV): outra ordem = outra progressão
{ const n = M.analisarMusica("[VERSO]\nC Em Am F C Em Am F", "C", cat).sections[0].progression_name; n === "NOSTÁLGICA" ? ok++ : falhas.push(`✗ nostálgica: ${n}`); }
// parseChord: qualidade
for (const [c, q, s] of [["C", "M", null], ["Am7", "m", "b7"], ["C7M", "M", "maj7"], ["AM", "m", null], ["Bm7b5", "hdim", "b7"], ["Bm7(b5)", "hdim", "b7"], ["C°", "dim", null], ["Cº", "dim", null], ["A#o", "dim", null], ["E4", "sus", null], ["D/F#", "M", null], ["G7/B", "M", "b7"], ["D9", "M", "b7"], ["C6", "M", "6"], ["A7(9)", "M", "b7"], ["E7/9", "M", "b7"], ["Dsus4", "sus", null], ["C5+", "aug", null], ["Am6", "m", "6"], ["Cmaj7", "M", "maj7"], ["Dadd9", "M", null], ["E7(b9)", "M", "b7"], ["A7sus4", "sus", "b7"]]) {
  const r = M.parseChord(c); r && r.quality === q && r.seventh === s ? ok++ : falhas.push(`✗ parseChord ${c}: ${r && r.quality}/${r && r.seventh}, esperado ${q}/${s}`);
}
// a análise não pode depender da altura: transposta 1 a 11 semitons, dá o mesmo resultado
const N = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], B = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const tr = (s, k) => s.replace(/[A-G][#b]?/g, (x) => N[(B[x[0]] + (x[1] === "#" ? 1 : x[1] === "b" ? 11 : 0) + k) % 12]);
for (const [desc, tom, txt] of CASOS.filter((c) => !/\[|\(|branco|EM|-|GD|b5/.test(c[2]))) {
  const sig = (k) => { const r = M.analisarMusica(`[VERSO]\n${tr(txt, k)}`, tr(tom, k), cat); return JSON.stringify(r.sections.map((s) => [s.degrees, s.progression_name])); };
  const b = sig(0); let igual = true; for (let k = 1; k < 12; k++) if (sig(k) !== b) igual = false;
  igual ? ok++ : falhas.push(`✗ muda ao transpor: ${desc}`);
}
console.log(falhas.join("\n")); console.log(`${ok} passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
