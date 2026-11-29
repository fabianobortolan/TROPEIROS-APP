// Service Worker — app Tropeiros do Bebedouro funcionando sem internet.
//  • App inteiro (telas, estilos, ícones) guardado na instalação.
//  • Playbacks e PDFs baixados pelo "Usar sem internet" tocam do aparelho,
//    inclusive com avanço/retrocesso (pedidos de trecho / Range).
//  • Página: tenta a rede por até 4 s; sinal fraco ou sem internet → cópia.
// No build, "__BUILD__" e "__PRECACHE__" são trocados (vite.config.js).

const BUILD = '__BUILD__';
const PRECACHE = /* lista do build */ __PRECACHE__;

const APP_CACHE = `tropeiros-app-${BUILD}`;
// Estes dois NÃO mudam de nome entre versões: guardam o que o usuário baixou.
const SONGS_CACHE = 'tropeiros-songs-v4';
const AUDIO_CACHE = 'tropeiros-audio-v4';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    // um a um: se algum falhar, os outros continuam guardados
    await Promise.all(PRECACHE.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const manter = [APP_CACHE, SONGS_CACHE, AUDIO_CACHE];
  event.waitUntil((async () => {
    const nomes = await caches.keys();
    await Promise.all(nomes.filter((n) => !manter.includes(n)).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.protocol.startsWith('http')) return;

  if (ehAudio(url)) { event.respondWith(audio(request)); return; }
  if (ehArquivoDeMusica(url)) { event.respondWith(redePrimeiro(request, SONGS_CACHE)); return; }
  if (ehApi(url)) return; // banco/login/funções: nunca do cache do SW
  if (request.mode === 'navigate') { event.respondWith(pagina(request)); return; }
  // Arquivos fixos do app (nomes com carimbo do build). Outras chamadas
  // (ex.: a checagem de versão nova "/?v=...") passam direto, sem guardar.
  if (ehEstatico(url) || url.pathname === '/manifest.json') {
    event.respondWith(cachePrimeiro(request, APP_CACHE));
  }
});

// ─── Estratégias ─────────────────────────────────────────────────────────────

async function pagina(request) {
  const cache = await caches.open(APP_CACHE);
  try {
    const resp = await comTempo(fetch(request), 4000);
    if (resp && resp.ok) cache.put('/index.html', resp.clone());
    return resp;
  } catch {
    return (await cache.match('/index.html')) || (await caches.match('/index.html')) || Response.error();
  }
}

async function cachePrimeiro(request, nome) {
  const salvo = await caches.match(request);
  if (salvo) return salvo;
  const resp = await fetch(request);
  if (resp && resp.status === 200 && resp.type !== 'opaque') {
    const cache = await caches.open(nome);
    cache.put(request, resp.clone());
  }
  return resp;
}

async function redePrimeiro(request, nome) {
  try {
    const resp = await comTempo(fetch(request), 8000);
    if (resp && resp.status === 200) (await caches.open(nome)).put(request, resp.clone());
    return resp;
  } catch {
    const salvo = await caches.match(request.url);
    if (salvo) return salvo;
    return new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

// Áudio: se foi baixado, toca do aparelho (respeitando o trecho pedido);
// senão vai direto à rede, sem guardar (pedidos parciais não podem ir pro cache).
async function audio(request) {
  const salvo = await caches.match(request.url, { ignoreVary: true });
  if (!salvo) return fetch(request);
  const range = request.headers.get('range');
  if (!range) return salvo;
  const blob = await salvo.blob();
  const total = blob.size;
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  let ini = m && m[1] ? Number(m[1]) : 0;
  let fim = m && m[2] ? Number(m[2]) : total - 1;
  if (m && !m[1] && m[2]) { ini = Math.max(0, total - Number(m[2])); fim = total - 1; }
  if (ini >= total) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  }
  fim = Math.min(fim, total - 1);
  return new Response(blob.slice(ini, fim + 1), {
    status: 206,
    headers: {
      'Content-Type': salvo.headers.get('Content-Type') || blob.type || 'audio/mp4',
      'Content-Range': `bytes ${ini}-${fim}/${total}`,
      'Content-Length': String(fim - ini + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

function comTempo(promessa, ms) {
  return new Promise((ok, falha) => {
    const t = setTimeout(() => falha(new Error('tempo esgotado')), ms);
    promessa.then((r) => { clearTimeout(t); ok(r); }, (e) => { clearTimeout(t); falha(e); });
  });
}

// ─── Classificação ───────────────────────────────────────────────────────────

function ehAudio(url) {
  return /\.(mp3|wav|ogg|m4a|aac|flac|mid|midi)$/i.test(url.pathname);
}

function ehArquivoDeMusica(url) {
  // Supabase: só arquivos públicos. NUNCA banco (/rest), login (/auth), funções.
  if (url.hostname.endsWith('supabase.co')) return url.pathname.startsWith('/storage/v1/object/public/');
  return /\.(pdf)$/i.test(url.pathname);
}

function ehApi(url) {
  return url.hostname.endsWith('supabase.co') || url.hostname.includes('base44') || url.pathname.startsWith('/api/');
}

function ehEstatico(url) {
  return /\.(js|css|woff2?|ttf|eot|ico|png|jpe?g|webp|svg)$/i.test(url.pathname);
}

// ─── Mensagens do app ────────────────────────────────────────────────────────
self.addEventListener('message', (event) => {
  if (event.data?.type === 'CLEAR_SONG_CACHE') {
    event.waitUntil(Promise.all([caches.delete(SONGS_CACHE), caches.delete(AUDIO_CACHE)])
      .then(() => event.source?.postMessage({ type: 'CACHE_CLEARED' })));
  }
});
