import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLOW_VERT, FLAME_FRAG } from './glsl_scene.js';

// ---- geometría a medida
function geo(tris, crease = 0.5) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  const n = toCreasedNormals(g, crease);
  const p = n.attributes.position, uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) { // proyección plana por cara para las juntas de los paneles
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const f = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const side = Math.abs(f.x) > 0.75;
    [a, b, c].forEach((v, k) => { uv[(i + k) * 2] = (side ? v.y + 3 : v.x) / 8; uv[(i + k) * 2 + 1] = v.z / 8; });
  }
  n.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return n;
}
const quad = (o, a, b, c, d) => o.push(...a, ...b, ...c, ...a, ...c, ...d);

// secciones [z, ancho, alto, bajo, yc]; perfil afilado con arista lateral
const PROFILE = [[0, 1, 1], [0.34, 0.93, 1], [0.76, 0.42, 1], [1, 0.02, 1], [0.80, 0.50, -1], [0.40, 0.96, -1], [0, 1, -1]];
function loft(sec, prof = PROFILE, caps = true) {
  const o = [], ring = s => {
    const r = prof.map(([x, y, k]) => [x * s[1], (s[4] || 0) + (k > 0 ? y * s[2] : -y * s[3]), s[0]]);
    const l = r.slice(1, -1).reverse().map(p => [-p[0], p[1], p[2]]); return [...r, ...l];
  };
  const R = sec.map(ring), n = R[0].length;
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n; quad(o, R[i][j], R[i + 1][j], R[i + 1][k], R[i][k]); }
  if (caps) [0, R.length - 1].forEach(e => { const c = [0, sec[e][4] || 0, sec[e][0]]; for (let j = 0; j < n; j++) { const k = (j + 1) % n; e ? o.push(...c, ...R[e][k], ...R[e][j]) : o.push(...c, ...R[e][j], ...R[e][k]); } });
  return o;
}
// ala en hoja: estaciones [x, zBorde, zSalida, grosor, y]
function blade(st, sx = 1) {
  const o = [], tri = (a, b, c) => sx > 0 ? o.push(...a, ...b, ...c) : o.push(...a, ...c, ...b);
  const P = st.map(([x, l, t, h, y]) => { const m = l + (t - l) * 0.36, m2 = l + (t - l) * 0.80; return { L: [sx * x, y, l], T: [sx * x, y, t], U: [sx * x, y + h, m], D: [sx * x, y - h * 0.8, m], V: [sx * x, y + h * 0.75, m2], E: [sx * x, y - h * 0.6, m2] }; });
  const q = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1];
    q(a.L, a.U, b.U, b.L); q(a.U, a.V, b.V, b.U); q(a.V, a.T, b.T, b.V);
    q(a.L, b.L, b.D, a.D); q(a.D, b.D, b.E, a.E); q(a.E, b.E, b.T, a.T); }
  const e = P[P.length - 1]; q(e.L, e.U, e.V, e.T); q(e.L, e.T, e.E, e.D);
  return o;
}

function rng(s) { return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function panelTextures(seed, dark) {
  const S = 1024, r = rng(seed), mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return [c, c.getContext('2d')]; };
  const [cA, A] = mk(), [cR, R] = mk(), [cB, B] = mk();
  A.fillStyle = dark ? '#8f8f8f' : '#d9d9d9'; A.fillRect(0, 0, S, S); R.fillStyle = dark ? '#7a7a7a' : '#6e6e6e'; R.fillRect(0, 0, S, S); B.fillStyle = '#808080'; B.fillRect(0, 0, S, S);
  const cut = (x, y, w, h, d) => {
    if (d < 7 && (w > 150 || h > 190 || (d < 5 && r() < 0.6)) && Math.max(w, h) > 46) { const t = 0.3 + r() * 0.4; if (w * 1.25 > h) { const k = Math.round(w * t); cut(x, y, k, h, d + 1); cut(x + k, y, w - k, h, d + 1); } else { const k = Math.round(h * t); cut(x, y, w, k, d + 1); cut(x, y + k, w, h - k, d + 1); } return; }
    const v = Math.round((dark ? 135 : 212) + (r() - 0.5) * (dark ? 46 : 26)); A.fillStyle = `rgb(${v},${v},${v - 3})`; A.fillRect(x, y, w, h);
    const q = Math.round(95 + r() * 60); R.fillStyle = `rgb(${q},${q},${q})`; R.fillRect(x, y, w, h);
    A.strokeStyle = 'rgba(28,28,32,.62)'; A.lineWidth = 1.6; A.strokeRect(x, y, w, h); B.strokeStyle = '#1c1c1c'; B.lineWidth = 2.6; B.strokeRect(x, y, w, h);
    if (r() < 0.22) { const g = 5 + r() * 9; for (let k = y + 10; k < y + h - 10; k += g) { A.fillStyle = 'rgba(30,30,34,.55)'; A.fillRect(x + 9, k, w - 18, 2.4); B.fillStyle = '#303030'; B.fillRect(x + 9, k, w - 18, 2.4); } }
    else if (r() < 0.5) { A.fillStyle = 'rgba(40,40,44,.5)'; for (let k = x + 7; k < x + w - 4; k += 15) { A.fillRect(k, y + 5, 1.8, 1.8); A.fillRect(k, y + h - 7, 1.8, 1.8); } }
  };
  cut(0, 0, S, S, 0);
  for (let i = 0; i < 260; i++) { const x = r() * S, y = r() * S, l = 30 + r() * 190, a = r() * 0.10; const g = A.createLinearGradient(0, y, 0, y + l); g.addColorStop(0, `rgba(62,48,36,${a})`); g.addColorStop(1, 'rgba(62,48,36,0)'); A.fillStyle = g; A.fillRect(x, y, 2 + r() * 10, l); }
  const t = c => { const k = new THREE.CanvasTexture(c); k.wrapS = k.wrapT = THREE.RepeatWrapping; k.anisotropy = 8; return k; };
  const a = t(cA); a.colorSpace = THREE.SRGBColorSpace; return { map: a, roughnessMap: t(cR), bumpMap: t(cB) };
}

export function buildShip(S) {
  const g = new THREE.Group(), P = panelTextures(77, false), D = panelTextures(991, true);
  const hull = new THREE.MeshStandardMaterial({ ...P, color: 0xd8d2c6, metalness: 0.25, roughness: 0.85, bumpScale: 1.6 });
  const dark = new THREE.MeshStandardMaterial({ ...D, color: 0x4a4d55, metalness: 0.65, roughness: 0.9, bumpScale: 1.6 });
  const accent = new THREE.MeshStandardMaterial({ ...P, color: 0xa8430f, metalness: 0.15, roughness: 0.95, bumpScale: 1.2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x07090c, metalness: 0.0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 });
  const burnt = new THREE.MeshStandardMaterial({ color: 0x2a2624, metalness: 0.9, roughness: 0.42 });
  const add = (t, m, cr) => { const k = new THREE.Mesh(geo(t, cr), m); k.castShadow = k.receiveShadow = true; g.add(k); return k; };

  // fuselaje: aguja larga
  add(loft([[-10.6, .015, .015, .015, -.10], [-8.6, .17, .10, .10, -.07], [-6.2, .42, .26, .22, -.02], [-3.8, .72, .46, .36, 0], [-1.2, 1.02, .62, .48, .02], [1.6, 1.22, .70, .56, .04], [4.2, 1.10, .60, .50, .06], [6.3, .62, .34, .30, .08]]), hull, 0.42);
  const nose = g.nose = add(loft([[-10.6, .015, .015, .015, -.10], [-8.6, .17, .10, .10, -.07], [-6.2, .42, .26, .22, -.02], [-4.1, .68, .42, .34, 0]]), hull, 0.42); nose.castShadow = false; nose.visible = false;
  // popa: tobera auxiliar y rejilla
  add(loft([[6.1, .66, .37, .33, .08], [6.75, .50, .26, .22, .08]]), dark, 0.42); add(loft([[6.7, .36, .17, .14, .08], [6.95, .30, .13, .11, .08]]), burnt, 0.42);
  // lomo oscuro y quilla
  add(loft([[-.9, .10, .50, .1, .50], [.6, .34, .56, .1, .52], [3.0, .36, .48, .1, .48], [6.4, .10, .20, .1, .36]]), dark, 0.42);
  add(loft([[-6.4, .05, .05, .10, -.22], [-3.4, .34, .05, .22, -.34], [1.8, .52, .05, .34, -.46], [5.4, .20, .05, .16, -.34]]), dark, 0.42);
  // franja de color en la proa
  add(loft([[-8.61, .176, .106, .106, -.07], [-7.7, .272, .168, .152, -.05]], PROFILE, false), accent, 0.42);
  add(loft([[-7.45, .302, .186, .167, -.045], [-7.25, .324, .200, .178, -.041]], PROFILE, false), accent, 0.42);
  // cúpula
  const can = g.canopy = add(loft([[-4.5, .05, .06, .1, .36], [-3.6, .30, .32, .1, .40], [-2.3, .44, .56, .1, .44], [-1.0, .44, .60, .1, .50], [.5, .26, .40, .1, .62]], [[0, 1, 1], [.45, .86, 1], [.82, .48, 1], [1, 0, 1], [.5, 1, -1], [0, 1, -1]]), glass, 0.7);
  const ribs = g.ribs = new THREE.Group(); g.add(ribs);
  for (const [z, w, h, y] of [[-3.15, .355, .425, .42], [-1.35, .452, .605, .487]]) { const k = add(loft([[z - .045, w, h, .1, y], [z + .045, w * 1.005, h * 1.005, .1, y]], [[0, 1, 1], [.45, .86, 1], [.82, .48, 1], [1, 0, 1], [.5, 1, -1], [0, 1, -1]], true), dark, 0.4); ribs.add(k); }

  for (const s of [1, -1]) {
    // alas: raíz ancha, punta de aguja, borde de salida con muesca
    add(blade([[.95, -2.6, 4.9, .26, .02], [1.7, -.7, 5.3, .24, -.02], [2.5, .75, 5.0, .17, -.08], [3.5, 2.15, 5.35, .12, -.16], [4.4, 3.35, 6.05, .09, -.24]], s), hull, 0.35);
    add(blade([[4.4, 3.35, 6.05, .09, -.24], [4.52, 3.50, 6.15, .087, -.25]], s), dark, 0.35); add(blade([[4.52, 3.50, 6.15, .087, -.25], [4.75, 3.80, 6.33, .08, -.27]], s), accent, 0.35);
    add(blade([[4.75, 3.80, 6.33, .08, -.27], [6.1, 5.65, 7.55, .045, -.40], [6.45, 6.16, 7.87, .035, -.44]], s), hull, 0.35); add(blade([[6.45, 6.16, 7.87, .035, -.44], [7.6, 7.85, 8.95, .010, -.56]], s), accent, 0.35);
    // canard
    add(blade([[.55, -5.0, -3.9, .05, -.02], [1.35, -4.1, -3.45, .03, .06], [2.05, -3.3, -3.02, .008, .13]], s), dark, 0.35);
    // góndola del motor
    const nac = [[.0, .30, .30, .30, .16], [.5, .46, .44, .44, .16], [2.2, .54, .52, .50, .16], [4.8, .50, .48, .46, .16], [6.4, .40, .38, .38, .16]].map(a => a);
    const OCT = [[0, 1, 1], [.5, .92, 1], [.90, .48, 1], [1, 0, 1], [.90, .48, -1], [.5, .92, -1], [0, 1, -1]];
    const n = add(loft(nac, OCT), hull, 0.42); n.position.set(1.42 * s, .10, 0);
    const n2 = add(loft([[6.38, .43, .41, .41, .16], [7.2, .36, .34, .34, .16]], OCT, false), burnt, 0.42); n2.position.copy(n.position);
    const n3 = add(loft([[2.6, .56, .54, .52, .16], [3.1, .56, .54, .52, .16]], OCT, false), accent, 0.42); n3.position.copy(n.position);
    const n4 = add(loft([[3.4, .55, .52, .50, .16], [5.6, .47, .45, .44, .16]], OCT, false), dark, 0.42); n4.position.copy(n.position);
    // toma de aire
    const inl = add(loft([[-.42, .14, .10, .24, .16], [-.02, .31, .31, .31, .16]], OCT, true), burnt, 0.42); inl.position.copy(n.position);
    // cono de la tobera
    const disk = new THREE.Mesh(new THREE.CircleGeometry(.335, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 22, 34) })); disk.position.set(1.42 * s, .26, 6.95); g.add(disk);
    const plug = add(loft([[6.7, .17, .17, .17, .16], [7.55, .01, .01, .01, .16]], OCT), burnt, 0.9); plug.position.copy(n.position);
    (g.disks ||= []).push(disk);
    // deriva inclinada
    const fin = add(blade([[0, 0, 2.7, .085, 0], [.7, 1.05, 3.0, .06, 0], [1.55, 2.35, 3.45, .03, 0], [2.0, 3.2, 3.75, .008, 0]], 1), hull, 0.35);
    fin.position.set(1.50 * s, .60, 3.35); fin.rotation.z = s > 0 ? 1.16 : Math.PI - 1.16;
    // llama
    const fl = g.flames ||= []; const fm = S.flame ||= new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GLOW_VERT, fragmentShader: FLAME_FRAG, uniforms: { uPow: { value: 1 }, uTime: S.uTime, uCol: { value: new THREE.Color(.16, .50, 1.0) } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide });
    for (let k = 0; k < 4; k++) { const pg = new THREE.PlaneGeometry(1.0, 1); pg.translate(0, .5, 0); pg.rotateX(Math.PI / 2); const m = new THREE.Mesh(pg, fm); m.position.set(1.42 * s, .26, 7.0); m.rotation.z = k * Math.PI / 4; m.renderOrder = 5; g.add(m); fl.push(m); }
  }
  return g;
}

// ---- cabina
export function buildCockpit() {
  const g = new THREE.Group();
  const D = panelTextures(4242, true);
  const shell = new THREE.MeshStandardMaterial({ ...D, color: 0x3c3e44, metalness: .35, roughness: 1.0, bumpScale: 1.0 });
  const soft = new THREE.MeshStandardMaterial({ color: 0x141518, metalness: .05, roughness: .92 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xb8410f, metalness: .2, roughness: .6 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x83868c, metalness: .85, roughness: .38 });
  const add = (gm, m, x = 0, y = 0, z = 0) => { const k = new THREE.Mesh(gm, m); k.position.set(x, y, z); k.castShadow = k.receiveShadow = true; g.add(k); return k; };
  const bar = (pts, w, h, m) => { // viga de sección trapezoidal siguiendo puntos
    const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'catmullrom', .3); const N = 26, o = [];
    const R = []; for (let i = 0; i <= N; i++) { const t = i / N, p = c.getPoint(t), T = c.getTangent(t), out = new THREE.Vector3(p.x, p.y + .25, 0).normalize(); const s = T.clone().cross(out).normalize(), u = s.clone().cross(T).normalize();
      R.push([[-w, h], [w, h], [w * .62, -h], [-w * .62, -h]].map(([a, b]) => p.clone().addScaledVector(s, a).addScaledVector(u, b).toArray())); }
    for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; quad(o, R[i][j], R[i][k], R[i + 1][k], R[i + 1][j]); }
    const m2 = m.clone(); m2.side = THREE.DoubleSide; return add(geo(o, .4), m2);
  };
  // ojo del piloto en (0,0,0), mirando a -z
  bar([[-.66, -.42, -.62], [-.58, .10, -.70], [-.33, .44, -.76], [0, .53, -.78], [.33, .44, -.76], [.58, .10, -.70], [.66, -.42, -.62]], .026, .020, shell); // arco
  for (const s of [1, -1]) {
    bar([[.50 * s, .27, -.73], [.40 * s, .06, -1.20], [.24 * s, -.20, -1.75], [.10 * s, -.37, -2.15]], .017, .015, shell); // montantes hacia la proa
    bar([[.74 * s, -.36, .4], [.70 * s, -.35, -.4], [.60 * s, -.35, -1.0], [.36 * s, -.38, -1.7], [.08 * s, -.42, -2.2]], .045, .03, shell); // carriles
    const c = add(new THREE.BoxGeometry(.24, .30, 1.3), shell, .60 * s, -.60, -.45); c.rotation.z = -.12 * s;
    add(new THREE.BoxGeometry(.012, .012, 1.0), trim, .485 * s, -.445, -.5);
    for (let i = 0; i < 9; i++) { const on = [0, 3, 4, 7].includes(i); const m = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: on ? (i === 3 ? 0xff5a18 : 0x4fc3e8) : 0x000000, emissiveIntensity: 1, roughness: .5 }); m.userData.glow = on; add(new THREE.BoxGeometry(.030, .012, .030), m, (.56 + (i % 2) * .055) * s, -.443 + (i % 2) * -.007 * 1, -.20 - Math.floor(i / 2) * .062); }
  }
  // salpicadero
  const hood = []; const HX = [-.60, -.46, -.18, .18, .46, .60], HY = [-.35, -.285, -.255, -.255, -.285, -.35];
  for (let i = 0; i < 5; i++) { const a = [HX[i], HY[i], -.80], b = [HX[i + 1], HY[i + 1], -.80], c = [HX[i + 1] * .55, HY[i + 1] - .10, -1.55], d = [HX[i] * .55, HY[i] - .10, -1.55]; quad(hood, a, b, c, d); quad(hood, [a[0], a[1] - .022, -.80], [b[0], b[1] - .022, -.80], b, a); quad(hood, [a[0], a[1] - .022, -.92], [b[0], b[1] - .022, -.92], [b[0], b[1] - .022, -.80], [a[0], a[1] - .022, -.80]); }
  const hm = soft.clone(); hm.side = THREE.DoubleSide; add(geo(hood, .5), hm);
  const dash = add(new THREE.BoxGeometry(1.24, .46, .05), shell, 0, -.52, -.90); dash.rotation.x = -.42;
  add(new THREE.BoxGeometry(1.5, .04, 2.2), soft, 0, -1.02, -.2); add(new THREE.BoxGeometry(1.5, 1.0, .04), soft, 0, -1.05, -1.02); for (const s of [1, -1]) { const p = add(new THREE.BoxGeometry(.15, .03, .20), metal, .20 * s, -.93, -.80); p.rotation.x = .7; add(new THREE.BoxGeometry(.04, .7, 1.9), soft, .74 * s, -.72, -.3); }
  const mkScreen = (w, h, x, y, z, ry, W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ color: 0x050607, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1, roughness: .18, metalness: 0 }); const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); s.position.set(x, y, z); s.rotation.set(-.42, ry, 0, 'YXZ'); g.add(s);
    const f = new THREE.Mesh(new THREE.BoxGeometry(w + .026, h + .026, .02), soft); f.position.set(0, 0, -.0125); s.add(f); return { c, x: c.getContext('2d'), t, m }; };
  g.screens = [mkScreen(.27, .20, -.325, -.435, -.845, .20, 432, 320), mkScreen(.30, .235, 0, -.425, -.858, 0, 480, 376), mkScreen(.27, .20, .325, -.435, -.845, -.20, 432, 320)];
  // palanca y gases
  const st = add(new THREE.CylinderGeometry(.013, .018, .26, 12), metal, 0, -.62, -.52); const grip = add(new THREE.CapsuleGeometry(.024, .085, 6, 14), soft, 0, -.475, -.52); grip.rotation.x = -.15; g.stick = [st, grip];
  add(new THREE.BoxGeometry(.03, .11, .03), metal, -.50, -.41, -.42); add(new THREE.CapsuleGeometry(.021, .06, 6, 12), soft, -.50, -.345, -.42).rotation.z = Math.PI / 2;
  // proyección sobre el cristal
  const hc = document.createElement('canvas'); hc.width = hc.height = 1024; const ht = new THREE.CanvasTexture(hc); ht.colorSpace = THREE.SRGBColorSpace;
  const hud = new THREE.Mesh(new THREE.PlaneGeometry(.98, .98), new THREE.MeshBasicMaterial({ map: ht, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })); hud.position.set(0, .06, -1.3); hud.renderOrder = 9; g.add(hud);
  g.hud = { c: hc, x: hc.getContext('2d'), t: ht, m: hud.material };
  g.glow = []; g.traverse(o => { if (o.material?.userData?.glow) g.glow.push(o.material); });
  return g;
}

// geometrías de plantas y rocas (color.r = oclusión propia)
export function plantGeometry(kind, detail) {
  const r = rng(31 + kind * 7 + detail), pos = [], nor = [], col = [];
  const blob = (cx, cy, cz, sx, sy, sz, det, wob, ao0) => {
    const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position; const seen = new Map();
    for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, 1 + (r() - .5) * wob); const w = seen.get(k); const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      pos.push(cx + x * w * sx, cy + (y < 0 ? y * .55 : y) * w * sy, cz + z * w * sz); const n = new THREE.Vector3(x / sx, y / sy, z / sz).normalize(); nor.push(n.x, n.y, n.z); col.push(ao0 + (1 - ao0) * Math.min(1, Math.max(0, .5 + .6 * y)), 0, 0); }
  };
  const cone = (y0, y1, rad, seg, a0) => { for (let i = 0; i < seg; i++) { const a = i / seg * 6.2832, b = (i + 1) / seg * 6.2832, k = 1 + (r() - .5) * .35, l = 1 + (r() - .5) * .35; const A = [Math.cos(a) * rad * k, y0, Math.sin(a) * rad * k], B = [Math.cos(b) * rad * l, y0, Math.sin(b) * rad * l]; pos.push(0, y1, 0, ...B, ...A); const ny = .55; [[(a + b) / 2, 1], [b, a0], [a, a0]].forEach(([t, o]) => { nor.push(Math.cos(t) * .83, ny, Math.sin(t) * .83); col.push(o, 0, 0); }); } };
  const uv = []; const cards = (n, cx, cy, cz, rx, ry, rz, size, y0) => { // copas de tarjetas con hojas, normales esféricas
    for (let i = 0; i < n; i++) { const y = 1 - (i + .5) / n * (1 - y0), a = i * 2.39996 + r() * .5, q = Math.sqrt(1 - y * y), k = .80 + r() * .30; const N = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q); const c = new THREE.Vector3(cx + N.x * rx * k, cy + N.y * ry * k, cz + N.z * rz * k);
      const F = N.clone().add(new THREE.Vector3(r() - .5, r() * .5, r() - .5).multiplyScalar(1.1)).normalize(), U = new THREE.Vector3(r() - .5, r() - .5, r() - .5).cross(F).normalize(), V = F.clone().cross(U), s = size * (.75 + r() * .5), ax = Math.floor(r() * 2) * .5, ay = Math.floor(r() * 2) * .5; const ao = Math.min(1, .40 + .62 * (N.y * .5 + .5) + (r() - .5) * .22);
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const P = c.clone().addScaledVector(U, u * s).addScaledVector(V, v * s); pos.push(P.x, P.y, P.z); const M = P.clone().sub(new THREE.Vector3(cx, cy - ry * .4, cz)); M.x /= rx; M.y /= ry; M.z /= rz; M.normalize(); nor.push(M.x, M.y, M.z); col.push(ao, 0, 0); uv.push(ax + (u * .5 + .5) * .5, ay + (v * .5 + .5) * .5); } } };
  if (kind === 0) {
    const pad = () => { while (uv.length / 2 < pos.length / 3) uv.push(-1, -1); };
    if (detail) { blob(0, 9.6, 0, 3.9, 2.5, 3.9, 0, .2, .10); cone(-1, 11, .55, 5, .2); pad(); cards(26, 0, 9.4, 0, 5.0, 3.7, 5.0, 2.15, -.25); cards(9, 2.9, 8.6, 1.6, 3.0, 2.4, 3.0, 1.75, -.2); cards(9, -2.5, 8.9, -2.3, 3.1, 2.5, 3.1, 1.75, -.2); }
    else { blob(0, 8.2, 0, 5.0, 3.6, 5.0, 0, .2, .12); pad(); cards(13, 0, 8.6, 0, 5.6, 4.0, 5.6, 3.4, -.1); }
  } else if (kind === 1) {
    if (detail) { cone(1.5, 8.5, 3.0, 9, .25); cone(4.5, 11.5, 2.4, 9, .35); cone(7.5, 14, 1.75, 8, .45); cone(10.2, 16.5, 1.05, 7, .55); cone(-1, 5, .35, 4, .1); }
    else { cone(1, 10, 2.9, 5, .25); cone(6, 16.5, 1.8, 5, .5); }
  } else blob(0, 1.2, 0, 3.4, 3.2, 3.0, 1, .30, .6);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); while (uv.length / 2 < pos.length / 3) uv.push(-1, -1); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (kind === 2) { // caras facetadas
    const q = new THREE.BufferGeometry(); q.setAttribute('position', g.attributes.position); const f = q.toNonIndexed ? q : q; f.computeVertexNormals(); g.setAttribute('normal', f.attributes.normal); }
  return g;
}

export function leafTexture() { // 4 ramilletes: luminancia y recorte
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), r = rng(555);
  for (let k = 0; k < 4; k++) { const ox = (k % 2) * 512 + 256, oy = Math.floor(k / 2) * 512 + 256; x.save(); x.beginPath(); x.rect(ox - 256, oy - 256, 512, 512); x.clip();
    const lob = Array.from({ length: 7 }, () => { const a = r() * 6.283, d = 40 + r() * 105; return [Math.cos(a) * d, Math.sin(a) * d, 45 + r() * 45]; });
    const N = 1500; for (let i = 0; i < N; i++) { const L = lob[Math.floor(r() * 7)], a = r() * 6.283, d = Math.sqrt(r()) * L[2]; const px = ox + L[0] + Math.cos(a) * d, py = oy + L[1] + Math.sin(a) * d, t = i / N, v = Math.round(255 * Math.min(1, (.20 + .66 * t) * (.72 + r() * .5))); const l = 8 + r() * 10, w = l * (.30 + r() * .16); x.save(); x.translate(px, py); x.rotate(r() * 6.283); x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.moveTo(-l, 0); x.quadraticCurveTo(0, -w * 1.6, l, 0); x.quadraticCurveTo(0, w * 1.6, -l, 0); x.fill(); x.restore(); }
    x.restore(); }
  const t = new THREE.CanvasTexture(c); t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
}
