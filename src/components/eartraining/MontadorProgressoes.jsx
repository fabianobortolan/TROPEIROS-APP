import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Play, Square, Plus, X, Undo2, Trash2, Save, Share2, Repeat, Star } from 'lucide-react';
import DiagramaAcorde from '@/components/songs/DiagramaAcorde';
import { tocarNotas, pararSom } from '@/lib/somCordas';
import { lerInstrumento, gravarInstrumento, desenhosDoAcorde } from '@/lib/acordesInstrumento';
import {
  TONICAS, FUNCOES, LEVADAS, MODELOS, campoHarmonico, sugestoes, nomeDoTom,
  eventosDaProgressao, eventosDoAcorde, lerSalvas, gravarSalvas, textoDaProgressao,
} from '@/lib/montadorHarmonia';

const DURACOES = [1, 2, 0.5];
const rotuloDur = (c) => (c === 0.5 ? '½' : c === 1 ? '1' : '2');

function Chip({ ativo, onClick, children }) {
  return (
    <button onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition-colors ${ativo ? 'bg-[#D4AF37] text-[#1A0E05] border-[#D4AF37]' : 'bg-stone-900/60 text-stone-300 border-stone-700 hover:border-stone-500'}`}>
      {children}
    </button>
  );
}

function CartaoAcorde({ g, sugerido, selecionado, onClick }) {
  const f = FUNCOES[g.funcao];
  return (
    <button onClick={onClick}
      className={`relative rounded-xl px-2 py-2.5 text-left border-2 transition-all active:scale-95 ${selecionado ? 'ring-2 ring-[#D4AF37]' : ''}`}
      style={{ background: f.claro, borderColor: f.cor }}>
      {sugerido && <Star className="absolute top-1 right-1 w-3.5 h-3.5 fill-[#D4AF37] text-[#D4AF37]" />}
      <div className="text-[11px] font-bold" style={{ color: f.cor }}>{g.grau}</div>
      <div className="text-lg font-extrabold text-[#2A1A0A] leading-tight">{g.acorde}</div>
      {g.desc && <div className="text-[10px] leading-tight text-stone-600 mt-0.5">{g.desc}</div>}
    </button>
  );
}

export default function MontadorProgressoes({ onBack }) {
  const [tonica, setTonica] = useState(7); // Sol
  const [menor, setMenor] = useState(false);
  const [comSetima, setComSetima] = useState(false);
  const [inst, setInst] = useState(lerInstrumento());
  const [itens, setItens] = useState([]); // { acorde, grau, funcao, pc, compassos }
  const [sel, setSel] = useState(null); // acorde em destaque
  const [posDesenho, setPosDesenho] = useState(0);
  const [levadaId, setLevadaId] = useState('toada');
  const [bpm, setBpm] = useState(90);
  const [loop, setLoop] = useState(true);
  const [tocando, setTocando] = useState(false);
  const [atual, setAtual] = useState(-1);
  const [salvas, setSalvas] = useState(lerSalvas());
  const [nome, setNome] = useState('');
  const [aviso, setAviso] = useState('');

  const timers = useRef({});
  const estado = useRef({}); // valores atuais para o loop
  estado.current = { itens, levadaId, bpm, loop, inst };

  const campo = useMemo(() => campoHarmonico(tonica, menor, comSetima), [tonica, menor, comSetima]);
  const tomNome = nomeDoTom(tonica, menor);
  const levada = LEVADAS.find((l) => l.id === levadaId) || LEVADAS[0];
  const proximos = sugestoes(itens[itens.length - 1]?.grau, menor);

  // Ao trocar tom/modo/sétima, reescreve a progressão nos mesmos graus
  // (maior ↔ menor: I↔i, ii↔ii°, iii↔III, IV↔iv, vi↔VI, vii°↔VII)
  const modoAnterior = useRef(menor);
  useEffect(() => {
    const todos = [...campo.graus, ...campo.preps];
    const trocouModo = modoAnterior.current !== menor;
    modoAnterior.current = menor;
    const PARA_MENOR = { I: 'i', ii: 'ii°', iii: 'III', IV: 'iv', vi: 'VI', 'vii°': 'VII', iv: 'iv' };
    const PARA_MAIOR = { i: 'I', 'ii°': 'ii', III: 'iii', iv: 'IV', VI: 'vi', VII: 'vii°' };
    const converter = (gr) => (!trocouModo ? gr : (menor ? PARA_MENOR : PARA_MAIOR)[gr] || gr);
    setItens((l) => l.map((it) => {
      const g = todos.find((x) => x.grau === converter(it.grau));
      return g ? { ...it, grau: g.grau, acorde: g.acorde, pc: g.pc, funcao: g.funcao } : null;
    }).filter(Boolean));
    setSel(null);
  }, [campo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => parar(), []);

  const ouvir = (g) => {
    if (tocando) parar();
    setSel(g); setPosDesenho(0);
    tocarNotas(eventosDoAcorde(g.acorde, inst), 90);
  };

  const adicionar = (g) => {
    setItens((l) => [...l, { acorde: g.acorde, grau: g.grau, funcao: g.funcao, pc: g.pc, compassos: 1 }]);
    setAviso('');
  };

  const carregarModelo = (m) => {
    const graus = m[menor ? 'menor' : 'maior'];
    const todos = [...campo.graus, ...campo.preps];
    setItens(graus.map((gr) => todos.find((x) => x.grau === gr)).filter(Boolean)
      .map((g) => ({ acorde: g.acorde, grau: g.grau, funcao: g.funcao, pc: g.pc, compassos: 1 })));
  };

  const mudarDuracao = (i) => setItens((l) => l.map((it, k) => (k === i
    ? { ...it, compassos: DURACOES[(DURACOES.indexOf(it.compassos) + 1) % DURACOES.length] } : it)));

  // ---------------------------------------------------------------- tocar
  function parar() {
    clearTimeout(timers.current.fim); clearInterval(timers.current.marca);
    pararSom(); setTocando(false); setAtual(-1);
  }

  function tocarPassada() {
    const { itens: its, levadaId: lid, bpm: b, inst: ins } = estado.current;
    if (!its.length) { parar(); return; }
    const lev = LEVADAS.find((l) => l.id === lid) || LEVADAS[0];
    const { eventos, marcas, totalTempos } = eventosDaProgressao(its, lev, ins);
    tocarNotas(eventos, b);
    const inicio = performance.now() + 80;
    const seg = 60 / b;
    clearInterval(timers.current.marca);
    timers.current.marca = setInterval(() => {
      const tempo = (performance.now() - inicio) / 1000 / seg;
      let idx = 0;
      for (let k = 0; k < marcas.length; k++) if (tempo >= marcas[k]) idx = k;
      setAtual(idx);
    }, 60);
    clearTimeout(timers.current.fim);
    timers.current.fim = setTimeout(() => {
      if (estado.current.loop) tocarPassada(); else parar();
    }, totalTempos * seg * 1000 + 80);
  }

  const tocar = () => {
    if (tocando) { parar(); return; }
    if (!itens.length) { setAviso('Toque nos acordes e use “Adicionar” para montar a progressão.'); return; }
    setTocando(true); tocarPassada();
  };

  const escolherLevada = (l) => { setLevadaId(l.id); setBpm(l.bpm); };

  // ---------------------------------------------------------------- salvar
  const salvar = () => {
    if (!itens.length) return;
    const reg = { id: Date.now(), nome: nome.trim() || `Progressão em ${tomNome}`, tonica, menor, comSetima, levadaId, bpm, itens };
    const l = [reg, ...salvas].slice(0, 50);
    setSalvas(l); gravarSalvas(l); setNome('');
    setAviso('Progressão salva neste aparelho.');
  };
  const abrir = (r) => {
    parar();
    setTonica(r.tonica); setMenor(r.menor); setComSetima(r.comSetima); setLevadaId(r.levadaId); setBpm(r.bpm);
    setTimeout(() => setItens(r.itens), 0);
  };
  const apagarSalva = (id) => { const l = salvas.filter((s) => s.id !== id); setSalvas(l); gravarSalvas(l); };

  const compartilhar = async () => {
    if (!itens.length) return;
    const txt = textoDaProgressao(tomNome, itens);
    try {
      if (navigator.share) await navigator.share({ title: 'Progressão', text: txt });
      else { await navigator.clipboard.writeText(txt); setAviso('Progressão copiada. É só colar no WhatsApp.'); }
    } catch { /* cancelado */ }
  };

  const desenhos = sel ? desenhosDoAcorde(sel.acorde, inst) : [];

  return (
    <div className="space-y-5 pb-28">
      <div className="flex items-center gap-3">
        <button onClick={() => { parar(); onBack(); }} className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700" aria-label="Voltar">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h2 className="text-2xl font-bold text-[#D4AF37]">Montar progressões</h2>
          <p className="text-sm text-stone-400">Escolha o tom, ouça cada acorde e monte a sua sequência.</p>
        </div>
      </div>

      {/* Tom e opções */}
      <section className="space-y-3">
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {TONICAS.map((t) => (
            <Chip key={t} ativo={t === tonica} onClick={() => setTonica(t)}>{nomeDoTom(t, menor)}</Chip>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Chip ativo={!menor} onClick={() => setMenor(false)}>Maior</Chip>
          <Chip ativo={menor} onClick={() => setMenor(true)}>Menor</Chip>
          <span className="w-px bg-stone-700 mx-1" />
          <Chip ativo={comSetima} onClick={() => setComSetima((v) => !v)}>Com sétima</Chip>
          <span className="w-px bg-stone-700 mx-1" />
          <Chip ativo={inst === 'viola'} onClick={() => { setInst('viola'); gravarInstrumento('viola'); }}>Viola</Chip>
          <Chip ativo={inst === 'violao'} onClick={() => { setInst('violao'); gravarInstrumento('violao'); }}>Violão</Chip>
        </div>
      </section>

      {/* Legenda */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-400">
        {Object.entries(FUNCOES).map(([k, f]) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm" style={{ background: f.cor }} /> {f.nome} <span className="text-stone-500">({f.desc})</span>
          </span>
        ))}
        {proximos.length > 0 && <span className="flex items-center gap-1"><Star className="w-3 h-3 fill-[#D4AF37] text-[#D4AF37]" /> caminho comum depois de {itens[itens.length - 1].acorde}</span>}
      </div>

      {/* Campo harmônico */}
      <section>
        <h3 className="text-sm font-semibold text-stone-300 mb-2">Campo harmônico de {tomNome}</h3>
        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
          {campo.graus.map((g) => (
            <CartaoAcorde key={g.grau} g={g} sugerido={proximos.includes(g.grau)} selecionado={sel?.grau === g.grau} onClick={() => ouvir(g)} />
          ))}
        </div>
        <h3 className="text-sm font-semibold text-stone-300 mt-4 mb-2">Preparações e empréstimos</h3>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {campo.preps.map((g) => (
            <CartaoAcorde key={g.grau} g={g} sugerido={proximos.includes(g.grau)} selecionado={sel?.grau === g.grau} onClick={() => ouvir(g)} />
          ))}
        </div>
      </section>

      {/* Acorde selecionado */}
      {sel && (
        <section className="flex items-center gap-4 bg-[#FBF7EF] rounded-2xl p-3">
          {desenhos.length ? (
            <DiagramaAcorde nome={sel.acorde} desenho={desenhos[posDesenho % desenhos.length]} instrumento={inst}
              posicao={(posDesenho % desenhos.length) + 1} totalPosicoes={desenhos.length}
              onClick={() => setPosDesenho((p) => p + 1)} />
          ) : <div className="text-sm text-stone-500 w-24">Sem desenho</div>}
          <div className="flex-1 space-y-2">
            <p className="text-[#2A1A0A] text-sm">
              <strong>{sel.acorde}</strong> · {sel.grau} · <span style={{ color: FUNCOES[sel.funcao].cor }}>{FUNCOES[sel.funcao].nome}</span>
              {sel.desc ? ` — ${sel.desc}` : ''}
            </p>
            {desenhos.length > 1 && <p className="text-[11px] text-stone-500">Toque no desenho para ver outra posição.</p>}
            <div className="flex gap-2">
              <button onClick={() => adicionar(sel)} className="flex-1 flex items-center justify-center gap-1 bg-[#8B6F47] text-white rounded-xl py-2.5 font-semibold">
                <Plus className="w-4 h-4" /> Adicionar
              </button>
              <button onClick={() => ouvir(sel)} className="px-3 rounded-xl border border-[#8B6F47] text-[#8B6F47]" aria-label="Ouvir de novo">
                <Play className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Progressão */}
      <section className="bg-stone-900/60 border border-stone-700 rounded-2xl p-3">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-stone-300">Sua progressão {itens.length > 0 && <span className="text-stone-500">· toque no número p/ mudar a duração (compassos)</span>}</h3>
          <div className="flex gap-1">
            <button onClick={() => setItens((l) => l.slice(0, -1))} disabled={!itens.length} className="p-1.5 rounded-lg hover:bg-stone-800 disabled:opacity-30" aria-label="Desfazer"><Undo2 className="w-4 h-4" /></button>
            <button onClick={() => { parar(); setItens([]); }} disabled={!itens.length} className="p-1.5 rounded-lg hover:bg-stone-800 disabled:opacity-30" aria-label="Limpar"><Trash2 className="w-4 h-4" /></button>
          </div>
        </div>
        {itens.length === 0 ? (
          <div className="space-y-2">
            <p className="text-sm text-stone-500">Vazia. Toque num acorde acima e em “Adicionar”, ou comece por um modelo:</p>
            <div className="flex flex-wrap gap-2">
              {MODELOS.map((m) => <Chip key={m.nome} onClick={() => carregarModelo(m)}>{m.nome}</Chip>)}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {itens.map((it, i) => {
              const f = FUNCOES[it.funcao];
              return (
                <div key={i} className={`flex items-stretch rounded-xl overflow-hidden border-2 transition-transform ${atual === i ? 'scale-110 shadow-lg shadow-amber-500/30' : ''}`}
                  style={{ borderColor: atual === i ? '#D4AF37' : f.cor, background: f.claro }}>
                  <button onClick={() => ouvir({ ...it, desc: null })} className="px-2.5 py-1 text-left">
                    <div className="text-base font-extrabold text-[#2A1A0A] leading-tight">{it.acorde}</div>
                    <div className="text-[10px] font-bold" style={{ color: f.cor }}>{it.grau}</div>
                  </button>
                  <button onClick={() => mudarDuracao(i)} className="px-2 text-xs font-bold text-white" style={{ background: f.cor }} title="Duração em compassos">
                    {rotuloDur(it.compassos)}
                  </button>
                  <button onClick={() => setItens((l) => l.filter((_, k) => k !== i))} className="px-1.5 text-stone-500 hover:text-red-700" aria-label="Remover">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {aviso && <p className="text-xs text-amber-300 mt-2">{aviso}</p>}
      </section>

      {/* Levada */}
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-stone-300">Levada</h3>
        <div className="flex flex-wrap gap-2">
          {LEVADAS.map((l) => <Chip key={l.id} ativo={l.id === levadaId} onClick={() => escolherLevada(l)}>{l.nome}</Chip>)}
        </div>
        <div className="flex items-center gap-3 text-sm text-stone-300">
          <span className="w-20">{bpm} BPM</span>
          <input type="range" min={40} max={180} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} className="flex-1 accent-[#D4AF37]" />
          <span className="text-stone-500">{levada.compasso}/4</span>
        </div>
        <p className="text-[11px] text-stone-500">As levadas são aproximações para estudo; mudanças valem a partir da próxima volta.</p>
      </section>

      {/* Salvar */}
      <section className="space-y-2">
        <div className="flex gap-2">
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome (opcional)"
            className="flex-1 min-w-0 bg-stone-900 border border-stone-700 rounded-xl px-3 py-2 text-sm text-stone-100 placeholder:text-stone-500" />
          <button onClick={salvar} disabled={!itens.length} className="flex items-center gap-1 px-3 rounded-xl bg-stone-800 border border-stone-600 text-sm disabled:opacity-40"><Save className="w-4 h-4" /> Salvar</button>
          <button onClick={compartilhar} disabled={!itens.length} className="px-3 rounded-xl bg-stone-800 border border-stone-600 disabled:opacity-40" aria-label="Compartilhar"><Share2 className="w-4 h-4" /></button>
        </div>
        {salvas.length > 0 && (
          <ul className="divide-y divide-stone-800 border border-stone-800 rounded-xl">
            {salvas.map((s) => (
              <li key={s.id} className="flex items-center gap-2 px-3 py-2">
                <button onClick={() => abrir(s)} className="flex-1 min-w-0 text-left">
                  <p className="text-sm font-semibold text-stone-200 truncate">{s.nome}</p>
                  <p className="text-xs text-stone-500 truncate">{nomeDoTom(s.tonica, s.menor)} · {s.itens.map((i) => i.acorde).join(' – ')}</p>
                </button>
                <button onClick={() => apagarSalva(s.id)} className="p-1.5 text-stone-500 hover:text-red-400" aria-label="Apagar"><X className="w-4 h-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Barra de tocar */}
      <div className="fixed bottom-[76px] lg:bottom-4 left-0 right-0 lg:left-64 flex justify-center gap-2 px-4 pointer-events-none z-30">
        <div className="pointer-events-auto flex items-center gap-2 bg-[#2A1A0A]/95 border border-stone-700 rounded-full p-1.5 shadow-xl">
          <button onClick={() => setLoop((v) => !v)} className={`p-2.5 rounded-full ${loop ? 'text-[#D4AF37]' : 'text-stone-500'}`} aria-label="Repetir" title="Repetir em loop">
            <Repeat className="w-5 h-5" />
          </button>
          <button onClick={tocar} className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#D4AF37] text-[#1A0E05] font-bold">
            {tocando ? <><Square className="w-4 h-4" /> Parar</> : <><Play className="w-4 h-4" /> Tocar</>}
          </button>
        </div>
      </div>
    </div>
  );
}
