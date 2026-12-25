// Reanálise de progressões com o Motor Harmônico (src/lib/motorHarmonico.js).
// Determinístico, roda no navegador, não usa IA nem créditos.
import { analisarMusica, catalogoDoApp, ehEscalaDuetada } from "@/lib/motorHarmonico";

export const MOTOR_VERSION = "motorHarmonico 2.3.2";

export const isSertaneja = (song) => String(song?.genre_style || "").startsWith("sertanejo_");

const slim = (arr, keys) => (arr || []).map((o) => {
  const out = {};
  keys.forEach((k) => { if (o[k] !== undefined) out[k] = o[k]; });
  return out;
});

// Analisa UMA música e devolve { updates } pronto para Song.update, ou { skipped, reason }.
// registros = lista da entidade Progression (catálogo do app).
export function analisarComMotor(song, registros, opts = {}) {
  if (!song?.cifra_text || !song.cifra_text.trim()) return { skipped: true, reason: "Sem cifra" };
  if (ehEscalaDuetada(song.cifra_text)) {
    // moda de viola em escala duetada: não tem acordes, logo não tem progressão (e isso não é pendência)
    const updates = {
      progressions: [], predominant_progression: null, predominant_progression_pattern: null, analysis_warnings: [],
      analysis_date: new Date().toISOString(), analysis_engine: MOTOR_VERSION, analise_manual: false, escala_duetada: true,
    };
    if (!song.analysis_engine && song.progressions?.length && !song.progressions_backup?.length) updates.progressions_backup = song.progressions;
    return { updates, warnings: [] };
  }
  const res = analisarMusica(song.cifra_text, song.main_key, registros?.length ? catalogoDoApp(registros) : undefined, opts);
  if (!res.ok) return { skipped: true, reason: res.warnings?.[0] || "Cifra sem acordes reconhecíveis" };

  const progressions = res.sections.map((s) => ({
    section: s.section,
    chords: s.chords,
    pattern: s.pattern,
    progression_name: s.progression_name,
    variation_name: s.variation_name,
    key: s.key,
    modulated_key: s.modulated_key,
    notes: s.notes,
    degrees: s.degrees,
    skeleton: s.skeleton,
    functions: slim(s.functions, ["chord", "degree", "func", "role"]),
    preparations: slim(s.preparations, ["type", "chords", "degrees", "target", "text"]),
    lines: slim(s.lines, ["type", "kind", "voice", "chords", "text"]),
    borrowed: slim(s.borrowed, ["chord", "degree", "text"]),
    cadences: slim(s.cadences, ["type", "text"]),
    coverage: s.coverage, // parte dos graus explicada pelas progressões (0 a 1)
    role: s.role, // central | variação | segunda | null (acorde único)
    confidence: s.confidence, // alta | média | baixa | fora do catálogo | null (acorde único)
    cell: s.cell, // ciclo que se repete, quando está fora do catálogo
    regions: s.regions, // trechos de tom dentro da seção
    all_progressions: slim(s.progressions, ["name", "variation", "segment", "start", "end"]),
  }));

  const updates = {
    progressions,
    predominant_progression: res.predominant_progression,
    predominant_progression_pattern: res.predominant_progression_pattern,
    analysis_warnings: res.warnings || [],
    analysis_date: new Date().toISOString(),
    analysis_engine: MOTOR_VERSION,
    escala_duetada: false,
    analise_manual: false, // vira true quando alguém corrige a progressão à mão
  };
  // Backup da análise ANTERIOR AO MOTOR (só se a música nunca passou pelo motor e ainda não tem backup)
  const hasBackup = Array.isArray(song.progressions_backup) && song.progressions_backup.length > 0;
  if (!hasBackup && !song.analysis_engine && Array.isArray(song.progressions) && song.progressions.length > 0) {
    updates.progressions_backup = song.progressions;
  }
  return { updates, warnings: res.warnings || [] };
}

// Refaz a análise de UMA seção quando os acordes dela são corrigidos à mão.
export function analisarSecao(prog, chords, registros, central) {
  const r = analisarComMotor({ cifra_text: `[${prog.section || "Seção"}]\n${chords.join(" ")}`, main_key: prog.modulated_key || prog.key, progressions: [] }, registros, { central });
  const nova = r.skipped ? null : r.updates.progressions[0];
  return nova ? { ...nova, section: prog.section, key: prog.key, modulated_key: nova.modulated_key || prog.modulated_key || null } : null;
}

// A análise gravada está atrás do motor atual? (correção feita à mão nunca é refeita sozinha)
export const analiseDesatualizada = (song) => !!song && song.analysis_engine !== MOTOR_VERSION
  && !song.analise_manual && !!String(song.cifra_text || "").trim();

// Ao SALVAR a cifra ou o tom, as progressões são refeitas na mesma gravação: nunca ficam as da cifra antiga.
export function comProgressoesEmDia(song, dados, registros) {
  const mudou = (campo) => dados[campo] !== undefined && dados[campo] !== song?.[campo];
  if (!mudou("cifra_text") && !mudou("main_key")) return dados;
  try {
    const r = analisarComMotor({ ...song, ...dados }, registros);
    return r.skipped ? dados : { ...dados, ...r.updates };
  } catch (e) {
    console.warn("Motor harmônico não aplicado:", e);
    return dados;
  }
}

// Depois de uma melhoria no motor, refaz sozinho as análises antigas (administrador, uma vez por versão).
export async function atualizarAnalisesAntigas(base44) {
  const CHAVE = "tropeiros.motorAplicado";
  try { if (localStorage.getItem(CHAVE) === MOTOR_VERSION) return 0; } catch { /* sem armazenamento */ }
  const [songs, registros] = await Promise.all([base44.fetchAllSongs(), base44.entities.Progression.list()]);
  if (!registros?.length) return 0;
  let feitas = 0;
  const fila = songs.filter(analiseDesatualizada);
  // de 6 em 6: gravação em paralelo termina bem antes de o celular apagar a tela
  for (let i = 0; i < fila.length; i += 6) {
    await Promise.all(fila.slice(i, i + 6).map(async (song) => {
      const r = analisarComMotor(song, registros);
      if (r.skipped) return;
      await salvarComRetry(() => base44.entities.Song.update(song.id, r.updates));
      feitas++;
    }));
    await pausa(20);
  }
  try { localStorage.setItem(CHAVE, MOTOR_VERSION); } catch { /* sem armazenamento */ }
  return feitas;
}

// Músicas que estão sendo CRIADAS: se a cifra tem acordes, as progressões vêm do motor
// (mesma leitura do resto do app). Sem cifra legível, devolve os dados como vieram.
export function comMotor(songData, registros) {
  try {
    const r = analisarComMotor({ ...songData, progressions: [], progressions_backup: [] }, registros);
    return r.skipped ? songData : { ...songData, ...r.updates };
  } catch (e) {
    console.warn("Motor harmônico não aplicado:", e);
    return songData;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Grava com novas tentativas: o Base44 recusa gravações muito seguidas (limite de taxa).
// Tenta até 6 vezes, esperando 1s, 2s, 4s, 8s, 16s.
export async function salvarComRetry(fn, tentativas = 6) {
  let ultimoErro;
  for (let i = 0; i < tentativas; i++) {
    try {
      return await fn();
    } catch (e) {
      ultimoErro = e;
      await sleep(1000 * Math.pow(2, i));
    }
  }
  throw ultimoErro;
}

export const pausa = sleep;
