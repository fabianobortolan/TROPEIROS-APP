import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Wifi, WifiOff, Download, CheckCircle2, Music, Headphones, Trash2, Smartphone, ListMusic, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { readFromLocal } from "@/components/utils/useOfflineDB";
import useOnline from "@/hooks/useOnline";
import {
  temSuporte, estado, baixarBiblioteca, baixarArquivos, contarPlaybacks, apagarArquivos,
  espacoUsado, estimativaMB,
} from "@/lib/semInternet";

const fmtData = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const fmtMB = (b) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.round(b / 1024 ** 2)} MB`);
const ehIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalado = () => window.matchMedia?.("(display-mode: standalone)")?.matches || window.navigator.standalone === true;

function Barra({ feito, total }) {
  const pct = total ? Math.round((feito / total) * 100) : 0;
  return (
    <div className="w-full h-2 bg-[#EFE6D8] rounded-full overflow-hidden mt-2">
      <div className="h-full bg-[#8B6F47] transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}

function Bloco({ icone: Icone, titulo, children }) {
  return (
    <section className="bg-white border border-[#E6DCC8] rounded-2xl p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-bold text-[#6B4F2E] mb-2">
        <Icone className="w-5 h-5" /> {titulo}
      </h2>
      {children}
    </section>
  );
}

export default function SemInternet() {
  const online = useOnline();
  const [est, setEst] = useState(estado());
  const [musicas, setMusicas] = useState([]);
  const [repertorios, setRepertorios] = useState([]);
  const [contagens, setContagens] = useState({}); // id → {total, salvos}; "todos"
  const [espaco, setEspaco] = useState(null);
  const [trabalho, setTrabalho] = useState(null); // {id, texto, feito, total}
  const [msg, setMsg] = useState("");
  const cancelar = useRef({ atual: false });

  const recarregar = useCallback(async () => {
    setEst(estado());
    const [ms, reps] = await Promise.all([readFromLocal("songs").catch(() => []), readFromLocal("setlists").catch(() => [])]);
    setMusicas(ms || []);
    setRepertorios(reps || []);
    const c = { todos: await contarPlaybacks(ms) };
    for (const r of reps || []) {
      const lista = (r.songs || []).map((id) => (ms || []).find((m) => m.id === id)).filter(Boolean);
      c[r.id] = await contarPlaybacks(lista);
    }
    setContagens(c);
    setEspaco(await espacoUsado());
  }, []);

  useEffect(() => { recarregar(); }, [recarregar]);

  const musicasDe = (r) => (r.songs || []).map((id) => musicas.find((m) => m.id === id)).filter(Boolean);

  const executar = async (id, texto, fn) => {
    setMsg(""); cancelar.current = { atual: false };
    setTrabalho({ id, texto, feito: 0, total: 0 });
    let aviso = "";
    try {
      aviso = await fn((p) => setTrabalho((t) => ({ ...t, ...p })));
    } catch (e) {
      aviso = e.message || "Não foi possível concluir. Tente de novo.";
    }
    await recarregar();
    setTrabalho(null);
    setMsg(aviso || "");
  };

  const baixarDados = () => executar("dados", "Baixando a biblioteca…", async (p) => {
    const r = await baixarBiblioteca((x) => p({ texto: `Baixando: ${x.etapa}…`, feito: x.feito, total: x.total }));
    return `Biblioteca no aparelho: ${r.musicas} músicas.`;
  });

  // Antes dos playbacks, garante os dados (cifras) no aparelho
  const baixarPlaybacks = (id, lista, nome) => executar(id, `Baixando ${nome}…`, async (p) => {
    if (!estado()?.dadosEm) await baixarBiblioteca();
    const r = await baixarArquivos(lista, (x) => p({ texto: `Baixando ${nome}: ${x.feito} de ${x.total}`, feito: x.feito, total: x.total }), cancelar.current);
    return (r.cancelado ? "Download interrompido. O que já baixou continua no aparelho."
      : r.falhas ? `Pronto, mas ${r.falhas} arquivo(s) não baixaram. Tente de novo com internet melhor.`
      : `${nome}: tudo no aparelho.`);
  });

  const apagar = async () => {
    if (!confirm("Apagar do aparelho os playbacks e PDFs baixados? As cifras continuam.")) return;
    await apagarArquivos();
    setMsg("Playbacks apagados do aparelho.");
    recarregar();
  };

  if (!temSuporte()) {
    return <div className="p-6 text-[#6B4F2E]">Este navegador não permite usar o app sem internet. Use o Chrome (Android) ou o Safari (iPhone).</div>;
  }

  const ocupado = !!trabalho;
  const todos = contagens.todos || { total: 0, salvos: 0 };

  return (
    <div className="bg-[#FBF7EF] min-h-screen p-4 md:p-8">
      <div className="max-w-2xl mx-auto space-y-4">
        <header>
          <h1 className="text-2xl font-bold text-[#6B4F2E]" style={{ fontFamily: "Bitter, Georgia, serif" }}>Usar sem internet</h1>
          <p className="text-sm text-[#8B6F47] mt-1">
            Baixe as músicas para o aparelho e toque no show, no sítio ou onde o sinal falhar.
          </p>
          <div className={`inline-flex items-center gap-2 mt-3 px-3 py-1 rounded-full text-sm font-semibold ${online ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900"}`}>
            {online ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            {online ? "Com internet" : "Sem internet — usando o que está no aparelho"}
          </div>
        </header>

        {trabalho && (
          <div className="bg-white border border-[#D4C5B0] rounded-2xl p-4">
            <p className="text-sm font-medium text-[#6B4F2E] flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {trabalho.texto}</p>
            {trabalho.total > 0 && <Barra feito={trabalho.feito} total={trabalho.total} />}
            {trabalho.id !== "dados" && (
              <button className="text-xs text-red-700 mt-2 underline" onClick={() => { cancelar.current.atual = true; }}>Parar</button>
            )}
            <p className="text-xs text-gray-500 mt-2">Deixe esta tela aberta até terminar.</p>
          </div>
        )}
        {msg && <p className="text-sm bg-[#F3EAD6] text-[#5C4A32] rounded-xl p-3">{msg}</p>}

        <Bloco icone={Music} titulo="1. Cifras, acordes e repertórios">
          {est?.dadosEm ? (
            <p className="text-sm text-green-800 flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" /> {est.musicas} músicas no aparelho (atualizado em {fmtData(est.dadosEm)})
            </p>
          ) : (
            <p className="text-sm text-[#8B6F47]">Ainda não baixado. Ocupa cerca de 15 MB.</p>
          )}
          <p className="text-xs text-gray-500 mt-1">Com internet, o app atualiza isso sozinho a cada 12 horas.</p>
          <Button onClick={baixarDados} disabled={!online || ocupado} className="mt-3 w-full bg-[#8B6F47] hover:bg-[#6F5838] text-white min-h-[44px]">
            <Download className="w-4 h-4 mr-2" /> {est?.dadosEm ? "Atualizar agora" : "Baixar biblioteca"}
          </Button>
        </Bloco>

        <Bloco icone={ListMusic} titulo="2. Playbacks dos repertórios">
          <p className="text-sm text-[#8B6F47] mb-2">Baixe só o repertório do próximo show: é rápido e ocupa pouco espaço.</p>
          {repertorios.length === 0 && (
            <p className="text-sm text-gray-500">
              Nenhum repertório no aparelho. {est?.dadosEm ? <Link className="underline" to="/setlists">Monte um repertório</Link> : "Baixe a biblioteca primeiro."}
            </p>
          )}
          <ul className="divide-y divide-[#EFE6D8]">
            {repertorios.map((r) => {
              const c = contagens[r.id] || { total: 0, salvos: 0 };
              const pronto = c.total > 0 && c.salvos === c.total;
              return (
                <li key={r.id} className="py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-[#5C4A32] truncate">{r.name}</p>
                    <p className={`text-xs ${pronto ? "text-green-700" : "text-gray-500"}`}>
                      {(r.songs || []).length} músicas · {c.total ? `playbacks ${c.salvos} de ${c.total}` : "sem playbacks"}{pronto ? " ✓" : ""}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" disabled={!online || ocupado || pronto}
                    onClick={() => baixarPlaybacks(r.id, musicasDe(r), `"${r.name}"`)} className="min-h-[40px]">
                    {pronto ? <CheckCircle2 className="w-4 h-4" /> : <><Download className="w-4 h-4 mr-1" />Baixar</>}
                  </Button>
                </li>
              );
            })}
          </ul>
        </Bloco>

        <Bloco icone={Headphones} titulo="3. Todos os playbacks (opcional)">
          <p className="text-sm text-[#8B6F47]">
            {todos.salvos} de {todos.total} no aparelho.
            {todos.total > todos.salvos && ` Faltam cerca de ${estimativaMB(todos.total - todos.salvos)} MB.`}
          </p>
          <p className="text-xs text-gray-500 mt-1">Use de preferência no Wi-Fi.</p>
          <Button variant="outline" disabled={!online || ocupado || !todos.total || todos.salvos === todos.total}
            onClick={() => baixarPlaybacks("todos", musicas, "todos os playbacks")} className="mt-3 w-full min-h-[44px]">
            <Download className="w-4 h-4 mr-2" /> Baixar todos os playbacks
          </Button>
        </Bloco>

        <Bloco icone={Smartphone} titulo="Neste aparelho">
          {espaco && <p className="text-sm text-[#5C4A32]">Espaço usado pelo app: {fmtMB(espaco.usado)} (livre: {fmtMB(espaco.livre)})</p>}
          {ehIphone() && !instalado() && (
            <p className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 mt-2">
              <strong>iPhone:</strong> toque em Compartilhar → <strong>Adicionar à Tela de Início</strong> e abra o app por lá.
              Sem isso, o iPhone pode apagar o que foi baixado depois de alguns dias sem uso.
            </p>
          )}
          <p className="text-xs text-gray-500 mt-2">
            Sem internet dá para ver as bibliotecas, abrir cifras, usar o Modo palco, os repertórios e tocar os playbacks baixados.
            Editar e cadastrar músicas precisa de internet.
          </p>
          <button onClick={apagar} disabled={ocupado} className="mt-3 text-sm text-red-700 flex items-center gap-1">
            <Trash2 className="w-4 h-4" /> Apagar playbacks baixados
          </button>
        </Bloco>
      </div>
    </div>
  );
}
