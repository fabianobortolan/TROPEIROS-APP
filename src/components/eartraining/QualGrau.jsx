import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Play, Home, Volume2, ChevronRight, Flame } from 'lucide-react';
import { tocar, batida, vozesViola, pararSom } from '@/lib/somViola';
import { TONICAS, FUNCOES, campoHarmonico, nomeDoTom } from '@/lib/montadorHarmonia';

// "Qual é o grau?": o app firma o tom (cadência I–IV–V7–I na viola) e toca um
// acorde; o aluno diz qual grau é. É o treino de tirar música de ouvido.
const NIVEIS = [
  { id: 1, nome: 'Nível 1', desc: 'I, IV e V', menor: false, graus: ['I', 'IV', 'V'] },
  { id: 2, nome: 'Nível 2', desc: '+ vi e ii', menor: false, graus: ['I', 'ii', 'IV', 'V', 'vi'] },
  { id: 3, nome: 'Nível 3', desc: '+ iii e preparações', menor: false, graus: ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'I7', 'II7', 'VI7'] },
  { id: 4, nome: 'Tom menor', desc: 'i, iv, V, III, VI, VII', menor: true, graus: ['i', 'III', 'iv', 'V', 'VI', 'VII'] },
];

const CHAVE_STATS = 'tropeiros_qual_grau_stats';
const lerStats = () => { try { return JSON.parse(localStorage.getItem(CHAVE_STATS) || '{}'); } catch { return {}; } };

const sorteia = (l) => l[Math.floor(Math.random() * l.length)];

function novaQuestao(nivel, tomFixo, anterior) {
  const tonica = tomFixo ?? sorteia(TONICAS);
  let grau = sorteia(nivel.graus);
  if (anterior && grau === anterior.grau && nivel.graus.length > 2) grau = sorteia(nivel.graus.filter((g) => g !== grau));
  return { tonica, grau, id: Date.now() };
}

export default function QualGrau({ onBack }) {
  const [nivelId, setNivelId] = useState(1);
  const [tomFixo, setTomFixo] = useState(7); // Sol; null = aleatório
  const nivel = NIVEIS.find((n) => n.id === nivelId);
  const [q, setQ] = useState(() => novaQuestao(NIVEIS[0], 7));
  const [resposta, setResposta] = useState(null);
  const [placar, setPlacar] = useState({ certos: 0, total: 0, seguidos: 0 });
  const [stats, setStats] = useState(lerStats);
  const [tocando, setTocando] = useState(false);
  const timer = useRef(null);

  const campo = useMemo(() => campoHarmonico(q.tonica, nivel.menor, false), [q.tonica, nivel.menor]);
  const todos = useMemo(() => [...campo.graus, ...campo.preps], [campo]);
  const alvo = todos.find((g) => g.grau === q.grau);
  const tomNome = nomeDoTom(q.tonica, nivel.menor);

  // Cadência que firma o tom: I – IV – V7 – I (menor: i – iv – V7 – i)
  const cadencia = useMemo(() => {
    const g = (r) => todos.find((x) => x.grau === r)?.acorde;
    const v = g('V'); const v7 = v?.endsWith('7') ? v : `${v}7`;
    return nivel.menor ? [g('i'), g('iv'), v7, g('i')] : [g('I'), g('IV'), v7, g('I')];
  }, [todos, nivel.menor]);

  const tocarEventos = useCallback((ev, dur) => {
    clearTimeout(timer.current);
    setTocando(true);
    tocar(ev);
    timer.current = setTimeout(() => setTocando(false), dur * 1000);
  }, []);

  const ouvirTudo = useCallback(() => {
    if (!alvo) return;
    const ev = [];
    cadencia.forEach((c, i) => ev.push(...batida(vozesViola(c) || [], 0.05 + i * 0.85)));
    const t = 0.05 + cadencia.length * 0.85 + 0.9; // pausa antes do acorde-questão
    const vozes = vozesViola(alvo.acorde) || [];
    ev.push(...batida(vozes, t), ...batida(vozes, t + 0.9));
    tocarEventos(ev, t + 2.6);
  }, [alvo, cadencia, tocarEventos]);

  const ouvirAcorde = () => alvo && tocarEventos(batida(vozesViola(alvo.acorde) || [], 0.05), 2);
  const ouvirTonica = () => tocarEventos(batida(vozesViola(cadencia[0]) || [], 0.05), 2);

  // toca sozinho a cada questão nova
  useEffect(() => {
    const t = setTimeout(() => ouvirTudo(), 350);
    return () => clearTimeout(t);
  }, [q.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { clearTimeout(timer.current); pararSom(); }, []);

  const responder = (g) => {
    if (resposta) return;
    const certo = g === q.grau;
    setResposta(g);
    setPlacar((p) => ({ certos: p.certos + (certo ? 1 : 0), total: p.total + 1, seguidos: certo ? p.seguidos + 1 : 0 }));
    const chave = `${nivel.menor ? 'm' : 'M'}:${q.grau}`;
    const s = { ...stats, [chave]: { c: (stats[chave]?.c || 0) + (certo ? 1 : 0), t: (stats[chave]?.t || 0) + 1 } };
    setStats(s);
    try { localStorage.setItem(CHAVE_STATS, JSON.stringify(s)); } catch { /* sem espaço */ }
  };

  const proxima = (nv = nivel, tf = tomFixo) => {
    pararSom();
    setResposta(null);
    setQ((ant) => novaQuestao(nv, tf, ant));
  };

  const mudarNivel = (id) => { const n = NIVEIS.find((x) => x.id === id); setNivelId(id); proxima(n, tomFixo); };
  const mudarTom = (t) => { setTomFixo(t); proxima(nivel, t); };

  const pct = placar.total ? Math.round((placar.certos / placar.total) * 100) : 0;
  const dificeis = nivel.graus
    .map((g) => ({ g, s: stats[`${nivel.menor ? 'm' : 'M'}:${g}`] }))
    .filter((x) => x.s?.t >= 3)
    .map((x) => ({ ...x, pct: Math.round((x.s.c / x.s.t) * 100) }))
    .sort((a, b) => a.pct - b.pct)
    .slice(0, 3);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={() => { pararSom(); onBack(); }} className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700" aria-label="Voltar">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1">
          <h2 className="text-2xl font-bold text-[#D4AF37]">Qual é o grau?</h2>
          <p className="text-sm text-stone-400">Ouça o tom se firmar e diga qual acorde tocou.</p>
        </div>
        <div className="text-right">
          <p className="text-xl font-bold text-[#D4AF37]">{pct}%</p>
          <p className="text-xs text-stone-500">{placar.certos}/{placar.total}</p>
        </div>
      </div>

      {/* Nível e tom */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {NIVEIS.map((n) => (
            <button key={n.id} onClick={() => mudarNivel(n.id)}
              className={`rounded-xl px-3 py-2 text-left border ${n.id === nivelId ? 'bg-[#D4AF37] text-[#1A0E05] border-[#D4AF37]' : 'bg-stone-900/60 text-stone-300 border-stone-700'}`}>
              <p className="text-sm font-bold">{n.nome}</p>
              <p className={`text-[11px] ${n.id === nivelId ? 'text-[#3A2A1E]' : 'text-stone-500'}`}>{n.desc}</p>
            </button>
          ))}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button onClick={() => mudarTom(null)}
            className={`px-3 py-1.5 rounded-full text-sm font-semibold border whitespace-nowrap ${tomFixo === null ? 'bg-[#D4AF37] text-[#1A0E05] border-[#D4AF37]' : 'bg-stone-900/60 text-stone-300 border-stone-700'}`}>
            Tom aleatório
          </button>
          {TONICAS.map((t) => (
            <button key={t} onClick={() => mudarTom(t)}
              className={`px-3 py-1.5 rounded-full text-sm font-semibold border ${tomFixo === t ? 'bg-[#D4AF37] text-[#1A0E05] border-[#D4AF37]' : 'bg-stone-900/60 text-stone-300 border-stone-700'}`}>
              {nomeDoTom(t, nivel.menor)}
            </button>
          ))}
        </div>
      </div>

      {/* Questão */}
      <div className="bg-[#2A1A0E] rounded-2xl p-5 border border-[#8B6F47]/40 space-y-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-stone-400">Tom: <strong className="text-stone-100">{tomNome}</strong></span>
          {placar.seguidos >= 3 && <span className="flex items-center gap-1 text-orange-400 font-semibold"><Flame className="w-4 h-4" /> {placar.seguidos} seguidos</span>}
        </div>
        <p className="text-xs text-stone-500">Você vai ouvir {cadencia.join(' – ')} (para firmar o tom) e, depois de uma pausa, o acorde da questão duas vezes.</p>
        <div className="grid grid-cols-3 gap-2">
          <button onClick={ouvirTudo} className={`col-span-3 flex items-center justify-center gap-2 py-3 rounded-xl font-semibold ${tocando ? 'bg-teal-700 text-white' : 'bg-[#8B6F47] hover:bg-[#A68A64] text-white'}`}>
            {tocando ? <Volume2 className="w-4 h-4 animate-pulse" /> : <Play className="w-4 h-4" />} Ouvir de novo
          </button>
          <button onClick={ouvirAcorde} className="col-span-2 py-2 rounded-xl text-sm bg-stone-800 border border-stone-600 text-stone-200">Só o acorde</button>
          <button onClick={ouvirTonica} className="flex items-center justify-center gap-1 py-2 rounded-xl text-sm bg-stone-800 border border-stone-600 text-stone-200"><Home className="w-4 h-4" /> Tônica</button>
        </div>
      </div>

      {/* Opções */}
      <div className="grid grid-cols-3 gap-2">
        {nivel.graus.map((g) => {
          const info = todos.find((x) => x.grau === g);
          const f = FUNCOES[info?.funcao || 'T'];
          const certo = resposta && g === q.grau;
          const errado = resposta === g && g !== q.grau;
          return (
            <button key={g} onClick={() => responder(g)} disabled={!!resposta}
              className={`rounded-xl py-3 px-2 border-2 font-extrabold text-lg transition-all ${certo ? 'ring-4 ring-green-500' : ''} ${errado ? 'opacity-60 ring-4 ring-red-500' : ''}`}
              style={{ background: f.claro, borderColor: f.cor, color: '#2A1A0A' }}>
              {g}
              {resposta && <span className="block text-xs font-semibold" style={{ color: f.cor }}>{info?.acorde}</span>}
            </button>
          );
        })}
      </div>

      {resposta && (
        <div className={`rounded-2xl p-4 border ${resposta === q.grau ? 'bg-green-900/30 border-green-700' : 'bg-red-900/30 border-red-700'}`}>
          <p className="font-semibold text-stone-100">
            {resposta === q.grau ? '✅ Isso! ' : '❌ Era '}
            <span className="text-[#D4AF37]">{q.grau}</span> — {alvo?.acorde} ({FUNCOES[alvo?.funcao]?.nome}{alvo?.desc ? `, ${alvo.desc}` : ''})
          </p>
          {resposta !== q.grau && (
            <button onClick={() => tocarEventos([...batida(vozesViola(todos.find((x) => x.grau === resposta)?.acorde) || [], 0.05), ...batida(vozesViola(alvo.acorde) || [], 1.4)], 3.2)}
              className="text-xs underline text-stone-300 mt-1">Comparar: ouvir o que você marcou e o certo</button>
          )}
          <button onClick={() => proxima()} className="mt-3 w-full flex items-center justify-center gap-1 py-2.5 rounded-xl bg-[#D4AF37] text-[#1A0E05] font-bold">
            Próxima <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {dificeis.length > 0 && (
        <div className="text-xs text-stone-400 bg-stone-900/60 border border-stone-800 rounded-xl p-3">
          <p className="font-semibold text-stone-300 mb-1">Onde você mais erra (neste aparelho):</p>
          {dificeis.map((d) => <span key={d.g} className="mr-3">{d.g}: {d.pct}% de acerto</span>)}
        </div>
      )}
    </div>
  );
}
