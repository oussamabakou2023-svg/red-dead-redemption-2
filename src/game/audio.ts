// أصوات وموسيقى مولّدة برمجياً عبر WebAudio
let ctx: AudioContext | null = null;
let master: GainNode;
let noiseBuf: AudioBuffer;
let musicTimer = 0;
export let muted = false;

export function initAudio() {
  if (ctx) {
    void ctx.resume();
    return;
  }
  try {
    ctx = new AudioContext();
  } catch {
    return;
  }
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.6;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startMusic();
}

export function toggleMute() {
  muted = !muted;
  if (ctx) master.gain.value = muted ? 0 : 0.6;
}

function noise(dur: number, freq: number, vol: number, when = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 0.5, dur);
}

function tone(freq: number, dur: number, vol: number, type: OscillatorType = "triangle", when = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur);
}

export const sfx = {
  shot: () => {
    noise(0.35, 2600, 0.7);
    tone(90, 0.2, 0.5, "sine");
  },
  enemyShot: () => noise(0.25, 1500, 0.35),
  empty: () => tone(1200, 0.04, 0.15, "square"),
  reload: () => [0, 0.15, 0.3].forEach((w) => tone(500 + w * 900, 0.05, 0.15, "square", w)),
  hoof: () => noise(0.07, 500, 0.3),
  step: () => noise(0.05, 900, 0.08),
  coin: () => {
    tone(988, 0.1, 0.2, "square");
    tone(1319, 0.3, 0.2, "square", 0.08);
  },
  hurt: () => tone(140, 0.2, 0.3, "sawtooth"),
  whistle: () => {
    tone(1400, 0.18, 0.15, "sine");
    tone(1900, 0.3, 0.15, "sine", 0.18);
  },
  train: () => [311, 370, 466].forEach((f) => tone(f, 1.4, 0.08, "sawtooth")),
  win: () => [392, 494, 587, 784].forEach((f, i) => tone(f, 0.4, 0.2, "triangle", i * 0.13)),
  splash: () => noise(0.4, 1200, 0.25),
};

// لحن غيتار هادئ بطابع الغرب
function startMusic() {
  const chords = [
    [110, 165, 220, 262, 330],
    [98, 147, 196, 247, 294],
    [87, 131, 175, 220, 262],
    [82, 123, 165, 208, 247],
  ];
  const pattern = [0, 2, 3, 4, 3, 2, 1, 3];
  let step = 0;
  window.clearInterval(musicTimer);
  musicTimer = window.setInterval(() => {
    if (!ctx || muted || document.hidden) return;
    const c = chords[Math.floor(step / 16) % 4];
    tone(c[pattern[step % 8]], 1.1, 0.055);
    if (step % 8 === 0) tone(c[0] / 1, 1.8, 0.07, "sine");
    if (step % 64 > 32 && step % 6 === 0) tone(c[2 + ((step / 6) % 3 | 0)] * 2, 1.4, 0.025, "sine");
    step++;
  }, 320);
}
