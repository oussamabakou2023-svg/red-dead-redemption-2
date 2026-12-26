// نظام الصوت: تسجيلات حقيقية + مؤثرات مولّدة + لحن أصلي للقائمة
import bell from "../assets/bell.mp3";
import boom0 from "../assets/boom0.mp3";
import cheer from "../assets/cheer.mp3";
import fall from "../assets/fall.mp3";
import gun0 from "../assets/gun0.mp3";
import gun1 from "../assets/gun1.mp3";
import moo0 from "../assets/moo0.mp3";
import rattle from "../assets/rattle.mp3";
import ricochet from "../assets/ricochet.mp3";
import scream0 from "../assets/scream0.mp3";
import scream1 from "../assets/scream1.mp3";
import snort0 from "../assets/snort0.mp3";
import whinny0 from "../assets/whinny0.mp3";
import whinny1 from "../assets/whinny1.mp3";
import whip from "../assets/whip.mp3";
import whistle from "../assets/whistle.mp3";
import yip from "../assets/yip.mp3";
import radio1 from "../assets/radio1.mp3";
import radio2 from "../assets/radio2.mp3";

const FILES = { bell, boom0, cheer, fall, gun0, gun1, moo0, rattle, ricochet, scream0, scream1, snort0, whinny0, whinny1, whip, whistle, yip, radio1, radio2 };
export type Sfx = keyof typeof FILES;

class AudioSys {
  ctx: AudioContext | null = null;
  buffers: Partial<Record<Sfx, AudioBuffer>> = {};
  master!: GainNode;
  sfxBus!: GainNode;
  musicBus!: GainNode;
  private noise!: AudioBuffer;
  private wind!: GainNode;
  private rainG!: GainNode;
  private saloon!: GainNode;
  private themeGain!: GainNode;
  private themeOn = false;
  private nextBar = 0;
  private bar = 0;
  private timer = 0;
  private tension = 0;
  private drumNext = 0;
  private cricketT = 0;
  private plucks = new Map<number, AudioBuffer>();
  volume = 0.8;
  musicVolume = 0.7;

  async init() {
    if (this.ctx) {
      await this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicVolume;
    this.musicBus.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // رياح
    const w = ctx.createBufferSource();
    w.buffer = this.noise;
    w.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 350;
    f.Q.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lg = ctx.createGain();
    lg.gain.value = 180;
    lfo.connect(lg).connect(f.frequency);
    lfo.start();
    this.wind = ctx.createGain();
    this.wind.gain.value = 0;
    w.connect(f).connect(this.wind).connect(this.sfxBus);
    w.start();

    const r = ctx.createBufferSource();
    r.buffer = this.noise;
    r.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = "highpass";
    rf.frequency.value = 1400;
    this.rainG = ctx.createGain();
    this.rainG.gain.value = 0;
    r.connect(rf).connect(this.rainG).connect(this.sfxBus);
    r.start();

    this.themeGain = ctx.createGain();
    this.themeGain.gain.value = 0;
    this.themeGain.connect(this.musicBus);
    this.saloon = ctx.createGain();
    this.saloon.gain.value = 0;
    this.saloon.connect(this.musicBus);

    await Promise.all(
      (Object.keys(FILES) as Sfx[]).map(async (k) => {
        try {
          const ab = await (await fetch(FILES[k])).arrayBuffer();
          this.buffers[k] = await ctx.decodeAudioData(ab);
        } catch {
          /* نتجاهل الملف التالف */
        }
      }),
    );
    // موسيقى الصالون
    let i = 0;
    const playRadio = () => {
      const b = this.buffers[i++ % 2 ? "radio2" : "radio1"];
      if (!b) return;
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(this.saloon);
      s.onended = playRadio;
      s.start();
    };
    playRadio();
    this.timer = window.setInterval(() => this.schedule(), 200);
  }

  setVolumes(master: number, music: number) {
    this.volume = master;
    this.musicVolume = music;
    if (!this.ctx) return;
    this.master.gain.value = master;
    this.musicBus.gain.value = music;
  }

  play(name: Sfx, vol = 1, rate = 1) {
    const b = this.buffers[name];
    if (!this.ctx || !b || vol < 0.02) return;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
    const g = this.ctx.createGain();
    g.gain.value = Math.min(1.4, vol);
    s.connect(g).connect(this.sfxBus);
    s.start();
  }

  private burst(freq: number, dur: number, vol: number, type: BiquadFilterType = "lowpass", bus?: AudioNode) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(bus || this.sfxBus);
    s.start(t, Math.random(), dur + 0.05);
  }

  hoof(vol: number) {
    this.burst(420 + Math.random() * 250, 0.11, vol);
    this.burst(2200, 0.03, vol * 0.2, "highpass");
  }
  step(vol = 0.12) {
    this.burst(700, 0.07, vol);
  }
  click(vol = 0.25) {
    this.burst(3500, 0.035, vol, "highpass");
  }
  thud() {
    this.burst(180, 0.25, 0.8);
  }
  heartbeat() {
    this.burst(90, 0.18, 0.9);
    setTimeout(() => this.burst(80, 0.16, 0.6), 190);
  }

  private pluck(freq: number, when: number, vol: number) {
    const ctx = this.ctx!;
    let b = this.plucks.get(freq);
    if (!b) {
      const sr = ctx.sampleRate;
      b = ctx.createBuffer(1, sr * 2.5, sr);
      const d = b.getChannelData(0);
      const N = Math.round(sr / freq);
      const ring = new Float32Array(N);
      for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
      let p = 0;
      for (let i = 0; i < d.length; i++) {
        const nx = (p + 1) % N;
        d[i] = ring[p];
        ring[p] = (ring[p] + ring[nx]) * 0.4975;
        p = nx;
      }
      this.plucks.set(freq, b);
    }
    const s = ctx.createBufferSource();
    s.buffer = b;
    const g = ctx.createGain();
    g.gain.value = vol;
    s.connect(g).connect(this.themeGain);
    s.start(when);
  }

  private lead(freq: number, when: number, dur: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(freq * 0.97, when);
    o.frequency.linearRampToValueAtTime(freq, when + 0.15);
    const v = ctx.createOscillator();
    v.frequency.value = 5.5;
    const vg = ctx.createGain();
    vg.gain.value = freq * 0.012;
    v.connect(vg).connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.09, when + 0.12);
    g.gain.setValueAtTime(0.09, when + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, when + dur);
    o.connect(g).connect(this.themeGain);
    o.start(when);
    v.start(when);
    o.stop(when + dur);
    v.stop(when + dur);
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    if (this.tension > 0.5) {
      if (this.drumNext < now) this.drumNext = now;
      while (this.drumNext < now + 0.4) {
        setTimeout(() => this.burst(120, 0.2, 0.55, "lowpass", this.musicBus), (this.drumNext - now) * 1000);
        setTimeout(() => this.burst(5000, 0.04, 0.08, "highpass", this.musicBus), (this.drumNext - now + 0.22) * 1000);
        this.drumNext += 0.45;
      }
    }
    if (!this.themeOn) return;
    if (this.nextBar < now) this.nextBar = now + 0.1;
    if (this.nextBar > now + 0.6) return;
    const chords = [
      [110, 220, 261.63, 329.63],
      [87.31, 174.61, 220, 261.63],
      [130.81, 196, 261.63, 329.63],
      [82.41, 164.81, 207.65, 246.94],
    ];
    const melody: [number, number, number][][] = [
      [[659.25, 0, 1.6], [587.33, 1.7, 0.4], [523.25, 2.2, 1.3]],
      [[440, 0.2, 2.4]],
      [[523.25, 0, 0.8], [587.33, 0.9, 0.8], [659.25, 1.8, 1.7]],
      [[493.88, 0.2, 2.8]],
    ];
    const c = chords[this.bar % 4];
    const beat = 0.6;
    const pat = [0, 2, 3, 1, 0, 3];
    pat.forEach((n, i) => this.pluck(c[n], this.nextBar + i * beat, n === 0 ? 0.3 : 0.17));
    if (this.bar % 8 >= 2) melody[this.bar % 4].forEach(([f, t, d]) => this.lead(f, this.nextBar + t, d));
    this.nextBar += beat * 6;
    this.bar++;
  }

  theme(on: boolean) {
    if (!this.ctx) return;
    this.themeOn = on;
    this.themeGain.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, on ? 0.5 : 1);
  }

  rain(v: number) {
    if (this.ctx) this.rainG.gain.setTargetAtTime(v * 0.12, this.ctx.currentTime, 0.5);
  }

  ambient(dt: number, saloonVol: number, windVol: number, night: number, tension: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.saloon.gain.setTargetAtTime(saloonVol, t, 0.4);
    this.wind.gain.setTargetAtTime(windVol, t, 0.5);
    this.tension = tension;
    this.cricketT -= dt;
    if (night > 0.6 && this.cricketT <= 0 && windVol > 0) {
      this.cricketT = 0.4 + Math.random() * 1.2;
      for (let i = 0; i < 3; i++) {
        const o = this.ctx.createOscillator();
        o.frequency.value = 4300 + Math.random() * 300;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.setValueAtTime(0.012, t + i * 0.07);
        g.gain.setValueAtTime(0, t + i * 0.07 + 0.035);
        o.connect(g).connect(this.sfxBus);
        o.start(t);
        o.stop(t + 0.3);
      }
    }
  }

  dispose() {
    clearInterval(this.timer);
    this.ctx?.close();
    this.ctx = null;
  }
}

export const audio = new AudioSys();
