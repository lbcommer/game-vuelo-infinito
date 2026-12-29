import * as THREE from 'three';
import * as G from './glsl_weather.js';

const V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, mod = (a, n) => ((a % n) + n) % n, rnd = (a = 1, b = 0) => b + Math.random() * (a - b);

// cov: nubosidad · gloom: cuánto se cierra y apaga el cielo · rain: precipitación · storm: rayos · dur: segundos que dura
export const SKIES = {
  despejado: { name: 'Despejado', cov: null, gloom: 0, rain: 0, storm: 0, dur: [110, 200] },
  nublado: { name: 'Nublado', cov: .78, gloom: .5, rain: 0, storm: 0, dur: [28, 45] },
  lluvia: { name: 'Lluvia', cold: 'Nevada', cov: 1, gloom: .82, rain: .7, storm: 0, dur: [90, 160] },
  tormenta: { name: 'Tormenta', cold: 'Ventisca', cov: 1.08, gloom: 1, rain: 1, storm: 1, dur: [80, 140] },
  arcoiris: { name: 'Chubasco', cold: 'Nevada débil', cov: null, gloom: .1, rain: .2, storm: 0, bow: 1, dur: [50, 80] }, // llueve con sol
  ceniza: { name: 'Lluvia de ceniza', cov: 1, gloom: .8, rain: 0, storm: .8, ash: 1, dur: [70, 120] },
  arena: { name: 'Tormenta de arena', cov: null, gloom: 0, rain: 0, storm: 0, sand: 1, dur: [80, 130] },
};
const BOX = [46, 30, 46], RAIN = new V3(5, -12, 2), SNOW = new V3(6, -2.4, 2.5), GREY = new V3(.93, 1, 1.08), ASHY = new V3(1.16, .97, .80), SEG = 260, WIND = 34, FAR = 1e5;

export class Weather {
  // env: { scene, shipScene, S, st, terr, snd, world, plumes, movil }
  constructor(env, fixed) {
    Object.assign(this, env); this.clear = this.world.clouds; this.ash = 0; this.kind = 'despejado'; this.left = rnd(80, 55); this.hold = false; this.quick = 0; this.cov = this.clear; this.gloom = this.rain = this.storm = this.wet = this.powder = this.flake = 0; this.bow = this.drops = this.mist = 0; this.sand = this.dust = 0; this.lo = this.hi = FAR; this.wd = [0, -1]; this.blow = this.base = 0; this.flash = 0; this.next = 4; this.pulses = []; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const n = this.movil ? 2600 : 6000, g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(n * 4).map(() => Math.random()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = n;
    const v = () => ({ value: new V3() }); this.phR = new V3(); this.phS = new V3(); this.px = { value: .001 };
    this.u = { uTime: this.S.uTime, uAmbUp: this.S.uAmbUp, uKeyCol: this.S.uKeyCol, uBox: { value: new V3(...BOX) }, uOffR: v(), uOffS: v(), uVelR: v(), uVelS: v(), uAmt: { value: 0 }, uTint: v(), uFlake: { value: 0 }, uEmber: { value: 0 }, uGlow: this.S.uGlow, uPx: this.px };
    // va en la escena de la nave para que la tapen el fuselaje y la cabina
    const m = this.mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.PRECIP_VERT, fragmentShader: G.PRECIP_FRAG, uniforms: this.u, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.frustumCulled = false; m.renderOrder = 20; m.visible = false; this.shipScene.add(m);
    const q = this.glass = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.GLASS_VERT, fragmentShader: G.GLASS_FRAG, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor })); q.frustumCulled = false; q.renderOrder = 100; q.visible = false; this.shipScene.add(q);
    const b = this.bg = new THREE.BufferGeometry(), idx = []; this.ba = [['position', 3], ['dir', 3], ['aux', 2]].map(([k, s]) => { const a = new THREE.BufferAttribute(new Float32Array(SEG * 4 * s), s); b.setAttribute(k, a); return a; }); for (let i = 0; i < SEG; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); b.setIndex(idx);
    this.bu = { uCam: this.S.uCam, uO: v(), uPx: this.px, uI: { value: 0 } }; this.bolt = new THREE.Mesh(b, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.BOLT_VERT, fragmentShader: G.BOLT_FRAG, uniforms: this.bu, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })); this.bolt.frustumCulled = false; this.bolt.renderOrder = 55; this.bolt.visible = false; this.scene.add(this.bolt); this.at = new V3();
    if (SKIES[fixed]) { this.set(fixed, true); this.hold = true; }
  }
  // otro mundo: se olvida el tiempo que hacía
  setWorld(w) {
    this.world = w; this.clear = w.clouds; const k = this.hold ? this.kind : 'despejado'; this.pulses = []; this.flash = this.ash = this.bow = 0; this.wasWet = false; this.set(k, true); this.quick = 0; if (!this.hold) this.left = rnd(80, 55);
  }
  get label() { const s = SKIES[this.kind]; if (this.kind === 'despejado' && this.S.uAur.value > .35) return 'Aurora'; if (this.kind === 'arcoiris' && this.bow > .3) return 'Arcoíris'; if (this.kind === 'arena' && this.lo > 0) return 'Se acerca arena'; if (this.kind !== 'arena' && this.dust > .4) return SKIES.arena.name; if (this.kind === 'despejado') return this.wet > .1 && this.rain > .15 ? 'Escampa' : ''; return s.cold && this.st.cold > .5 ? s.cold : s.name; }
  // now: sin transición (capturas); si no, cambia en unos segundos
  set(kind, now = false) { const s = SKIES[kind]; this.kind = kind; this.left = rnd(s.dur[1], s.dur[0]); this.quick = 12; if (now) { this.cov = s.cov ?? this.clear; this.gloom = s.gloom; this.rain = s.rain; this.storm = s.storm; this.wet = s.rain ? 1 : 0; this.flake = ss(.35, .65, this.st.cold); this.powder = s.rain * this.flake; this.bow = (s.bow || 0) * this.sunny; this.drops = s.rain ? 1 - .6 * this.flake : 0; this.sand = s.sand ? 1 : 0; this.ash = s.ash || 0; this.lo = s.sand ? -FAR : FAR; this.hi = FAR; this.base = this.st.y - this.st.agl; this.inDust(); this.push(); } else if (s.sand) this.front(); return s; }
  cycle() { const o = this.world.skies; return this.set(o[(o.indexOf(this.kind) + 1) % o.length]); }
  // el tiempo que sigue depende de la zona: selva lluviosa, cañones de tormenta, dunas casi siempre secas
  choose() {
    const [D, C, M, J] = this.st.bio, cold = this.st.cold, k = this.kind, W = this.world.sky;
    if (k === 'arena' || k === 'arcoiris' || k === 'ceniza') return 'despejado'; if (k === 'despejado') return Math.random() < (D * .5 + C * .3) * (1 - cold) * W.arena ? 'arena' : Math.random() < M * .5 * W.ceniza ? 'ceniza' : W.agua ? 'nublado' : 'despejado';
    if (k !== 'nublado') return cold < .35 && this.sunny > .5 && this.S.uSun.value.y < .68 && Math.random() < .7 ? 'arcoiris' : 'nublado'; if (this.wasWet) return 'despejado';
    if (Math.random() > (D * .4 + C * .65 + M * .75 + J * .9 + cold * .2) * W.agua) return 'despejado'; return Math.random() < (D * .5 + C * .6 + M * .3 + J * .4) * (1 - .6 * cold) * W.rayos ? 'tormenta' : 'lluvia';
  }

  // el arcoíris necesita el sol fuera
  get sunny() { return ss(.02, .10, this.S.uSun.value.y); }
  // ---------- arena: un frente que llega por delante; al acabar, se sale por la cola
  front() { if (this.sand > 0 && this.lo < 0 && this.hi > 0) { this.hi = FAR; return; } const a = this.st.yaw + rnd(.45, -.45); this.wd = [-Math.sin(a), -Math.cos(a)]; this.lo = 9000; this.hi = FAR; this.sand = 1; this.base = this.st.y - this.st.agl; }
  inDust() { this.dust = this.sand * ss(300, -500, this.lo) * ss(-300, 500, this.hi) * Math.exp(-Math.max(0, this.st.y - this.base) / 420); }
  stepSand(dt) {
    const on = this.kind === 'arena', st = this.st; if (!this.sand) { this.dust = 0; return; } this.base = lerp(this.base, st.y - st.agl, 1 - Math.exp(-dt / 6)); // el polvo se apoya en el suelo de la zona
    const v = (this.quick > 0 ? 420 : 120) + WIND + Math.max(0, st.speed * (-Math.sin(st.yaw) * this.wd[0] - Math.cos(st.yaw) * this.wd[1]) * Math.cos(st.pitch));
    if (this.lo > -FAR) this.lo -= v * dt; if (this.lo < -12000) this.lo = -FAR; if (!on && this.hi === FAR) { if (this.lo > 0) this.sand = Math.max(0, this.sand - dt / 4); else this.hi = 5000; } if (this.hi < FAR) { this.hi -= v * dt; this.sand = ss(-9000, -3000, this.hi); }
    if (!this.sand) { this.lo = this.hi = FAR; } this.inDust();
  }

  step(dt) {
    if (!this.hold && this.kind === 'arena' && (this.st.bio[3] > .6 || this.st.cold > .55)) this.left = 0; // ni en la selva ni en la nieve
    if (!this.hold && (this.left -= dt) <= 0) { const k = this.choose(); this.wasWet = SKIES[this.kind].rain > 0; this.kind = k; this.left = rnd(...SKIES[k].dur); if (SKIES[k].sand) this.front(); }
    const s = SKIES[this.kind], q = (this.quick = Math.max(0, this.quick - dt)) > 0 ? 3.5 : 1, to = (a, b, tc) => lerp(a, b, 1 - Math.exp(-dt * q / tc));
    this.cov = to(this.cov, s.cov ?? this.clear, 14); this.gloom = to(this.gloom, s.gloom, 13); this.rain = to(this.rain, s.bow ? s.rain : s.rain * ss(.45, .75, this.gloom), 7); this.storm = to(this.storm, s.storm, 9); if (this.rain < .004) this.rain = 0;
    this.ash = to(this.ash, (s.ash || 0) * ss(.35, .7, this.gloom), 7); if (this.ash < .004) this.ash = 0; this.S.uGloomC.value.lerpVectors(GREY, ASHY, this.ash);
    this.flake = to(this.flake, ss(.35, .65, this.st.cold), 2); this.wet = clamp(this.wet + dt * (this.rain > .1 ? this.rain * (1 - this.flake) / 22 : -1 / 80), 0, 1); this.powder = clamp(this.powder + dt * (this.rain > .1 ? this.rain * this.flake / 45 : -1 / 200), 0, 1);
    this.bow = to(this.bow, (s.bow || 0) * this.sunny * ss(.55, .2, this.gloom) * ss(.05, .15, this.rain), 6); if (this.bow < .004) this.bow = 0;
    const wetAir = Math.min(1, this.rain * 1.6) * (1 - .6 * this.flake); this.drops = to(this.drops, wetAir, wetAir > this.drops ? 3 : 6); if (this.drops < .01) this.drops = 0; this.stepSand(dt); this.blow += dt * WIND;
    this.phR.addScaledVector(RAIN, dt); this.phS.addScaledVector(SNOW, dt);
    if (this.storm > .6 && Math.max(this.rain, this.ash) > .3 && (this.next -= dt) <= 0) { this.next = rnd(11, 3.5); this.strike(); } // con ceniza, los rayos caen en el volcán
    this.flash = 0; for (const p of this.pulses) { p.t -= dt; if (p.t <= 0) this.flash += p.a * Math.exp(p.t * (this.calm ? 3 : 9)); } this.pulses = this.pulses.filter(p => p.t > -1.4);
    this.push();
  }
  push() { const S = this.S; S.uCloudCov.value = this.cov; S.uGloom.value = this.gloom; S.uMurk.value = this.rain * lerp(1, 1.7, this.flake) + this.ash * 1.1; S.uAur.value = this.world.aurora * S.uNight.value * ss(.3, .7, this.st.cold) * (1 - this.gloom); S.uWet.value = this.wet; S.uPowder.value = this.powder; this.st.rain = this.rain * (1 - this.flake); this.st.snow = this.rain * this.flake; this.st.sand = Math.max(this.dust, this.ash * .3); S.uBow.value = this.bow; S.uSand.value = this.sand; }

  // ---------- rayos: casi siempre por delante, para que se vean
  strike(dist = 900 + rnd() ** 1.6 * 5600, side = rnd(1, -1)) {
    const st = this.st, a = st.yaw + side * (Math.random() < .8 ? .85 : 3), v = this.ash > this.rain && this.plumes?.near()[0]; let x = st.x - Math.sin(a) * dist, z = st.z - Math.cos(a) * dist; if (v && Math.hypot(v.x - st.x, v.z - st.z) < 9000) { x = v.x + rnd(500, -500); z = v.z + rnd(500, -500); dist = Math.hypot(x - st.x, z - st.z); } this.at.set(x, 0, z); this.fork(); this.S.uBolt.value.y = 700;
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
  place(vel, tan, h, inside) {
    const O = this.terr.origin, c = this.S.uCam.value, u = this.u, ax = [c.x + O.x, c.y, c.z + O.z], I = this.flash, glow = this.S.uGlow.value; this.px.value = tan / h;
    this.S.uSandW.value.set(...this.wd, this.lo, this.hi); const [wx, wz] = this.wd; this.S.uSandO.value.set(mod(O.x * wx + O.z * wz + this.blow, 6144), mod(-O.x * wz + O.z * wx, 6144), this.base); this.glass.visible = inside && this.drops > 0;
    const grit = this.dust > this.rain; this.mesh.visible = this.rain > 0 || this.dust > .02 || this.ash > 0; u.uTint.value.set(1, 1, 1); const ashy = this.ash > this.rain; u.uEmber.value = ashy ? 1 : 0;
    if (ashy) { u.uAmt.value = this.ash * .7; u.uFlake.value = 1; u.uTint.value.set(.42, .39, .37); u.uOffS.value.set(...['x', 'y', 'z'].map((k, i) => mod(this.phS[k] - ax[i], BOX[i]))); u.uVelS.value.copy(SNOW).sub(vel); }
    else if (grit) { // la arena usa los mismos trazos que la lluvia, teñidos y llevados por el viento
      const g = new V3(-wx * WIND, -1, -wz * WIND); u.uAmt.value = this.dust * .75; u.uFlake.value = 0; u.uOffR.value.set(mod(-wx * this.blow - ax[0], BOX[0]), mod(-ax[1], BOX[1]), mod(-wz * this.blow - ax[2], BOX[2])); u.uVelR.value.copy(g).sub(vel).multiplyScalar(.55); u.uTint.value.copy(this.S.uSandC.value).multiplyScalar(.95); }
    else if (this.rain > 0) { u.uAmt.value = Math.min(1, this.rain * (1 + .5 * this.flake)); u.uFlake.value = this.flake; for (const [o, ph] of [[u.uOffR, this.phR], [u.uOffS, this.phS]]) o.value.set(...['x', 'y', 'z'].map((k, i) => mod(ph[k] - ax[i], BOX[i]))); u.uVelR.value.copy(RAIN).sub(vel); u.uVelS.value.copy(SNOW).sub(vel); }
    const B = this.S.uBolt.value; B.x = this.at.x - O.x; B.z = this.at.z - O.z; B.w = I > .004 ? I * glow * 2.6 : 0; this.bolt.visible = I > .02; this.bu.uO.value.set(B.x, 0, B.z); this.bu.uI.value = I * glow * 9 * Math.exp(-Math.hypot(B.x - c.x, B.z - c.z) / 9000);
    const f = I * glow * .20; if (f > 0) { this.S.uAmbUp.value.add(new V3(.72 * f, .82 * f, f)); this.S.uAmbHor.value.add(new V3(.60 * f, .70 * f, .88 * f)); }
  }
}
