import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Geometría de los objetivos y del misil. Atributos: color (albedo lineal) y aux (x: luz propia, y: gira sobre el eje vertical).
// Los edificios llevan un zócalo que baja del suelo para no quedar en el aire en terreno desigual.
const OLIVE = [.085, .088, .048], DARK = [.030, .030, .028], CONC = [.36, .335, .30], WALL = [.33, .29, .245], RUST = [.17, .062, .036], RED = [.50, .055, .03], WHITE = [.66, .64, .60], STEEL = [.20, .21, .22];

function kit() {
  const parts = [];
  const add = (g, c, [x, y, z], { rx = 0, ry = 0, rz = 0, glow = 0, spin = 0 } = {}) => {
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    const n = g.attributes.position.count, col = new Float32Array(n * 3), aux = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { col.set(c, i * 3); aux[i * 2] = glow; aux[i * 2 + 1] = spin; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 2)); parts.push(g);
  };
  return {
    add, box: (w, h, d, c, p, o) => add(new THREE.BoxGeometry(w, h, d), c, p, o), cyl: (r1, r2, h, c, p, o, n = 14) => add(new THREE.CylinderGeometry(r1, r2, h, n), c, p, o),
    // prisma: perfil [x, y] extruido a lo largo de z
    prism: (pts, d, c, p, o) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(q => new THREE.Vector2(...q))), { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); add(g, c, p, o); },
    done: () => mergeGeometries(parts),
  };
}

function tank() {
  const k = kit(), side = [[-7.4, 2.2], [-6, .5], [5.8, .5], [7.4, 2.0], [6.6, 3.1], [-6.6, 3.1]], hull = [[-6.8, 2.2], [-5.6, 1.2], [5.6, 1.2], [7.6, 2.5], [5.2, 4.1], [-6.6, 4.1]];
  for (const s of [1, -1]) { k.prism(side, 1.9, DARK, [3.2 * s, 0, 0], { ry: Math.PI / 2 }); k.box(2.1, .28, 13, OLIVE, [3.2 * s, 3.35, 0]); for (let i = -2; i <= 2; i++) k.cyl(.85, .85, .2, STEEL, [4.2 * s, 1.45, i * 2.5], { rz: Math.PI / 2 }, 10); }
  k.prism(hull, 4.8, OLIVE, [0, 0, 0], { ry: Math.PI / 2 });
  k.cyl(2.1, 2.9, 1.9, OLIVE, [0, 5.0, .4], {}, 8); k.box(3.4, 1.3, 2.6, OLIVE, [0, 5.0, 3.0]); k.cyl(.7, .8, .5, DARK, [.7, 6.1, .8], {}, 10);
  k.cyl(.26, .32, 8.4, DARK, [0, 5.05, -6.2], { rx: Math.PI / 2 }, 8); k.cyl(.42, .42, 1, DARK, [0, 5.05, -9.8], { rx: Math.PI / 2 }, 8); k.cyl(.04, .06, 5, DARK, [-1.4, 8, 2.6], {}, 4);
  return k.done();
}
function silo() {
  const k = kit();
  k.box(46, 16, 46, CONC, [0, -7.2, 0]); k.cyl(10.5, 11.5, 2.6, CONC, [0, 2.0, 0], {}, 24); k.cyl(8.2, 8.2, .3, DARK, [0, 3.35, 0], {}, 24);
  for (const s of [1, -1]) { k.box(9, 1.3, 17, STEEL, [14.5 * s, 5.4, 0], { rz: .62 * s }); k.box(1.2, 4.6, 2, STEEL, [12.6 * s, 2.8, 5]); k.box(1.2, 4.6, 2, STEEL, [12.6 * s, 2.8, -5]); }
  k.cyl(2.5, 2.5, 18, WHITE, [0, 11.5, 0], {}, 18); k.cyl(2.56, 2.56, 1.6, RED, [0, 17.4, 0], {}, 18); k.cyl(2.56, 2.56, .8, DARK, [0, 9.5, 0], {}, 18); k.cyl(.12, 2.5, 6.6, RED, [0, 23.8, 0], {}, 18);
  k.box(9, 4.4, 7, CONC, [-15, 2.6, 17]); k.box(4, .9, .3, [1, .55, .22], [-15, 3.6, 13.4], { glow: 1 }); k.cyl(.12, .16, 12, STEEL, [-18, 10, 18], {}, 5); k.add(new THREE.SphereGeometry(.5, 8, 6), RED, [-18, 16, 18], { glow: 2 });
  for (const x of [11, 16]) { k.cyl(2, 2, 9, WHITE, [x, 3.1, 17], { rx: Math.PI / 2 }); }
  return k.done();
}
function factory() {
  const k = kit(), W = 62, D = 36, H = 13;
  k.box(92, 18, 62, CONC, [4, -8.4, 0]); k.box(W, H, D, WALL, [-6, H / 2 + .6, 2]);
  for (let i = 0; i < 5; i++) { const x = -6 - W / 2 + i * W / 5; k.prism([[0, 0], [W / 5, 0], [W / 5, .5], [.4, 6.2], [0, 6.2]], D, RUST, [x, H + .6, 2]); k.box(.3, 4.2, D - 4, [1, .62, .28], [x - .1, H + 3.3, 2], { glow: 1 }); }
  for (let i = 0; i < 7; i++) for (const s of [1, -1]) k.box(5, 3, .3, [1, .6, .26], [-32 + i * 8.6, 7.6, 2 + s * (D / 2 + .08)], { glow: .8 });
  k.box(12, 8, .4, DARK, [-6, 4.6, 2 - D / 2 - .1]); k.box(18, 21, 20, WALL, [36, 11, 8]); k.box(19, 1, 21, RUST, [36, 21.8, 8]); k.box(12, 2.2, .3, [1, .6, .26], [36, 16, -2.2], { glow: 1 });
  for (const [x, z, h] of [[32, -17, 52], [42, -17, 44]]) { k.cyl(2.1, 3.4, h, CONC, [x, h / 2, z], {}, 16); for (const y of [.97, .85]) k.cyl(2.35, 2.45, h * .06, RED, [x, h * y, z], {}, 16); k.add(new THREE.SphereGeometry(.7, 8, 6), RED, [x, h + 1, z], { glow: 2 }); }
  for (const x of [-30, -18, -6]) { k.cyl(5, 5, 9, WHITE, [x, 5, -24], {}, 18); k.cyl(1, 5, 1.6, STEEL, [x, 10.3, -24], {}, 18); } k.cyl(.6, .6, 46, STEEL, [6, 6, -24], { rz: Math.PI / 2 }, 8);
  return k.done();
}
function radar() {
  const k = kit();
  k.box(26, 14, 22, CONC, [0, -6.4, 0]); k.box(15, 6, 11, WALL, [0, 3.6, 0]); k.box(9, 1.2, .3, [1, .6, .26], [0, 4.6, -5.6], { glow: 1 }); k.cyl(2, 2.8, 9, STEEL, [0, 10.5, 0], {}, 10); k.box(4.4, 2.6, 3.4, STEEL, [0, 16, 0], { spin: 1 });
  const pts = []; for (let i = 0; i <= 7; i++) { const r = i / 7 * 9; pts.push(new THREE.Vector2(r, r * r * .036)); }
  k.add(new THREE.LatheGeometry(pts, 22), WHITE, [0, 18.2, -2.2], { rx: -Math.PI / 2 + .30, spin: 1 }); k.cyl(.12, .12, 6, DARK, [0, 19.2, -5.2], { rx: -Math.PI / 2 + .30, spin: 1 }, 5); k.box(1, 1, 1, RED, [0, 20.1, -8.1], { spin: 1 });
  k.cyl(.12, .16, 13, STEEL, [9, 7, 7], {}, 5); k.add(new THREE.SphereGeometry(.5, 8, 6), RED, [9, 13.7, 7], { glow: 2 });
  return k.done();
}
// punta hacia -z, como la nave
export function missileGeometry() {
  const k = kit(), R = { rx: -Math.PI / 2 };
  k.cyl(.15, .15, 2.5, WHITE, [0, 0, 0], R, 10); k.cyl(.01, .15, .6, RED, [0, 0, -1.55], R, 10); k.cyl(.155, .155, .16, RED, [0, 0, -.9], R, 10); k.cyl(.11, .13, .14, DARK, [0, 0, 1.3], R, 10);
  for (const a of [0, 1]) { k.box(.9, .025, .42, STEEL, [0, 0, 1], { rz: Math.PI / 4 + a * Math.PI / 2 }); k.box(.6, .02, .26, STEEL, [0, 0, -.35], { rz: Math.PI / 4 + a * Math.PI / 2 }); }
  return k.done();
}

// hp: misiles que aguanta · r: radio de impacto · foot: radio de terreno llano que pide · aim: altura del punto de mira · top: altura que debe salvar la nave
export const KINDS = {
  tanque: { one: 'tanque', many: 'tanques', down: 'Tanque destruido', hp: 1, r: 13, foot: 9, aim: 3.5, top: 9, tilt: 1, make: tank },
  radar: { one: 'radar', many: 'radares', down: 'Radar destruido', hp: 1, r: 17, foot: 14, aim: 12, top: 30, tilt: 0, make: radar },
  silo: { one: 'silo de misiles', many: 'silos de misiles', down: 'Silo destruido', hp: 2, r: 24, foot: 25, aim: 9, top: 30, tilt: 0, make: silo },
  fabrica: { one: 'fábrica', many: 'fábricas', down: 'Fábrica destruida', hp: 3, r: 40, foot: 42, aim: 10, top: 56, tilt: 0, make: factory, stacks: [[32, 52, -17], [42, 44, -17]] },
};
const cache = {};
export const targetGeometry = kind => cache[kind] ||= KINDS[kind].make();

// siluetas para el mapa, centradas y de unos 16 px
export function mapIcon(x, kind) {
  x.beginPath();
  if (kind === 'tanque') { x.rect(-7, -1, 14, 6); x.rect(-3.5, -5, 7, 4); x.rect(3, -4, 7, 1.6); }
  else if (kind === 'silo') { x.moveTo(0, -9); x.lineTo(3, -4); x.lineTo(3, 4); x.lineTo(6, 7); x.lineTo(-6, 7); x.lineTo(-3, 4); x.lineTo(-3, -4); x.closePath(); }
  else if (kind === 'fabrica') { x.moveTo(-8, 6); x.lineTo(-8, -8); x.lineTo(-5, -8); x.lineTo(-5, -1); x.lineTo(0, -5); x.lineTo(0, -1); x.lineTo(5, -5); x.lineTo(5, -1); x.lineTo(8, -1); x.lineTo(8, 6); x.closePath(); }
  else { x.moveTo(-8, -6); x.quadraticCurveTo(-6, 4, 5, 4); x.closePath(); x.moveTo(-3, 3); x.lineTo(-6, 8); x.lineTo(3, 8); x.lineTo(0, 3); x.closePath(); }
  x.fill();
}
