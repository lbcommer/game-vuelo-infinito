import * as THREE from 'three';
import { GEN_POINTS } from './glsl_missions.js';
import { COMMON } from './glsl_scene.js';
import { raw } from './terrain.js';

// Penachos de humo sobre los volcanes activos. La CPU repite el sorteo de volcanes de volcanoH() (glsl_terrain.js) y pregunta a la GPU cuáles existen de verdad.
const CELL = 7400, MAX = 6, PUFFS = 30, PTS = 64, HEAD = 'precision highp float; precision highp int; precision highp sampler2D;\n';
const pcg = (x, y) => { x = Math.imul(x, 1664525) + 1013904223 >>> 0; y = Math.imul(y, 1664525) + 1013904223 >>> 0; for (let k = 0; k < 2; k++) { x = x + Math.imul(y, 1664525) >>> 0; y = y + Math.imul(x, 1664525) >>> 0; x = (x ^ x >>> 16) >>> 0; y = (y ^ y >>> 16) >>> 0; } return [x, y]; };
export const hash2 = (i, j, s, seed) => pcg((i >>> 0) + s * 7919 + seed >>> 0, (j >>> 0) + s * 104729 + Math.imul(seed, 31) >>> 0).map(v => (v >>> 8) / 16777216);

const VERT = HEAD + /* glsl */`
in vec3 position; in vec4 iPuff; uniform mat4 projectionMatrix, viewMatrix; uniform vec4 uVol[${MAX}]; uniform float uTime; out vec2 vQ; out vec3 vP; out vec4 vD;
void main(){ vec4 v=uVol[int(iPuff.x)]; float t=fract(iPuff.y+uTime*0.0075); vQ=position.xy; vD=vec4(t,iPuff.zw,v.w); if(v.w<=0.0){ gl_Position=vec4(2.0,2.0,2.0,0.0); return; }
  float r=v.w*(0.055+0.34*pow(t,0.8)); vec2 j=(iPuff.zw-0.5)*r*0.9; vP=v.xyz+vec3(pow(t,1.5)*v.w*1.5+j.x, pow(t,0.72)*v.w*1.15-0.02*v.w, pow(t,1.5)*v.w*0.62+j.y);
  float a=iPuff.z*6.28+t*(iPuff.w-0.5)*3.0; vec4 q=viewMatrix*vec4(vP,1.0); q.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*r; gl_Position=projectionMatrix*q; }
`;
const FRAG = HEAD + COMMON + /* glsl */`
in vec2 vQ; in vec3 vP; in vec4 vD; out vec4 o; uniform float uGlow;
void main(){ float r=dot(vQ,vQ); if(r>1.0) discard; float n=texture(uCloud,vQ*0.10+vD.yz).r*0.62+texture(uCloud,vQ*0.27+vD.zy*1.7).r*0.42; float t=vD.x; float a=(1.0-smoothstep(0.10,1.0,r))*smoothstep(0.30,0.60,n)*smoothstep(0.0,0.04,t)*pow(1.0-t,1.3)*0.62;
  float lit=0.55+0.45*clamp(dot(vec2(vQ.x*0.3+vQ.y,0.0),vec2(1.0,0.0))+n-0.4,0.0,1.0); vec3 c=mix(vec3(0.10,0.092,0.088),vec3(0.30,0.285,0.28),smoothstep(0.0,0.7,t))*(uKeyCol*0.26*lit+uAmbUp*0.9);
  c+=vec3(1.0,0.22,0.04)*uGlow*0.55*exp(-t*26.0)*n; o=vec4(aerial(c,vP,0.0)*a,a); }
`;

export class Plumes {
  // env: { scene, S, terr, st, renderer, fsq, worldU }
  constructor(env) {
    Object.assign(this, env); this.on = false; this.list = []; this.key = ''; this.gen = 0;
    this.rt = new THREE.WebGLRenderTarget(1, PTS, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); this.mat = raw(GEN_POINTS, { ...this.worldU, uTexel: { value: 8 }, uPts: { value: Array.from({ length: PTS }, () => new THREE.Vector2()) }, uK: { value: 1 }, uStep: { value: 1 } });
    const g = new THREE.InstancedBufferGeometry(), d = []; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (let p = PUFFS - 1; p >= 0; p--) for (let v = 0; v < MAX; v++) d.push(v, (p + Math.random() * .6) / PUFFS, Math.random(), Math.random()); g.setAttribute('iPuff', new THREE.InstancedBufferAttribute(new Float32Array(d), 4)); g.instanceCount = MAX * PUFFS;
    this.vol = { value: Array.from({ length: MAX }, () => new THREE.Vector4()) };
    this.mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...this.S, uVol: this.vol }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 56; this.mesh.visible = false; this.scene.add(this.mesh);
  }
  reset(on) { this.on = on; this.list = []; this.key = ''; this.gen++; this.mesh.visible = false; }
  find(sync) {
    const { st } = this, ci = Math.floor(st.x / CELL), cj = Math.floor(st.z / CELL), key = ci + ',' + cj; if (key === this.key) return; this.key = key; const seed = this.worldU.uSeed.value, c = [];
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const r = hash2(ci + i, cj + j, 135, seed), q = hash2(ci + i, cj + j, 136, seed); if (q[0] < .55) c.push({ x: (ci + i + .2 + .6 * r[0]) * CELL, z: (cj + j + .2 + .6 * r[1]) * CELL, R: 1500 + 1700 * q[1] }); }
    this.mat.uniforms.uPts.value.forEach((p, k) => p.set(c[k]?.x ?? 0, c[k]?.z ?? 0)); this.mat.uniformsNeedUpdate = true; this.fsq.draw(this.mat, this.rt); const b = new Float32Array(PTS * 4), gen = this.gen, done = () => { if (gen === this.gen) this.list = c.map((v, k) => ({ ...v, y: b[k * 4], lava: (b[k * 4 + 1] - .5) / 2 })).filter(v => v.lava > .5); };
    if (sync) { this.renderer.readRenderTargetPixels(this.rt, 0, 0, 1, PTS, b); done(); } else this.renderer.readRenderTargetPixelsAsync(this.rt, 0, 0, 1, PTS, b).then(done, () => { });
  }
  near() { const { st } = this; return [...this.list].sort((a, b) => Math.hypot(a.x - st.x, a.z - st.z) - Math.hypot(b.x - st.x, b.z - st.z)); }
  place(sync) { if (!this.on) return; this.find(sync); const n = this.near().slice(0, MAX), O = this.terr.origin; this.mesh.visible = n.length > 0; this.vol.value.forEach((v, k) => { const a = n[MAX - 1 - k]; if (a) v.set(a.x - O.x, a.y, a.z - O.z, a.R * .75); else v.w = 0; }); }
}
