import { useEffect, useState } from "react";
import { supabase } from "@/api/base44Client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DatabaseBackup, Download, RefreshCw, ShieldCheck } from "lucide-react";

// Cópias de segurança do banco (músicas, cifras, análises, solos, repertórios...).
// Geradas automaticamente todo domingo às 3h; o app guarda as 8 mais recentes.
const fmtTam = (b) => (b ? `${(b / 1024 / 1024).toFixed(1)} MB` : "—");
const fmtData = (nome) => {
  const m = nome.match(/banco-(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} às ${m[4]}:${m[5]}` : nome;
};

async function chamar(acao) {
  const { data, error } = await supabase.functions.invoke("backup", { body: { acao } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch { /* mantém msg */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export default function AdminBackup() {
  const [copias, setCopias] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const carregar = async () => {
    setCarregando(true); setErro("");
    try { setCopias((await chamar("listar")).copias || []); }
    catch (e) { setErro(e.message); }
    finally { setCarregando(false); }
  };

  useEffect(() => { carregar(); }, []);

  const gerarAgora = async () => {
    setGerando(true); setErro(""); setAviso("");
    try {
      const r = await chamar("gerar");
      setAviso(`Cópia criada: ${fmtTam(r.tamanho)}, ${r.contagem?.song ?? 0} músicas.`);
      await carregar();
    } catch (e) { setErro(e.message); }
    finally { setGerando(false); }
  };

  return (
    <Card className="border-[#D4C5B0] bg-white">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-[#8B6F47]">
          <DatabaseBackup className="w-5 h-5" /> Cópias de segurança
        </CardTitle>
        <p className="text-sm text-[#A68A64]">
          O app faz uma cópia automática de todo o banco (músicas, cifras, análises, solos,
          repertórios e cadastros) todo domingo às 3h e guarda as 8 mais recentes.
          Baixe uma de vez em quando e guarde no Google Drive ou no computador.
          Os playbacks, PDFs e imagens não entram na cópia.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button onClick={gerarAgora} disabled={gerando} className="bg-[#8B6F47] hover:bg-[#6F5838] text-white">
            <ShieldCheck className="w-4 h-4 mr-2" />
            {gerando ? "Gerando cópia..." : "Fazer cópia agora"}
          </Button>
          <Button variant="outline" onClick={carregar} disabled={carregando}>
            <RefreshCw className={`w-4 h-4 mr-2 ${carregando ? "animate-spin" : ""}`} /> Atualizar
          </Button>
        </div>

        {aviso && <p className="text-sm text-green-700 bg-green-50 rounded p-2">{aviso}</p>}
        {erro && <p className="text-sm text-red-700 bg-red-50 rounded p-2">{erro}</p>}

        {!carregando && copias.length === 0 && !erro && (
          <p className="text-sm text-gray-500">Nenhuma cópia ainda.</p>
        )}

        <ul className="divide-y divide-[#EFE6D8]">
          {copias.map((c, i) => (
            <li key={c.nome} className="flex items-center justify-between gap-3 py-2">
              <div>
                <p className="font-medium text-[#5C4A32]">
                  {fmtData(c.nome)} {i === 0 && <span className="text-xs text-green-700 ml-1">(mais recente)</span>}
                </p>
                <p className="text-xs text-gray-500">{fmtTam(c.tamanho)}</p>
              </div>
              {c.link && (
                <a href={c.link} download={c.nome}>
                  <Button size="sm" variant="outline"><Download className="w-4 h-4 mr-1" /> Baixar</Button>
                </a>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
