import React, { useEffect, useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { convertGpFile } from "@/lib/gpImport";
import { lerMusicXml, musicXmlParaTab } from "@/lib/musicxmlImport";
import { ALL_KEYS, ALL_MINOR_KEYS } from "@/utils/transposition";
import TocarJuntoPlayer from "@/components/TocarJuntoPlayer"; // usar o componente já existente, sem alterá-lo

// Importador de tablaturas Guitar Pro (.gp) e MusicXML (.musicxml/.xml, ex.: transcrição do Moises) para o Tocar Junto.
// - songId (opcional): quando aberto dentro da página de uma música, já vem associado a ela.
// - Aceita vários arquivos de uma vez e tenta achar a música pelo nome do arquivo / título interno.

const norm = (s) =>
  (s || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase().replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ").trim();

const VARIANTES = /\s+(?:-?\s*(?:[A-G]M?|EM|SOLO|SIMPLES|ORIGINAL|COMPLETA|NOVO|NOVA VERSAO|VERSAO \w+|\d+|I+))$/;
const EXT = /\.(gp|musicxml|xml)$/i;
const FAIXA_MOISES = /\s+-\s+(keys|piano|guitar|guitarra|violao|viola|bass|baixo|vocals|voz|other|outros|strings|drums|bateria|accordion|sanfona|acordeon|wind|brass|metais)$/i;
const semExt = (f) => f.replace(EXT, "").replace(FAIXA_MOISES, "");
function baseName(fileName) {
  let n = norm(semExt(fileName));
  for (let k = 0; k < 3; k++) n = n.replace(VARIANTES, "").trim();
  return n;
}
function acharMusica(songs, fileName, tituloInterno) {
  const cands = [norm(semExt(fileName)), baseName(fileName), norm((tituloInterno || "").replace(FAIXA_MOISES, ""))].filter(Boolean);
  const semArtigo = (s) => s.replace(/^(A|O|AS|OS) /, "");
  for (const c of cands) {
    const hit = songs.find((s) => norm(s.title) === c) || songs.find((s) => semArtigo(norm(s.title)) === semArtigo(c));
    if (hit) return hit.id;
  }
  return "";
}

export default function GpImporter({ songId: fixedSongId = null, onSaved }) {
  const [songs, setSongs] = useState([]);
  const [rows, setRows] = useState([]); // {key, fileName, tab, report, error, songId, status}
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    base44.entities.Song.list("title", 2000).then((list) =>
      setSongs(list.map((s) => ({ id: s.id, title: s.title, artist: s.artist, hasTab: !!(s.solo_tab && s.solo_tab.measures) })))
    );
  }, []);
  const songById = useMemo(() => Object.fromEntries(songs.map((s) => [s.id, s])), [songs]);

  async function onFiles(e) {
    const files = [...e.target.files];
    e.target.value = "";
    const novos = [];
    for (const f of files) {
      const key = f.name + ":" + f.size + ":" + f.lastModified;
      try {
        if (/\.(musicxml|xml)$/i.test(f.name)) {
          const lido = lerMusicXml(await f.text());
          const total = lido.compassos.length;
          const { tab, report, tom } = musicXmlParaTab(lido, { de: 1, ate: total });
          novos.push({ key, fileName: f.name, tipo: "xml", lido, de: 1, ate: total, total, tab, report, tom, tomDetectado: tom,
            songId: fixedSongId || acharMusica(songs, f.name, report.title), status: "" });
        } else {
          const { tab, report } = await convertGpFile(f);
          novos.push({ key, fileName: f.name, tipo: "gp", tab, report, songId: fixedSongId || acharMusica(songs, f.name, report.title), status: "" });
        }
      } catch (err) {
        novos.push({ key, fileName: f.name, error: err.message || String(err), songId: "", status: "" });
      }
    }
    setRows((r) => [...r.filter((x) => !novos.some((n) => n.key === x.key)), ...novos]);
  }

  const setRow = (key, patch) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  // MusicXML: escolher o trecho (ex.: só a introdução) refaz a tablatura
  const mudarTrecho = (row, de, ate) => {
    const d = Math.max(1, Math.min(row.total, Number(de) || 1));
    const a = Math.max(d, Math.min(row.total, Number(ate) || row.total));
    try {
      const { tab, report, tom } = musicXmlParaTab(row.lido, { de: d, ate: a });
      setRow(row.key, { de: d, ate: a, tab, report, tom: row.tom === row.tomDetectado ? tom : row.tom, tomDetectado: tom, status: "", error: undefined });
    } catch (err) {
      setRow(row.key, { de: d, ate: a, status: "erro: " + (err.message || err) });
    }
  };

  async function salvar(row) {
    if (!row.songId || !row.tab) return;
    setRow(row.key, { status: "salvando" });
    try {
      const atual = await base44.entities.Song.get(row.songId).catch(() => null);
      const patch = {
        solo_tab: row.tab,
        // tom em que o solo está: no .gp é o da cifra; no MusicXML, o reconhecido (ou escolhido)
        solo_key: row.tipo === "xml" ? (row.tom && row.tom !== atual?.main_key ? row.tom : null) : null,
        // tablatura nova: versões e ajustes da anterior não valem mais
        solo_tab_violao: null, solo_tab_viola: null, solo_edicoes: null,
      };
      if (atual?.solo_tab) patch.solo_tab_anterior = { tab: atual.solo_tab, data: new Date().toISOString() };
      // MusicXML vem sem cifras: aproveita as da tablatura atual quando é o mesmo trecho (mesmo nº de compassos e mesmo tom)
      const antiga = atual?.solo_tab;
      const tomAntigo = atual?.solo_key || atual?.main_key;
      if (row.tipo === "xml" && antiga?.measures?.length === row.tab.measures.length && (row.tom || "") === (tomAntigo || "")
          && antiga.measures.some((m) => (m.chords || []).length)) {
        patch.solo_tab = { ...row.tab, measures: row.tab.measures.map((m, i) => ({ ...m, chords: antiga.measures[i].chords || [] })) };
      }
      await base44.entities.Song.update(row.songId, patch);
      setRow(row.key, { status: "salvo" });
      setSongs((l) => l.map((s) => (s.id === row.songId ? { ...s, hasTab: true } : s)));
      onSaved && onSaved(row.songId);
    } catch (err) {
      setRow(row.key, { status: "erro: " + (err.message || err) });
    }
  }
  async function salvarTodos() {
    setBusy(true);
    for (const r of rows) if (r.tab && r.songId && r.status !== "salvo") await salvar(r);
    setBusy(false);
  }

  const prontos = rows.filter((r) => r.tab && r.songId && r.status !== "salvo").length;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-dashed p-6 text-center">
        <p className="font-semibold">Importar tablatura: Guitar Pro (.gp) ou MusicXML (Moises)</p>
        <p className="text-sm opacity-70 mb-3">
          .gp (Guitar Pro 7 ou 8): ritornelos, cifras, ligaduras e andamento vêm do arquivo.
          .musicxml (Moises): a digitação de viola é montada automaticamente e você escolhe o trecho (ex.: só a introdução).
        </p>
        <label className="inline-block cursor-pointer rounded-lg bg-amber-700 px-4 py-2 text-white">
          Escolher arquivo(s) .gp ou .musicxml
          <input type="file" accept=".gp,.musicxml,.xml,application/vnd.recordare.musicxml+xml,application/xml,text/xml" multiple className="hidden" onChange={onFiles} />
        </label>
      </div>

      {rows.length > 0 && (
        <div className="space-y-3">
          {rows.map((r) => {
            const song = songById[r.songId];
            return (
              <div key={r.key} className="rounded-xl border p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium">{r.fileName}</div>
                  <button className="text-sm opacity-60" onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))}>remover</button>
                </div>

                {r.error ? (
                  <div className="text-sm text-red-600">Não foi possível ler: {r.error}</div>
                ) : (
                  <>
                    <div className="text-sm opacity-80">
                      {r.report.title && <>Título no arquivo: <b>{r.report.title}</b> · </>}
                      {r.report.bpm} BPM · compasso {r.report.time} · {r.report.bars} compassos
                      {r.report.unrolled && ` (${r.report.originalBars} no arquivo, ritornelos desdobrados)`} · {r.report.notes} notas · {r.report.chords} cifras
                    </div>

                    {r.tipo === "xml" && (
                      <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-2 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">Trecho:</span>
                          <span>do compasso</span>
                          <input type="number" min={1} max={r.total} value={r.de} className="w-20 rounded border px-2 py-1"
                            onChange={(e) => mudarTrecho(r, e.target.value, r.ate)} />
                          <span>até o</span>
                          <input type="number" min={1} max={r.total} value={r.ate} className="w-20 rounded border px-2 py-1"
                            onChange={(e) => mudarTrecho(r, r.de, e.target.value)} />
                          <span className="opacity-70">(o arquivo tem {r.total} compassos)</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">Tom do solo:</span>
                          <select className="rounded border px-2 py-1" value={r.tom || ""} onChange={(e) => setRow(r.key, { tom: e.target.value || null, status: "" })}>
                            {[...ALL_KEYS, ...ALL_MINOR_KEYS].map((k) => <option key={k} value={k}>{k}</option>)}
                          </select>
                          <span className="opacity-70">reconhecido: {r.tomDetectado || "—"} · o solo segue o tom da cifra no app</span>
                        </div>
                        <div className="opacity-70">Digitação de viola montada automaticamente ({r.report.duasVozes} ataques em duas vozes). Depois de salvar, ajuste no “Editar digitação”.</div>
                      </div>
                    )}

                    {!fixedSongId && (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span>Música no app:</span>
                        <select className="rounded border px-2 py-1 max-w-full" value={r.songId}
                          onChange={(e) => setRow(r.key, { songId: e.target.value, status: "" })}>
                          <option value="">— escolha a música —</option>
                          {songs.map((s) => (
                            <option key={s.id} value={s.id}>{s.title}{s.artist ? ` — ${s.artist}` : ""}{s.hasTab ? " (já tem tablatura)" : ""}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    {song && song.hasTab && r.status !== "salvo" && (
                      <div className="text-sm text-amber-700">Esta música já tem tablatura; ao salvar, ela será substituída por esta.</div>
                    )}

                    {r.report.warnings.length > 0 && (
                      <ul className="text-sm text-amber-800 bg-amber-50 rounded p-2 list-disc pl-6">
                        {r.report.warnings.map((w, i) => <li key={i}>{w}</li>)}
                      </ul>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button className="rounded-lg border px-3 py-1.5 text-sm"
                        onClick={() => setPreview(preview === r.key ? null : r.key)}>
                        {preview === r.key ? "Fechar prévia" : "Ouvir prévia"}
                      </button>
                      <button className="rounded-lg bg-green-700 px-3 py-1.5 text-sm text-white disabled:opacity-40"
                        disabled={!r.songId || r.status === "salvando" || r.status === "salvo"} onClick={() => salvar(r)}>
                        {r.status === "salvo" ? "Salvo ✓" : r.status === "salvando" ? "Salvando…" : "Salvar no app"}
                      </button>
                      {r.status.startsWith("erro") && <span className="text-sm text-red-600">{r.status}</span>}
                    </div>

                    {preview === r.key && (
                      <div className="pt-2">
                        <TocarJuntoPlayer soloTab={r.tab} />
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}

          {rows.length > 1 && (
            <button className="w-full rounded-lg bg-green-700 px-4 py-2 text-white disabled:opacity-40"
              disabled={busy || prontos === 0} onClick={salvarTodos}>
              {busy ? "Salvando…" : `Salvar todas as prontas (${prontos})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}