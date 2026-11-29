// "Usar sem internet": baixa para o aparelho a biblioteca (dados) e os
// arquivos (playbacks, PDFs de solo), para o app funcionar no show/sítio.
import { base44, supabase } from '@/api/base44Client';
import { guardarTabela } from '@/api/cacheOffline';
import { saveToLocal } from '@/components/utils/useOfflineDB';
import { Repertorios } from '@/lib/repertorioStore';

const AUDIO_CACHE = 'tropeiros-audio-v4';
const ARQ_CACHE = 'tropeiros-songs-v4';
const CHAVE_ESTADO = 'tropeiros_sem_internet';
const MB_POR_PLAYBACK = 2.4; // média dos playbacks AAC do app

// Tabelas da biblioteca → nome no banco e, se houver, a "store" das telas
const TABELAS = [
  { entidade: 'Song', tabela: 'song', store: 'songs', rotulo: 'Músicas e cifras' },
  { entidade: 'Chord', tabela: 'chord', store: 'chords', rotulo: 'Acordes' },
  { entidade: 'Rhythm', tabela: 'rhythm', rotulo: 'Ritmos' },
  { entidade: 'Progression', tabela: 'progression', store: 'progressions', rotulo: 'Progressões' },
  { entidade: 'Style', tabela: 'style', rotulo: 'Estilos' },
  { entidade: 'LearningPattern', tabela: 'learningpattern', store: 'learningPatterns', rotulo: 'Padrões' },
  { entidade: 'ReferenceLibrary', tabela: 'referencelibrary', rotulo: 'Referências' },
  { entidade: 'Partitura', tabela: 'partitura', rotulo: 'Partituras' },
  { entidade: 'Exercise', tabela: 'exercise', store: 'exercises', rotulo: 'Exercícios' },
];

export const temSuporte = () => typeof window !== 'undefined' && 'caches' in window && 'indexedDB' in window;

export function estado() {
  try { return JSON.parse(localStorage.getItem(CHAVE_ESTADO) || 'null'); } catch { return null; }
}
function gravarEstado(e) {
  try { localStorage.setItem(CHAVE_ESTADO, JSON.stringify({ ...(estado() || {}), ...e })); } catch { /* ignora */ }
}

// Pede ao navegador para não apagar o que foi baixado quando faltar espaço
export async function pedirGuardaPermanente() {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch { return false; }
}

export async function espacoUsado() {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usado: e.usage || 0, livre: Math.max(0, (e.quota || 0) - (e.usage || 0)) } : null;
  } catch { return null; }
}

// 1) Dados: todas as tabelas da biblioteca + repertórios
export async function baixarBiblioteca(aoProgredir = () => {}) {
  if (!navigator.onLine) throw new Error('Conecte-se à internet para baixar.');
  await pedirGuardaPermanente();
  let musicas = 0;
  const falhas = [];
  for (let i = 0; i < TABELAS.length; i++) {
    const t = TABELAS[i];
    aoProgredir({ etapa: t.rotulo, feito: i, total: TABELAS.length + 1 });
    try {
      const linhas = await base44.fetchAllRecords(t.entidade);
      await guardarTabela(t.tabela, linhas);
      if (t.store) await saveToLocal(t.store, linhas);
      if (t.entidade === 'Song') musicas = linhas.length;
    } catch {
      falhas.push(t.rotulo); // ex.: tabela restrita para visitante — segue com as outras
    }
  }
  aoProgredir({ etapa: 'Repertórios', feito: TABELAS.length, total: TABELAS.length + 1 });
  try {
    const reps = await Repertorios.list('-created_date');
    await saveToLocal('setlists', reps);
    const { data } = await supabase.auth.getSession();
    if (data.session) await guardarTabela('setlist', reps);
  } catch { falhas.push('Repertórios'); }
  if (!musicas) throw new Error('Não foi possível baixar as músicas. Tente de novo.');
  gravarEstado({ ativo: true, dadosEm: new Date().toISOString(), musicas });
  aoProgredir({ etapa: 'Pronto', feito: TABELAS.length + 1, total: TABELAS.length + 1 });
  return { musicas, falhas };
}

// Atualiza os dados em segundo plano (quem já ativou), no máximo a cada 12 h
export async function atualizarSeNecessario() {
  const e = estado();
  if (!e?.ativo || !navigator.onLine) return;
  if (e.dadosEm && Date.now() - new Date(e.dadosEm).getTime() < 12 * 3600 * 1000) return;
  try { await baixarBiblioteca(); } catch { /* tenta na próxima */ }
}

// 2) Arquivos de cada música
const http = (u) => typeof u === 'string' && /^https?:\/\//.test(u);
const ehAudio = (u) => /\.(mp3|wav|ogg|m4a|aac|flac|mid|midi)(\?|$)/i.test(u);

export function arquivosDaMusica(m, { soPlayback = false } = {}) {
  const lista = [m?.playback_url, m?.audio_url];
  if (!soPlayback) lista.push(m?.solo_pdf_url, m?.solo_image_url);
  return [...new Set(lista.filter(http))];
}

const cacheDe = (u) => caches.open(ehAudio(u) ? AUDIO_CACHE : ARQ_CACHE);

export async function arquivoSalvo(url) {
  if (!temSuporte() || !http(url)) return false;
  return !!(await (await cacheDe(url)).match(url));
}

// Quantas músicas da lista já têm o playback no aparelho
export async function contarPlaybacks(musicas) {
  const comPlayback = (musicas || []).filter((m) => http(m.playback_url));
  if (!temSuporte()) return { total: comPlayback.length, salvos: 0 };
  const cache = await caches.open(AUDIO_CACHE);
  let salvos = 0;
  for (const m of comPlayback) if (await cache.match(m.playback_url)) salvos++;
  return { total: comPlayback.length, salvos };
}

export const estimativaMB = (qtdPlaybacks) => Math.round(qtdPlaybacks * MB_POR_PLAYBACK);

// Baixa os arquivos das músicas (3 de cada vez). Pode cancelar com cancelar.atual = true
export async function baixarArquivos(musicas, aoProgredir = () => {}, cancelar = { atual: false }) {
  if (!temSuporte()) throw new Error('Este navegador não permite guardar arquivos.');
  if (!navigator.onLine) throw new Error('Conecte-se à internet para baixar.');
  await pedirGuardaPermanente();
  const urls = [...new Set((musicas || []).flatMap((m) => arquivosDaMusica(m)))];
  let feito = 0; let novos = 0; let falhas = 0;
  const fila = [...urls];
  const trabalhar = async () => {
    while (fila.length && !cancelar.atual) {
      const u = fila.shift();
      try {
        const cache = await cacheDe(u);
        if (!(await cache.match(u))) {
          const r = await fetch(u, { mode: 'cors', cache: 'no-store' });
          if (r.ok && r.status === 200) { await cache.put(u, r); novos++; } else falhas++;
        }
      } catch (e) {
        falhas++;
        if (e?.name === 'QuotaExceededError') { cancelar.atual = true; throw new Error('Acabou o espaço no aparelho.'); }
      }
      feito++;
      aoProgredir({ feito, total: urls.length });
    }
  };
  await Promise.all([trabalhar(), trabalhar(), trabalhar()]);
  gravarEstado({ arquivosEm: new Date().toISOString() });
  return { total: urls.length, novos, falhas, cancelado: cancelar.atual };
}

// Apaga do aparelho os arquivos baixados (dados continuam)
export async function apagarArquivos() {
  if (!temSuporte()) return;
  await Promise.all([caches.delete(AUDIO_CACHE), caches.delete(ARQ_CACHE)]);
  gravarEstado({ arquivosEm: null });
}
