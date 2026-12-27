// Música del vuelo libre: piezas lentas compuestas y sintetizadas sobre la marcha (piano con sordina, colchón, voz lejana, pulso).
// Cada pieza sigue un guion de secciones; el azar solo decide variaciones, así que ninguna vuelta suena igual.
const hz = m => 440 * 2 ** ((m - 69) / 12), cl = (x, a, b) => Math.min(b, Math.max(a, x));

// Acordes escritos en do: [bajo, notas del colchón]. `key` los transporta.
const PIECES = [
  { name: 'Orilla', key: 1, bpm: 60, theme: 0,
    A: [[41, [57, 60, 64, 67]], [40, [55, 60, 62, 67]], [45, [55, 59, 60, 64]], [43, [57, 60, 62, 67]]],
    B: [[38, [53, 57, 60, 64]], [45, [52, 55, 60, 64]], [41, [57, 60, 64, 67]], [36, [55, 60, 62, 64]]] },
  { name: 'Lluvia', key: -2, bpm: 54, theme: 1,
    A: [[45, [55, 60, 64, 71]], [41, [53, 57, 59, 64]], [36, [55, 59, 62, 64]], [40, [55, 59, 62, 64]]],
    B: [[41, [57, 60, 64, 67]], [43, [55, 59, 62, 64]], [45, [57, 60, 64, 67]], [40, [55, 60, 64, 67]]] },
  { name: 'Cumbre', key: 3, bpm: 66, theme: 2,
    A: [[36, [55, 60, 62, 67]], [45, [57, 60, 64, 67]], [41, [57, 60, 64, 67]], [43, [55, 60, 62, 67]]],
    B: [[41, [53, 57, 60, 67]], [43, [55, 59, 62, 69]], [40, [55, 59, 62, 67]], [45, [55, 60, 64, 69]]] },
];
// Temas de ocho compases en frases de dos: [tiempo, duración, grado de la pentatónica]
const THEMES = [
  [[[0, 1.5, 4], [1.5, .5, 3], [2, 2, 2], [4.5, .5, 3], [5, 1, 4], [6, 2, 1]], [[0, 1.5, 4], [1.5, .5, 3], [2, 2, 5], [5, 1, 4], [6, 2, 2]]],
  [[[.5, .5, 0], [1, 1, 2], [2, 1.5, 3], [3.5, .5, 4], [4, 3.5, 2]], [[.5, .5, 2], [1, 1, 3], [2, 2, 5], [4, 1, 4], [5, 2.5, 3]]],
  [[[0, 3, 4], [3, 1, 5], [4, 2, 3], [6, 2, 2]], [[0, 2, 4], [2, 1, 5], [3, 1, 6], [4, 3.5, 4]]],
];
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88];
// n: compases · prog: acordes · hold: compases por acorde · el resto, intensidad de cada capa
const FORM = [
  { n: 8, prog: 'A', hold: 2, pad: .7, arp: .22 },
  { n: 8, prog: 'A', hold: 1, pad: .75, arp: .5, bass: .7, tune: .9 },
  { n: 8, prog: 'A', hold: 1, pad: .9, arp: .65, bass: .9, tune: .8, str: .7, beat: .45 },
  { n: 16, prog: 'B', hold: 1, pad: 1, arp: .8, bass: 1, str: 1, beat: 1, voice: 1 },
  { n: 8, prog: 'A', hold: 2, pad: .6, arp: .3, tune: 1 },
  { n: 8, prog: 'B', hold: 1, pad: 1, arp: .7, bass: 1, str: .9, beat: .8, voice: .8, tune: .5 },
  { n: 8, prog: 'A', hold: 2, pad: .8, arp: .2, voice: .5 },
];
const ROOTS = [38, 46, 54, 62, 70, 78, 86], REST = 9; // notas de piano muestreadas; silencio entre piezas (s)

export class Music {
  constructor(rnd = Math.random) { this.rnd = rnd; this.on = true; this.playing = false; this.dark = 0; this.pno = []; }
  r(a = 1, b = 0) { return b + this.rnd() * (a - b); }

  // ---------- instrumentos fijos
  build(c, out) {
    this.c = c; const g = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; }, f = (type, fr, q, to) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = fr; n.Q.value = q; n.connect(to); return n; };
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.knee.value = 12; lim.ratio.value = 4; lim.attack.value = .012; lim.release.value = .3; lim.connect(out); this.bus = g(0, lim);
    // reverberación larga: ruido que se apaga y se oscurece
    const sr = c.sampleRate, len = Math.floor(sr * 4.6), ir = c.createBuffer(2, len, sr); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = Math.floor(sr * .025); i < len; i++) { const t = i / sr, k = .08 + .55 * Math.exp(-t * 1.5); y += k * (this.rnd() * 2 - 1 - y); d[i] = y * Math.exp(-t * 1.25) * Math.min(1, (t - .025) * 25); } }
    const cv = c.createConvolver(); cv.buffer = ir; cv.connect(g(.9, this.bus)); this.rev = f('highpass', 150, .3, cv);
    const dl = c.createDelay(2), fb = g(.36, dl), lp = f('lowpass', 1700, .3, fb); dl.connect(lp); lp.connect(g(.5, this.rev)); lp.connect(g(.35, this.bus)); this.dl = dl; this.echo = g(1, dl);
    const send = (dry, wet, ec = 0) => { const n = c.createGain(); n.connect(g(dry, this.bus)); n.connect(g(wet, this.rev)); if (ec) n.connect(g(ec, this.echo)); return n; };
    this.oPno = send(.75, .55, .16); this.oPad = send(.5, .5); this.oStr = send(.35, .8); this.oBass = send(1, .08); this.oBeat = send(.7, .45, .12); const vo = send(.22, 1, .2);
    // garganta de la voz: tres formantes entre «u» y «a»
    this.thr = c.createGain(); for (const [fr, q, v] of [[430, 5, 1], [820, 7, .5], [2650, 9, .10]]) this.thr.connect(f('bandpass', fr, q, g(v, vo)));
    const n = c.createBuffer(1, sr, sr), d = n.getChannelData(0); for (let i = 0; i < sr; i++) d[i] = this.rnd() * 2 - 1; this.noise = n;
  }
  // una nota de piano con sordina, por suma de parciales que se apagan
  sample(m) {
    const sr = 24000, n = Math.floor(sr * cl(7.5 - (m - 38) * .07, 3.5, 7.5)), b = this.c.createBuffer(1, n, sr), d = b.getChannelData(0), f0 = hz(m), T = 2.6 * 2 ** ((60 - m) / 22);
    for (let k = 1; k <= 12; k++) for (const det of [-.00022, .00026]) {
      const fr = f0 * k * Math.sqrt(1 + .00035 * k * k) * (1 + det); if (fr > 9000) break; const w = 2 * Math.PI * fr / sr, r = Math.exp(-(1 + .45 * (k - 1)) / (T * sr)), a = Math.exp(-(k - 1) * (.62 + Math.max(0, m - 50) * .016)) * (k % 7 ? 1 : .3), c1 = 2 * r * Math.cos(w), c2 = r * r; let y1 = 0, y2 = -a * Math.sin(w) / r;
      for (let i = 0; i < n; i++) { const y = c1 * y1 - c2 * y2; d[i] += y; y2 = y1; y1 = y; }
    }
    let y = 0, pk = 0; for (let i = 0; i < n; i++) { const t = i / sr; if (t < .06) { y += .06 * (this.rnd() * 2 - 1 - y); d[i] += y * 1.6 * Math.exp(-t * 70); } d[i] *= Math.min(1, t / .005) * Math.min(1, (n - i) / (sr * .4)); pk = Math.max(pk, Math.abs(d[i])); }
    for (let i = 0; i < n; i++) d[i] /= pk; return b;
  }

  // ---------- notas
  env(p, t, a, v, end, rel) { p.setValueAtTime(0, t); p.linearRampToValueAtTime(v, t + a); p.setValueAtTime(v, Math.max(t + a, end)); p.linearRampToValueAtTime(0, Math.max(t + a, end) + rel); }
  piano(t, m, v, pan = 0) {
    const c = this.c, i = ROOTS.reduce((b, r, j) => Math.abs(r - m) < Math.abs(ROOTS[b] - m) ? j : b, 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner?.();
    t = Math.max(c.currentTime, t + this.r(.022, -.008)); s.buffer = this.pno[i]; s.playbackRate.value = 2 ** ((m - ROOTS[i]) / 12); f.type = 'lowpass'; f.Q.value = .3; f.frequency.value = (650 + 2600 * v) * (1 - .3 * this.dark); g.gain.value = v * .5; s.connect(f); f.connect(g); if (p) { p.pan.value = cl(pan + (m - 66) / 60, -.6, .6); g.connect(p); p.connect(this.oPno); } else g.connect(this.oPno); s.start(t);
  }
  pad(t, notes, len, v) {
    const c = this.c, end = t + len; for (const s of [-1, 1]) {
      const f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner?.(), top = (780 + 620 * v) * (1 - .4 * this.dark) * this.r(1.15, .85); f.type = 'lowpass'; f.Q.value = .6; f.frequency.setValueAtTime(320, t); f.frequency.linearRampToValueAtTime(top, t + len * .6); f.frequency.linearRampToValueAtTime(380, end + 2.6);
      this.env(g.gain, t, Math.min(2.2, len * .5), v * .042, end - .2, 2.8); f.connect(g); if (p) { p.pan.value = s * .55; g.connect(p); p.connect(this.oPad); } else g.connect(this.oPad);
      notes.forEach((m, i) => { const o = c.createOscillator(); o.type = i % 2 ? 'triangle' : 'sawtooth'; o.frequency.value = hz(m); o.detune.value = s * (5 + i * 1.5); const k = c.createGain(); k.gain.value = i % 2 ? 1.9 : 1; o.connect(k); k.connect(f); o.start(t); o.stop(end + 2.8); });
    }
  }
  // arco: una nota tenida por acorde, la más cercana a la anterior
  bow(t, notes, len, v) {
    const c = this.c, all = notes.flatMap(m => [m - 12, m]).filter(m => m > 48 && m < 66), m = this.last = all.reduce((b, x) => Math.abs(x - (this.last ?? 57)) < Math.abs(b - (this.last ?? 57)) && x !== this.last ? x : b, all[0]);
    const f = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); f.type = 'lowpass'; f.frequency.value = 1050 * (1 - .3 * this.dark); f.Q.value = .5; l.frequency.value = 4.7; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(7, t + len * .7); l.connect(lg); this.env(g.gain, t, len * .45, v * .058, t + len * .75, len * .5); f.connect(g); g.connect(this.oStr);
    for (const d of [-6, 5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = d; lg.connect(o.detune); o.connect(f); o.start(t); o.stop(t + len * 1.3); } l.start(t); l.stop(t + len * 1.3);
  }
  bass(t, m, len, v) { const c = this.c; for (const [type, k, a] of [['sine', 1, .095], ['triangle', 2, .03]]) { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = hz(m) * k; this.env(g.gain, t, .12, a * v, t + len * .7, len * .35); o.connect(g); g.connect(this.oBass); o.start(t); o.stop(t + len * 1.1); } }
  sing(t, m, len, v, from) {
    const c = this.c, o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(hz(from ?? m - 2), t); o.frequency.exponentialRampToValueAtTime(hz(m), t + .16); l.frequency.value = this.r(5.4, 4.8); lg.gain.setValueAtTime(0, t + .3); lg.gain.linearRampToValueAtTime(20, t + Math.max(.6, len * .7)); l.connect(lg); lg.connect(o.detune);
    this.env(g.gain, t, .22, v * .17, t + len * .82, .45); o.connect(g); g.connect(this.thr); o.start(t); l.start(t); o.stop(t + len + .9); l.stop(t + len + .9);
  }
  kick(t, v) { const c = this.c, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(96, t); o.frequency.exponentialRampToValueAtTime(43, t + .11); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .34, t + .006); g.gain.exponentialRampToValueAtTime(.001, t + .42); o.connect(g); g.connect(this.oBeat); o.start(t); o.stop(t + .45); }
  brush(t, v, fr, len) { const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = .8; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0004, t + len); s.connect(f); f.connect(g); g.connect(this.oBeat); s.start(t, this.r(.4)); s.stop(t + len + .02); }

  // ---------- partitura
  compose() { const i = this.prev = this.prev === undefined ? 0 : (this.prev + 1 + Math.floor(this.r(PIECES.length - 1))) % PIECES.length; this.p = PIECES[i]; this.sec = 0; this.bar = 0; this.beat = 60 / this.p.bpm; this.last = undefined; this.dl.delayTime.setValueAtTime(this.beat * .75, Math.max(this.c.currentTime, this.next)); }
  // grado de la pentatónica; si choca a un semitono con el acorde, se mueve al vecino
  fit(deg, notes, down = 0) { for (const d of [0, -1, 1, -2, 2]) { const m = PENTA[cl(deg + d, 0, PENTA.length - 1)]; if (notes.every(n => { const k = ((m - n) % 12 + 12) % 12; return k !== 1 && k !== 11; })) return m - down; } return PENTA[deg] - down; }
  writeBar() {
    const p = this.p, S = FORM[this.sec], b = this.beat, t = this.next, L = b * 4, key = p.key, prog = p[S.prog], ch = i => prog[Math.floor(i / S.hold) % 4], [root, notes] = ch(this.bar), up = notes.map(n => n + key), first = this.bar % S.hold === 0, swell = .85 + .15 * Math.sin(this.bar / S.n * Math.PI);
    if (first) { this.pad(t, up, L * S.hold, S.pad * swell); if (S.bass) this.bass(t, root + key, L * S.hold, S.bass); if (S.str) this.bow(t, up, L * S.hold, S.str * swell); }
    // piano: bajo suave y arpegio que respira
    if (first) this.piano(t, root + key + (root < 40 ? 12 : 0), .30 + .2 * S.arp, -.2);
    const lad = [...up, up[0] + 12, up[1] + 12], pat = [0, 2, 1, 3, 2, 4, 3, 1]; for (let i = 0; i < 8; i++) if (this.rnd() < S.arp * (i % 2 ? .72 : .95) && !(i === 0 && first)) this.piano(t + i * b / 2, lad[(pat[i] + (this.bar % 2 ? 1 : 0)) % lad.length], (.17 + .13 * S.arp) * this.r(1.15, .8) * (i % 4 ? .9 : 1.1), .15);
    // tema al piano: frase de dos compases, respuesta y descanso
    const ph = this.bar % 8, tm = THEMES[p.theme], phrase = [tm[0], tm[1], tm[0], null][ph >> 1]; if (S.tune && phrase) for (const [at, len, deg] of phrase) if (Math.floor(at / 4) === ph % 2) { const m = this.fit(deg, notes) + key; this.piano(t + (at % 4) * b, m, .46 * S.tune * this.r(1.08, .92)); if (len >= 2 && this.rnd() < .4) this.piano(t + (at % 4) * b + .03, m - 12, .22 * S.tune); }
    // voz: canta la respuesta y las notas largas
    const vp = [tm[1], null, tm[0], tm[1]][ph >> 1]; if (S.voice && vp) for (const [at, len, deg] of vp) if (Math.floor(at / 4) === ph % 2 && len >= 1) { const m = this.fit(deg, notes, 12) + key; this.sing(t + (at % 4) * b, m, len * b, S.voice * swell, at ? this.sung : undefined); this.sung = m; }
    if (S.beat) { this.kick(t, S.beat); if (this.bar % 2) this.kick(t + b * 2.5, S.beat * .7); this.brush(t + b * 2, .050 * S.beat, 1500, .32); if (S.beat > .6) for (let i = 1; i < 8; i += 2) this.brush(t + i * b / 2, .012 * S.beat * this.r(1.3, .6), 6200, .07); }
    this.next += L; if (++this.bar >= S.n) { this.bar = 0; if (++this.sec >= FORM.length) { this.next += REST; this.compose(); } }
  }

  // ---------- control
  start(c, out) { if (!c) return; if (!this.c) this.build(c, out); this.playing = true; this.next = c.currentTime + 1.6; this.compose(); this.fade(this.on ? 1 : 0, 1.2, 1.2); }
  stop() { if (!this.playing) return; this.playing = false; this.fade(0, .05); }
  fade(v, tc, delay = 0) { const p = this.bus.gain, t = this.c.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(v * .6, t + delay, tc); }
  toggle() { this.on = !this.on; if (this.playing) this.fade(this.on ? 1 : 0, .4); return this.on; }
  // se llama en cada fotograma; dark: 0 de día, 1 de noche
  update(dark = 0) {
    if (!this.playing) return; this.dark = dark; if (this.pno.length < ROOTS.length) { this.pno.push(this.sample(ROOTS[this.pno.length])); return; } // una nota por fotograma, para no dar tirones
    if (!this.on) return; if (this.next < this.c.currentTime) this.next = this.c.currentTime + .15; while (this.next < this.c.currentTime + 1.5) this.writeBar();
  }
}
