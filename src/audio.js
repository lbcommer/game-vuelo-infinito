// Todo el sonido se sintetiza: motor, viento y ambiente de cada zona.
const cl = (x, a, b) => Math.min(b, Math.max(a, x));
export class Sound {
  constructor() { this.on = false; this.inside = false; this.t = 0; this.level = .8; }
  start() {
    if (this.c) return; const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.c = new C(); c.resume?.(); this.on = true;
    const g = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; }, f = (type, fr, q, to) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = fr; n.Q.value = q; n.connect(to); return n; };
    const comp = c.createDynamicsCompressor(); comp.connect(c.destination); this.master = g(0, comp); this.master.gain.setTargetAtTime(this.level, c.currentTime, .8);
    this.muf = f('lowpass', 18000, .3, this.master);
    const L = c.sampleRate * 4, mk = pink => { const b = c.createBuffer(2, L, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let a = 0, e = 0, h = 0; for (let i = 0; i < L; i++) { const w = Math.random() * 2 - 1; if (pink) { a = .997 * a + .0299 * w; e = .963 * e + .0965 * w; h = .57 * h + .3 * w; d[i] = (a + e + h) * .5; } else d[i] = w; } for (let i = 0; i < 2000; i++) d[i] = d[i] * i / 2000 + d[L - 2000 + i] * (1 - i / 2000); } return b; };
    const pk = mk(true), wh = mk(false), noise = (b, r, to) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = 0; s.loopEnd = (L - 2000) / c.sampleRate; s.playbackRate.value = r; s.connect(to); s.start(0, Math.random() * 3); return s; };
    this.pk = pk; this.wh = wh;
    // motor: dos turbinas algo desafinadas, soplido del chorro y silbido
    this.eng = g(.0, this.muf); this.engF = f('lowpass', 400, 1.1, this.eng); this.osc = [[1, .30], [1.007, .30], [.5, .42], [2.02, .10]].map(([m, v]) => { const o = c.createOscillator(); o.type = m === .5 ? 'triangle' : 'sawtooth'; o.connect(g(v, this.engF)); o.start(); return [o, m]; });
    this.jet = g(0, this.muf); this.jetF = f('bandpass', 300, .6, this.jet); noise(pk, .8, this.jetF); this.rum = g(0, this.muf); noise(pk, .25, f('lowpass', 95, .8, this.rum));
    this.whi = g(0, this.muf); this.whO = c.createOscillator(); this.whO.type = 'sine'; this.whO.connect(this.whi); this.whO.start();
    // viento
    this.win = g(0, this.muf); this.winF = f('bandpass', 600, .5, this.win); noise(pk, 1, this.winF);
    this.how = g(0, this.muf); this.howF = f('bandpass', 420, 9, this.how); noise(pk, 1, this.howF); this.howF2 = f('bandpass', 690, 12, this.how); noise(pk, .93, this.howF2);
    this.san = g(0, this.muf); noise(wh, 1, f('highpass', 4200, .4, this.san));
    // selva: insectos y pájaros sueltos
    this.jun = g(0, this.muf); const ins = f('bandpass', 5200, 14, g(.5, this.jun)); const am = c.createGain(); am.gain.value = .5; am.connect(ins); noise(wh, 1, am); const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 17; lfo.connect(g(.4, am.gain)); lfo.start(); this.nextBird = 0;
    // lluvia: siseo general y repiqueteo en el fuselaje
    this.rai = g(0, this.muf); noise(wh, .8, f('bandpass', 3300, .4, this.rai)); this.pat = g(0, this.muf); noise(wh, .34, f('bandpass', 950, .7, this.pat));
    // tormenta de arena: rugido grave y granos contra el casco
    this.are = g(0, this.muf); noise(pk, 1, f('bandpass', 240, .6, this.are)); this.gra = g(0, this.muf); noise(wh, .7, f('highpass', 4200, .5, this.gra));
    // eco de cañón
    const dl = c.createDelay(1); dl.delayTime.value = .27; const fb = g(.42, dl); const df = f('lowpass', 1500, .4, fb); dl.connect(df); this.echo = g(0, dl); this.eng.connect(this.echo); this.jet.connect(this.echo); df.connect(g(.8, this.master));
  }
  toggle() { if (!this.c) { this.start(); return this.on; } this.on = !this.on; this.c.resume?.(); this.master.gain.setTargetAtTime(this.on ? this.level : 0, this.c.currentTime, .08); return this.on; }
  // volumen de motor, viento y efectos; baja cuando suena la música
  setLevel(v) { this.level = v; if (this.c && this.on) this.master.gain.setTargetAtTime(v, this.c.currentTime, .8); }
  suspend() { this.c?.suspend?.(); }
  resume() { this.c?.resume?.(); }
  // ráfaga de ruido filtrado: base de lanzamientos y explosiones
  burst(buf, type, f0, f1, vol, len, delay = 0, rate = 1) { const c = this.c; if (!c || !this.on) return; const t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; f.type = type; f.Q.value = .7; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0008, t + len); s.connect(f); f.connect(g); g.connect(this.muf); s.start(t, Math.random() * 3); s.stop(t + len + .05); }
  launch() { this.burst(this.wh, 'bandpass', 2600, 420, .5, 1.3); this.burst(this.pk, 'lowpass', 900, 120, 1.1, .8); }
  boom(dist, size) { const v = Math.min(1.6, .5 + size * .6) / (1 + dist / 500), d = Math.min(2.5, dist / 340), far = cl(1 - dist / 2500, .12, 1); this.burst(this.pk, 'lowpass', 2600 * far, 60, 2.4 * v, 1.4 + size, d); this.burst(this.pk, 'lowpass', 160, 40, 3.2 * v, 1.8 + size * 1.2, d, .4); }
  // trueno: llega a la velocidad del sonido (con un tope); de cerca restalla, de lejos solo retumba
  thunder(dist, y = 0) { const d = Math.min(9, Math.hypot(dist, 600) / 340), near = cl(1 - dist / 2600, 0, 1), v = .35 + .9 * cl(1 - dist / 7000, 0, 1); if (near > 0) { this.burst(this.wh, 'bandpass', 3800, 500, .8 * near, .55, d); this.burst(this.pk, 'lowpass', 3000, 90, 2.2 * near, 1.6, d + .04); }
    let t = d + .1; for (let i = 0; i < 5; i++) { this.burst(this.pk, 'lowpass', 90 + Math.random() * 190 + 300 * near, 38, (2.6 - i * .36) * v * (.7 + Math.random() * .5), 2 + Math.random() * 2.4, t, .3 + Math.random() * .25); t += .35 + Math.random() * .8; } }
  beep() { const c = this.c; if (!c || !this.on) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = 1180; g.gain.setValueAtTime(0, t); for (const s of [0, .1]) { g.gain.linearRampToValueAtTime(.07, t + s + .01); g.gain.linearRampToValueAtTime(0, t + s + .07); } o.connect(g); g.connect(this.master); o.start(t); o.stop(t + .2); }
  bird() { const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner?.(); const b = 1500 + Math.random() * 2200; o.frequency.setValueAtTime(b, t); const n = 1 + Math.floor(Math.random() * 4); g.gain.setValueAtTime(0, t); for (let i = 0; i < n; i++) { const s = t + i * .13; o.frequency.setValueAtTime(b * (1 + Math.random() * .2), s); o.frequency.exponentialRampToValueAtTime(b * (.7 + Math.random() * .7), s + .09); g.gain.linearRampToValueAtTime(.10, s + .02); g.gain.linearRampToValueAtTime(0, s + .10); } o.connect(g); if (p) { p.pan.value = Math.random() * 1.6 - .8; g.connect(p); p.connect(this.jun); } else g.connect(this.jun); o.start(); o.stop(t + n * .13 + .1); }
  update(dt, s) {
    if (!this.c || !this.on) return; const t = this.c.currentTime, T = this.t += dt, k = (p, v, tc = .12) => p.setTargetAtTime(v, t, tc); const v = cl(s.speed / 420, 0, 1.1), th = s.thr, low = 1 - cl((s.agl - 20) / 350, 0, 1), alt = cl(s.y / 1800, 0, 1), [D, C, M, J] = s.bio, slow = Math.sin(T * .37) * .5 + Math.sin(T * .91 + 1) * .3 + Math.sin(T * 1.7) * .2;
    k(this.muf.frequency, this.inside ? 1500 : 17000); const f = 46 + 58 * v + 34 * th + 26 * s.boost; for (const [o, m] of this.osc) k(o.frequency, f * m, .18);
    k(this.engF.frequency, 190 + 620 * th + 1500 * s.boost); k(this.eng.gain, .10 + .10 * th + .10 * s.boost); k(this.jetF.frequency, 260 + 520 * th + 900 * s.boost); k(this.jet.gain, .25 + .55 * th + .9 * s.boost); k(this.rum.gain, .35 * th + 1.1 * s.boost + .7 * s.prox); k(this.whO.frequency, 900 + 1500 * v + 700 * th, .3); k(this.whi.gain, .006 + .008 * th);
    k(this.winF.frequency, 380 + 900 * v + 260 * slow + 300 * Math.abs(s.roll)); k(this.win.gain, (.25 + 1.0 * v * v) * (1 + .5 * s.prox) * (1 + .25 * slow) + .35 * Math.abs(s.roll) * v);
    k(this.howF.frequency, 380 + 130 * slow + 160 * v, .4); k(this.howF2.frequency, 640 + 190 * Math.sin(T * .53) + 200 * v, .4); k(this.how.gain, (M * .9 + s.cold * 1.3 + (s.snow || 0) * .9 + (s.sand || 0) * 1.3 + C * .6 * low + alt * .4) * (.7 + .5 * slow), .4);
    k(this.san.gain, D * (1 - s.cold) * low * (.020 + .035 * v) * (1 + .6 * slow), .3); k(this.jun.gain, J * (1 - s.cold) * low * .35 * (1 - .9 * (s.rain || 0)), .6); k(this.rai.gain, (s.rain || 0) * (.05 + .05 * v) * (this.inside ? .8 : 1), .5); k(this.pat.gain, (s.rain || 0) * (this.inside ? .22 : .05), .5); k(this.are.gain, (s.sand || 0) * (.8 + .35 * slow), .5); k(this.gra.gain, (s.sand || 0) * (.03 + .03 * v) * (1 + .5 * slow), .4); k(this.echo.gain, C * low * .5, .4);
    if (J * low > .3 && !(s.rain > .2) && T > this.nextBird) { this.nextBird = T + .3 + Math.random() * 2; this.bird(); }
  }
}
