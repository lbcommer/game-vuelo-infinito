import * as THREE from 'three';
import * as G from './glsl_weather.js';

const V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, mod = (a, n) => ((a % n) + n) % n, rnd = (a = 1, b = 0) => b + Math.random() * (a - b);

// cov: nubosidad · gloom: cuánto se cierra y apaga el cielo · rain: precipitación · storm: rayos · dur: segundos que dura
export const SKIES = {
  despejado: { name: 'Despejado', cov: null, gloom: 0, rain: 0, storm: 0, dur: [110, 200] },
  nublado: { name: 'Nublado', cov: .78, gloom: .5, rain: 0, storm: 0, dur: [28, 45] },
  lluvia: { name: 'Lluvia', cold: 'Nevada', cov: 1, gloom: .82, rain: .7, storm: 0, dur: [90, 160] },
  tormenta: { name: 'Tormenta', cold: 'Ventisca', cov: 1.08, gloom: 1, rain: 1, storm: 1, dur: [80, 140] },
};
const ORDER = Object.keys(SKIES), BOX = [46, 30, 46], RAIN = new V3(5, -12, 2), SNOW = new V3(6, -2.4, 2.5), SEG = 260;

export class Weather {
  // env: { scene, shipScene, S, st, terr, snd, clear (nubosidad normal del mundo), movil }
  constructor(env, fixed) {
    Object.assign(this, env); this.kind = 'despejado'; this.left = rnd(80, 55); this.hold = false; this.quick = 0; this.cov = this.clear; this.gloom = this.rain = this.storm = this.wet = this.powder = this.flake = 0; this.flash = 0; this.next = 4; this.pulses = []; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const n = this.movil ? 2600 : 6000, g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(n * 4).map(() => Math.random()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = n;
    const v = () => ({ value: new V3() }); this.phR = new V3(); this.phS = new V3(); this.px = { value: .001 };
    this.u = { uTime: this.S.uTime, uAmbUp: this.S.uAmbUp, uKeyCol: this.S.uKeyCol, uBox: { value: new V3(...BOX) }, uOffR: v(), uOffS: v(), uVelR: v(), uVelS: v(), uAmt: { value: 0 }, uFlake: { value: 0 }, uPx: this.px };
    // va en la escena de la nave para que la tapen el fuselaje y la cabina
    const m = this.mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.PRECIP_VERT, fragmentShader: G.PRECIP_FRAG, uniforms: this.u, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.frustumCulled = false; m.renderOrder = 20; m.visible = false; this.shipScene.add(m);
    const b = this.bg = new THREE.BufferGeometry(), idx = []; this.ba = [['position', 3], ['dir', 3], ['aux', 2]].map(([k, s]) => { const a = new THREE.BufferAttribute(new Float32Array(SEG * 4 * s), s); b.setAttribute(k, a); return a; }); for (let i = 0; i < SEG; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); b.setIndex(idx);
    this.bu = { uCam: this.S.uCam, uO: v(), uPx: this.px, uI: { value: 0 } }; this.bolt = new THREE.Mesh(b, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.BOLT_VERT, fragmentShader: G.BOLT_FRAG, uniforms: this.bu, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })); this.bolt.frustumCulled = false; this.bolt.renderOrder = 55; this.bolt.visible = false; this.scene.add(this.bolt); this.at = new V3();
    if (SKIES[fixed]) { this.set(fixed, true); this.hold = true; }
  }
  get label() { const s = SKIES[this.kind]; if (this.kind === 'despejado') return this.wet > .1 && this.rain > .15 ? 'Escampa' : ''; return s.cold && this.st.cold > .5 ? s.cold : s.name; }
  // now: sin transición (capturas); si no, cambia en unos segundos
  set(kind, now = false) { const s = SKIES[kind]; this.kind = kind; this.left = rnd(s.dur[1], s.dur[0]); this.quick = 12; if (now) { this.cov = s.cov ?? this.clear; this.gloom = s.gloom; this.rain = s.rain; this.storm = s.storm; this.wet = s.rain ? 1 : 0; this.flake = ss(.35, .65, this.st.cold); this.powder = s.rain * this.flake; this.push(); } return s; }
  cycle() { return this.set(ORDER[(ORDER.indexOf(this.kind) + 1) % ORDER.length]); }
  // el tiempo que sigue depende de la zona: selva lluviosa, cañones de tormenta, dunas casi siempre secas
  choose() {
    if (this.kind !== 'nublado') return 'nublado'; if (this.wasWet) return 'despejado'; const [D, C, M, J] = this.st.bio, cold = this.st.cold;
    if (Math.random() > D * .4 + C * .65 + M * .75 + J * .9 + cold * .2) return 'despejado'; return Math.random() < (D * .5 + C * .6 + M * .3 + J * .4) * (1 - .6 * cold) ? 'tormenta' : 'lluvia';
  }

  step(dt) {
    if (!this.hold && (this.left -= dt) <= 0) { const k = this.choose(); this.wasWet = SKIES[this.kind].rain > 0; this.kind = k; this.left = rnd(...SKIES[k].dur); }
    const s = SKIES[this.kind], q = (this.quick = Math.max(0, this.quick - dt)) > 0 ? 3.5 : 1, to = (a, b, tc) => lerp(a, b, 1 - Math.exp(-dt * q / tc));
    this.cov = to(this.cov, s.cov ?? this.clear, 14); this.gloom = to(this.gloom, s.gloom, 13); this.rain = to(this.rain, s.rain * ss(.45, .75, this.gloom), 7); this.storm = to(this.storm, s.storm, 9); if (this.rain < .004) this.rain = 0;
    this.flake = to(this.flake, ss(.35, .65, this.st.cold), 2); this.wet = clamp(this.wet + dt * (this.rain > .1 ? this.rain * (1 - this.flake) / 22 : -1 / 80), 0, 1); this.powder = clamp(this.powder + dt * (this.rain > .1 ? this.rain * this.flake / 45 : -1 / 200), 0, 1);
    this.phR.addScaledVector(RAIN, dt); this.phS.addScaledVector(SNOW, dt);
    if (this.storm > .6 && this.rain > .3 && (this.next -= dt) <= 0) { this.next = rnd(11, 3.5); this.strike(); }
    this.flash = 0; for (const p of this.pulses) { p.t -= dt; if (p.t <= 0) this.flash += p.a * Math.exp(p.t * (this.calm ? 3 : 9)); } this.pulses = this.pulses.filter(p => p.t > -1.4);
    this.push();
  }
  push() { const S = this.S; S.uCloudCov.value = this.cov; S.uGloom.value = this.gloom; S.uMurk.value = this.rain * lerp(1, 1.7, this.flake); S.uWet.value = this.wet; S.uPowder.value = this.powder; this.st.rain = this.rain * (1 - this.flake); this.st.snow = this.rain * this.flake; }

  // ---------- rayos: casi siempre por delante, para que se vean
  strike(dist = 900 + rnd() ** 1.6 * 5600, side = rnd(1, -1)) {
    const st = this.st, a = st.yaw + side * (Math.random() < .8 ? .85 : 3), x = st.x - Math.sin(a) * dist, z = st.z - Math.cos(a) * dist; this.at.set(x, 0, z); this.fork(); this.S.uBolt.value.y = 700;
    // como mucho dos destellos, separados: nada de parpadeo rápido
    this.pulses = this.calm ? [{ t: 0, a: .45 }] : [{ t: 0, a: 1 }, ...(Math.random() < .6 ? [{ t: rnd(.5, .36), a: rnd(.8, .45) }] : [])]; this.snd.thunder(dist, st.y);
  }
  fork() {
    const [P, D, A] = this.ba; let k = 0; const seg = (a, b, w, br) => { if (k >= SEG) return; const d = b.clone().sub(a).normalize(); for (let i = 0; i < 4; i++) { const e = i > 1 ? b : a, j = k * 4 + i; P.setXYZ(j, e.x, e.y, e.z); D.setXYZ(j, d.x, d.y, d.z); A.setXY(j, i & 1 ? w : -w, br); } k++; };
    const walk = (from, to, n, amp) => { const pts = [from]; for (let i = 1; i < n; i++) { const t = i / n; pts.push(from.clone().lerp(to, t).add(new V3(rnd(amp, -amp), rnd(amp, -amp) * .3, rnd(amp, -amp)))); } pts.push(to); return pts; };
    const lean = new V3(rnd(420, -420), 0, rnd(420, -420)), main = walk(new V3(lean.x, 2850, lean.z), new V3(0, -120, 0), 46, 58); for (let i = 1; i < main.length; i++) seg(main[i - 1], main[i], 3.2, 1);
    for (let b = 0; b < 6; b++) { const i = 6 + Math.floor(rnd(30)), o = main[i], len = rnd(900, 300), an = rnd(6.28), e = o.clone().add(new V3(Math.cos(an) * len * .7, -len, Math.sin(an) * len * .7)), pts = walk(o, e, 12 + Math.floor(len / 60), 30); for (let j = 1; j < pts.length; j++) seg(pts[j - 1], pts[j], 1.6, .5 * (1 - j / pts.length) + .06); }
    this.bg.setDrawRange(0, k * 6); this.ba.forEach(a => a.needsUpdate = true);
  }

  // tras colocar la cámara. vel: velocidad de la nave; tan: tangente de medio campo de visión; h: alto en píxeles
  place(vel, tan, h) {
    const O = this.terr.origin, c = this.S.uCam.value, u = this.u, ax = [c.x + O.x, c.y, c.z + O.z], I = this.flash, glow = this.S.uGlow.value; this.px.value = tan / h;
    this.mesh.visible = this.rain > 0; if (this.rain > 0) { u.uAmt.value = Math.min(1, this.rain * (1 + .5 * this.flake)); u.uFlake.value = this.flake; for (const [o, ph] of [[u.uOffR, this.phR], [u.uOffS, this.phS]]) o.value.set(...['x', 'y', 'z'].map((k, i) => mod(ph[k] - ax[i], BOX[i]))); u.uVelR.value.copy(RAIN).sub(vel); u.uVelS.value.copy(SNOW).sub(vel); }
    const B = this.S.uBolt.value; B.x = this.at.x - O.x; B.z = this.at.z - O.z; B.w = I > .004 ? I * glow * 2.6 : 0; this.bolt.visible = I > .02; this.bu.uO.value.set(B.x, 0, B.z); this.bu.uI.value = I * glow * 9 * Math.exp(-Math.hypot(B.x - c.x, B.z - c.z) / 9000);
    const f = I * glow * .20; if (f > 0) { this.S.uAmbUp.value.add(new V3(.72 * f, .82 * f, f)); this.S.uAmbHor.value.add(new V3(.60 * f, .70 * f, .88 * f)); }
  }
}
