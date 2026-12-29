import * as THREE from 'three';
import * as M from './glsl_missions.js';
import { raw } from './terrain.js';
import { KINDS, targetGeometry, missileGeometry, mapIcon } from './targets.js';

const V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
const HOT = '#ff8a4a', INK = '#fff6e8', FONT = (s, w = 600) => `${w} ${s}px "Saira Semi Condensed", sans-serif`;

// Guion de las primeras misiones; después se combinan objetivos al azar y cada vez son más.
const SCRIPT = [
  { name: 'Columna blindada', list: ['tanque', 'tanque', 'tanque'] },
  { name: 'Ojos en el horizonte', list: ['radar', 'radar', 'tanque', 'tanque'] },
  { name: 'Silos dormidos', list: ['silo', 'silo', 'silo', 'radar'] },
  { name: 'Zona industrial', list: ['fabrica', 'fabrica', 'tanque', 'tanque', 'radar'] },
];
function plan(n) {
  if (n <= SCRIPT.length) return SCRIPT[n - 1];
  const list = ['fabrica', 'silo', 'radar', 'tanque']; while (list.length < Math.min(9, n + 1)) list.push(['tanque', 'tanque', 'radar', 'silo', 'fabrica'][Math.floor(rnd(5))]);
  return { name: `Ofensiva ${n - SCRIPT.length}`, list };
}
export const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const count = list => Object.entries(list.reduce((a, k) => (a[k] = (a[k] || 0) + 1, a), {})).map(([k, n]) => `${n} ${n > 1 ? KINDS[k].many : KINDS[k].one}`).join(', ').replace(/, ([^,]*)$/, ' y $1');

const AMMO = 4, RELOAD = 2.6, RANGE = 2200, LOCK = .45, PTS = 64, MAXM = 8, LOOK = [0, .3, .85];

export class Missions {
  // env: { scene, S, terr, st, renderer, fsq, worldU, snd, ship, fwd, movil, onChange, onMsg, onBanner }
  constructor(env) {
    Object.assign(this, env); this.on = false; this.n = 0; this.targets = []; this.missiles = []; this.ammo = AMMO; this.rel = 0; this.cool = 0; this.lock = null; this.lockT = 0; this.time = 0; this.shots = 0; this.wait = 0;
    const pts = () => ({ value: Array.from({ length: PTS }, () => new THREE.Vector2()) }), rt = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.siteRT = rt(25, PTS); this.siteM = raw(M.GEN_POINTS, { ...this.worldU, uTexel: { value: 2 }, uPts: pts(), uK: { value: 5 }, uStep: { value: 5 } });
    this.altRT = rt(1, MAXM * 3); this.altM = raw(M.GEN_POINTS, { ...this.worldU, uTexel: { value: 2 }, uPts: pts(), uK: { value: 1 }, uStep: { value: 1 } }); this.altBusy = false;
    this.misGeo = missileGeometry(); this.misMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: M.MISSILE_VERT, fragmentShader: M.TARGET_FRAG, side: THREE.DoubleSide, uniforms: { ...this.S, uWreck: { value: 0 } } });
    // misiles colgados de las alas
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .3, roughness: .6 }); this.rack = [[-2.7, 2.6], [2.7, 2.6], [-3.75, 3.9], [3.75, 3.9]].map(([x, z]) => { const k = new THREE.Mesh(this.misGeo, m); k.position.set(x, -.42, z); k.castShadow = true; return k; });
    this.rackG = new THREE.Group(); this.rackG.add(...this.rack); this.rackG.visible = false; this.ship.add(this.rackG);
    this.fx = new Fx(this.scene, this.S, this.movil ? 420 : 760);
  }

  start(n) {
    this.clear(); this.on = true; this.n = n; this.plan = plan(n); this.time = 0; this.shots = 0; this.wait = 0; this.ammo = AMMO; this.rel = 0;
    let anchor = null; const st = this.st;
    this.plan.list.forEach((kind, i) => {
      let s; if (kind === 'tanque' && anchor) s = this.site(kind, anchor.x, anchor.z, 170, 640, 0, Math.PI); // los tanques van en grupo
      s ||= this.site(kind, st.x, st.z, 2900 + i * 300, Math.min(9000, 4400 + i * 800 + n * 120), st.yaw, clamp(.4 + i * .55, 0, Math.PI));
      if (kind === 'tanque') anchor ||= s; this.addTarget(kind, s);
    });
    this.onChange(); this.onBanner(`Misión ${n}`, this.plan.name, `Destruye ${count(this.plan.list)}`, n === 1);
  }
  stop() { this.clear(); this.on = false; }
  clear() { for (const t of this.targets) { this.scene.remove(t.mesh, t.shadow); t.mesh.material.dispose(); t.shadow.material.dispose(); } for (const m of this.missiles) this.scene.remove(m.mesh); this.targets = []; this.missiles = []; this.lock = null; this.lockT = 0; this.fx.clear(); this.S.uNC.value = 0; }
  get left() { return this.targets.filter(t => t.hp > 0).length; }

  // busca el sitio más llano y seco entre 64 al azar, alrededor de un punto y dentro de un sector
  site(kind, cx, cz, r0, r1, yaw, spread) {
    const K = KINDS[kind], P = this.siteM.uniforms.uPts.value; let best = null;
    for (let tries = 0; tries < 4; tries++) {
      for (const p of P) { const a = yaw + rnd(spread, -spread), r = Math.sqrt(rnd(r1 * r1, r0 * r0)); p.set(cx - Math.sin(a) * r, cz - Math.cos(a) * r); }
      this.siteM.uniforms.uStep.value = K.foot / 2; this.siteM.uniformsNeedUpdate = true; this.fsq.draw(this.siteM, this.siteRT); const b = new Float32Array(25 * PTS * 4); this.renderer.readRenderTargetPixels(this.siteRT, 0, 0, 25, PTS, b);
      P.forEach((p, i) => {
        let lo = 1e9, hi = -1e9, lava = 0; for (let k = 0; k < 25; k++) { if (this.worldU.uLava.value) lava = Math.max(lava, b[(i * 25 + k) * 4 + 1] - .5); const h = b[(i * 25 + k) * 4]; lo = Math.min(lo, h); hi = Math.max(hi, h); }
        const o = (i * 25 + 12) * 4, w = b[o + 2], jungle = Math.floor(w / 65536) / 255, near = this.targets.reduce((m, t) => Math.min(m, Math.hypot(t.x - p.x, t.z - p.y) - t.K.foot - K.foot), 1e9);
        const score = (hi - lo) / K.foot + jungle * .25 + (lo < 3 ? 50 : 0) + (lava > .15 ? 50 : 0) + (near < 25 ? 100 : near < 700 && kind !== 'tanque' ? .5 : 0) + rnd(.05);
        if (!best || score < best.score) best = { score, x: p.x, z: p.y, h: b[o], lift: K.tilt ? 0 : (hi - b[o]) * .7 };
      });
      if (best.score < .6) break; r1 *= 1.35; spread = Math.min(Math.PI, spread * 1.5);
    }
    return best;
  }
  addTarget(kind, s) {
    const K = KINDS[kind], g = targetGeometry(kind), u = { ...this.S, ...this.terr.u, uPos: { value: new THREE.Vector2() }, uRot: { value: rnd(6.28) }, uTilt: { value: K.tilt }, uLift: { value: s.lift }, uWreck: { value: 0 } };
    const mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: M.TARGET_VERT, fragmentShader: M.TARGET_FRAG, side: THREE.DoubleSide, uniforms: u })); mesh.frustumCulled = false; mesh.renderOrder = 8;
    // el estarcido evita que se oscurezca dos veces donde se solapan las caras
    const shadow = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: M.TARGET_VERT, fragmentShader: M.SHADOW_FRAG, defines: { SHADOW: 1 }, side: THREE.DoubleSide, uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp })); shadow.frustumCulled = false; shadow.renderOrder = 51;
    this.scene.add(mesh, shadow); const t = { kind, K, x: s.x, z: s.z, y: Math.max(0, s.h) + s.lift, hp: K.hp, wreck: 0, smoke: 0, mesh, shadow, u, p: new V3() }; t.p.set(t.x, t.y + K.aim, t.z); this.targets.push(t);
  }

  // altura extra que debe salvar la nave al pasar sobre un objetivo
  over(x, z) { let h = 0; for (const t of this.targets) if (t.hp > 0 && Math.hypot(t.x - x, t.z - z) < t.K.foot * 1.5) h = Math.max(h, t.K.top); return h; }

  fire() {
    if (!this.on || this.wait || this.cool > 0 || !this.ammo || this.missiles.length >= MAXM) return false;
    const st = this.st, from = this.rack.find((r, i) => r.visible) || this.rack[0], q = this.ship.quaternion, d = this.fwd(), p = from.position.clone().applyQuaternion(q).add(new V3(st.x, st.y, st.z));
    const mesh = new THREE.Mesh(this.misGeo, this.misMat); mesh.frustumCulled = false; mesh.renderOrder = 8; this.scene.add(mesh);
    this.missiles.push({ p, d, v: st.speed + 25, t: 0, tg: this.lock && this.lockT >= LOCK ? this.lock : null, mesh, g: null, trail: 0, last: 1e9 }); this.ammo--; this.cool = .32; this.shots++; from.visible = false; this.snd.launch(); this.onChange(); return true;
  }

  // relieve bajo cada misil y un poco por delante
  altitudes(sync) {
    const list = this.missiles.slice(0, MAXM); if (!list.length || (this.altBusy && !sync)) return; const P = this.altM.uniforms.uPts.value;
    list.forEach((m, i) => LOOK.forEach((s, k) => P[i * 3 + k].set(m.p.x + m.d.x * m.v * s, m.p.z + m.d.z * m.v * s))); this.altM.uniformsNeedUpdate = true; this.fsq.draw(this.altM, this.altRT);
    const b = new Float32Array(MAXM * 3 * 4), done = () => list.forEach((m, i) => m.g = LOOK.map((_, k) => Math.max(0, b[(i * 3 + k) * 4])));
    if (sync) { this.renderer.readRenderTargetPixels(this.altRT, 0, 0, 1, MAXM * 3, b); done(); } else { this.altBusy = true; this.renderer.readRenderTargetPixelsAsync(this.altRT, 0, 0, 1, MAXM * 3, b).then(() => { done(); this.altBusy = false; }, () => this.altBusy = false); }
  }

  step(dt, sync = false) {
    if (!this.on) return; const st = this.st;
    this.cool -= dt; if (this.ammo < AMMO && (this.rel += dt) > RELOAD) { this.rel = 0; this.ammo++; this.rack.find(r => !r.visible).visible = true; this.onChange(); }
    if (this.wait) { if ((this.wait -= dt) <= 0) { this.start(this.n + 1); return; } } else this.time += dt;
    this.aim(dt); this.altitudes(sync);
    for (const m of this.missiles) this.guide(m, dt);
    this.missiles = this.missiles.filter(m => { if (m.dead) this.scene.remove(m.mesh); return !m.dead; });
    for (const t of this.targets) {
      const near = Math.hypot(t.x - st.x, t.z - st.z) < 9000; if (!near) continue;
      if (t.hp <= 0) { t.wreck = Math.min(1, t.wreck + dt * 2.2); t.u.uWreck.value = t.wreck; t.age += dt; if ((t.smoke += dt * 3.2) > 1) { t.smoke = 0; const r = t.K.foot * .35, k = t.K.r / 20; this.fx.add(t.x + rnd(r, -r), t.y + 2 + rnd(3), t.z + rnd(r, -r), rnd(2, -1), rnd(16, 10), rnd(2, -1), { size: 3.5 * k + 1.5, grow: 2.2 + 1.3 * k, life: rnd(11, 8), a: .8, up: 9 + 3 * k, heat: Math.max(.5, 1.5 - t.age * .02), cool: 1.5, c: [.055, .050, .046] }); } }
      else if (t.K.stacks && (t.smoke += dt * 2.6) > 1) { t.smoke = 0; const s = t.K.stacks[this.k = 1 - (this.k || 0)], a = t.u.uRot.value, c = Math.cos(a), i = Math.sin(a); this.fx.add(t.x + c * s[0] + i * s[2], t.y + s[1] + 2, t.z - i * s[0] + c * s[2], 3, 5, 1.5, { size: 2.4, grow: 2.4, life: 6, a: .4, up: 4, c: [.42, .40, .38] }); }
    }
    this.fx.step(dt);
  }

  // blanco: el objetivo vivo más centrado delante de la nave y a menos de RANGE metros; se prefieren los que no tienen ya misiles de camino
  aim(dt) {
    const st = this.st, f = this.fwd(); let best = null, bs = -1; const v = new V3();
    if (!this.wait) for (const t of this.targets) if (t.hp > 0) { v.set(t.p.x - st.x, t.p.y - st.y, t.p.z - st.z); const d = v.length(); if (d > RANGE) continue; const c = v.dot(f) / d; if (c < .87) continue; const inb = this.missiles.filter(m => m.tg === t).length; const s = c + (t === this.lock ? .012 : 0) - (inb >= t.hp ? .5 : 0); if (s > bs) { bs = s; best = t; } }
    if (best !== this.lock) { this.lock = best; this.lockT = 0; } else if (best) { const was = this.lockT; this.lockT += dt; if (was < LOCK && this.lockT >= LOCK) this.snd.beep(); }
  }

  guide(m, dt) {
    m.t += dt; m.v = Math.min(650, m.v + 280 * dt); const w = new V3().copy(m.d); if (m.tg && m.tg.hp <= 0) m.tg = null; let dist = 1e9;
    if (m.tg) { w.copy(m.tg.p).sub(m.p); dist = w.length(); w.divideScalar(dist);
      if (m.g && dist > 330) { let up = -9; LOOK.forEach((s, i) => { const d = Math.max(40, m.v * s); if (d < dist) up = Math.max(up, (m.g[i] + 22 - m.p.y) / d); }); if (up > w.y) { w.y = Math.min(up, 1.3); w.normalize(); } } } // salva las lomas
    const ang = m.d.angleTo(w), max = Math.min(3.4, .9 + m.t * 1.6) * dt; if (ang > 1e-4) m.d.lerp(w, Math.min(1, max / ang)).normalize();
    const go = m.v * dt; m.p.addScaledVector(m.d, go); if (m.tg && m.g && dist > 120) m.p.y = Math.max(m.p.y, m.g[0] + 3);
    let hit = null; for (const t of this.targets) if (t.hp > 0) { const d = t.p.distanceTo(m.p); if (d < t.K.r * (t === m.tg ? 1 : .85) + go * .5 || (t === m.tg && d > m.last && d < 90)) hit = t; } m.last = m.tg ? m.tg.p.distanceTo(m.p) : 1e9;
    const gap = this.movil ? 13 : 8; m.trail += go; while (m.trail > gap) { m.trail -= gap; const b = m.trail + 1.6; this.fx.add(m.p.x - m.d.x * b, m.p.y - m.d.y * b, m.p.z - m.d.z * b, rnd(1, -1), rnd(1.4), rnd(1, -1), { size: .7, grow: 2.6, life: rnd(1.9, 1.3), a: .55, heat: 1.4, cool: 14, c: [.62, .60, .58] }); }
    if (hit) { m.dead = true; this.hit(hit, m.p); } else if (m.g && m.p.y < m.g[0] + .5) { m.dead = true; m.p.y = m.g[0] + 1; this.boom(m.p, 9); } else if (m.t > 14) { m.dead = true; this.boom(m.p, 7); }
  }
  hit(t, p) {
    t.hp--; this.boom(t.hp > 0 ? p : t.p, t.hp > 0 ? 12 : t.K.r * 1.15);
    if (t.hp > 0) return this.onMsg(`Impacto: ${t.hp > 1 ? `faltan ${t.hp}` : 'falta 1'}`);
    t.age = 0; if (this.lock === t) this.lock = null; const n = this.left; this.onChange();
    if (n) this.onMsg(`${t.K.down}: ${n > 1 ? `quedan ${n}` : 'queda 1'}`); else { this.wait = 7; this.onBanner('Misión cumplida', this.plan.name, `${clock(this.time)} · ${this.shots} ${this.shots === 1 ? 'misil lanzado' : 'misiles lanzados'}`, false); }
  }
  boom(p, s) {
    const f = this.fx, n = Math.round(10 + s * .6), st = this.st;
    for (let i = 0; i < n; i++) { const a = rnd(6.28), e = rnd(1), v = s * rnd(2.6, .5); f.add(p.x + rnd(s, -s) * .25, p.y + rnd(s) * .2, p.z + rnd(s, -s) * .25, Math.cos(a) * v * (1 - e * .5), v * e + 3, Math.sin(a) * v * (1 - e * .5), { size: s * rnd(.36, .16), grow: s * rnd(.42, .22), life: rnd(3.4, 1.5), a: .95, up: s * .3, heat: rnd(2.2, .7), cool: rnd(1.9, 1), c: [.075, .066, .058] }); }
    for (let i = 0; i < n; i++) { const a = rnd(6.28), v = s * rnd(4.6, 2); f.add(p.x, p.y + 1, p.z, Math.cos(a) * v, s * rnd(3, .8), Math.sin(a) * v, { size: s * .035 + .25, grow: .1, life: rnd(1.6, .7), a: 1, heat: 2.4, cool: .8, g: 26, c: [.05, .04, .03] }); }
    f.add(p.x, p.y + 1, p.z, 0, 0, 0, { size: s * 1.5, grow: s * 3, life: .13, a: .9, heat: 3.2, cool: 6, c: [1, 1, 1] });
    const d = Math.hypot(p.x - st.x, p.y - st.y, p.z - st.z); this.snd.boom(d, s / 20); st.quake = Math.max(st.quake || 0, clamp(s / 22 * (1 - d / 900), 0, 1.6));
  }

  // coloca todo respecto al origen flotante, antes de dibujar
  place() {
    const O = this.terr.origin; this.targets.forEach((t, i) => { t.u.uPos.value.set(t.x - O.x, t.z - O.z); this.S.uClear.value[i].set(t.x - O.x, t.z - O.z, t.K.foot * 1.25 + 8); }); this.S.uNC.value = this.targets.length;
    for (const m of this.missiles) { m.mesh.position.set(m.p.x - O.x, m.p.y, m.p.z - O.z); m.mesh.quaternion.setFromUnitVectors(new V3(0, 0, -1), m.d); } this.fx.place(O, this.S.uCam.value);
  }

  // ---------- marcadores sobre la imagen
  drawMarks(x, w, h, cam) {
    if (!this.on) return; const O = this.terr.origin, st = this.st, v = new V3(), pr = (px, py, pz) => { v.set(px - O.x, py, pz - O.z); const c = v.clone().applyMatrix4(cam.matrixWorldInverse); v.project(cam); return { x: (v.x * .5 + .5) * w, y: (.5 - v.y * .5) * h, front: c.z < 0, cx: c.x, cy: c.y }; };
    x.lineJoin = 'round'; x.textAlign = 'center'; const sh = on => { x.shadowColor = on ? 'rgba(0,0,0,.6)' : 'transparent'; x.shadowBlur = on ? 5 : 0; }; sh(true);
    const f = this.fwd(), n = pr(st.x + f.x * 1500, st.y + f.y * 1500, st.z + f.z * 1500);
    if (n.front && !this.wait) { x.strokeStyle = 'rgba(255,246,232,.7)'; x.lineWidth = 1.5; x.beginPath(); x.arc(n.x, n.y, 13, 0, 7); for (const a of [0, 1, 2, 3]) { const c = Math.cos(a * Math.PI / 2), s = Math.sin(a * Math.PI / 2); x.moveTo(n.x + c * 13, n.y + s * 13); x.lineTo(n.x + c * 19, n.y + s * 19); } x.stroke(); }
    const L = 30, R = w - 30, T = Math.min(118, h * .3), B = h - Math.min(110, h * .26);
    // de cerca a lejos; las distancias que pisarían otra ya escrita se omiten
    const used = [], free = (a, b) => used.every(([c, d]) => Math.abs(a - c) > 46 || Math.abs(b - d) > 15) && used.push([a, b]), far = t => Math.hypot(t.x - st.x, t.z - st.z);
    const live = this.targets.filter(t => t.hp > 0).sort((a, b) => (b === this.lock) - (a === this.lock) || far(a) - far(b));
    for (const t of live) {
      const p = pr(t.p.x, t.p.y, t.p.z), d = Math.hypot(t.x - st.x, t.p.y - st.y, t.z - st.z), km = d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1).replace('.', ',')} km`, sel = t === this.lock;
      if (p.front && p.x > 8 && p.x < w - 8 && p.y > 8 && p.y < h - 8) {
        const r = clamp(t.K.foot / d * h / Math.tan(cam.fov * Math.PI / 360) * .55, 13, h * .26);
        if (sel) { const k = clamp(this.lockT / LOCK, 0, 1), q = r + 26 * (1 - k), on = k >= 1; x.strokeStyle = on ? HOT : INK; x.lineWidth = on ? 2.5 : 1.5; x.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { x.moveTo(p.x + a * q, p.y + b * q * .55); x.lineTo(p.x + a * q, p.y + b * q); x.lineTo(p.x + a * q * .55, p.y + b * q); } x.stroke(); x.fillStyle = on ? HOT : INK; x.font = FONT(14); x.fillText(t.K.one[0].toUpperCase() + t.K.one.slice(1), p.x, p.y - q - 9); x.font = FONT(13, 500); x.fillText(km, p.x, p.y + q + 18); used.push([p.x, p.y - q - 9], [p.x, p.y + q + 18]); }
        else { x.strokeStyle = 'rgba(255,246,232,.85)'; x.lineWidth = 1.5; const y = p.y - r - 6; x.beginPath(); x.moveTo(p.x, y); x.lineTo(p.x - 6, y - 9); x.lineTo(p.x + 6, y - 9); x.closePath(); x.stroke(); x.fillStyle = 'rgba(255,246,232,.85)'; x.font = FONT(12, 500); if (free(p.x, y - 14)) x.fillText(km, p.x, y - 14); }
      } else { // fuera de la vista: flecha en el borde
        const cx = w / 2, cy = (T + B) / 2; let dx = p.cx, dy = -p.cy; if (!p.front) dy = Math.max(dy, Math.abs(dx) * .05); const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; const k = Math.min((dx > 0 ? R - cx : cx - L) / Math.max(1e-3, Math.abs(dx)), (B - cy) / Math.max(1e-3, Math.abs(dy))), ax = cx + dx * k, ay = cy + dy * k;
        x.save(); x.translate(ax, ay); x.rotate(Math.atan2(dy, dx)); x.fillStyle = HOT; x.beginPath(); x.moveTo(11, 0); x.lineTo(-5, -7); x.lineTo(-2, 0); x.lineTo(-5, 7); x.fill(); x.restore(); x.fillStyle = 'rgba(255,246,232,.85)'; x.font = FONT(12, 500); x.textAlign = dx > .5 ? 'right' : dx < -.5 ? 'left' : 'center'; if (free(ax, ay)) x.fillText(km, ax - dx * 18, ay - dy * 20 + 4); x.textAlign = 'center';
      }
    }
    sh(false); x.textAlign = 'left';
  }
  // escala del mapa (metros por píxel) con la que caben todos los objetivos
  fit(w, h) { return clamp(this.targets.reduce((m, t) => t.hp > 0 ? Math.max(m, Math.abs(t.x - this.st.x) / (w / 2 - 60), Math.abs(t.z - this.st.z) / (h / 2 - 125)) : m, 9), 9, 60); }
  // ---------- mapa: X y Z pasan de mundo a píxeles
  drawMap(x, X, Z, w, h, mpp) {
    if (!this.on) return; const st = this.st; x.textAlign = 'center';
    for (const m of this.missiles) { x.fillStyle = INK; x.beginPath(); x.arc(X(m.p.x), Z(m.p.z), 2.5, 0, 7); x.fill(); }
    const used = [], free = (a, b) => used.every(([c, d]) => Math.abs(a - c) > 48 || Math.abs(b - d) > 23) && used.push([a, b]), names = [];
    for (const t of [...this.targets].sort((a, b) => a.hp - b.hp)) {
      const px = X(t.x), py = Z(t.z), dead = t.hp <= 0, d = Math.hypot(t.x - st.x, t.z - st.z) / 1000, out = px < 26 || px > w - 26 || py < 112 || py > h - 62;
      if (out) { if (dead) continue; const cx = w / 2, cy = h / 2, dx = px - cx, dy = py - cy, k = Math.min((w / 2 - 28) / Math.max(1, Math.abs(dx)), (dy < 0 ? cy - 116 : h - 74 - cy) / Math.max(1, Math.abs(dy))); x.save(); x.translate(cx + dx * k, cy + dy * k); x.save(); x.rotate(Math.atan2(dy, dx)); x.fillStyle = HOT; x.beginPath(); x.moveTo(13, 0); x.lineTo(-5, -8); x.lineTo(-1, 0); x.lineTo(-5, 8); x.fill(); x.restore(); x.fillStyle = INK; x.font = FONT(12); x.textAlign = dx > 0 ? 'right' : 'left'; if (free(cx + dx * k, cy + dy * k)) x.fillText(`${d.toFixed(1).replace('.', ',')} km`, dx > 0 ? -12 : 12, -10); x.restore(); x.textAlign = 'center'; continue; }
      x.save(); x.translate(px, py); if (dead) { x.strokeStyle = 'rgba(20,14,10,.75)'; x.lineWidth = 3; x.beginPath(); x.moveTo(-6, -6); x.lineTo(6, 6); x.moveTo(6, -6); x.lineTo(-6, 6); x.stroke(); x.restore(); continue; }
      x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 6; x.fillStyle = 'rgba(24,14,9,.86)'; x.beginPath(); x.arc(0, 0, 16, 0, 7); x.fill(); x.shadowBlur = 0; x.strokeStyle = HOT; x.lineWidth = t === this.lock ? 3 : 1.5; x.stroke(); x.fillStyle = HOT; mapIcon(x, t.kind); x.restore();
      names.push([t, px, py]); used.push([px, py]);
    }
    if (mpp < 40) for (const [t, px, py] of names) { // nombres al final, y solo donde no tapan nada
      if (free(px, py + 31)) { x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 5; x.fillStyle = INK; x.font = FONT(12); x.fillText(t.K.one[0].toUpperCase() + t.K.one.slice(1), px, py + 31); x.shadowBlur = 0; x.shadowColor = 'transparent'; }
    }
    x.textAlign = 'left';
  }
}

// fuego y humo: un solo lote de carteles, ordenados de lejos a cerca
class Fx {
  constructor(scene, S, n) {
    this.n = n; this.i = 0; this.live = 0; this.p = Array.from({ length: n }, () => ({ life: 0 })); const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = [['iPos', 3], ['iDat', 4], ['iCol', 3]].map(([k, s]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: M.FX_VERT, fragmentShader: M.FX_FRAG, uniforms: S, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 61; this.mesh.visible = false; scene.add(this.mesh);
  }
  add(x, y, z, vx, vy, vz, o) { const p = this.p[this.i = (this.i + 1) % this.n]; Object.assign(p, { heat: 0, cool: 0, g: 0, up: 3 }, o, { x, y, z, vx, vy, vz, max: o.life, r: rnd(6.28) }); }
  clear() { for (const p of this.p) p.life = 0; this.mesh.visible = false; }
  step(dt) { const k = Math.exp(-dt * 1.3); for (const p of this.p) if (p.life > 0) { p.life -= dt; if (!p.g) { p.vx = 2.2 + (p.vx - 2.2) * k; p.vy = p.up + (p.vy - p.up) * k; p.vz = .9 + (p.vz - .9) * k; } else p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt * (.35 + .65 * p.life / p.max); p.heat *= Math.exp(-dt * p.cool); } }
  place(O, c) {
    const L = this.p.filter(p => p.life > 0); for (const p of L) p.d = (p.x - O.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - O.z - c.z) ** 2; L.sort((a, b) => b.d - a.d); const [A, D, C] = this.a;
    L.forEach((p, i) => { const t = 1 - p.life / p.max; A.setXYZ(i, p.x - O.x, p.y, p.z - O.z); D.setXYZW(i, p.size, p.a * Math.min(1, t * 14 + .25) * (1 - t) ** .8, p.heat, p.r); C.setXYZ(i, ...p.c); }); this.g.instanceCount = L.length; this.a.forEach(a => a.needsUpdate = true); this.mesh.visible = L.length > 0;
  }
}
