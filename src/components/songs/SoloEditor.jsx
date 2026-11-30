import { useEffect, useMemo, useRef, useState } from "react";
import { tabParaImpressaoHTML } from "@/components/TocarJuntoPlayer";
import { alternativasPosicao } from "@/lib/soloTabUtils";

/**
 * Editor de digitação do solo — só para o administrador.
 * Clica-se numa nota e escolhe-se outra posição para a MESMA altura (ou o mesmo par de notas,
 * em terças/sextas). Ritmo e notas não mudam; só corda e casa.
 */
export default function SoloEditor({ tab, instrumento, tom, temEdicao, onSalvar, onCancelar, onRestaurar }) {
  const [draft, setDraft] = useState(() => JSON.parse(JSON.stringify(tab)));
  const [historico, setHistorico] = useState([]);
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
    setSel({ m, ks });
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
    setHistorico((h) => [...h, draft]);
    const novo = JSON.parse(JSON.stringify(draft));
    sel.ks.forEach((k, i) => { novo.measures[sel.m].notes[k][2] = o.cordas[i]; novo.measures[sel.m].notes[k][3] = o.casas[i]; });
    setDraft(novo);
  };
  const desfazer = () => { setHistorico((h) => { if (!h.length) return h; setDraft(h[h.length - 1]); return h.slice(0, -1); }); };

  const salvar = async () => {
    setSalvando(true);
    try { await onSalvar(draft); } finally { setSalvando(false); }
  };

  return (
    <div className="border-2 border-[#D4AF37] rounded-xl p-3 bg-[#FFFBF0] space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="text-[#5a3e28]">Editar digitação</strong>
        <span className="text-xs text-[#6E6457]">
          {instrumento === "viola" ? "Viola" : "Violão"} · tom {tom} — toque (ou clique) numa nota e escolha outra posição. As notas e o ritmo não mudam.
        </span>
      </div>

      <style>{`.tj-editor .n{cursor:pointer}.tj-editor .n rect{stroke:transparent;stroke-width:16px;paint-order:stroke}.tj-editor .n.tj-sel rect{fill:#FDE68A;stroke:#B45309;stroke-width:3px}.tj-editor .n:hover rect{fill:#FEF3C7}`}</style>
      <div ref={boxRef} className="tj-editor overflow-x-auto" onClick={clicar} dangerouslySetInnerHTML={{ __html: html }} />

      <div className="sticky bottom-0 z-20 -mx-3 -mb-3 px-3 pt-2 pb-3 bg-[#FFFBF0] border-t-2 border-[#D4AF37] shadow-[0_-4px_12px_rgba(0,0,0,0.08)] space-y-2 rounded-b-xl">
      {sel ? (
        <div className="space-y-2">
          <div className="text-sm text-[#5a3e28]">
            Compasso {sel.m + 1}: {opcoes.length > 1 ? "escolha a posição" : "não há outra posição tocável para esta nota"}
          </div>
          <div className="flex flex-wrap gap-2">
            {opcoes.map((o, i) => (
              <button
                key={i}
                type="button"
                disabled={o.atual}
                onClick={() => aplicar(o)}
                className={`px-3 py-1.5 rounded-lg border text-sm ${o.atual ? "bg-[#8B6F47] text-white border-[#8B6F47]" : "bg-white border-[#D9D2C6] hover:border-[#8B6F47]"}`}
              >
                {o.cordas.map((c, j) => `${nomeCorda} ${c} casa ${o.casas[j]}`).join(" · ")}
                {o.atual ? " (atual)" : ""}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="text-sm text-[#6E6457]">Toque numa nota da tablatura para ver as outras posições.</div>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={salvar} disabled={!alterado || salvando}
          className="px-4 py-2 rounded-lg bg-[#8B6F47] text-white font-semibold disabled:opacity-50">
          {salvando ? "Salvando…" : "Salvar digitação"}
        </button>
        <button type="button" onClick={desfazer} disabled={!alterado}
          className="px-4 py-2 rounded-lg border border-[#D9D2C6] disabled:opacity-50">Desfazer</button>
        <button type="button" onClick={onCancelar} className="px-4 py-2 rounded-lg border border-[#D9D2C6]">Fechar</button>
        {temEdicao && (
          <button type="button" onClick={onRestaurar}
            className="px-4 py-2 rounded-lg border border-[#B91C1C] text-[#B91C1C] ml-auto">Voltar à digitação automática</button>
        )}
      </div>
      </div>
    </div>
  );
}
