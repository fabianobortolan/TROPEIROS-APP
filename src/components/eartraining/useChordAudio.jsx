import { useRef, useCallback } from 'react';
import { vozesViola, paraMidi, batida, tocar, pararSom } from '@/lib/somViola';

// ─────────────────────────────────────────────────────────────────
//  SISTEMA DE CÁLCULO DE NOTAS POR INTERVALOS CROMÁTICOS
//  Constrói qualquer acorde a partir da nota raiz + fórmula de semitons
// ─────────────────────────────────────────────────────────────────

// Mapeamento cromatico: nota → índice (0 = C)
const NOTE_INDEX = {
  'C': 0, 'C#': 1, 'Db': 1,
  'D': 2, 'D#': 3, 'Eb': 3,
  'E': 4,
  'F': 5, 'F#': 6, 'Gb': 6,
  'G': 7, 'G#': 8, 'Ab': 8,
  'A': 9, 'A#': 10, 'Bb': 10,
  'B': 11,
};

// Nome "limpo" para exibição (prefere bemol nos nomes enarmônicos)
const INDEX_TO_NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Fórmulas de acordes: semitons a partir da raiz
// Formato: [semitons_desde_raiz, ...]
const CHORD_FORMULAS = {
  // ── Tríades ──────────────────────────────────────────────────
  '':      [0, 4, 7],          // maior         (C)
  'm':     [0, 3, 7],          // menor         (Cm)
  'dim':   [0, 3, 6],          // diminuto      (Cdim)
  'aug':   [0, 4, 8],          // aumentado     (Caug)
  'sus2':  [0, 2, 7],          // sus2          (Csus2)
  'sus4':  [0, 5, 7],          // sus4          (Csus4)
  '5':     [0, 7],             // power chord   (C5)

  // ── Quatro notas (7as) ────────────────────────────────────────
  '7':     [0, 4, 7, 10],      // dominante 7   (C7)
  'maj7':  [0, 4, 7, 11],      // maior 7       (Cmaj7)
  'M7':    [0, 4, 7, 11],      // maior 7       (CM7)
  'm7':    [0, 3, 7, 10],      // menor 7       (Cm7)
  'mM7':   [0, 3, 7, 11],      // menor maior 7 (CmM7)
  'dim7':  [0, 3, 6, 9],       // diminuto 7    (Cdim7)
  'm7b5':  [0, 3, 6, 10],      // meio-dim      (Cm7b5)
  'ø':     [0, 3, 6, 10],      // meio-dim      (Cø)
  'aug7':  [0, 4, 8, 10],      // aumentado 7   (Caug7)
  '7sus4': [0, 5, 7, 10],      // 7 sus4        (C7sus4)

  // ── Extensões ─────────────────────────────────────────────────
  '9':     [0, 4, 7, 10, 14],  // dominante 9   (C9)
  'maj9':  [0, 4, 7, 11, 14],  // maior 9       (Cmaj9)
  'm9':    [0, 3, 7, 10, 14],  // menor 9       (Cm9)
  '6':     [0, 4, 7, 9],       // maior 6       (C6)
  'm6':    [0, 3, 7, 9],       // menor 6       (Cm6)
  '11':    [0, 4, 7, 10, 14, 17],
  '13':    [0, 4, 7, 10, 14, 21],
  'add9':  [0, 4, 7, 14],      // add9 (sem 7)
  'add11': [0, 4, 7, 17],
};

/**
 * Parseia um nome de acorde (ex: "F#m7", "Bb7", "Dmaj7") e retorna { root, quality }
 */
function parseChord(chordName) {
  if (!chordName) return { root: 'C', quality: '' };

  // Remove variação de baixo (ex: G/B → G)
  const name = chordName.trim().replace(/\/.*$/, '').trim();

  // Identifica a nota raiz: 1 ou 2 caracteres (ex: F#, Bb, C)
  const rootMatch = name.match(/^([A-G][#b]?)/);
  if (!rootMatch) return { root: 'C', quality: '' };

  const root = rootMatch[1];
  const quality = name.slice(root.length);

  return { root, quality };
}

/**
 * Converte índice cromático + oitava para nome de nota Tone.js
 * Ex: (0, 4) → "C4", (1, 4) → "C#4"
 */
function indexToToneNote(index, octave) {
  const noteIdx = ((index % 12) + 12) % 12;
  return `${INDEX_TO_NOTE[noteIdx]}${octave}`;
}

/**
 * Calcula as notas reais de um acorde a partir do nome.
 * Retorna array no formato Tone.js: ["C3", "E4", "G4"]
 *
 * Voicing: baixo na oitava 3, harmonia na oitava 4 (com wrap automático)
 */
export function buildChordNotes(chordName) {
  const { root, quality } = parseChord(chordName);

  const rootIndex = NOTE_INDEX[root];
  if (rootIndex === undefined) return ['C3', 'E4', 'G4'];

  // Pega a fórmula — tenta exata, depois fallback gradual
  const formula = CHORD_FORMULAS[quality]
    ?? CHORD_FORMULAS[quality.replace(/^m/, 'm')] // normaliza
    ?? CHORD_FORMULAS[''];                         // fallback: maior

  // Constrói o voicing: [baixo (oitava 3), notas harmônicas (oitava 4+)]
  const notes = [];
  let prevMidi = -1;

  formula.forEach((semitones, i) => {
    const noteIdx = (rootIndex + semitones) % 12;
    let octave = i === 0 ? 3 : 4; // baixo na 3, resto na 4

    // Garante que cada nota seja mais aguda que a anterior (voicing aberto)
    const midi = octave * 12 + noteIdx;
    if (midi <= prevMidi) {
      octave += 1;
    }
    prevMidi = octave * 12 + noteIdx;

    notes.push(indexToToneNote(noteIdx, octave));
  });

  return notes;
}

// ─────────────────────────────────────────────────────────────────
//  HOOK DE ÁUDIO
// ─────────────────────────────────────────────────────────────────

// Eventos de uma progressão em som de viola: batida para baixo no 1º tempo de
// cada acorde e batidas mais leves (cordas agudas) nos demais tempos.
function eventosProgressao(chords, bpm, beatsPerMeasure, inicio = 0.15) {
  const seg = 60 / bpm;
  const ev = [];
  chords.forEach((chord, i) => {
    const vozes = vozesViola(chord) || buildChordNotes(chord).map((n) => ({ midi: paraMidi(n) }));
    const t0 = inicio + i * beatsPerMeasure * seg;
    ev.push(...batida(vozes, t0));
    const agudas = vozes.slice(-3);
    for (let b = 1; b < beatsPerMeasure; b++) ev.push(...batida([...agudas].reverse(), t0 + b * seg, 0.025));
  });
  return ev;
}

export function useChordAudio() {
  const playerRef = useRef(null);

  /**
   * Toca uma progressão com som de viola (acordes nos desenhos reais da viola).
   */
  const playProgression = useCallback(async (chords, bpm = 80, beatsPerMeasure = 2) => {
    if (playerRef.current) { playerRef.current.pause(); playerRef.current = null; }
    tocar(eventosProgressao(chords, bpm, beatsPerMeasure));
  }, []);

  /**
   * Toca o playback da música + acordes (viola) sincronizados
   */
  const playWithPlayback = useCallback(async (playbackUrl, chords, bpm = 80, beatsPerMeasure = 4) => {
    stopAll();
    const audio = new Audio(playbackUrl);
    audio.volume = 0.75;
    audio.crossOrigin = 'anonymous';
    playerRef.current = audio;

    await new Promise((resolve) => {
      audio.addEventListener('canplay', resolve, { once: true });
      audio.addEventListener('error', resolve, { once: true });
      audio.load();
    });

    audio.play().catch(() => {});
    tocar(eventosProgressao(chords, bpm, beatsPerMeasure, 0.2));
    return (chords.length * beatsPerMeasure * (60 / bpm) + 0.5) * 1000;
  }, []);

  const getProgressionDuration = useCallback((chords, bpm = 80, beatsPerMeasure = 2) => {
    const beatDuration = 60 / bpm;
    const chordDuration = beatDuration * beatsPerMeasure;
    return (chords.length * chordDuration + 0.15 + 1.8) * 1000; // + início + "cauda" do som
  }, []);

  const getPlaybackDuration = useCallback((chords, bpm = 80, beatsPerMeasure = 4) => {
    const beatDuration = 60 / bpm;
    const chordDuration = beatDuration * beatsPerMeasure;
    return (chords.length * chordDuration + 0.5) * 1000;
  }, []);

  const stopAll = useCallback(() => {
    pararSom();
    if (playerRef.current) {
      playerRef.current.pause();
      playerRef.current.currentTime = 0;
      playerRef.current = null;
    }
  }, []);

  const stop = stopAll;

  return { playProgression, playWithPlayback, stop, stopAll, getProgressionDuration, getPlaybackDuration, buildChordNotes };
}
