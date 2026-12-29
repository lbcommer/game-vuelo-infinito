import * as THREE from 'three';
import * as T from './glsl_terrain.js';
import * as G from './glsl_scene.js';
import { Terrain, Fsq, raw } from './terrain.js';
import { buildShip, buildCockpit, plantGeometry, leafTexture } from './ship.js';
import { Sound } from './audio.js';
import { Weather } from './weather.js';
import { Music } from './music.js';
import { WORLDS, makeWorld, newSeed, cleanSeed, findStart } from './worlds.js';
import { Plumes } from './plumes.js';
import { Missions, clock } from './missions.js';

const V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, mod = (a, n) => ((a % n) + n) % n;
const Q = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches; const quality = Q.get('q') || (touch ? 'movil' : 'alta');
const PRE = { movil: { N: 128, TEX: 512, L: 8, cell: 4, msaa: 2, dpr: 1.5, trees: [36, 11, 88, 15], rocks: 40 }, alta: { N: 256, TEX: 1024, L: 8, cell: 3, msaa: 4, dpr: 2, trees: [64, 9.5, 150, 14], rocks: 64 } }[quality];
const $ = s => document.querySelector(s);

const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
renderer.autoClear = false; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace;
if (!renderer.extensions.has('EXT_color_buffer_float')) { $('#err').textContent = 'Este navegador no puede dibujar el mundo: le falta soporte gráfico de coma flotante.'; $('#err').hidden = false; }
const fsq = new Fsq(renderer);

// ---------- mundo
let W = cleanSeed(Q.get('semilla')) ? makeWorld(Q.get('semilla')) : WORLDS[Q.get('mundo')] || WORLDS.primero, epoch = 0; // epoch: descarta lecturas de la GPU pedidas para el mundo anterior
const worldU = { uSeed: { value: 0 }, uBias: { value: new THREE.Vector4() }, uColdBias: { value: 0 }, uRel: { value: new THREE.Vector4() }, uVolc: { value: 0 }, uLava: { value: 0 }, uCrater: { value: 0 }, uDry: { value: 0 } };
const terr = new Terrain(renderer, fsq, worldU, PRE);
const col = () => ({ value: new V3() });
const S = {
  uTime: { value: 0 }, uSun: { value: new V3(0, 1, 0) }, uKey: { value: new V3(0, 1, 0) }, uMoon: { value: new V3(0, 1, 0) }, uKeyCol: { value: new V3() }, uAmbUp: { value: new V3() }, uAmbHor: { value: new V3() }, uBounce: { value: new V3() }, uCam: { value: new V3() },
  uHaze: { value: 1 }, uDust: { value: 1 }, uNight: { value: 0 }, uCloudCov: { value: 0 }, uCloudO: { value: new THREE.Vector2() }, uFar: { value: PRE.cell * PRE.N * 2 ** (PRE.L - 1) / 2 * 0.985 }, uCurv: { value: 1 / 6.0e6 },
  uSandA: col(), uSandB: col(), uRock: col(), uLeafA: col(), uLeafB: col(), uWaterC: col(), uStone: col(), uMesaA: col(), uMesaB: col(), uVolc: worldU.uVolc, uCrater: worldU.uCrater, uLife: { value: 1 }, uSnow: { value: 1 }, uIce: { value: 0 }, uAur: { value: 0 }, uGloomC: { value: new V3(.93, 1, 1.08) }, uWp: { value: new THREE.Vector2() },
  uShip: { value: new V3() }, uShipInv: { value: new THREE.Matrix3() }, uShipOn: { value: 1 }, uTurb: { value: 1 }, uRay: col(), uCamY: { value: 300 },
  uGloom: { value: 0 }, uMurk: { value: 0 }, uWet: { value: 0 }, uPowder: { value: 0 }, uBolt: { value: new THREE.Vector4(0, 700, 0, 0) },
  uSand: { value: 0 }, uSandW: { value: new THREE.Vector4(0, -1, 1e5, 1e5) }, uSandO: { value: new V3() }, uSandC: col(), uBow: { value: 0 },
  uGlow: { value: 1 }, uNC: { value: 0 }, uClear: { value: Array.from({ length: 10 }, () => new V3()) },
};

// texturas base
const mkRT = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
const detail = (mode, n) => { const rt = mkRT(n, n, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: quality === 'alta' ? 8 : 4 }); fsq.draw(raw(T.GEN_DETAIL, { uMode: { value: mode }, uN: { value: n } }), rt); return { value: rt.texture }; };
S.uDet = detail(0, 1024); S.uTree = detail(1, 1024); S.uCloud = detail(2, 1024);
S.uLeaf = { value: leafTexture() };
const strataT = new THREE.DataTexture(new Uint8Array(1024 * 2 * 4), 1024, 2); strataT.wrapS = THREE.RepeatWrapping; strataT.magFilter = THREE.LinearFilter; strataT.minFilter = THREE.LinearFilter; S.uStrata = { value: strataT };
function paintStrata() { // estratos: fila 0 bandas gruesas, fila 1 láminas finas
  let s = W.seed; const r = () => (s = (s * 16807 + 11) % 2147483647) / 2147483647; const n = 1024, d = strataT.image.data;
  let i = 0; while (i < n) { const w = 10 + Math.floor(r() ** 2 * 90), c = W.strata[Math.floor(r() * W.strata.length)], k = .86 + r() * .28; for (let j = 0; j < w && i < n; j++, i++) for (let q = 0; q < 3; q++) d[i * 4 + q] = clamp(c[q] * k * 255, 0, 255), d[i * 4 + 3] = 255; }
  for (let p = 0; p < 3; p++) { const c = d.slice(0, n * 4); for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) d[i * 4 + q] = (c[mod(i - 1, n) * 4 + q] + 2 * c[i * 4 + q] + c[mod(i + 1, n) * 4 + q]) / 4; }
  i = 0; while (i < n) { const w = 4 + Math.floor(r() * 34), k = .40 + r() * .34, h = (r() - .5) * .05; for (let j = 0; j < w && i < n; j++, i++) { const o = (n + i) * 4; const e = j < 3 ? .8 : 1; d[o] = (k + h) * e * 255; d[o + 1] = k * e * 255; d[o + 2] = (k - h) * e * 255; d[o + 3] = 255; } }
  strataT.needsUpdate = true;
}
// vuelca los parámetros del mundo en los uniforms
function applyWorld() {
  const u = worldU; u.uSeed.value = W.seed >>> 0; u.uBias.value.set(...W.bias); u.uColdBias.value = W.cold; u.uRel.value.set(...W.rel); u.uVolc.value = W.volc; u.uLava.value = W.lava; u.uCrater.value = W.crater; u.uDry.value = W.dry;
  for (const [k, v] of Object.entries({ uHaze: W.haze, uDust: W.dust, uTurb: W.turb, uLife: W.life, uSnow: W.snow, uIce: W.ice, uCloudCov: W.clouds })) S[k].value = v;
  for (const [k, v] of Object.entries({ uSandA: W.sandA, uSandB: W.sandB, uRock: W.rock, uLeafA: W.leafA, uLeafB: W.leafB, uWaterC: W.water, uStone: W.stone, uMesaA: W.mesaA, uMesaB: W.mesaB, uRay: W.ray })) S[k].value.set(...v); S.uSandC.value.set(...W.sandB).multiplyScalar(1.45); paintStrata();
}
applyWorld();
const lut = mkRT(128, 128); S.uSkyLut = { value: lut.texture };
const lutMat = raw(G.SKY_LUT, S);

// ---------- escena
const cam = new THREE.PerspectiveCamera(62, 1, 1.2, 140000), scene = new THREE.Scene(), shipScene = new THREE.Scene(), camIn = new THREE.PerspectiveCamera(62, 1, .04, 400);
const skyU = { ...S, uInvPV: { value: new THREE.Matrix4() }, uCube: { value: 0 }, uStar: { value: new THREE.Matrix3() } };
const skyMat = raw(G.SKY_FRAG, skyU, T.VERT_FS.replace('0.0, 1.0); }', '0.9999999, 1.0); }'), { depthTest: true });
const skyMesh = new THREE.Mesh(fsq.m.geometry, skyMat); skyMesh.frustumCulled = false; skyMesh.renderOrder = 50; scene.add(skyMesh);
terr.addMeshes(scene, u => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.TERRAIN_VERT, fragmentShader: G.TERRAIN_FRAG, defines: quality === 'movil' ? { WALL_N: 15, WALL_R: '1.62' } : {}, uniforms: { ...S, ...terr.u, ...u } }));

const plants = [];
function plantLayer(kind, det, n, step, r0) {
  const g = plantGeometry(kind, det), c = new Float32Array(n * n * 2); for (let i = 0; i < n * n; i++) { c[i * 2] = i % n; c[i * 2 + 1] = Math.floor(i / n); }
  g.setAttribute('iCell', new THREE.InstancedBufferAttribute(c, 2)); g.instanceCount = n * n; const u = { uGridO: { value: new THREE.Vector2() }, uGridIdx: { value: new THREE.Vector2() }, uStep: { value: step }, uGridN: { value: n }, uR0: { value: r0 }, uR1: { value: n * step / 2 }, uKind: { value: kind } };
  const m = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.PLANT_VERT, fragmentShader: G.PLANT_FRAG, side: kind ? THREE.FrontSide : THREE.DoubleSide, alphaToCoverage: kind === 0, uniforms: { ...S, ...terr.u, ...u } })); m.frustumCulled = false; m.renderOrder = -1; scene.add(m); plants.push({ m, u, n, step });
}
{ const [a, b, c, d] = PRE.trees; for (const k of [0, 1]) { plantLayer(k, 1, a, b, 0); plantLayer(k, 0, c, d, a * b / 2 * .86); } plantLayer(2, 1, PRE.rocks, 15, 0); }

// polvo
const DN = 220, dust = Array.from({ length: DN }, () => ({ life: 0, p: new V3(), v: new V3(), s: 1, m: 1, a: 0, r: 0, c: [1, 1, 1] })); let dustI = 0;
const dg = new THREE.InstancedBufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); dg.setIndex([0, 1, 2, 0, 2, 3]);
const dA = ['iPos', 'iDat', 'iCol'].map((n, i) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(DN * [3, 4, 3][i]), [3, 4, 3][i]); a.setUsage(THREE.DynamicDrawUsage); dg.setAttribute(n, a); return a; }); dg.instanceCount = DN;
const dustMesh = new THREE.Mesh(dg, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.DUST_VERT, fragmentShader: G.DUST_FRAG, uniforms: S, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); dustMesh.frustumCulled = false; dustMesh.renderOrder = 60; scene.add(dustMesh);

// nave y cabina
const ship = buildShip(S), pit = buildCockpit(); shipScene.add(ship);
const PILOT = new V3(0, .86, -1.75); pit.position.copy(PILOT); ship.add(pit);
const sunL = new THREE.DirectionalLight(0xffffff, 1); sunL.castShadow = true; sunL.shadow.mapSize.set(quality === 'alta' ? 2048 : 1024, quality === 'alta' ? 2048 : 1024); Object.assign(sunL.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 80 }); sunL.shadow.normalBias = .03; sunL.shadow.bias = -.0006; shipScene.add(sunL, sunL.target);
const pitLamp = new THREE.PointLight(0x7fd0ff, 0, 2.2, 2); pitLamp.position.set(0, .15, -.1); pit.add(pitLamp);
const envScene = new THREE.Scene(), envMat = raw(G.SKY_FRAG, { ...S, uInvPV: { value: new THREE.Matrix4() }, uCube: { value: 1 }, uStar: skyU.uStar }, T.VERT_FS); envMat.side = THREE.DoubleSide; const envM = new THREE.Mesh(fsq.m.geometry, envMat); envM.frustumCulled = false; envScene.add(envM);
const cubeRT = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType }), cubeCam = new THREE.CubeCamera(.1, 10, cubeRT), pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;
envM.onBeforeRender = (r, s, c) => { const m = c.projectionMatrix.clone().multiply(new THREE.Matrix4().extractRotation(c.matrixWorldInverse)).invert(); envMat.uniforms.uInvPV.value.copy(m); envMat.uniformsNeedUpdate = true; };
function updateEnv() { cubeCam.update(renderer, envScene); envRT = pmrem.fromCubemap(cubeRT.texture, envRT); shipScene.environment = envRT.texture; }

// ---------- sol, luna, ambiente
const R0 = 6371e3, R1 = 6451e3, hit = (py, px, dx, dy, r) => { const b = px * dx + py * dy, c = px * px + py * py - r * r, q = b * b - c; return q < 0 ? -1 : -b + Math.sqrt(q); };
const extc = o => [0, 1, 2].map(i => W.ray[i] * o[0] + 21e-6 * 1.11 * W.turb * o[1] + [.65e-6, 1.881e-6, .085e-6][i] * o[2]);
function odTo(h, sinE) { const c = Math.sqrt(Math.max(0, 1 - sinE * sinE)), y0 = R0 + Math.max(h, 30), tl = hit(y0, 0, c, sinE, R1); const o = [0, 0, 0]; let s0 = 0; for (let j = 0; j < 14; j++) { const y = (j + 1) / 14, s1 = tl * y * y, ds = s1 - s0, m = s0 + ds / 2; s0 = s1; const hh = Math.max(0, Math.hypot(c * m, y0 + sinE * m) - R0); o[0] += Math.exp(-hh / 8500) * ds; o[1] += Math.exp(-hh / 1300) * ds; o[2] += Math.max(0, 1 - Math.abs(hh - 25e3) / 15e3) * ds; } return o; }
const ambRT = mkRT(1, 1, { type: THREE.FloatType, count: 1 });
const AMB = raw(`precision highp float; precision highp sampler2D; uniform sampler2D uSkyLut; uniform float uSel; out vec4 o; void main(){ vec3 c=vec3(0.0); float w=0.0; for(int j=0;j<8;j++) for(int i=0;i<8;i++){ float el=(float(j)+0.5)/8.0*1.5707963; float k= uSel<0.5? sin(el)*cos(el) : cos(el)*cos(el)*cos(el); vec3 s=texture(uSkyLut,vec2((float(i)+0.5)/8.0, sqrt(el/1.5707963)*0.5+0.5)).rgb; c+=min(s,vec3(12.0))*k; w+=k; } o=vec4(c/w,1.0); }`, { uSkyLut: S.uSkyLut, uSel: { value: 0 } });
const px4 = new Float32Array(4);
let tod = +(Q.get('hora') || 17.4), DAY = 480, exposure = .5, lightBusy = false;
const st = { x: 0, y: 700, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 150, thr: .5, boost: 0, ground: 0, agl: 500, bio: [1, 0, 0, 0], cold: 0, shade: 1, shake: 0, prox: 0 };

function sunAt(h) { const a = (h - 6) / 12 * Math.PI, la = W.lat; return new V3(-Math.cos(a), Math.sin(a) * Math.cos(la), Math.sin(a) * Math.sin(la)).normalize(); }
// luz del cielo despejado, tal como se lee de la GPU; el tiempo y los relámpagos se aplican después
const skyUp = new V3(), skyHor = new V3(), gloomy = (v, g = wx.gloom) => { const l = (v.x * .2126 + v.y * .7152 + v.z * .0722) * .62, k = g * .92; return v.set(lerp(v.x, l * .93, k), lerp(v.y, l, k), lerp(v.z, l * 1.08, k)); };
// dentro de la tormenta de arena la luz llega teñida
const sandy = (v, m) => { const l = v.x * .2126 + v.y * .7152 + v.z * .0722, c = S.uSandC.value, k = wx.dust * .85; return v.set(lerp(v.x, l * c.x * m, k), lerp(v.y, l * c.y * m, k), lerp(v.z, l * c.z * m, k)); };
function readLight(sync) {
  const up = skyUp, ho = skyHor; const run = sel => { AMB.uniforms.uSel.value = sel; fsq.draw(AMB, ambRT); };
  if (sync) { run(0); renderer.readRenderTargetPixels(ambRT, 0, 0, 1, 1, px4); up.set(px4[0], px4[1], px4[2]); run(1); renderer.readRenderTargetPixels(ambRT, 0, 0, 1, 1, px4); ho.set(px4[0], px4[1], px4[2]); return; }
  if (lightBusy) return; lightBusy = true; const ep = epoch, sel = readLight.k = 1 - (readLight.k || 0); run(sel); renderer.readRenderTargetPixelsAsync(ambRT, 0, 0, 1, 1, new Float32Array(4)).then(b => { if (ep === epoch) (sel ? ho : up).set(b[0], b[1], b[2]); lightBusy = false; }, () => lightBusy = false);
}
function updateSky(sync) {
  const s = sunAt(tod); S.uSun.value.copy(s); S.uMoon.value.copy(new V3(.62, .52, -.58)).normalize(); const ma = (tod - 0) / 24 * 6.2832; S.uMoon.value.applyAxisAngle(new V3(0, 1, 0), Math.sin(ma) * .5);
  S.uNight.value = 1 - ss(-.20, -.03, s.y); S.uCamY.value = st.y; fsq.draw(lutMat, lut);
  const day = s.y > -.055; if (day) { S.uKey.value.copy(s); if (s.y < .012) { S.uKey.value.y = .012; S.uKey.value.normalize(); } const T0 = extc(odTo(st.y, Math.max(s.y, -.005))); const f = ss(-.055, .015, s.y); S.uKeyCol.value.set(...T0.map(x => 20 * Math.exp(-x) * f)); }
  else { S.uKey.value.copy(S.uMoon.value); const f = ss(-.055, -.16, s.y); S.uKeyCol.value.set(.085, .110, .160).multiplyScalar(f); }
  readLight(sync); gloomy(S.uAmbUp.value.copy(skyUp)); gloomy(S.uAmbHor.value.copy(skyHor)); gloomy(S.uKeyCol.value, wx.gloom * .6).multiplyScalar(1 - lerp(.86, .55, S.uNight.value) * wx.gloom); if (wx.dust > 0) { sandy(S.uAmbUp.value, 1.35); sandy(S.uAmbHor.value, 1.35); sandy(S.uKeyCol.value, .42); }
  const gA = W.bounce.map((d, i) => lerp(d, [.06, .075, .035][i], st.bio[3]) * (1 - st.cold) + .7 * st.cold), k = S.uKeyCol.value, a = S.uAmbUp.value; S.uBounce.value.set(...[0, 1, 2].map(i => gA[i] * (k.getComponent(i) * .3183 * Math.max(S.uKey.value.y, 0) * .55 + a.getComponent(i))));
  const L = v => v.x * .2126 + v.y * .7152 + v.z * .0722, avg = L(k) * .3183 * .26 * clamp(S.uKey.value.y * .8 + .28, 0, 1) + L(a) * .22 + L(S.uAmbHor.value) * .14; const e = .30 / Math.pow(avg + .0012, .80) * (1 - .15 * wx.gloom * (1 - S.uNight.value)); exposure = sync ? e : lerp(exposure, e, .06);
  skyU.uStar.value.setFromMatrix4(new THREE.Matrix4().makeRotationAxis(new V3(.3, .8, .5).normalize(), tod / 24 * 6.2832));
}

// ---------- sonda del relieve (altura bajo la nave, leída de la GPU sin parar el fotograma)
const PN = 64, PT = 10, probeRT = new THREE.WebGLRenderTarget(PN, PN, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
const probeMat = raw(T.GEN_PROBE, { ...worldU, uTexel: { value: PT }, uOrg: { value: new THREE.Vector2() } }); let probe = null, probeBusy = false;
const shRT = mkRT(1, 1, { type: THREE.FloatType }), shMat = raw(T.SHIP_LIGHT, { ...terr.u, uKey: S.uKey, uP: { value: new V3() } }); let shBusy = false;
function doProbe(sync) {
  const f = fwd(), ax = st.x + f.x * 130, az = st.z + f.z * 130, ox = Math.round(ax / PT) * PT - PN / 2 * PT, oz = Math.round(az / PT) * PT - PN / 2 * PT;
  if (!sync && probeBusy) return; probeMat.uniforms.uOrg.value.set(ox, oz); fsq.draw(probeMat, probeRT); const b = new Float32Array(PN * PN * 4), done = () => probe = { ox, oz, b };
  if (sync) { renderer.readRenderTargetPixels(probeRT, 0, 0, PN, PN, b); done(); } else { probeBusy = true; const ep = epoch; renderer.readRenderTargetPixelsAsync(probeRT, 0, 0, PN, PN, b).then(() => { if (ep === epoch) done(); probeBusy = false; }, () => probeBusy = false); }
}
function shipShade(sync) { shMat.uniforms.uP.value.set(st.x - terr.origin.x, st.y, st.z - terr.origin.z); if (sync) { fsq.draw(shMat, shRT); renderer.readRenderTargetPixels(shRT, 0, 0, 1, 1, px4); st.shade = px4[0]; } else if (!shBusy) { shBusy = true; fsq.draw(shMat, shRT); renderer.readRenderTargetPixelsAsync(shRT, 0, 0, 1, 1, new Float32Array(4)).then(b => { st.shadeT = b[0]; shBusy = false; }, () => shBusy = false); } }
function sample(x, z) { if (!probe) return null; const gx = clamp((x - probe.ox) / PT, 0, PN - 1.001), gz = clamp((z - probe.oz) / PT, 0, PN - 1.001), i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, a = k => { const B = probe.b, o = (j * PN + i) * 4 + k; return lerp(lerp(B[o], B[o + 4], fx), lerp(B[o + PN * 4], B[o + PN * 4 + 4], fx), fz); }; const p = probe.b[(j * PN + i) * 4 + 2]; const b = [p % 256, Math.floor(p / 256) % 256, Math.floor(p / 65536)].map(v => v / 255); return { h: Math.max(0, a(0)), wet: a(0) < 0, c: a(3), b: [Math.max(0, 1 - b[0] - b[1] - b[2]), ...b] }; }
const fwd = () => new V3(-Math.sin(st.yaw) * Math.cos(st.pitch), Math.sin(st.pitch), -Math.cos(st.yaw) * Math.cos(st.pitch));

// ---------- mapa
const mapN = quality === 'alta' ? 1024 : 768, mapRT = new THREE.WebGLRenderTarget(mapN, mapN, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
const mapGen = raw(T.GEN_PROBE, { ...worldU, uTexel: { value: 20 }, uOrg: { value: new THREE.Vector2() } }), map = { mpp: 14, tx: 0, cx: 0, cz: 0, ok: false };
const mapMat = raw(G.MAP_FRAG, { ...S, uM: { value: mapRT.texture }, uOff: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() }, uMpp: { value: 1 }, uTx: { value: 1 }, uN: { value: mapN }, uK: { value: 100 }, uWorld: { value: new THREE.Vector2() } });
const trail = [];
function drawMap(target, w, h, cw, ch, cx = st.x, cz = st.z) { // cw,ch en px css
  const need = Math.max(cw, ch) * map.mpp * 1.18, tx = need / mapN;
  if (!map.ok || Math.abs(tx - map.tx) / tx > .02 || Math.max(Math.abs(cx - map.cx), Math.abs(cz - map.cz)) > need * .075) { map.tx = tx; map.cx = Math.round(cx / tx) * tx; map.cz = Math.round(cz / tx) * tx; mapGen.uniforms.uTexel.value = tx; mapGen.uniforms.uOrg.value.set(map.cx - mapN / 2 * tx, map.cz - mapN / 2 * tx); fsq.draw(mapGen, mapRT); map.ok = true; }
  const u = mapMat.uniforms; u.uOff.value.set(map.cx - cx, map.cz - cz); u.uRes.value.set(cw, ch); u.uMpp.value = map.mpp; u.uTx.value = map.tx; u.uK.value = map.mpp > 30 ? 200 : 100; u.uWorld.value.set(mod(cx, 4096 * 64), mod(cz, 4096 * 64)); fsq.draw(mapMat, target);
}
const ov = $('#ov'), ox = ov.getContext('2d');
function mapOverlay(w, h, d) {
  ov.width = w * d; ov.height = h * d; ox.setTransform(d, 0, 0, d, 0, 0); ox.clearRect(0, 0, w, h); const X = x => w / 2 + (x - st.x) / map.mpp, Z = z => h / 2 + (z - st.z) / map.mpp;
  const stepM = [1000, 2000, 5000, 10000, 20000].find(s => s / map.mpp > 90) || 50000; ox.font = '500 10px "Saira Semi Condensed", sans-serif'; ox.lineWidth = 1; ox.strokeStyle = 'rgba(255,248,235,.13)'; ox.fillStyle = 'rgba(255,248,235,.62)';
  for (let x = Math.ceil((st.x - w / 2 * map.mpp) / stepM) * stepM; X(x) < w; x += stepM) { ox.beginPath(); ox.moveTo(X(x), 0); ox.lineTo(X(x), h); ox.stroke(); ox.fillText((x / 1000).toFixed(0) + ' E', X(x) + 4, h - 8); }
  for (let z = Math.ceil((st.z - h / 2 * map.mpp) / stepM) * stepM; Z(z) < h; z += stepM) { ox.beginPath(); ox.moveTo(0, Z(z)); ox.lineTo(w, Z(z)); ox.stroke(); ox.fillText((-z / 1000).toFixed(0) + ' N', 6, Z(z) - 4); }
  if (trail.length > 1) { ox.lineJoin = 'round'; ox.lineWidth = 2; const n = trail.length; for (let i = 1; i < n; i++) { ox.strokeStyle = `rgba(255,240,215,${.75 * i / n})`; ox.beginPath(); ox.moveTo(X(trail[i - 1][0]), Z(trail[i - 1][1])); ox.lineTo(X(trail[i][0]), Z(trail[i][1])); ox.stroke(); } }
  mis.drawMap(ox, X, Z, w, h, map.mpp);
  ox.save(); ox.translate(w / 2, h / 2); ox.rotate(-st.yaw); const g = ox.createLinearGradient(0, -26, 0, -190); g.addColorStop(0, 'rgba(255,244,224,.30)'); g.addColorStop(1, 'rgba(255,244,224,0)'); ox.fillStyle = g; ox.beginPath(); ox.moveTo(0, 0); ox.lineTo(-95, -190); ox.lineTo(95, -190); ox.fill();
  ox.scale(1.9, 1.9); ox.shadowColor = 'rgba(0,0,0,.65)'; ox.shadowBlur = 8; ox.shadowOffsetY = 3; const P = [[0, -11], [1.1, -4], [1.4, -2.2], [7.4, 7.6], [7.3, 8.7], [4.4, 6], [2, 5.6], [1.6, 7], [0, 6.4]]; ox.fillStyle = '#f7f2e8'; ox.beginPath(); P.forEach((p, i) => i ? ox.lineTo(...p) : ox.moveTo(...p)); [...P].reverse().forEach(p => ox.lineTo(-p[0], p[1])); ox.fill(); ox.shadowColor = 'transparent'; ox.fillStyle = '#c8481a'; for (const s of [1, -1]) { ox.beginPath(); ox.moveTo(4.7 * s, 3.3); ox.lineTo(7.4 * s, 7.6); ox.lineTo(7.3 * s, 8.7); ox.lineTo(4.9 * s, 6.4); ox.fill(); } ox.fillStyle = '#17181b'; ox.beginPath(); ox.ellipse(0, -2.2, .55, 2.1, 0, 0, 7); ox.fill(); ox.restore();
  const bar = stepM / map.mpp; ox.fillStyle = 'rgba(255,248,235,.9)'; const by = h - 34, bx = w / 2 - bar / 2; ox.fillRect(bx, by, bar, 2); ox.fillRect(bx, by - 4, 2, 10); ox.fillRect(bx + bar - 2, by - 4, 2, 10); ox.textAlign = 'center'; ox.fillText(stepM / 1000 + ' km', w / 2, by - 8); ox.textAlign = 'left';
}

// ---------- pantallas de cabina
const miniRT = new THREE.WebGLRenderTarget(240, 188, { type: THREE.UnsignedByteType, depthBuffer: false }), miniB = new Uint8Array(240 * 188 * 4), miniC = document.createElement('canvas'); miniC.width = 240; miniC.height = 188; let miniT = -9;
const F = (s, w = 500) => `${w} ${s}px "Saira Semi Condensed", sans-serif`; const CY = '#8fe3ff', AM = '#ffb066', DIM = 'rgba(143,227,255,.35)';
const BIO = ['Mar de dunas', 'Cañones', 'Montañas', 'Selva']; const zone = () => { const b = st.bio, i = b.indexOf(Math.max(...b)); return st.cold > .55 ? (W.zones.cold || ['Dunas heladas', 'Cañones nevados', 'Cumbres nevadas', 'Bosque nevado'])[i] : (W.zones.warm || BIO)[i]; };
function drawPit(t, sync) {
  if (sync || t - miniT > 1) { miniT = t; const k = [map.mpp, map.tx, map.cx, map.cz, map.ok]; map.mpp = 26; map.ok = false; drawMap(miniRT, 240, 188, 240, 188); renderer.readRenderTargetPixels(miniRT, 0, 0, 240, 188, miniB); const im = new ImageData(240, 188); for (let y = 0; y < 188; y++) im.data.set(miniB.subarray((187 - y) * 960, (188 - y) * 960), y * 960); miniC.getContext('2d').putImageData(im, 0, 0);[map.mpp, map.tx, map.cx, map.cz] = k; map.ok = false; }
  const [a, b, c] = pit.screens; const deg = mod(-st.yaw * 57.2958, 360);
  { const x = b.x; x.drawImage(miniC, 0, 0, 480, 376); x.fillStyle = 'rgba(4,10,16,.30)'; x.fillRect(0, 0, 480, 376); x.strokeStyle = 'rgba(143,227,255,.25)'; x.lineWidth = 1.5; for (const r of [60, 120, 180]) { x.beginPath(); x.arc(240, 188, r, 0, 7); x.stroke(); } for (const o of mis.targets) if (o.hp > 0) { const dx = (o.x - st.x) / 13, dz = (o.z - st.z) / 13, l = Math.min(1, 172 / Math.hypot(dx, dz)); x.fillStyle = AM; x.beginPath(); x.arc(240 + dx * l, 188 + dz * l, l < 1 ? 5 : 8, 0, 7); x.fill(); } x.save(); x.translate(240, 188); x.rotate(-st.yaw); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, -17); x.lineTo(11, 12); x.lineTo(0, 6); x.lineTo(-11, 12); x.fill(); x.restore(); x.font = F(24, 600); x.fillStyle = CY; x.fillText(zone(), 14, 32); x.textAlign = 'right'; x.fillText(Math.round(deg) + '°', 466, 32); x.textAlign = 'left'; b.t.needsUpdate = true; }
  { const x = a.x; x.fillStyle = '#05090d'; x.fillRect(0, 0, 432, 320); x.save(); x.beginPath(); x.rect(86, 20, 260, 280); x.clip(); x.translate(216, 160); x.rotate(st.roll); const py = st.pitch * 400; x.fillStyle = '#1d5677'; x.fillRect(-400, -600 + py, 800, 600); x.fillStyle = '#6b3a1c'; x.fillRect(-400, py, 800, 600); x.fillStyle = '#fff'; x.fillRect(-400, py - 1.5, 800, 3); for (let i = -40; i <= 40; i += 10) if (i) { x.fillRect(-34, py - i * 7 - 1, 68, 2); } x.restore(); x.strokeStyle = AM; x.lineWidth = 5; x.beginPath(); x.moveTo(140, 160); x.lineTo(190, 160); x.lineTo(203, 175); x.moveTo(292, 160); x.lineTo(242, 160); x.lineTo(229, 175); x.stroke(); x.fillStyle = CY; x.font = F(26, 600); x.fillText(Math.round(st.speed * 3.6), 12, 168); x.textAlign = 'right'; x.fillText(Math.round(st.y), 424, 168); x.font = F(17); x.fillStyle = DIM; x.fillText('ALT', 424, 144); x.textAlign = 'left'; x.fillText('KM/H', 12, 144); a.t.needsUpdate = true; }
  { const x = c.x; x.fillStyle = '#05090d'; x.fillRect(0, 0, 432, 320); x.font = F(19); const bar = (n, v, y, cl) => { x.fillStyle = 'rgba(143,227,255,.7)'; x.fillText(n, 22, y); x.fillStyle = 'rgba(143,227,255,.14)'; x.fillRect(150, y - 14, 256, 14); x.fillStyle = cl; x.fillRect(150, y - 14, 256 * clamp(v, 0, 1), 14); }; bar('Motor izq.', st.thr * .8 + st.boost * .2, 48, CY); bar('Motor der.', st.thr * .8 + st.boost * .2 - .015, 80, CY); bar('Empuje', st.boost, 112, AM); x.strokeStyle = DIM; x.lineWidth = 2; x.strokeRect(22, 140, 384, 156); // perfil del terreno por delante
    const f = fwd(), n = 60; x.beginPath(); x.moveTo(22, 296); for (let i = 0; i <= n; i++) { const s = sample(st.x + f.x * i * 7, st.z + f.z * i * 7); x.lineTo(22 + i / n * 384, 296 - clamp((s ? s.h : 0) - st.y + 260, 0, 500) * .27); } x.lineTo(406, 296); x.fillStyle = 'rgba(255,150,80,.55)'; x.fill(); x.fillStyle = '#fff'; x.fillRect(22, 296 - 260 * .27 - 2, 14, 4); x.fillStyle = CY; x.fillText(Math.round(st.agl) + ' m sobre el suelo', 34, 166); c.t.needsUpdate = true; }
  { const x = pit.hud.x, s = 1024; x.clearRect(0, 0, s, s); x.save(); x.translate(512, 512); x.strokeStyle = x.fillStyle = '#7dffb8'; x.globalAlpha = .9; x.lineWidth = 3.4; x.font = F(29, 600); x.save(); x.beginPath(); x.rect(-300, -250, 600, 470); x.clip(); x.rotate(st.roll); const py = st.pitch * 57.3 * 15; for (let i = -60; i <= 60; i += 10) { const y = py - i * 15; if (Math.abs(y) > 215) continue; x.beginPath(); if (!i) { x.moveTo(-290, y); x.lineTo(-60, y); x.moveTo(60, y); x.lineTo(290, y); } else { x.setLineDash(i < 0 ? [12, 8] : []); x.moveTo(-150, y); x.lineTo(-70, y); x.moveTo(70, y); x.lineTo(150, y); x.fillText(i, 158, y + 8); } x.stroke(); x.setLineDash([]); } x.restore();
    x.beginPath(); x.arc(0, 0, 11, 0, 7); x.moveTo(-34, 0); x.lineTo(-11, 0); x.moveTo(34, 0); x.lineTo(11, 0); x.moveTo(0, -11); x.lineTo(0, -24); x.stroke();
    x.font = F(46, 600); x.textAlign = 'right'; x.fillText(Math.round(st.speed * 3.6), -318, 12); x.textAlign = 'left'; x.fillText(Math.round(st.y), 318, 12); x.font = F(19); x.globalAlpha = .65; x.fillText('altitud', 318, 38); x.textAlign = 'right'; x.fillText('km/h', -318, 38);
    x.globalAlpha = .9; x.textAlign = 'center'; for (let i = -40; i <= 40; i += 5) { const h = Math.round(deg / 5) * 5 + i, dx = (h - deg) * 7; if (Math.abs(dx) > 250) continue; x.fillRect(dx - 1, -292, 2, h % 10 ? 7 : 13); if (h % 10 === 0) x.fillText(String(mod(h, 360)).padStart(3, '0'), dx, -302); } x.beginPath(); x.moveTo(0, -272); x.lineTo(-7, -260); x.lineTo(7, -260); x.closePath(); x.stroke(); x.restore(); pit.hud.t.needsUpdate = true; }
}

// ---------- revelado
let RT, bloom = [], VW = 1, VH = 1, DPR = 1; const down = raw(G.POST_DOWN, { uTex: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } }), upM = raw(G.POST_UP, { uTex: { value: null }, uPx: { value: new THREE.Vector2() } }, T.VERT_FS, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), fin = raw(G.POST_FINAL, { uTex: { value: null }, uBloom: { value: null }, uExp: { value: 1 }, uT0: { value: 0 }, uSat: { value: 1.06 }, uAsp: { value: 1 }, uTint: { value: new V3(1.02, 1, .985) }, uDrops: { value: 0 }, uTime: S.uTime });
let scale = 1;
function resize() {
  VW = innerWidth; VH = innerHeight; DPR = Math.min(devicePixelRatio || 1, PRE.dpr) * scale; renderer.setPixelRatio(DPR); renderer.setSize(VW, VH, false); const w = Math.floor(VW * DPR), h = Math.floor(VH * DPR);
  RT?.dispose(); bloom.forEach(b => b.dispose()); RT = mkRT(w, h, { depthBuffer: true, stencilBuffer: true, samples: PRE.msaa, depthTexture: null }); bloom = []; for (let i = 1; i < 7; i++) bloom.push(mkRT(Math.max(2, w >> i), Math.max(2, h >> i)));
}
let dirty = false; addEventListener('resize', () => { resize(); dirty = true; });
function post() {
  let src = RT; bloom.forEach((b, i) => { down.uniforms.uTex.value = src.texture; down.uniforms.uPx.value.set(1 / src.width, 1 / src.height); down.uniforms.uFirst.value = i ? 0 : 1; fsq.draw(down, b); src = b; });
  for (let i = bloom.length - 1; i > 0; i--) { upM.uniforms.uTex.value = bloom[i].texture; upM.uniforms.uPx.value.set(1 / bloom[i].width, 1 / bloom[i].height); fsq.draw(upM, bloom[i - 1]); }
  const u = fin.uniforms; u.uTex.value = RT.texture; u.uBloom.value = bloom[0].texture; u.uExp.value = exposure; u.uAsp.value = VW / VH; u.uDrops.value = mode === 'cabina' ? wx.drops : 0; fsq.draw(fin, null);
}

// ---------- mandos
const inp = { x: 0, y: 0, boost: 0, brake: 0, b: 0, s: 0 }, keys = {}; let mode = 'fuera', game = 'libre', started = false, paused = false, drag = null, tilt = null, tilt0 = null, useTilt = false, auto = Q.has('auto');
const cams = ['fuera', 'cabina', 'mapa'];
function setMode(m) { if (m === 'mapa' && mis.on) { if (mode !== m) map.mpp = mis.fit(VW, VH); hideBanner(); } mode = m; document.body.dataset.m = m; document.querySelectorAll('#cams button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === m)); for (const o of ship.children) o.visible = m !== 'cabina'; ship.nose.visible = pit.visible = m === 'cabina'; if (m !== 'cabina') ship.nose.visible = false; ov.hidden = m !== 'mapa' && !mis.on; mis.rackG.visible = mis.on && m !== 'cabina'; map.ok = false; snd.inside = m === 'cabina'; }
addEventListener('keydown', e => { if (!started) return; if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) setPause(!paused); return; } if (paused) return; keys[e.code] = 1; if (e.code === 'KeyF' && !e.repeat) mis.fire(); if (e.code === 'KeyM' && !e.repeat) toggleMusic(); if (e.code === 'KeyN' && !e.repeat) { const s = wx.cycle(); toast(wx.kind === 'arcoiris' ? 'Tiempo: sol y lluvia. El arcoíris sale de espaldas al sol' : wx.kind === 'arena' ? 'Se acerca una tormenta de arena' : `Tiempo: ${(st.cold > .5 && s.cold || s.name).toLowerCase()}`); } if (e.code === 'KeyC') setMode(cams[(cams.indexOf(mode) + 1) % 3]); if (['ArrowUp', 'ArrowDown', 'Space', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (e.code === 'KeyT') tod = (tod + 1) % 24; });
addEventListener('keyup', e => keys[e.code] = 0); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
const stick = $('#stick'), nub = $('#stick i');
canvas.addEventListener('mousedown', e => { if (e.button === 2 && started && !paused) mis.fire(); }); canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => { if (!started || paused || (e.pointerType === 'mouse' && e.button)) return; if (drag) { if (mode === 'mapa' && e.pointerId !== drag.id) drag.p2 = { id: e.pointerId, x: e.clientX, y: e.clientY, d: 0, m: map.mpp }; return; } canvas.setPointerCapture(e.pointerId); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY }; if (e.pointerType !== 'mouse') { stick.hidden = false; stick.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; nub.style.transform = ''; } });
canvas.addEventListener('pointermove', e => { if (!drag) return; if (e.pointerId === drag.id) { drag.cx = e.clientX; drag.cy = e.clientY; const dx = drag.cx - drag.x, dy = drag.cy - drag.y, l = Math.min(1, 56 / Math.hypot(dx, dy)); nub.style.transform = `translate(${dx * l}px,${dy * l}px)`; } else if (drag.p2?.id === e.pointerId) { drag.p2.x = e.clientX; drag.p2.y = e.clientY; } if (drag.p2) { const d = Math.hypot(drag.p2.x - drag.cx, drag.p2.y - drag.cy); if (!drag.p2.d) drag.p2.d = d; map.mpp = clamp(drag.p2.m * drag.p2.d / Math.max(d, 10), 4, 90); } });
const endP = e => { if (drag && e.pointerId === drag.id) { drag = null; stick.hidden = true; } else if (drag?.p2?.id === e.pointerId) drag.p2 = null; }; canvas.addEventListener('pointerup', endP); canvas.addEventListener('pointercancel', endP);
canvas.addEventListener('wheel', e => { if (mode === 'mapa') { map.mpp = clamp(map.mpp * Math.exp(e.deltaY * .001), 4, 90); e.preventDefault(); } }, { passive: false });
const hold = (el, k) => { const on = v => e => { inp[k] = v; el.classList.toggle('on', !!v); e.preventDefault(); }; el.addEventListener('pointerdown', on(1)); ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => el.addEventListener(n, on(0))); el.addEventListener('contextmenu', e => e.preventDefault()); };
hold($('#boost'), 'boost'); hold($('#brake'), 'brake');
$('#fire').addEventListener('pointerdown', e => { e.preventDefault(); mis.fire(); }); $('#fire').addEventListener('contextmenu', e => e.preventDefault());
document.querySelectorAll('#cams button').forEach(b => b.onclick = () => setMode(b.dataset.c));
const snd = new Sound();
const plumes = new Plumes({ scene, S, terr, st, renderer, fsq, worldU }); plumes.reset(!!W.lava);
const wx = new Weather({ scene, shipScene, S, st, terr, snd, world: W, plumes, movil: quality === 'movil' }, Q.get('tiempo'));
const mus = new Music(), tune = () => snd.setLevel(mus.playing && mus.on ? .35 : .8), toggleMusic = () => { if (game !== 'libre') return; $('#mus').setAttribute('aria-pressed', mus.toggle()); tune(); }; $('#mus').onclick = toggleMusic;
const mis = new Missions({ scene, S, terr, st, renderer, fsq, worldU, snd, ship, fwd, movil: quality === 'movil', onChange: panel, onMsg: s => toast(s), onBanner: banner });
$('#snd').onclick = e => { const on = snd.toggle(); e.currentTarget.setAttribute('aria-pressed', on); };
$('#tilt').onclick = () => setTilt(!useTilt);
function onOri(e) { if (e.beta === null && e.gamma === null) return; const a = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180, b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
  // gravedad en ejes del dispositivo, girada a ejes de pantalla
  const gx = Math.cos(b) * Math.sin(g), gy = -Math.sin(b), gz = -Math.cos(b) * Math.cos(g); const x = gx * Math.cos(a) - gy * Math.sin(a), y = gx * Math.sin(a) + gy * Math.cos(a); tilt = { r: Math.atan2(x, Math.hypot(y, gz)), p: Math.atan2(-y, -gz) }; if (!tilt0) tilt0 = { ...tilt }; }
async function setTilt(on) { if (on) { try { const D = window.DeviceOrientationEvent; if (!D) throw 0; const pm = await Promise.race([window.claude?.use?.('permissions'), new Promise(r => setTimeout(r, 1200))]).catch(() => null); if (pm) { const s = await pm.state('motion'); if (s !== 'granted') { if (s === 'unavailable' || s === 'denied') throw 0; const g = await pm.request(['motion']); if (g.motion !== 'granted') throw 0; } } if (D.requestPermission && await D.requestPermission() !== 'granted') throw 0; addEventListener('deviceorientation', onOri); tilt = tilt0 = null; useTilt = true; setTimeout(() => { if (useTilt && !tilt) { useTilt = false; $('#tilt').setAttribute('aria-pressed', false); toast('Sin sensor de inclinación: arrastra el dedo para pilotar'); } }, 1500); } catch { useTilt = false; toast('Sin permiso de movimiento: arrastra el dedo para pilotar'); } } else { removeEventListener('deviceorientation', onOri); useTilt = false; } $('#tilt').setAttribute('aria-pressed', useTilt); }
let toastT; function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3800); }
function begin(m = 'libre', withTilt = false) {
  if (started) return; game = m; started = true; document.body.classList.add('fly'); document.body.classList.toggle('mis', m === 'misiones'); document.activeElement?.blur();
  if (!Q.has('shot')) { if (snd.c) snd.resume(); else snd.start(); } $('#snd').setAttribute('aria-pressed', snd.on); if (withTilt) setTilt(true);
  if (m === 'libre') mus.start(snd.c, snd.c?.destination); tune();
  trail.length = 0; if (m === 'misiones') mis.start(1); setMode(mode);
}
document.querySelectorAll('.pick button').forEach(b => b.onclick = () => begin(b.dataset.m, touch));

// ---------- pausa y salida
function release() { for (const k in keys) keys[k] = 0; inp.boost = inp.brake = 0; drag = null; stick.hidden = true; document.querySelectorAll('#pads .on').forEach(b => b.classList.remove('on')); }
function setPause(on) {
  if (!started || on === paused) return; paused = on; release(); $('#pause').hidden = !on; if (Q.has('shot')) return;
  if (on) { snd.suspend(); $('#pause p').textContent = mis.on ? `Misión ${mis.n} · ${mis.plan.name}` : 'Vuelo libre'; $('#pause .w').textContent = W.code ? `${W.name} · Semilla ${W.code}` : W.name; $('#again').hidden = !mis.on; $('#share2').hidden = !W.code; $('#resume').focus(); } else { snd.resume(); document.activeElement?.blur(); }
}
function exit() { setPause(false); mus.stop(); snd.suspend(); setTilt(false); mis.stop(); hideBanner(); $('#toast').classList.remove('on'); started = false; document.body.classList.remove('fly', 'mis'); setMode('fuera'); trail.length = 0; }
$('#stop').onclick = () => setPause(true); $('#resume').onclick = () => setPause(false); $('#exit').onclick = exit;
$('#again').onclick = () => { setPause(false); mis.start(mis.n); };
document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });

// ---------- textos de misión
function panel() { const n = mis.targets.length; $('#mn').textContent = `${mis.n}. ${mis.plan.name}`; $('#mp').textContent = `${n - mis.left} de ${n} · ${clock(mis.time)}`; document.querySelectorAll('#ammo i').forEach((e, i) => e.classList.toggle('on', i < mis.ammo)); }
let bannerT = 0; function hideBanner() { bannerT = 0; $('#banner').classList.remove('on'); }
function banner(a, b, c, help) { const [x, y, z] = $('#banner').children; x.textContent = a; y.textContent = b; z.textContent = c; if (help) z.insertAdjacentHTML('beforeend', '<br><span class="k">Míralos en el mapa. F o el botón derecho del ratón lanza un misil.</span><span class="f">Míralos en el mapa. El botón Misil dispara.</span>'); $('#banner').classList.add('on'); bannerT = help ? 8 : 5; }
function readInput(dt) {
  let x = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0), y = (keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0);
  if (drag && !drag.p2) { x += clamp((drag.cx - drag.x) / 90, -1, 1); y -= clamp((drag.cy - drag.y) / 90, -1, 1); }
  if (useTilt && tilt && tilt0 && !drag) { const dz = v => Math.sign(v) * Math.max(0, Math.abs(v) - .035); x += clamp(dz(tilt.r - tilt0.r * .5) / .42, -1, 1); y += clamp(dz(tilt.p - tilt0.p) / .36, -1, 1); }
  if (auto) { x = Math.sin(S.uTime.value * .21) * .45; y = clamp((130 - st.agl) * .006, -.4, .5); }
  const k = 1 - Math.exp(-dt * 5); inp.x = lerp(inp.x, clamp(x, -1, 1), k); inp.y = lerp(inp.y, clamp(y, -1, 1), k); inp.b = Math.max(inp.boost, keys.ShiftLeft || keys.ShiftRight ? 1 : 0); inp.s = Math.max(inp.brake, keys.Space ? 1 : 0);
}

// ---------- vuelo
function fly(dt) {
  st.boost = lerp(st.boost, inp.b, 1 - Math.exp(-dt * (inp.b ? 2.2 : 1.2))); st.thr = lerp(st.thr, inp.s ? .12 : .5 + .5 * inp.b, 1 - Math.exp(-dt * 1.6));
  const want = inp.s ? 62 : 150 + 270 * st.boost; st.speed = lerp(st.speed, want, 1 - Math.exp(-dt * .9)); st.speed -= Math.sin(st.pitch) * 16 * dt;
  st.roll = lerp(st.roll, -inp.x * 1.12, 1 - Math.exp(-dt * 3.2)); st.yaw += st.roll * (.62 - .16 * st.boost) * dt;
  let tp = inp.y * .62; const f = fwd(); let up = 0;
  if (probe) for (let i = 1; i <= 8; i++) { const d = i * Math.min(42, st.speed * .28), s = sample(st.x + f.x * d, st.z + f.z * d), cl = st.y + f.y * d - s.h - mis.over(st.x + f.x * d, st.z + f.z * d); up = Math.max(up, (12 - cl) / d); }
  up = clamp(up, 0, .95); tp = Math.max(tp, st.pitch + up * 1.4 > .9 ? .9 : up > 0 ? st.pitch + up * 1.3 : -9); if (st.y > 2300) tp = Math.min(tp, (2600 - st.y) / 300 * .4); st.pitch = lerp(st.pitch, tp, 1 - Math.exp(-dt * (up > .02 ? 6 : 2.4)));
  const g = fwd(); st.x += g.x * st.speed * dt; st.y += g.y * st.speed * dt; st.z += g.z * st.speed * dt;
}
function sense(dt, snap) {
  const s = sample(st.x, st.z); if (!s) return; st.wet = s.wet; st.ground = s.h; if (st.y < s.h + 6) st.y = lerp(st.y, s.h + 6, snap ? 1 : 1 - Math.exp(-dt * 9)); st.agl = st.y - s.h; const k = snap ? 1 : 1 - Math.exp(-dt * 1.5); st.bio = st.bio.map((b, i) => lerp(b, s.b[i], k)); st.cold = lerp(st.cold, s.c, k);
  // cercanía a paredes y suelo
  let m = st.agl; const r = new V3(Math.cos(st.yaw), 0, -Math.sin(st.yaw)); for (const d of [-70, -40, 40, 70]) { const q = sample(st.x + r.x * d, st.z + r.z * d); if (q.h > st.y - 5) m = Math.min(m, Math.abs(d) * .8); } st.prox = lerp(st.prox, 1 - ss(14, 95, m), snap ? 1 : 1 - Math.exp(-dt * 4)); st.shade = lerp(st.shade, st.shadeT ?? st.shade, 1 - Math.exp(-dt * 5));
}
function stepDust(dt) {
  const f = fwd(), low = (1 - ss(14, 48, st.agl)) * (1 - .8 * wx.wet); if (low > 0 && dt > 0) { stepDust.a = (stepDust.a || 0) + dt * 110 * low * clamp(st.speed / 150, .3, 1.6); while (stepDust.a > 1) { stepDust.a--; const o = dust[dustI = (dustI + 1) % DN], side = Math.random() < .5 ? -1 : 1, b = Math.random() * 24 - 20; const x = st.x - f.x * b + Math.cos(st.yaw) * side * (1 + Math.random() * 4), z = st.z - f.z * b - Math.sin(st.yaw) * side * (1 + Math.random() * 4), s = sample(x, z); if (!s) break; const jung = s.b[3] > .5 && !s.wet;
        o.max = o.life = .55 + Math.random() * .75; o.p.set(x, s.h + .8, z); o.v.set(f.x * st.speed * (.86 + Math.random() * .12) + Math.cos(st.yaw) * side * (4 + Math.random() * 9), 3.5 + Math.random() * 7, f.z * st.speed * (.86 + Math.random() * .12) - Math.sin(st.yaw) * side * (5 + Math.random() * 11)); o.s = 1.8 + Math.random() * 2; o.m = low * (jung ? .12 : s.wet ? .42 : .95); o.r = Math.random() * 6.28; o.c = s.wet || s.c > .5 ? [.85, .9, .95] : s.b[2] > .5 ? W.dustM : s.b[1] > .5 ? W.dustC : W.sandB.map(v => v * 1.05); } }
  const O = terr.origin; const ord = dust.filter(o => o.life > 0); for (const o of ord) { o.life -= dt; o.p.addScaledVector(o.v, dt); o.v.multiplyScalar(Math.exp(-dt * .35)); o.v.y += dt * .8; const gs = sample(o.p.x, o.p.z); if (gs && o.p.y < gs.h + .5) o.p.y = gs.h + .5; o.s += dt * (8 + 5 * o.m); }
  const c = S.uCam.value; ord.sort((a, b) => (b.p.x - O.x - c.x) ** 2 + (b.p.z - O.z - c.z) ** 2 - (a.p.x - O.x - c.x) ** 2 - (a.p.z - O.z - c.z) ** 2); dg.instanceCount = ord.length; ord.forEach((o, i) => { const t = 1 - o.life / o.max; dA[0].setXYZ(i, o.p.x - O.x, o.p.y, o.p.z - O.z); dA[1].setXYZW(i, o.s, o.m * ss(0, .12, t) * (1 - ss(.30, 1, t)) * .62, o.r, o.r); dA[2].setXYZ(i, ...o.c); }); dA.forEach(a => a.needsUpdate = true); dustMesh.visible = ord.length > 0;
}

// ---------- cámara y dibujo
const chase = { p: new V3(), yaw: 0, pitch: 0, roll: 0, ok: false }; const eul = new THREE.Euler(0, 0, 0, 'YXZ'), qShip = new THREE.Quaternion(), qC = new THREE.Quaternion(); let custom = null;
function place(dt, snap) {
  const O = terr.origin, t = S.uTime.value, p = new V3(st.x - O.x, st.y, st.z - O.z); eul.set(st.pitch, st.yaw, st.roll); qShip.setFromEuler(eul);
  const sh = st.prox ** 1.6 * clamp(st.speed / 260, .3, 1.4) + st.boost * .22 + (st.quake || 0) + wx.storm * wx.rain * .16 + wx.dust * .22; st.quake = (st.quake || 0) * Math.exp(-dt * 2.6); const n = (a, b) => Math.sin(t * a) * .5 + Math.sin(t * a * 1.73 + b) * .32 + Math.sin(t * a * 2.9 + b * 2) * .18; st.shake = sh;
  ship.quaternion.copy(qShip); ship.position.copy(p).add(new V3(n(31, 1), n(37, 2), 0).multiplyScalar(.05 * sh));
  if (snap || !chase.ok) { chase.yaw = st.yaw; chase.pitch = st.pitch; chase.roll = st.roll; chase.ok = true; }
  chase.yaw = lerp(chase.yaw, st.yaw, 1 - Math.exp(-dt * 4)); chase.pitch = lerp(chase.pitch, st.pitch, 1 - Math.exp(-dt * 3.4)); chase.roll = lerp(chase.roll, st.roll, 1 - Math.exp(-dt * 3));
  const port = VH > VW; cam.aspect = VW / VH;
  if (custom && mode === 'fuera') { const c = custom; qC.setFromEuler(new THREE.Euler(c.el || 0, st.yaw + (c.az || 0), 0, 'YXZ')); cam.position.copy(p).add(new V3(0, 0, c.d).applyQuaternion(qC)); cam.up.set(0, 1, 0); cam.lookAt(p.clone().add(new V3(...(c.look || [0, 0, 0])).applyAxisAngle(new V3(0, 1, 0), st.yaw + (c.az || 0)))); cam.rotateZ(c.tw || 0); cam.fov = c.fov || 55; }
  else if (mode === 'cabina') { cam.quaternion.copy(qShip); cam.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.045 + n(29, 3) * .004 * sh, clamp(-inp.x, -1, 1) * .10 + n(23, 1) * .003 * sh, n(19, 4) * .004 * sh, 'YXZ'))); cam.position.copy(ship.position).add(PILOT.clone().add(new V3(n(41, 5) * .006 * sh, n(47, 1) * .008 * sh, port ? .16 : .05)).applyQuaternion(qShip)); cam.fov = port ? 88 : 68; }
  else { qC.setFromEuler(new THREE.Euler(chase.pitch * .8 - .075, chase.yaw, chase.roll * .42, 'YXZ')); const d = (port ? 27 : 21) + st.boost * 5; const lw = st.lw = lerp(st.lw || 0, 1 - ss(14, 70, st.agl), snap ? 1 : 1 - Math.exp(-dt * 2)); cam.position.copy(p).add(new V3(n(27, 2) * .10 * sh, 4.2 + 3.4 * lw + n(33, 4) * .12 * sh, d).applyQuaternion(qC)); cam.quaternion.copy(qC); cam.rotateX(-.02 - .10 * lw + n(25, 1) * .003 * sh); cam.rotateZ(n(21, 6) * .003 * sh); cam.fov = (port ? 74 : 60) + st.boost * 9; const s = sample(cam.position.x + O.x, cam.position.z + O.z); if (s && cam.position.y < s.h + 3) cam.position.y = s.h + 3; }
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(); camIn.copy(cam); camIn.near = .04; camIn.far = 400; camIn.updateProjectionMatrix(); S.uCam.value.copy(cam.position);
  S.uShip.value.copy(ship.position); S.uShipInv.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(qShip).invert());
}
let envT = -99;
function draw(dt, snap) {
  const t = S.uTime.value; updateSky(snap); const O = terr.origin; terr.update(st.x, st.z, S.uKey.value, snap); shipShade(snap); doProbe(false); S.uWp.value.set(mod(O.x, 4096), mod(O.z, 4096)); S.uCloudO.value.set(mod(O.x + t * 9, 24576), mod(O.z + t * 4, 24576));
  place(dt, snap); stepDust(dt); S.uGlow.value = 1 / Math.max(exposure, .02); mis.place(); plumes.place(snap); wx.place(fwd().multiplyScalar(st.speed), Math.tan(cam.fov * Math.PI / 360), VH * DPR, mode === 'cabina'); shipScene.environmentIntensity = 1 + wx.flash * 1.2;
  for (const p of plants) { const c = S.uCam.value, s = p.step, ix = Math.floor((O.x + c.x) / s) - p.n / 2, iz = Math.floor((O.z + c.z) / s) - p.n / 2; p.u.uGridIdx.value.set(ix, iz); p.u.uGridO.value.set(ix * s - O.x, iz * s - O.z); }
  if (mode === 'mapa') { drawMap(null, VW, VH, VW, VH); mapOverlay(VW, VH, Math.min(devicePixelRatio || 1, 2)); return; }
  if (snap || t - envT > 4) { envT = t; updateEnv(); }
  if (mode === 'cabina' && (snap || (draw.k = ((draw.k || 0) + 1) % 3) === 0)) drawPit(t, snap);
  const e = 1 / Math.max(exposure, .02); pit.screens.forEach(s => s.m.emissiveIntensity = .85 * e); pit.hud.m.color.setScalar(2.4 * e); pit.glow.forEach(m => m.emissiveIntensity = 1.3 * e); pitLamp.intensity = .05 * e; pit.stick.forEach(o => { o.rotation.z = -inp.x * .22; o.rotation.x = -.15 - inp.y * -.15; });
  const kc = S.uKeyCol.value; sunL.color.setRGB(kc.x, kc.y, kc.z); sunL.intensity = st.shade; sunL.target.position.copy(ship.position); sunL.position.copy(ship.position).addScaledVector(S.uKey.value, 40);
  S.flame.uniforms.uPow.value = (1.6 + 5 * st.thr + 3.5 * st.boost) * clamp(e * .75, .10, 1.2); ship.flames.forEach(f => f.scale.set(.80 + .10 * st.boost, 1, 3.2 + 4 * st.thr + 6 * st.boost + Math.sin(t * 57) * .25)); ship.disks.forEach(d => d.material.color.setRGB(1.5, 4.2, 7).multiplyScalar((.4 + st.thr) * clamp(e * .8, .12, 1.3)));
  skyU.uInvPV.value.copy(cam.projectionMatrix).multiply(new THREE.Matrix4().extractRotation(cam.matrixWorldInverse)).invert();
  renderer.setRenderTarget(RT); renderer.clear(true, true, true); renderer.render(scene, cam); renderer.clearDepth(); renderer.render(shipScene, camIn); post(); if (mis.on) marks();
}
function marks() { const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(VW * d), h = Math.round(VH * d); if (ov.width !== w || ov.height !== h) { ov.width = w; ov.height = h; } ox.setTransform(d, 0, 0, d, 0, 0); ox.clearRect(0, 0, VW, VH); mis.drawMarks(ox, VW, VH, cam); }

// ---------- arranque: buscar un sitio bonito
export function scan(cx, cz, tx = 500) { const N = 256, rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); mapGen.uniforms.uTexel.value = tx; mapGen.uniforms.uOrg.value.set(cx - N / 2 * tx, cz - N / 2 * tx); fsq.draw(mapGen, rt); const b = new Float32Array(N * N * 4); renderer.readRenderTargetPixels(rt, 0, 0, N, N, b); rt.dispose(); map.ok = false; return { N, tx, x0: cx - N / 2 * tx, z0: cz - N / 2 * tx, b }; }
function jump(o) { Object.assign(st, { boost: 0, thr: .5, shadeT: undefined }, o); doProbe(true); if (o.agl !== undefined) st.y = sample(st.x, st.z).h + o.agl; sense(0, true); chase.ok = false; trail.length = 0; }
const hud = { v: $('#v'), a: $('#a'), z: $('#z'), h: $('#h') };
function readout() { hud.v.textContent = Math.round(st.speed * 3.6); hud.a.textContent = Math.round(st.agl); hud.z.textContent = zone(); const m = Math.floor(tod * 60); hud.h.textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}${wx.label && ' · ' + wx.label}`; if (mis.on) panel(); }

// ---------- mundos por semilla: se cambian sin recargar, y desde la portada se ven detrás del menú
let fresh = true; const startOf = w => w.start || (w.start = findStart(w, scan(0, 0, 220)));
function setWorld(w) {
  W = w; epoch++; applyWorld(); terr.reset(); plumes.reset(!!W.lava); probe = null; map.ok = false; miniT = envT = -99; if (!Q.has('hora')) tod = W.hour ?? 17.4;
  dust.forEach(o => o.life = 0); jump({ ...startOf(W) }); wx.setWorld(W); fresh = true; showWorld();
}
// la caja para escribir una semilla solo sale si se pide
function seedBox(on) { const s = $('#seed'); $('#seedbox').hidden = !on; $('#typeseed').setAttribute('aria-expanded', on); s.value = ''; if (on) { s.focus(); $('#seedbox').scrollIntoView({ block: 'nearest' }); } }
function showWorld() { $('#toast').classList.remove('on'); $('#intro h1').textContent = W === WORLDS.primero ? 'Vuelo sobre dunas' : 'Vuelo infinito'; $('#wname').textContent = W.name; $('#wseed').hidden = !W.code; $('#wseed b').textContent = W.code || ''; seedBox(false); $('#orig').hidden = W === WORLDS.primero; $('#share').hidden = !W.code; }
// Comparte el mundo: menú del sistema en móvil, portapapeles en ordenador. Incrustado en otra página no hay enlace propio y se comparte solo la semilla
async function share() {
  const url = window.top === window && /^http/.test(location.protocol) ? location.origin + location.pathname + '?semilla=' + encodeURIComponent(W.code) : '', text = `${W.name} en Vuelo infinito. Semilla: ${W.code}`;
  if (navigator.share && matchMedia('(pointer:coarse)').matches) try { await navigator.share({ title: 'Vuelo infinito', text, ...(url && { url }) }); return; } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url ? `${text}\n${url}` : text); toast(url ? 'Enlace del mundo copiado' : 'Semilla copiada'); } catch { toast(`Semilla: ${W.code}`); }
}
$('#share').onclick = $('#share2').onclick = share;
function useSeed(text) {
  const code = cleanSeed(text); setWorld(code ? makeWorld(code) : WORLDS.primero);
  try { const u = new URL(location.href); u.searchParams.delete('mundo'); if (code) u.searchParams.set('semilla', code); else u.searchParams.delete('semilla'); history.replaceState(null, '', u); } catch { } // así el enlace se puede compartir
}
$('#newmap').onclick = () => useSeed(newSeed()); $('#orig').onclick = () => useSeed('');
$('#typeseed').onclick = () => seedBox($('#seedbox').hidden); $('#seed').onkeydown = e => { if (e.key === 'Escape') { seedBox(false); $('#typeseed').focus(); } };
$('#world').onsubmit = e => { e.preventDefault(); const s = $('#seed'); if (!cleanSeed(s.value)) { s.focus(); toast('Escribe una semilla: vale cualquier palabra o número'); return; } s.blur(); useSeed(s.value); };

resize(); if (W.hour && !Q.has('hora')) tod = W.hour; jump({ ...startOf(W) }); setMode('fuera'); showWorld();
window.NAVE = { wx, plumes, useSeed, mis, mus, snd, begin, exit, pause: setPause, st, S, scan, jump, setMode, THREE, map, trail, inp, renderer, sample, get world() { return W; }, set custom(c) { custom = c; }, set tod(v) { tod = v; }, get tod() { return tod; }, get exposure() { return exposure; }, fly, sense,
  shot(dt = 0) { S.uTime.value += dt; draw(0, true); readout(); renderer.getContext().finish(); },
  sim(sec, h = 1 / 30) { for (let t = 0; t < sec; t += h) { S.uTime.value += h; doProbe(true); fly(h); sense(h); mis.step(h, true); wx.step(h); stepDust(h); chase.yaw = lerp(chase.yaw, st.yaw, 1 - Math.exp(-h * 4)); chase.pitch = lerp(chase.pitch, st.pitch, 1 - Math.exp(-h * 3.4)); chase.roll = lerp(chase.roll, st.roll, 1 - Math.exp(-h * 3)); if (!(Math.round(t / h) % 15)) trail.push([st.x, st.z]); } },
   frame(dt) { S.uTime.value += dt; readInput(dt); doProbe(true); fly(dt); sense(dt); mis.step(dt, true); wx.step(dt); draw(dt, false); } };
document.body.classList.add('ready');
if (!Q.has('shot')) {
  let last = performance.now(), tr = 0, slow = 0, frames = 0, acc = 0;
  const loop = now => { requestAnimationFrame(loop); const dt = clamp((now - last) / 1000, 0, .05); acc += now - last; last = now; if (document.hidden) return; if (paused) { frames = 0; acc = 0; if (dirty) { dirty = false; draw(0, false); } return; } S.uTime.value += dt; tod = (tod + dt * 24 / DAY * (keys.KeyT ? 0 : 1)) % 24; readInput(dt); if (!started) { inp.x = Math.sin(S.uTime.value * .15) * .25; inp.y = clamp((190 - st.agl) * .004, -.25, .4); inp.b = inp.s = 0; } fly(dt); sense(dt); mis.step(dt); wx.step(dt); if (bannerT && (bannerT -= dt) <= 0) hideBanner(); draw(dt, fresh); fresh = false; if ((tr += dt) > .5) { tr = 0; trail.push([st.x, st.z]); if (trail.length > 900) trail.shift(); readout(); } snd.update(dt, st, inp); mus.update(S.uNight.value);
    if (++frames === 90) { const f = acc / frames; if (f > 26 && scale > .5) { scale = Math.max(.5, scale * .82); resize(); } else if (f < 14 && scale < 1) { scale = Math.min(1, scale * 1.08); resize(); } frames = 0; acc = 0; } };
  requestAnimationFrame(loop);
}
