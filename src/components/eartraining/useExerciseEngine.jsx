import { useMemo } from 'react';

function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function getDifficulty(chords) {
  if (chords.length <= 3) return 'facil';
  if (chords.length <= 5) return 'medio';
  return 'dificil';
}

// Detecta se uma linha é só de acordes (formato cifra: "B F#7 E" acima da letra)
function isChordOnlyLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  // Tablatura
  if (/^[eBGDAe]\|/.test(trimmed)) return true;
  // Símbolos de repetição/compasso (%, |, -, x2, (2x), ...) não contam como letra
  const neutro = /^(%+|\|+|-+|\.+|x\d+|\(?\d+x\)?|\(?x\d+\)?|:\|\|?|\|\|?:)$/i;
  const tokens = trimmed.split(/\s+/).filter(t => !neutro.test(t));
  if (tokens.length === 0) return true;
  // Token de acorde: começa com A-G, pode ter #/b, sufixo m/maj/dim/aug/sus/add, número, baixo
  const chordRegex = /^[A-G][#b]?(m|maj|min|dim|aug|sus|add|°|ø|7M)?(\d{0,2})(M)?(\/[A-G][#b]?)?(\(.*\))?$/;
  const chordCount = tokens.filter(t => chordRegex.test(t)).length;
  return chordCount / tokens.length >= 0.65;
}

// Extrai letra real da cifra para uma seção
// Formato típico: linha de acordes (B  F#7  E) acima da linha de letra (CAPA DE REVISTA)
function extractLyricSnippet(cifraText, sectionName) {
  if (!cifraText) return null;

  const lines = cifraText.split('\n');
  const sectionLower = sectionName?.toLowerCase()?.trim() || '';

  // Localiza o início da seção (busca tolerante: contém qualquer palavra da seção)
  let startIdx = -1;
  const sectionWords = sectionLower.split(/[\s_\-]+/).filter(w => w.length > 2);

  if (sectionWords.length > 0) {
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim().toLowerCase();
      if (
        (t.startsWith('[') && sectionWords.some(w => t.includes(w))) ||
        (sectionWords.some(w => new RegExp('^' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\d]*$').test(t)))
      ) {
        startIdx = i + 1;
        break;
      }
    }
  }

  // Fallback: primeiro cabeçalho que não seja intro/intro
  if (startIdx === -1) {
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim().toLowerCase();
      if (/^\[.+\]/i.test(t) && !t.includes('intro')) { startIdx = i + 1; break; }
    }
  }
  // Último fallback: qualquer cabeçalho
  if (startIdx === -1) {
    for (let i = 0; i < lines.length; i++) {
      if (/^\[.+\]/i.test(lines[i].trim())) { startIdx = i + 1; break; }
    }
  }
  if (startIdx === -1) startIdx = 0;

  const lyricLines = [];
  for (let i = startIdx; i < lines.length && lyricLines.length < 4; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // Para ao encontrar nova seção
    if (/^\[.+\]/i.test(trimmed) && i > startIdx) break;
    if (/^\[.+\]/i.test(trimmed)) continue;

    // Pula tablaturas e linhas só de acordes
    if (/^[eBGDAe]\|/.test(trimmed)) continue;
    if (isChordOnlyLine(trimmed)) continue;

    // Tem texto de letra — limpa possíveis acordes inline
    const cleaned = trimmed
      .replace(/\([A-G][#b]?[^)]{0,8}\)/g, '')
      .replace(/\[[A-G][#b]?[^\]]{0,8}\]/g, '')
      .trim();

    if (cleaned.length > 3) lyricLines.push(cleaned);
  }

  return lyricLines.length > 0 ? lyricLines.slice(0, 3).join('\n') : null;
}

// Nome "normalizado" (sem acento/maiúsculas) para comparar grafias diferentes
export const chaveNome = (n) => (n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
const chavePadrao = (p) => (p || '').replace(/[\s–—-]+/g, '-').trim().toUpperCase();

// Grafia oficial = a do catálogo de Progressões (se existir)
function grafiaOficial(progressions) {
  const m = new Map();
  progressions?.forEach(p => { if (p.name) m.set(chaveNome(p.name), p.name); });
  return (n) => m.get(chaveNome(n)) || (n || '').trim();
}

// Extrai exercícios das músicas
function extractFromSongs(songs, oficial) {
  const porNome = new Map(); // nome normalizado -> exercícios
  songs.forEach(song => {
    if (!song.progressions?.length) return;
    song.progressions.forEach((prog, i) => {
      if (!prog.chords?.length || prog.chords.length < 2) return;
      const name = oficial((prog.progression_name || '').trim());
      if (!name) return;
      const lyricSnippet = extractLyricSnippet(song.cifra_text, prog.section);
      const ex = {
        id: `song-${song.id}-${prog.section}-${i}`,
        chords: prog.chords,
        key: prog.key || song.main_key || 'C',
        section: prog.section,
        songTitle: song.title,
        songArtist: song.artist,
        progressionName: name,
        pattern: prog.pattern || prog.notes || '',
        bpm: song.tempo || 80,
        beatsPerMeasure: song.beats_per_measure || 4,
        playbackUrl: song.playback_url || null,
        difficulty: getDifficulty(prog.chords),
        sourceType: 'song',
        correctAnswer: name,
        lyricSnippet,
      };
      const k = chaveNome(name);
      if (!porNome.has(k)) porNome.set(k, []);
      porNome.get(k).push(ex);
    });
  });

  // Ordem equilibrada: alterna entre as progressões (uma de cada vez), para que
  // a resposta não seja quase sempre "Raiz" ou "Terra" (chutar não compensa)
  const filas = shuffleArray([...porNome.values()].map(l => shuffleArray(l)));
  const out = [];
  let resta = true;
  while (resta) {
    resta = false;
    for (const f of shuffleArray(filas)) {
      if (f.length) { out.push(f.shift()); resta = true; }
    }
  }
  return out;
}

export function useExerciseEngine(songs, progressions) {
  const oficial = useMemo(() => grafiaOficial(progressions), [progressions]);

  const allExercises = useMemo(() => {
    return extractFromSongs(songs || [], oficial);
  }, [songs, oficial]);

  // Pool de distratores: nomes únicos (sem repetir grafias) do catálogo + músicas
  const progressionPool = useMemo(() => {
    const pool = new Map();
    progressions?.forEach(p => {
      if (p.name) pool.set(chaveNome(p.name), { progressionName: p.name, pattern: p.pattern || '' });
    });
    songs?.forEach(song => {
      song.progressions?.forEach(prog => {
        const name = oficial((prog.progression_name || '').trim());
        if (name && !pool.has(chaveNome(name))) {
          pool.set(chaveNome(name), { progressionName: name, pattern: prog.pattern || prog.notes || '' });
        }
      });
    });
    return [...pool.values()];
  }, [progressions, songs, oficial]);

  function generateOptions(exercise, count = 4) {
    const correctName = exercise.correctAnswer;
    const kCorreta = chaveNome(correctName);
    const padraoCorreto = chavePadrao(progressionPool.find(p => chaveNome(p.progressionName) === kCorreta)?.pattern);

    const correct = {
      value: correctName,
      progressionName: correctName,
      pattern: exercise.pattern || '',
    };

    // Distratores: outros nomes, nunca a mesma progressão com outra grafia
    // nem uma progressão de padrão idêntico (seriam duas respostas certas)
    const candidates = progressionPool.filter(p =>
      chaveNome(p.progressionName) !== kCorreta &&
      !(padraoCorreto && padraoCorreto !== 'N/A' && chavePadrao(p.pattern) === padraoCorreto));
    const distractors = shuffleArray(candidates).slice(0, count - 1);

    return shuffleArray([
      correct,
      ...distractors.map(d => ({ value: d.progressionName, progressionName: d.progressionName, pattern: d.pattern })),
    ]);
  }

  return { allExercises, generateOptions };
}
