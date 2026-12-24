import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Play, Volume2, Home, ChevronRight, RefreshCw, Shuffle, Ear } from 'lucide-react';
import { tocar, batida, vozesViola, pararSom } from '@/lib/somViola';
import { nomeDoTom } from '@/lib/montadorHarmonia';
import { ETAPAS, SENSACOES, musicasDaEtapa, acordeDoGrau, opcoesDaCasa, corrigirToques } from '@/lib/ouvido';
import TRECHOS from '@/data/ouvidoTrechos.json';

// "Tocar de ouvido": sobre a GRAVAÇÃO da música (playback), com a cifra escondida, o aluno
//   1) acha a casa (o tom);
//   2) percebe as trocas: na etapa 1 marca a hora em que mudou; nas outras, diz para onde foi;
//   3) toca junto e depois leva o mesmo caminho para outro tom.
const SEG = 1.7; // segundos por acorde quando quem toca é a viola do app
const CHAVE = 'tropeiros_ouvido_v1';
const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE) || '{}'); } catch { return {}; } };
const sorteia = (l) => l[Math.floor(Math.random() * l.length)];
const embaralha = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

const COR = { I: '#2F7D4F', IV: '#2B6CB0', V: '#C2410C', vi: '#6B7F3A', ii: '#6D4AA8' };

function Botao({ grau, onClick, disabled, marca, acorde }) {
  const s = SENSACOES[grau];
  return (
    <button onClick={onClick} disabled={disabled}
      className={`rounded-xl px-2 py-3 text-white font-bold text-left border-2 border-white/10 ${marca === 'certo' ? 'ring-4 ring-green-400' : marca === 'errado' ? 'ring-4 ring-red-500 opacity-70' : ''}`}
      style={{ background: COR[grau] }}>
      <span className="block text-base leading-tight">{s.nome}</span>
      <span className="block text-xs font-semibold text-white/80">{grau}{acorde ? ` · ${acorde}` : ''}</span>
    </button>
  );
}

export default function TocarDeOuvido({ songs, onBack }) {
  const [etapaId, setEtapaId] = useState(1);
  const etapa = ETAPAS.find((e) => e.id === etapaId);
  const lista = useMemo(() => musicasDaEtapa(songs, etapa, TRECHOS), [songs, etapa]);
  const [pagina, setPagina] = useState(0);
  const [treino, setTreino] = useState(null); // { song, trecho, tonica, graus, opcoes }
  const [fase, setFase] = useState('casa'); // casa | trocas | fim
  const [respCasa, setRespCasa] = useState([]); // tentativas
  const [i, setI] = useState(1); // acorde em questão (o 1º é dado: é a casa)
  const [respostas, setRespostas] = useState([]); // { certo, dado, ok, quando? }
  const [gravacao, setGravacao] = useState('parada'); // parada | carregando | tocando | erro
  const [toques, setToques] = useState([]); // etapa 1: { g, t }
  const [modo, setModo] = useState(null); // etapa 3: 'maior' | 'menor' escolhido
  const [aceso, setAceso] = useState(-1);
  const [tomFinal, setTomFinal] = useState(0);
  const [hist, setHist] = useState(ler);
  const timers = useRef([]);
  const audio = useRef(null);
  const relogio = useRef(null);
  const toquesRef = useRef([]);

  const limpar = useCallback(() => { timers.current.forEach(clearTimeout); timers.current = []; pararSom(); clearInterval(relogio.current); audio.current?.pause(); setGravacao((g) => (g === 'erro' ? g : 'parada')); setAceso(-1); }, []);
  useEffect(() => limpar, [limpar]);

  // toca uma lista de graus num tom, na viola do app, acendendo o quadro correspondente
  const tocarGraus = useCallback((graus, tonica, acender) => {
    limpar();
    const ev = [];
    graus.forEach((g, k) => {
      const v = vozesViola(acordeDoGrau(tonica, g)) || [];
      const t = 0.08 + k * SEG;
      ev.push(...batida(v, t), ...batida(v, t + SEG / 2));
      timers.current.push(setTimeout(() => setAceso(acender ? acender(k) : k), t * 1000));
    });
    timers.current.push(setTimeout(() => setAceso(-1), (0.08 + graus.length * SEG) * 1000));
    tocar(ev);
  }, [limpar]);

  // toca um pedaço da gravação, acendendo o acorde que está soando
  const tocarGravacao = useCallback((t, de, ate, aoFim) => {
    limpar();
    const url = t.song.playback_url;
    if (!audio.current || audio.current.dataset.url !== url) { audio.current = new Audio(url); audio.current.dataset.url = url; audio.current.preload = 'auto'; }
    const a = audio.current;
    setGravacao('carregando');
    const comeca = () => {
      // gravação fora do padrão (d = desvio em semitons): corrige a afinação para casar com a viola do app
      a.preservesPitch = false; a.webkitPreservesPitch = false;
      a.playbackRate = 2 ** (-(t.trecho.d || 0) / 12);
      a.currentTime = de;
      a.play().then(() => {
        setGravacao('tocando');
        clearInterval(relogio.current);
        relogio.current = setInterval(() => {
          const x = a.currentTime;
          let k = -1; t.trecho.c.forEach((c, n) => { if (x >= c - 0.05) k = n; });
          setAceso(k);
          if (x >= ate || a.ended) { limpar(); aoFim?.(); }
        }, 50);
      }).catch(() => setGravacao('erro'));
    };
    a.onerror = () => { clearInterval(relogio.current); setGravacao('erro'); };
    if (a.readyState >= 1) comeca(); else { a.onloadedmetadata = comeca; a.load(); }
  }, [limpar]);

  const ouvirTrecho = (t = treino, aoFim) => tocarGravacao(t, t.trecho.c[0], t.trecho.f, aoFim);

  const abrir = (item) => {
    const { t: tonica, g: graus } = item.trecho;
    const t = { ...item, tonica, graus, opcoes: embaralha(opcoesDaCasa(graus)) };
    setTreino(t); setFase('casa'); setRespCasa([]); setI(1); setRespostas([]); setModo(null); setToques([]); setGravacao('parada');
    window.scrollTo?.(0, 0);
    ouvirTrecho(t);
  };

  // do fim do acorde anterior até o meio do novo: a troca bem no meio do que se ouve
  const tocarTroca = (k = i) => {
    const { c, f } = treino.trecho;
    tocarGravacao(treino, Math.max(c[k - 1], c[k] - 3.5), Math.min(c[k + 1] ?? f, c[k] + 4));
  };

  const irParaTrocas = () => { setFase('trocas'); limpar(); if (etapaId > 1) tocarTroca(1); };

  // etapa 1: a gravação corre e o aluno toca no acorde na hora em que ouve a troca
  const comecarToques = () => {
    toquesRef.current = []; setToques([]); setRespostas([]);
    ouvirTrecho(treino, () => setRespostas(corrigirToques(treino.trecho, toquesRef.current)));
  };
  const marcar = (g) => {
    if (gravacao !== 'tocando') return;
    toquesRef.current = [...toquesRef.current, { g, t: audio.current.currentTime }];
    setToques(toquesRef.current);
  };

  const terminar = (rs) => {
    const certas = rs.filter((r) => r.ok).length;
    const novo = { ...hist, graus: { ...(hist.graus || {}) }, musicas: { ...(hist.musicas || {}) } };
    rs.forEach((r) => { const g = novo.graus[r.certo] || { c: 0, t: 0, conf: {} }; novo.graus[r.certo] = { c: g.c + (r.ok ? 1 : 0), t: g.t + 1, conf: r.ok || !r.dado || r.dado === r.certo ? g.conf : { ...g.conf, [r.dado]: (g.conf?.[r.dado] || 0) + 1 } }; });
    novo.musicas[`${etapaId}:${treino.song.id}`] = Math.round((certas / rs.length) * 100);
    setHist(novo);
    try { localStorage.setItem(CHAVE, JSON.stringify(novo)); } catch { /* sem espaço */ }
    limpar(); setTomFinal(treino.tonica); setFase('fim');
  };

  const avancar = (rs) => {
    setModo(null);
    if (i + 1 >= treino.graus.length) { terminar(rs); return; }
    setI(i + 1);
    tocarTroca(i + 1);
  };

  const responder = (g) => {
    if (respostas.length >= i) return;
    const certo = treino.graus[i];
    const rs = [...respostas, { certo, dado: g, ok: g === certo }];
    setRespostas(rs);
    if (g === certo) timers.current.push(setTimeout(() => avancar(rs), 1100));
  };

  const voltar = () => { limpar(); if (treino) setTreino(null); else onBack(); };

  const cabecalho = (titulo, sub) => (
    <div className="flex items-center gap-3">
      <button onClick={voltar} className="p-2.5 rounded-lg bg-stone-800 hover:bg-stone-700" aria-label="Voltar"><ArrowLeft className="w-5 h-5" /></button>
      <div className="min-w-0"><h2 className="text-xl font-bold text-[#D4AF37] truncate">{titulo}</h2><p className="text-sm text-stone-300">{sub}</p></div>
    </div>
  );

  // ─────────────────────────────── lista de músicas
  if (!treino) {
    const visiveis = lista.slice(pagina * 5, pagina * 5 + 5);
    const fracos = Object.entries(hist.graus || {}).filter(([, s]) => s.t >= 4 && s.c < s.t)
      .map(([g, s]) => ({ g, pct: Math.round((s.c / s.t) * 100), com: Object.entries(s.conf || {}).sort((a, b) => b[1] - a[1])[0]?.[0] }))
      .sort((a, b) => a.pct - b.pct).slice(0, 2);
    return (
      <div className="space-y-5">
        {cabecalho('Tocar de ouvido', 'Com a gravação de verdade e a cifra escondida.')}
        <div className="grid grid-cols-3 gap-2">
          {ETAPAS.map((e) => (
            <button key={e.id} onClick={() => { setEtapaId(e.id); setPagina(0); }}
              className={`rounded-xl px-3 py-2 text-left border ${e.id === etapaId ? 'bg-[#D4AF37] text-[#1A0E05] border-[#D4AF37]' : 'bg-stone-900/60 text-stone-200 border-stone-700'}`}>
              <p className="text-sm font-bold leading-tight">{e.id}. {e.nome}</p>
              <p className={`text-xs ${e.id === etapaId ? 'text-[#3A2A1E]' : 'text-stone-400'}`}>{e.desc}</p>
            </button>
          ))}
        </div>
        <div className="rounded-xl bg-[#2A1A0E] border border-[#8B6F47]/40 p-4 space-y-1.5">
          {etapa.graus.map((g) => (
            <p key={g} className="text-sm text-stone-200"><span className="inline-block w-3 h-3 rounded-sm mr-2 align-middle" style={{ background: COR[g] }} /><strong>{SENSACOES[g].nome} ({g}):</strong> {SENSACOES[g].dica}</p>
          ))}
        </div>
        <div className="space-y-2">
          {visiveis.map((x) => {
            const nota = hist.musicas?.[`${etapaId}:${x.song.id}`];
            return (
              <button key={x.song.id} onClick={() => abrir(x)} className="w-full flex items-center justify-between gap-3 text-left bg-[#2A1A0E] border border-[#8B6F47]/40 rounded-xl px-4 py-3 hover:border-[#D4AF37]/60">
                <span className="min-w-0"><span className="block font-semibold text-stone-100 truncate">{x.song.title}</span><span className="block text-xs text-stone-400 truncate">{x.song.artist}</span></span>
                <span className="flex items-center gap-2 shrink-0">{nota !== undefined && <span className="text-sm font-bold text-[#D4AF37]">{nota}%</span>}<ChevronRight className="w-4 h-4 text-stone-400" /></span>
              </button>
            );
          })}
          {!lista.length && <p className="text-sm text-stone-300">Nenhum playback serve para esta etapa.</p>}
        </div>
        {lista.length > 5 && (
          <button onClick={() => setPagina((pagina + 1) % Math.ceil(lista.length / 5))} className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-stone-800 border border-stone-600 text-stone-100 text-sm font-semibold">
            <RefreshCw className="w-4 h-4" /> Outras 5 músicas ({lista.length} nesta etapa)
          </button>
        )}
        {fracos.length > 0 && (
          <div className="text-sm text-stone-200 bg-stone-900/60 border border-stone-700 rounded-xl p-3">
            <p className="font-semibold mb-1">Onde seu ouvido mais escorrega</p>
            {fracos.map((f) => <p key={f.g}>{SENSACOES[f.g].nome} ({f.g}): {f.pct}% de acerto{f.com ? `, costuma confundir com ${SENSACOES[f.com].nome} (${f.com})` : ''}</p>)}
          </div>
        )}
      </div>
    );
  }

  const { song, graus, tonica, opcoes } = treino;
  const rotulo = (txt) => (gravacao === 'carregando' ? 'Carregando a gravação…' : gravacao === 'tocando' ? 'Tocando…' : txt);
  const erroAudio = gravacao === 'erro' && <p className="text-sm text-red-200 bg-red-900/40 border border-red-700 rounded-xl p-3">A gravação não abriu. Confira a internet e toque de novo.</p>;
  const casaOk = respCasa.includes('I');

  // ─────────────────────────────── 1. achar a casa
  if (fase === 'casa') {
    const ultima = respCasa[respCasa.length - 1];
    return (
      <div className="space-y-5">
        {cabecalho(song.title, 'Passo 1 de 3: ache a casa')}
        <div className="bg-[#2A1A0E] rounded-2xl p-4 border border-[#8B6F47]/40 space-y-3">
          <p className="text-sm text-stone-200">Ouça até o fim e cantarole a nota em que a música <strong>descansa</strong>. Depois prove os acordes abaixo e escolha o que combina com esse descanso.</p>
          <div className="flex gap-1">{graus.map((_, k) => <span key={k} className={`h-2.5 flex-1 rounded-full ${aceso === k ? 'bg-[#D4AF37]' : 'bg-stone-700'}`} />)}</div>
          <button onClick={() => ouvirTrecho()} className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#8B6F47] text-white font-semibold">{aceso >= 0 ? <Volume2 className="w-4 h-4 animate-pulse" /> : <Play className="w-4 h-4" />} {rotulo('Ouvir a gravação')}</button>
          {erroAudio}
        </div>
        <div className="space-y-2">
          {opcoes.map((g) => {
            const ac = acordeDoGrau(tonica, g);
            const tentou = respCasa.includes(g);
            return (
              <div key={g} className={`flex items-center gap-2 rounded-xl border p-2 ${tentou ? (g === 'I' ? 'border-green-500 bg-green-900/30' : 'border-red-700 bg-red-900/20') : 'border-stone-700 bg-stone-900/60'}`}>
                <button onClick={() => tocarGraus([g], tonica, () => -1)} className="flex items-center gap-2 flex-1 px-3 py-2.5 rounded-lg bg-stone-800 text-stone-100 font-bold text-lg"><Volume2 className="w-4 h-4 text-[#D4AF37]" /> {ac.replace('7', '')}</button>
                <button onClick={() => { if (!casaOk && !tentou) setRespCasa([...respCasa, g]); }} disabled={casaOk || tentou} className="px-4 py-2.5 rounded-lg bg-[#D4AF37] text-[#1A0E05] font-bold text-sm disabled:opacity-40">É a casa</button>
              </div>
            );
          })}
        </div>
        {ultima && (
          <div className={`rounded-xl p-4 border ${casaOk ? 'bg-green-900/30 border-green-700' : 'bg-red-900/30 border-red-700'}`}>
            {casaOk
              ? <p className="text-stone-100">Isso. A música está em <strong className="text-[#D4AF37]">{nomeDoTom(tonica, false)}</strong>: é ali que ela descansa.</p>
              : <p className="text-stone-100">Ainda não. Esse é a <strong>{SENSACOES[ultima].nome.toLowerCase()}</strong> ({SENSACOES[ultima].dica}). Ouça como ele resolve na casa e tente outra vez.</p>}
            {casaOk
              ? <button onClick={irParaTrocas} className="mt-3 w-full py-3 rounded-xl bg-[#D4AF37] text-[#1A0E05] font-bold flex items-center justify-center gap-1">Agora as trocas <ChevronRight className="w-4 h-4" /></button>
              : <button onClick={() => tocarGraus([ultima, 'I'], tonica, () => -1)} className="mt-3 w-full py-2.5 rounded-xl bg-stone-800 border border-stone-600 text-stone-100 text-sm font-semibold">Ouvir esse acorde indo para a casa</button>}
          </div>
        )}
      </div>
    );
  }

  // ─────────────────────────────── 2a. etapa 1: a hora da troca
  if (fase === 'trocas' && etapaId === 1) {
    const pronto = respostas.length > 0;
    const certas = respostas.filter((x) => x.ok).length;
    const ultimo = toques[toques.length - 1]?.g || 'I';
    return (
      <div className="space-y-5">
        {cabecalho(song.title, 'Passo 2 de 3: perceba a troca')}
        <p className="text-sm text-stone-200">A gravação começa na <strong>casa</strong>. Quando ouvir que mudou para a <strong>tensão</strong>, toque em Tensão. Quando voltar, toque em Casa. Tente acertar a hora.</p>
        <button onClick={comecarToques} className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#8B6F47] text-white font-semibold">{gravacao === 'tocando' ? <Volume2 className="w-4 h-4 animate-pulse" /> : <Play className="w-4 h-4" />} {rotulo(pronto ? 'Tentar de novo' : 'Começar')}</button>
        {erroAudio}
        <div className="grid grid-cols-2 gap-3">
          {['I', 'V'].map((g) => (
            <button key={g} onPointerDown={() => marcar(g)} disabled={gravacao !== 'tocando'}
              className={`h-32 rounded-2xl text-white font-bold border-4 select-none touch-manipulation disabled:opacity-50 ${gravacao === 'tocando' && ultimo === g ? 'border-[#D4AF37]' : 'border-transparent'}`} style={{ background: COR[g] }}>
              <span className="block text-2xl">{SENSACOES[g].nome}</span><span className="block text-sm">{g}</span>
            </button>
          ))}
        </div>
        {pronto && gravacao !== 'tocando' && (
          <div className="rounded-xl p-4 border bg-[#2A1A0E] border-[#8B6F47]/40 space-y-3">
            <p className="text-lg text-stone-100"><strong className="text-[#D4AF37]">{certas} de {respostas.length}</strong> trocas na hora</p>
            <div className="grid grid-cols-4 gap-1.5">
              {respostas.map((x, k) => <div key={k} className="rounded-lg py-1.5 text-center text-white" style={{ background: COR[x.certo] }}><span className="block font-bold">{x.certo}</span><span className="block text-xs">{x.quando}</span></div>)}
            </div>
            <button onClick={() => { limpar(); setFase('ver'); tocarGravacao(treino, treino.trecho.c[0], treino.trecho.f); }} className="w-full py-2.5 rounded-xl bg-stone-800 border border-stone-600 text-stone-100 text-sm font-semibold">Ouvir vendo as trocas</button>
            <button onClick={() => terminar(respostas)} className="w-full py-3 rounded-xl bg-[#D4AF37] text-[#1A0E05] font-bold">Seguir</button>
          </div>
        )}
      </div>
    );
  }
  if (fase === 'ver') {
    return (
      <div className="space-y-5">
        {cabecalho(song.title, 'Ouça vendo as trocas')}
        <div className="grid grid-cols-4 gap-1.5">
          {graus.map((g, k) => <div key={k} className={`h-16 rounded-lg flex items-center justify-center text-white font-bold border-4 ${aceso === k ? 'border-[#D4AF37]' : 'border-transparent opacity-60'}`} style={{ background: COR[g] }}>{SENSACOES[g].nome}</div>)}
        </div>
        <button onClick={() => ouvirTrecho()} className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#8B6F47] text-white font-semibold"><Play className="w-4 h-4" /> {rotulo('Ouvir de novo')}</button>
        {erroAudio}
        <button onClick={() => { limpar(); setFase('trocas'); }} className="w-full py-3 rounded-xl bg-[#D4AF37] text-[#1A0E05] font-bold">Voltar ao treino</button>
      </div>
    );
  }

  // ─────────────────────────────── 2b. etapas 2 e 3: para onde foi
  if (fase === 'trocas') {
    const r = respostas[i - 1];
    const doisPassos = etapa.graus.some((g) => SENSACOES[g].menor);
    const visiveis = !doisPassos || r ? etapa.graus : etapa.graus.filter((g) => modo && SENSACOES[g].menor === (modo === 'menor'));
    const ehMenor = SENSACOES[graus[i]].menor;
    return (
      <div className="space-y-5">
        {cabecalho(song.title, 'Passo 2 de 3: para onde a música foi?')}
        <div className="grid grid-cols-5 gap-1.5">
          {graus.map((g, k) => {
            const mostra = k === 0 || k < i || (k === i && r);
            return (
              <div key={k} className={`h-14 rounded-lg flex flex-col items-center justify-center border-2 ${aceso === k ? 'border-[#D4AF37]' : k === i ? 'border-stone-300' : 'border-transparent'}`} style={{ background: mostra ? COR[g] : '#3A2A1E' }}>
                <span className="text-white font-bold">{mostra ? g : k === i ? '?' : ''}</span>
                {k > 0 && mostra && respostas[k - 1] && <span className="text-[11px] text-white">{respostas[k - 1].ok ? 'certo' : 'errou'}</span>}
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => tocarTroca()} className="col-span-2 flex items-center justify-center gap-2 py-3 rounded-xl bg-[#8B6F47] text-white font-semibold">{aceso >= 0 ? <Volume2 className="w-4 h-4 animate-pulse" /> : <Play className="w-4 h-4" />} {rotulo('Ouvir a troca')}</button>
          <button onClick={() => tocarGravacao(treino, treino.trecho.c[0], Math.min(treino.trecho.c[i + 1] ?? treino.trecho.f, treino.trecho.c[i] + 4))} className="py-2.5 rounded-xl text-sm bg-stone-800 border border-stone-600 text-stone-100">Desde o começo</button>
          <button onClick={() => tocarGraus(['I'], tonica, () => -1)} className="flex items-center justify-center gap-1 py-2.5 rounded-xl text-sm bg-stone-800 border border-stone-600 text-stone-100"><Home className="w-4 h-4" /> Só a casa</button>
        </div>
        {erroAudio}
        {doisPassos && !r && (
          <div>
            <p className="text-sm text-stone-200 mb-2">Primeiro: o acorde novo soa alegre ou triste?</p>
            <div className="grid grid-cols-2 gap-2">
              {['maior', 'menor'].map((m) => (
                <button key={m} onClick={() => setModo(m)} className={`py-3 rounded-xl font-bold border-2 ${modo === m ? 'bg-[#D4AF37] text-[#1A0E05] border-[#D4AF37]' : 'bg-stone-900 text-stone-100 border-stone-600'}`}>{m === 'maior' ? 'Alegre (maior)' : 'Triste (menor)'}</button>
              ))}
            </div>
          </div>
        )}
        {visiveis.length > 0 && (
          <div>
            {!r && <p className="text-sm text-stone-200 mb-2">{doisPassos ? 'Agora: qual deles?' : 'A música mudou de acorde. Foi para:'}</p>}
            <div className={`grid gap-2 ${visiveis.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {visiveis.map((g) => <Botao key={g} grau={g} onClick={() => responder(g)} disabled={!!r} acorde={r ? acordeDoGrau(tonica, g) : null} marca={r ? (g === graus[i] ? 'certo' : g === r.dado ? 'errado' : null) : null} />)}
            </div>
          </div>
        )}
        {r && !r.ok && (
          <div className="rounded-xl p-4 border bg-red-900/30 border-red-700 space-y-3">
            <p className="text-stone-100">Era <strong>{SENSACOES[r.certo].nome} ({r.certo})</strong>: {SENSACOES[r.certo].dica}.
              {SENSACOES[r.dado].menor !== ehMenor && ` Repare que ele é ${ehMenor ? 'menor (triste)' : 'maior (alegre)'}.`}
            </p>
            <button onClick={() => tocarGraus(['I', r.dado, 'I', r.certo], tonica, () => -1)} className="w-full py-2.5 rounded-xl bg-stone-800 border border-stone-600 text-stone-100 text-sm font-semibold">Comparar na viola: o que marquei e o certo</button>
            <button onClick={() => avancar(respostas)} className="w-full py-3 rounded-xl bg-[#D4AF37] text-[#1A0E05] font-bold">Seguir</button>
          </div>
        )}
      </div>
    );
  }

  // ─────────────────────────────── 3. o caminho em outro tom
  const certas = respostas.filter((x) => x.ok).length;
  const casaDePrimeira = respCasa[0] === 'I';
  return (
    <div className="space-y-5">
      {cabecalho(song.title, 'Passo 3 de 3: toque o caminho')}
      <div className="bg-[#2A1A0E] rounded-2xl p-4 border border-[#8B6F47]/40">
        <p className="text-lg text-stone-100"><strong className="text-[#D4AF37]">{certas} de {respostas.length}</strong> trocas certas</p>
        <p className="text-sm text-stone-300">{casaDePrimeira ? 'Você achou a casa de primeira.' : `Você achou a casa na ${respCasa.length}ª tentativa.`}</p>
      </div>
      <p className="text-sm text-stone-200">{tomFinal === tonica ? 'Pegue a viola ou o violão e toque junto com a gravação. Depois mude o tom: os acordes trocam, o caminho é o mesmo.' : 'Mesmo caminho, outro tom. Aqui quem toca é a viola do app; acompanhe com o seu instrumento.'}</p>
      <div className="grid grid-cols-5 gap-1.5">
        {graus.map((g, k) => (
          <div key={k} className={`h-16 rounded-lg flex flex-col items-center justify-center border-2 ${aceso === k ? 'border-[#D4AF37] scale-105' : 'border-transparent'}`} style={{ background: COR[g] }}>
            <span className="text-white font-bold">{acordeDoGrau(tomFinal, g)}</span><span className="text-xs text-white/90">{g}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => (tomFinal === tonica ? ouvirTrecho() : tocarGraus(graus, tomFinal))} className="flex items-center justify-center gap-2 py-3 rounded-xl bg-[#8B6F47] text-white font-semibold"><Play className="w-4 h-4" /> {tomFinal === tonica ? rotulo('Tocar junto') : `Tocar em ${nomeDoTom(tomFinal, false)}`}</button>
        <button onClick={() => { limpar(); setTomFinal(sorteia([0, 2, 4, 7, 9].filter((t) => t !== tomFinal))); }} className="flex items-center justify-center gap-2 py-3 rounded-xl bg-stone-800 border border-stone-600 text-stone-100 font-semibold"><Shuffle className="w-4 h-4" /> Mudar o tom</button>
        <button onClick={() => abrir(treino)} className="py-3 rounded-xl bg-stone-800 border border-stone-600 text-stone-100 font-semibold">Repetir esta</button>
        <button onClick={() => { const k = lista.findIndex((x) => x.song.id === song.id); abrir(lista[(k + 1) % lista.length]); }} className="flex items-center justify-center gap-1 py-3 rounded-xl bg-[#D4AF37] text-[#1A0E05] font-bold"><Ear className="w-4 h-4" /> Próxima</button>
      </div>
      {erroAudio}
      <p className="text-xs text-stone-400">Tom da gravação: {nomeDoTom(tonica, false)}. A afinação de gravações antigas é ajustada para casar com o seu instrumento.</p>
    </div>
  );
}
