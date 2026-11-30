// Som de corda dedilhada (Karplus-Strong), o mesmo timbre do "Tocar junto".
// Usado no editor de digitação para ouvir a nota/compasso antes de salvar.
let ctx = null, master = null, keepAlive = null;
const cache = new Map();
let vozes = [];

function silentWavUrl() {
  const sr = 8000, n = sr / 2, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, "data"); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

// Chamar dentro do toque/clique do usuário (celular só libera o som assim).
function destravar() {
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch { /* sem suporte */ }
  try {
    if (!keepAlive) {
      keepAlive = document.createElement("audio");
      keepAlive.src = silentWavUrl(); keepAlive.loop = true;
      keepAlive.setAttribute("playsinline", "");
    }
    if (keepAlive.paused) keepAlive.play()?.catch?.(() => {});
  } catch { /* segue */ }
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.7;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state !== "running") ctx.resume().catch(() => {});
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
  const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
}

function buffer(midi) {
  if (cache.has(midi)) return cache.get(midi);
  const f = 440 * Math.pow(2, (midi - 69) / 12), sr = ctx.sampleRate, len = Math.floor(sr * 2.2);
  const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  const N = Math.max(2, Math.round(sr / f)), ring = new Float32Array(N);
  let prev = 0;
  for (let i = 0; i < N; i++) { const r = Math.random() * 2 - 1; prev = prev * 0.35 + r * 0.65; ring[i] = prev; }
  const decay = f > 600 ? 0.9965 : 0.998; let idx = 0;
  for (let i = 0; i < len; i++) { const a = ring[idx], b = ring[(idx + 1) % N]; d[i] = a; ring[idx] = decay * 0.5 * (a + b); idx = (idx + 1) % N; }
  let peak = 0; for (let i = 0; i < Math.min(len, 4000); i++) peak = Math.max(peak, Math.abs(d[i]));
  const k = peak ? 0.9 / peak : 1, fade = Math.floor(sr * 0.25);
  for (let i = 0; i < len; i++) { d[i] *= k; if (i > len - fade) d[i] *= (len - i) / fade; }
  cache.set(midi, buf); return buf;
}

export function pararSom() {
  if (!ctx) return;
  const now = ctx.currentTime;
  vozes.forEach((v) => { try { v.g.gain.setTargetAtTime(0, now, 0.02); v.src.stop(now + 0.15); } catch { /* já parou */ } });
  vozes = [];
}

// notas: [{ midi, tempo (em tempos), dobra (bool: par oitavado da viola) }]
export function tocarNotas(notas, bpm = 90) {
  destravar();
  pararSom();
  const t0 = ctx.currentTime + 0.08, seg = 60 / (bpm || 90);
  for (const n of notas) {
    const at = t0 + (n.tempo || 0) * seg;
    const camadas = [[n.midi, 1, 0.30], [n.midi, 1.0025, 0.19]];
    if (n.dobra) camadas.push([n.midi + 12, 1, 0.14]);
    for (const [m, rate, vol] of camadas) {
      const src = ctx.createBufferSource(); src.buffer = buffer(m); src.playbackRate.value = rate;
      const g = ctx.createGain(); g.gain.value = vol; src.connect(g).connect(master); src.start(at);
      const o = { src, g }; vozes.push(o); src.onended = () => { vozes = vozes.filter((x) => x !== o); };
    }
  }
}
