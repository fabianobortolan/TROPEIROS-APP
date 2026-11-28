// =============================================================================
// Edge Function "backup" — cópia de segurança do banco do app.
//   { acao: "gerar" }  → copia TODAS as tabelas do app para o cofre "backups"
//                         (arquivo .json.gz), mantendo só as 8 cópias mais novas.
//   { acao: "listar" } → lista as cópias com link de download (válido 1 hora).
// Quem pode chamar: o agendamento semanal (cabeçalho x-backup-key, chave no
// vault) ou um usuário logado com papel "admin".
// Os arquivos de mídia (playbacks, PDFs, imagens) NÃO entram: só o banco.
// =============================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BUCKET = "backups";
const MANTER = 8;
const LOTE = 1000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-backup-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const sb = createClient(URL_SB, SERVICE, { auth: { persistSession: false } });

async function autorizado(req: Request): Promise<{ ok: boolean; quem: string }> {
  const chave = req.headers.get("x-backup-key");
  if (chave) {
    const { data } = await sb.rpc("backup_conferir_chave", { k: chave });
    return { ok: data === true, quem: "agendamento" };
  }
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return { ok: false, quem: "" };
  const { data: u } = await sb.auth.getUser(token);
  if (!u?.user) return { ok: false, quem: "" };
  const { data: p } = await sb.from("profiles").select("role,email").eq("id", u.user.id).maybeSingle();
  return { ok: p?.role === "admin", quem: p?.email || u.user.email || "admin" };
}

async function lerTabela(t: string) {
  const linhas: unknown[] = [];
  for (let de = 0; ; de += LOTE) {
    const { data, error } = await sb.from(t).select("*").order("id").range(de, de + LOTE - 1);
    if (error) throw new Error(`Erro ao ler ${t}: ${error.message}`);
    linhas.push(...data);
    if (data.length < LOTE) break;
  }
  return linhas;
}

async function gzip(texto: string): Promise<Uint8Array> {
  const fluxo = new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
}

async function listar(comLinks: boolean) {
  const { data, error } = await sb.storage.from(BUCKET).list("", { limit: 100, sortBy: { column: "name", order: "desc" } });
  if (error) throw new Error(error.message);
  const arqs = (data || []).filter((a) => a.name.endsWith(".json.gz"));
  if (!comLinks) return arqs;
  return await Promise.all(arqs.map(async (a) => {
    const { data: s } = await sb.storage.from(BUCKET).createSignedUrl(a.name, 3600, { download: a.name });
    return { nome: a.name, tamanho: a.metadata?.size ?? null, criado: a.created_at, link: s?.signedUrl ?? null };
  }));
}

async function gerar(quem: string) {
  const { data: tabelas, error } = await sb.rpc("backup_listar_tabelas");
  if (error) throw new Error(error.message);
  const conteudo: Record<string, unknown[]> = {};
  const contagem: Record<string, number> = {};
  for (const t of tabelas as string[]) {
    conteudo[t] = await lerTabela(t);
    contagem[t] = conteudo[t].length;
  }
  const agora = new Date();
  const doc = {
    app: "Tropeiros do Bebedouro",
    formato: 1,
    gerado_em: agora.toISOString(),
    gerado_por: quem,
    contagem,
    tabelas: conteudo,
  };
  const bytes = await gzip(JSON.stringify(doc));
  // nome no horário de Brasília: banco-2026-11-28_1830.json.gz
  const br = new Date(agora.getTime() - 3 * 3600 * 1000).toISOString();
  const nome = `banco-${br.slice(0, 10)}_${br.slice(11, 13)}${br.slice(14, 16)}.json.gz`;
  const up = await sb.storage.from(BUCKET).upload(nome, bytes, { contentType: "application/gzip", upsert: true });
  if (up.error) throw new Error(`Erro ao salvar: ${up.error.message}`);

  // mantém só as 8 mais novas
  const todas = await listar(false);
  const velhas = todas.slice(MANTER).map((a) => a.name);
  if (velhas.length) await sb.storage.from(BUCKET).remove(velhas);

  return { nome, tamanho: bytes.length, contagem, removidas: velhas };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { ok, quem } = await autorizado(req);
    if (!ok) return resp({ error: "Acesso restrito a administradores." }, 403);
    const { acao } = await req.json().catch(() => ({ acao: "gerar" }));
    if (acao === "listar") return resp({ copias: await listar(true) });
    return resp(await gerar(quem));
  } catch (e) {
    return resp({ error: (e as Error).message }, 500);
  }
});
