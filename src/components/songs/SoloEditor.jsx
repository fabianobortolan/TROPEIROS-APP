import { useEffect, useMemo, useRef, useState } from "react";
import { tabParaImpressaoHTML } from "@/components/TocarJuntoPlayer";
import { alternativasPosicao } from "@/lib/soloTabUtils";
import { tocarNotas, pararSom } from "@/lib/somCordas";

/**
 * Editor de digitação do solo — só para o administrador.
 * Clica-se numa nota e escolhe-se outra posição para a MESMA altura (ou o mesmo par de notas,
 * em terças/sextas). Ritmo e notas não mudam; só corda e casa.
 */
const NOMES_NOTA = ["Dó", "Dó#", "Ré", "Ré#", "Mi", "Fá", "Fá#", "Sol", "Sol#", "Lá", "Lá#", "Si"];

export default function SoloEditor({ tab, instrumento, tom, temEdicao, onSalvar, onCancelar, onRestaurar }) {
  const [draft, setDraft] = useState(() => JSON.parse(JSON.stringify(tab)));
  const [historico, setHistorico] = useState([]);       // [{ draft, correcoes }]
  const [correcoes, setCorrecoes] = useState({});        // "m:k" -> semitons (nota corrigida)
  const [sel, setSel] = useState(null);          // { m, ks: [índices das notas no compasso] }
  const [salvando, setSalvando] = useState(false);
  const boxRef = useRef(null);
  const T = useMemo(() => Object.fromEntries(Object.entries(draft.tuning || {}).map(([k, v]) => [Number(k), Number(v)])), [draft.tuning]);
  const nomeCorda = instrumento === "viola" ? "par" : "corda";
  const alterado = historico.length > 0;

  // no celular, menos compassos por linha = notas maiores para o dedo
  const [estreito, setEstreito] = useState(() => typeof window !== "undefined" && window.innerWidth < 700);
  useEffect(() => {
    const f = () => setEstreito(window.innerWidth < 700);
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  const html = useMemo(() => tabParaImpressaoHTML(draft, { porLinha: estreito ? 2 : 4 }), [draft, estreito]);

  // destaca as notas selecionadas
  useEffect(() => {
    const box = boxRef.current; if (!box) return;
    box.querySelectorAll(".n.tj-sel").forEach((g) => g.classList.remove("tj-sel"));
    if (!sel) return;
    sel.ks.forEach((k) => box.querySelectorAll(`.n[data-m="${sel.m}"][data-k="${k}"]`).forEach((g) => g.classList.add("tj-sel")));
  }, [sel, html]);

  const clicar = (e) => {
    const g = e.target.closest?.(".n[data-m]");
    if (!g) return;
    const m = Number(g.dataset.m), k = Number(g.dataset.k);
    const notas = draft.measures[m].notes;
    const alvo = notas[k];
    const grace = !!(alvo[4] && alvo[4].grace);
    const ks = notas.map((n, i) => i).filter((i) => notas[i][0] === alvo[0] && !!(notas[i][4] && notas[i][4].grace) === grace);
    const novaSel = { m, ks };
    setSel(novaSel);
    ouvirEvento(draft, novaSel);
  };

  const opcoes = useMemo(() => {
    if (!sel) return [];
    const notas = draft.measures[sel.m].notes;
    const ns = sel.ks.map((k) => notas[k]);
    const pitches = ns.map((n) => T[n[2]] + n[3]);
    // posição de referência: o ataque anterior
    let ref = null;
    outer: for (let mi = sel.m; mi >= 0; mi--) {
      const lista = draft.measures[mi].notes.filter((n) => (mi < sel.m || n[0] < ns[0][0]) && n[3] > 0);
      if (lista.length) { const ult = lista.reduce((a, b) => (b[0] >= a[0] ? b : a)); ref = ult[3]; break outer; }
    }
    return alternativasPosicao(pitches, draft.tuning, ref).slice(0, 12).map((o) => ({
      ...o,
      atual: o.cordas.every((c, i) => c === ns[i][2] && o.casas[i] === ns[i][3]),
    }));
  }, [sel, draft, T]);

  const aplicar = (o) => {
    setHistorico((h) => [...h, { draft, correcoes }]);
    const novo = JSON.parse(JSON.stringify(draft));
    sel.ks.forEach((k, i) => { novo.measures[sel.m].notes[k][2] = o.cordas[i]; novo.measures[sel.m].notes[k][3] = o.casas[i]; });
    setDraft(novo);
    ouvirEvento(novo);
  };
  // corrigir a NOTA (muda a altura): mesma corda, outra casa
  const corrigir = (k, novaCasa) => {
    const nota = draft.measures[sel.m].notes[k];
    const casa = Math.max(0, Math.min(17, Math.round(Number(novaCasa))));
    if (!Number.isFinite(casa) || casa === nota[3]) return;
    setHistorico((h) => [...h, { draft, correcoes }]);
    const novo = JSON.parse(JSON.stringify(draft));
    novo.measures[sel.m].notes[k][3] = casa;
    setDraft(novo);
    ouvirEvento(novo);
    const chave = `${sel.m}:${k}`;
    setCorrecoes((c) => {
      const d = (c[chave] || 0) + (casa - nota[3]);
      const n = { ...c }; if (d) n[chave] = d; else delete n[chave];
      return n;
    });
  };
  const desfazer = () => {
    setHistorico((h) => {
      if (!h.length) return h;
      const ult = h[h.length - 1]; setDraft(ult.draft); setCorrecoes(ult.correcoes);
      return h.slice(0, -1);
    });
  };
  const nCorrecoes = Object.keys(correcoes).length;

  const salvar = async () => {
    setSalvando(true);
    try { await onSalvar(draft, correcoes); } finally { setSalvando(false); }
  };

  // ---------- navegação entre notas ----------
  const [minimizado, setMinimizado] = useState(false);
  const eventos = useMemo(() => {
    const out = [];
    draft.measures.forEach((m, mi) => {
      const grupos = new Map();
      (m.notes || []).forEach((n, k) => {
        const g = !!(n[4] && n[4].grace);
        const chave = `${n[0]}|${g ? 0 : 1}`;
        if (!grupos.has(chave)) grupos.set(chave, { m: mi, ks: [], t: n[0], g });
        grupos.get(chave).ks.push(k);
      });
      [...grupos.values()].sort((a, b) => a.t - b.t || (a.g ? -1 : 1)).forEach((e) => out.push({ m: e.m, ks: e.ks }));
    });
    return out;
  }, [draft]);
  const posAtual = sel ? eventos.findIndex((e) => e.m === sel.m && e.ks[0] === sel.ks[0]) : -1;
  const irPara = (delta) => {
    if (!eventos.length) return;
    const i = posAtual < 0 ? 0 : Math.max(0, Math.min(eventos.length - 1, posAtual + delta));
    const e = eventos[i]; setSel(e); ouvirEvento(draft, e);
  };
  useEffect(() => {
    const tecla = (ev) => {
      if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
      if (ev.key === "ArrowRight") { ev.preventDefault(); irPara(1); }
      else if (ev.key === "ArrowLeft") { ev.preventDefault(); irPara(-1); }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  // ---------- ouvir ----------
  const dobra = (corda) => instrumento === "viola" && (draft.octavePairs || []).map(Number).includes(Number(corda));
  const notasDoCompasso = (d, m, desloc = 0) => (d.measures[m]?.notes || []).map((n) => ({
    midi: T[n[2]] + n[3], dobra: dobra(n[2]),
    tempo: desloc + n[0] - (n[4] && n[4].grace ? 0.12 : 0),
  }));
  const ouvirEvento = (d = draft, s2 = sel) => {
    if (!s2) return;
    tocarNotas(s2.ks.map((k) => { const n = d.measures[s2.m].notes[k]; return { midi: T[n[2]] + n[3], dobra: dobra(n[2]), tempo: 0 }; }), draft.bpm);
  };
  const ouvirCompasso = () => { if (sel) tocarNotas(notasDoCompasso(draft, sel.m), draft.bpm); };
  const ouvirTrecho = () => {
    if (!sel) return;
    const bpb = Number(draft.beatsPerBar) || 4, ini = Math.max(0, sel.m - 1), fim = Math.min(draft.measures.length - 1, sel.m + 1);
    const lista = [];
    for (let m = ini; m <= fim; m++) lista.push(...notasDoCompasso(draft, m, (m - ini) * bpb));
    tocarNotas(lista, draft.bpm);
  };
  useEffect(() => () => pararSom(), []);

  // compasso selecionado, ampliado dentro do painel
  const zoomHtml = useMemo(() => {
    if (!sel) return "";
    const sub = { ...draft, measures: [draft.measures[sel.m]] };
    return tabParaImpressaoHTML(sub, { porLinha: 1 });
  }, [sel, draft]);
  const zoomRef = useRef(null);
  useEffect(() => {
    const box = zoomRef.current; if (!box || !sel) return;
    sel.ks.forEach((k) => box.querySelectorAll(`.n[data-m="0"][data-k="${k}"]`).forEach((g) => g.classList.add("tj-sel")));
  }, [sel, zoomHtml]);
  const clicarZoom = (e) => {
    const g = e.target.closest?.(".n[data-m]");
    if (!g || !sel) return;
    const k = Number(g.dataset.k), notas = draft.measures[sel.m].notes, alvo = notas[k];
    const grace = !!(alvo[4] && alvo[4].grace);
    const novaSel = { m: sel.m, ks: notas.map((n, i) => i).filter((i) => notas[i][0] === alvo[0] && !!(notas[i][4] && notas[i][4].grace) === grace) };
    setSel(novaSel); ouvirEvento(draft, novaSel);
  };

  const botao = "h-9 px-3 rounded-lg border text-sm whitespace-nowrap";
  return (
    <div className="border-2 border-[#D4AF37] rounded-xl p-3 bg-[#FFFBF0] space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="text-[#5a3e28]">Editar digitação</strong>
        <span className="text-xs text-[#6E6457]">
          {instrumento === "viola" ? "Viola" : "Violão"} · tom {tom} — toque numa nota da tablatura.
        </span>
      </div>

      <style>{`.tj-editor .n,.tj-zoom .n{cursor:pointer}.tj-editor .n rect,.tj-zoom .n rect{stroke:transparent;stroke-width:16px;paint-order:stroke}.tj-editor .n.tj-sel rect,.tj-zoom .n.tj-sel rect{fill:#FDE68A;stroke:#B45309;stroke-width:3px}.tj-editor .n:hover rect,.tj-zoom .n:hover rect{fill:#FEF3C7}.tj-zoom .tj-info,.tj-zoom .mnum{display:none}`}</style>
      <div ref={boxRef} className="tj-editor overflow-x-auto" onClick={(e) => { clicar(e); }} dangerouslySetInnerHTML={{ __html: html }} />

      <div className="sticky bottom-0 z-20 -mx-3 -mb-3 px-3 pt-2 pb-3 bg-[#FFFBF0] border-t-2 border-[#D4AF37] shadow-[0_-4px_12px_rgba(0,0,0,0.08)] rounded-b-xl max-h-[50vh] overflow-y-auto">
        {/* linha de comandos: sempre visível */}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => irPara(-1)} disabled={posAtual <= 0 && !!sel} aria-label="Nota anterior"
            className={`${botao} border-[#D9D2C6] bg-white disabled:opacity-40`}>◀</button>
          <span className="text-sm font-semibold text-[#5a3e28] min-w-[92px] text-center">{sel ? `Compasso ${sel.m + 1}` : "Escolha a nota"}</span>
          <button type="button" onClick={() => irPara(1)} disabled={posAtual >= eventos.length - 1} aria-label="Próxima nota"
            className={`${botao} border-[#D9D2C6] bg-white disabled:opacity-40`}>▶</button>
          {sel && <>
            <button type="button" onClick={() => ouvirEvento()} className={`${botao} border-[#D4AF37] bg-white`}>♪ Ouvir nota</button>
            <button type="button" onClick={ouvirCompasso} className={`${botao} border-[#D4AF37] bg-white`}>♪ Compasso</button>
            <button type="button" onClick={ouvirTrecho} className={`${botao} border-[#D4AF37] bg-white hidden sm:inline-block`}>♪ Trecho</button>
          </>}
          <div className="flex gap-2 ml-auto">
            <button type="button" onClick={desfazer} disabled={!alterado} className={`${botao} border-[#D9D2C6] bg-white disabled:opacity-40`}>Desfazer</button>
            <button type="button" onClick={salvar} disabled={!alterado || salvando} className={`${botao} bg-[#8B6F47] border-[#8B6F47] text-white font-semibold disabled:opacity-40`}>{salvando ? "Salvando…" : "Salvar"}</button>
            <button type="button" onClick={() => setMinimizado((v) => !v)} className={`${botao} border-[#D9D2C6] bg-white`} aria-label={minimizado ? "Abrir painel" : "Minimizar painel"}>{minimizado ? "▴" : "▾"}</button>
            <button type="button" onClick={onCancelar} className={`${botao} border-[#D9D2C6] bg-white`}>Fechar</button>
          </div>
        </div>
        {nCorrecoes > 0 && (
          <div className="text-xs text-[#B45309] mt-1">{nCorrecoes} nota(s) corrigida(s) — ao salvar, vale para viola, violão, todos os tons, impressão e apostilas.</div>
        )}

        {minimizado ? null : sel ? (
          <div className="mt-2 grid gap-3 md:grid-cols-[minmax(0,300px)_1fr] items-start">
            {/* compasso ampliado */}
            <div ref={zoomRef} className="tj-zoom bg-white rounded-lg border border-[#E8DCC0] p-1 max-w-[300px] max-h-[200px] overflow-hidden mx-auto md:mx-0" onClick={clicarZoom} dangerouslySetInnerHTML={{ __html: zoomHtml }} />

            <div className="space-y-3 min-w-0">
              {/* corrigir a nota */}
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-[#8B6F47] mb-1">Corrigir nota</div>
                <div className="flex flex-wrap gap-2">
                  {sel.ks.map((k) => {
                    const n = draft.measures[sel.m].notes[k];
                    const altura = T[n[2]] + n[3];
                    const mudou = !!correcoes[`${sel.m}:${k}`];
                    return (
                      <div key={k} className={`rounded-lg border p-1.5 bg-white ${mudou ? "border-[#B45309]" : "border-[#E8DCC0]"}`}>
                        <div className="text-[11px] text-[#6E6457] text-center">{nomeCorda} {n[2]}</div>
                        <div className="flex items-center gap-1">
                          <button type="button" aria-label="Uma casa abaixo" onClick={() => corrigir(k, n[3] - 1)} disabled={n[3] <= 0}
                            className="w-8 h-8 rounded border border-[#D9D2C6] font-bold disabled:opacity-40">−</button>
                          <input type="number" min={0} max={17} value={n[3]} inputMode="numeric" onChange={(e) => corrigir(k, e.target.value)}
                            className="w-11 h-8 text-center border border-[#D9D2C6] rounded" aria-label={`Casa no ${nomeCorda} ${n[2]}`} />
                          <button type="button" aria-label="Uma casa acima" onClick={() => corrigir(k, n[3] + 1)} disabled={n[3] >= 17}
                            className="w-8 h-8 rounded border border-[#D9D2C6] font-bold disabled:opacity-40">+</button>
                        </div>
                        <div className="text-sm text-center text-[#5a3e28] font-semibold">{NOMES_NOTA[((altura % 12) + 12) % 12]}{mudou && <span className="text-[10px] text-[#B45309] font-normal"> corrigida</span>}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* trocar a posição (mesma nota) */}
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-[#8B6F47] mb-1">
                  Trocar posição <span className="normal-case font-normal text-[#6E6457]">(mesma nota — {nomeCorda}:casa)</span>
                </div>
                {opcoes.length > 1 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {opcoes.map((o, i) => (
                      <button key={i} type="button" disabled={o.atual} onClick={() => aplicar(o)}
                        title={o.cordas.map((c, j) => `${nomeCorda} ${c}, casa ${o.casas[j]}`).join(" · ")}
                        className={`px-2.5 h-8 rounded-lg border text-sm font-mono ${o.atual ? "bg-[#8B6F47] text-white border-[#8B6F47]" : "bg-white border-[#D9D2C6] hover:border-[#8B6F47]"}`}>
                        {o.cordas.map((c, j) => `${c}:${o.casas[j]}`).join("  ")}
                      </button>
                    ))}
                  </div>
                ) : <div className="text-xs text-[#6E6457]">Não há outra posição tocável para esta nota.</div>}
              </div>

              {temEdicao && (
                <button type="button" onClick={onRestaurar} className="text-xs text-[#B91C1C] underline">Voltar à digitação automática deste instrumento</button>
              )}
            </div>
          </div>
        ) : (
          <div className="text-sm text-[#6E6457] mt-1">Toque numa nota da tablatura (ou use ◀ ▶ / as setas do teclado) para corrigir a casa ou trocar a posição.</div>
        )}
      </div>
    </div>
  );
}
