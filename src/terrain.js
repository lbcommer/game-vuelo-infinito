import * as THREE from 'three';
import * as T from './glsl_terrain.js';

const mod = (a, n) => ((a % n) + n) % n;
export const raw = (fs, uniforms, vs = T.VERT_FS, extra = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });

export class Fsq {
  constructor(r) { this.r = r; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.m = new THREE.Mesh(g); this.m.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.m); this.c = new THREE.Camera(); }
  draw(mat, target, layer = 0) { this.m.material = mat; this.r.setRenderTarget(target, layer); this.r.render(this.s, this.c); }
}

// Relieve por niveles concéntricos (clipmap): cada nivel duplica el tamaño del anterior y se rellena en anillo, solo lo nuevo.
export class Terrain {
  constructor(renderer, fsq, world, { N, TEX, L, cell }) {
    Object.assign(this, { r: renderer, fsq, N, TEX, L, cell, tex0: cell * N / TEX });
    const arr = (type, filter) => { const t = new THREE.WebGLArrayRenderTarget(TEX, TEX, L, { type, format: THREE.RGBAFormat, minFilter: filter, magFilter: filter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: false }); return t; };
    this.H = arr(THREE.FloatType, THREE.NearestFilter); this.Nr = arr(THREE.HalfFloatType, THREE.LinearFilter); this.Li = arr(THREE.UnsignedByteType, THREE.LinearFilter);
    this.world = world;
    this.u = { uH: { value: this.H.texture }, uNrm: { value: this.Nr.texture }, uLit: { value: this.Li.texture }, uT: { value: TEX }, uTex0: { value: this.tex0 }, uLevels: { value: L }, uCtr: { value: Array.from({ length: 10 }, () => new THREE.Vector2()) }, uUvO: { value: Array.from({ length: 10 }, () => new THREE.Vector2()) } };
    const base = { uBase: { value: new Int32Array(2) }, uT: this.u.uT, uTexel: { value: 1 }, uL: { value: 0 } }; this.base = base;
    this.mH = raw(T.GEN_HEIGHT, { ...world, ...base }); this.mN = raw(T.GEN_NORMAL, { uH: this.u.uH, ...base });
    this.uKey = { value: new THREE.Vector3(0, 1, 0) };
    this.mL = raw(T.GEN_LIGHT, { ...this.u, ...base, uKey: this.uKey, uOrgIdx: { value: new THREE.Vector2() } });
    this.lv = Array.from({ length: L }, () => ({ bx: null, bz: null, cx: 0, cz: 0 }));
    this.origin = { x: 0, z: 0 }; this.rr = 0;
    this.M = N - 8; this.buildMeshes();
  }
  reset() { for (const v of this.lv) v.bx = v.bz = null; } // otro mundo: se regenera entero
  buildMeshes() {
    const M = this.M, h = M / 2, V = M + 1, pos = new Float32Array(V * V * 3);
    for (let j = 0, k = 0; j < V; j++) for (let i = 0; i < V; i++) { pos[k++] = i - h; pos[k++] = j - h; pos[k++] = 0; }
    const attr = new THREE.BufferAttribute(pos, 3);
    const mk = (hole, ox, oz) => { const idx = []; const q = M / 4; const B = 8; // por bloques, para la caché de vértices
      for (let bj = 0; bj < M; bj += B) for (let bi = 0; bi < M; bi += B) for (let j = bj; j < Math.min(M, bj + B); j++) for (let i = bi; i < Math.min(M, bi + B); i++) { const x = i - h, z = j - h; if (hole && x >= ox - q && x < ox + q && z >= oz - q && z < oz + q) continue; const a = j * V + i, b = a + 1, c = a + V, d = c + 1; (i + j) & 1 ? idx.push(a, c, b, b, c, d) : idx.push(a, c, d, a, d, b); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', attr); g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); return g; };
    this.full = mk(false); this.ring = [mk(true, 0, 0), mk(true, 1, 0), mk(true, 0, 1), mk(true, 1, 1)];
  }
  addMeshes(scene, make) { this.mesh = this.lv.map((l, i) => { const m = new THREE.Mesh(i ? this.ring[0] : this.full, make({ uL: { value: i }, uCell: { value: this.cell * 2 ** i }, uHalf: { value: this.M / 2 } })); m.frustumCulled = false; m.renderOrder = i; scene.add(m); return m; }); }

  // cx,cz en coordenadas del mundo (doble precisión)
  update(cx, cz, key, allLight = false) {
    const { TEX, L, cell, tex0 } = this; const moved = [];
    const s0 = cell * 2; this.origin.x = Math.floor(cx / s0) * s0; this.origin.z = Math.floor(cz / s0) * s0;
    for (let l = 0; l < L; l++) {
      const v = this.lv[l], s = cell * 2 ** (l + 1), tx = tex0 * 2 ** l; v.cx = Math.floor(cx / s) * s; v.cz = Math.floor(cz / s) * s;
      const bx = Math.round(v.cx / tx) - TEX / 2, bz = Math.round(v.cz / tx) - TEX / 2;
      this.u.uCtr.value[l].set(v.cx - this.origin.x, v.cz - this.origin.z); this.u.uUvO.value[l].set(mod(this.origin.x / tx, TEX), mod(this.origin.z / tx, TEX));
      if (bx !== v.bx || bz !== v.bz) { moved.push([l, v.bx, v.bz, bx, bz]); v.bx = bx; v.bz = bz; }
      if (l && this.mesh) { const p = this.lv[l - 1]; const ox = Math.round((p.cx - v.cx) / (s / 2)), oz = Math.round((p.cz - v.cz) / (s / 2)); this.mesh[l].geometry = this.ring[ox + 2 * oz]; }
    }
    this.uKey.value.copy(key);
    for (const [l, ox, oz, nx, nz] of moved) { this.set(l); this.strips(this.mH, this.H, l, ox, oz, nx, nz, 0); }
    for (const [l, ox, oz, nx, nz] of moved) { this.set(l); this.strips(this.mN, this.Nr, l, ox, oz, nx, nz, 3); }
    for (const [l, ox, oz, nx, nz] of moved) { this.set(l); this.strips(this.mL, this.Li, l, ox, oz, nx, nz, 6); }
    if (allLight) for (let l = 0; l < L; l++) { this.set(l); this.rect(this.mL, this.Li, l, 0, 0, TEX, TEX); }
    else { // refresco continuo de sombras, por bandas
      const S = 4, n = this.rr++ % (L * S), l = Math.floor(n / S), k = n % S; this.set(l); this.rect(this.mL, this.Li, l, 0, k * TEX / S, TEX, TEX / S);
    }
    return moved.length;
  }
  set(l) { const v = this.lv[l], tx = this.tex0 * 2 ** l; this.base.uBase.value[0] = v.bx; this.base.uBase.value[1] = v.bz; this.base.uTexel.value = tx; this.base.uL.value = l; this.mL.uniforms.uOrgIdx.value.set(v.bx * tx - this.origin.x, v.bz * tx - this.origin.z); for (const m of [this.mH, this.mN, this.mL]) m.uniformsNeedUpdate = true; }
  rect(mat, rt, l, x, y, w, h) { rt.scissorTest = true; rt.scissor.set(x, y, w, h); this.fsq.draw(mat, rt, l); }
  strips(mat, rt, l, ox, oz, nx, nz, pad) {
    const S = this.TEX, dx = nx - ox, dz = nz - oz;
    if (ox === null || Math.abs(dx) >= S - 2 * pad || Math.abs(dz) >= S - 2 * pad) return this.rect(mat, rt, l, 0, 0, S, S);
    const span = (d, o, n) => d > 0 ? [o + S - pad, d + pad] : [n, -d + pad];
    const wrap = (a, w) => { const s = mod(a, S); return s + w <= S ? [[s, w]] : [[s, S - s], [0, s + w - S]]; };
    if (dx) for (const [x, w] of wrap(...span(dx, ox, nx))) this.rect(mat, rt, l, x, 0, w, S);
    if (dz) for (const [y, h] of wrap(...span(dz, oz, nz))) this.rect(mat, rt, l, 0, y, S, h);
  }
}
