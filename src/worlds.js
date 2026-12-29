// Un mundo es solo este objeto. PRIMERO está hecho a mano; makeWorld() produce otros iguales a partir de una semilla.
// bias: peso de dunas, cañón, montaña y selva · rel: altura de cada relieve · volc: la montaña es volcánica · lava, crater, dry (sin mares), ice (agua helada en lo frío), snow, life (vegetación)
// sky: cuánto llueve, truena, sopla la arena o cae ceniza · skies: tiempos posibles · aurora: auroras en las noches frías
const BASE = {
  rel: [1, 1, 1, 1], volc: 0, lava: 0, crater: 0, dry: 0, ice: 0, snow: 1, life: 1, aurora: 0, stone: [.30, .20, .14], bounce: [.36, .23, .15], mesaA: [.46, .17, .085], mesaB: [.66, .36, .20],
  dustC: [.62, .36, .22], dustM: [.42, .36, .30], sky: { agua: 1, rayos: 1, arena: 1, ceniza: 0 }, skies: ['despejado', 'nublado', 'lluvia', 'tormenta', 'arcoiris', 'arena'], zones: {},
};
export const WORLDS = {
  primero: {
    ...BASE, name: 'Mundo original', kind: 'varios', seed: 20261227, bias: [0.16, 0.12, 0.0, -0.06], cold: -0.06, lat: 0.62,
    haze: 0.85, dust: 1.0, clouds: 0.46, turb: 1.25, ray: [5.8e-6, 13.5e-6, 33.1e-6],
    sandA: [0.50, 0.275, 0.135], sandB: [0.66, 0.42, 0.235], rock: [0.205, 0.180, 0.160],
    leafA: [0.013, 0.030, 0.010], leafB: [0.058, 0.082, 0.022], water: [0.012, 0.050, 0.048],
    strata: [[.46, .17, .08], [.52, .23, .11], [.60, .33, .18], [.40, .13, .07], [.66, .44, .28], [.50, .20, .10], [.35, .14, .10], [.58, .28, .14]],
    start: { x: 0, z: 0, agl: 160, yaw: 0, pitch: 0, roll: 0, speed: 150 },
  },
};

// ---------- semillas: cualquier texto o número vale; mayúsculas y espacios sobrantes no cuentan
export const cleanSeed = s => String(s ?? '').normalize('NFC').trim().toUpperCase().replace(/\s+/g, ' ').slice(0, 24);
export const newSeed = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); // sin I, O, 0 ni 1, que se confunden
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); h = Math.imul(h ^ h >>> 15, 2246822519); h = Math.imul(h ^ h >>> 13, 3266489917); return (h ^ h >>> 16) >>> 0; };
const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---------- paisajes y con qué se mezclan sin perder el sentido
const NAMES = {
  desierto: { '': 'Desierto', montana: 'Desierto y montañas', nieve: 'Desierto helado' },
  montana: { '': 'Montañas', desierto: 'Montañas áridas', selva: 'Montañas y selva', nieve: 'Montañas nevadas' },
  nieve: { '': 'Mundo helado', montana: 'Cordillera helada', volcan: 'Hielo y fuego' },
  volcan: { '': 'Tierra volcánica', desierto: 'Volcanes y arena negra', selva: 'Volcanes y selva' },
  selva: { '': 'Selva', montana: 'Selva y montañas', volcan: 'Selva volcánica' },
  marte: { '': 'Paisaje marciano', volcan: 'Marte volcánico', nieve: 'Marte helado' },
  varios: { '': 'Mundo de contrastes' },
};
const NO = -9; // peso que descarta un relieve
const BIAS = { desierto: [.42, .30, -.45, NO], montana: [-.45, -.30, .62, -.30], nieve: [-.05, -.15, .40, NO], volcan: [-.10, -.45, .55, NO], selva: [NO, -.40, -.45, .65], marte: [.35, .28, -.35, NO], varios: [.10, .10, .06, .02] };
const SANDS = [[[.50, .275, .135], [.66, .42, .235]], [[.56, .40, .25], [.74, .60, .42]], [[.46, .20, .09], [.60, .31, .15]], [[.60, .52, .41], [.78, .71, .60]], [[.45, .33, .17], [.62, .48, .27]]];
const LEAVES = [[[.013, .030, .010], [.058, .082, .022]], [[.010, .034, .016], [.036, .088, .034]], [[.022, .032, .008], [.090, .090, .020]]];

export function makeWorld(text) {
  const code = cleanSeed(text), seed = hash(code), r = rng(seed), R = (a, b) => a + r() * (b - a), pick = a => a[Math.floor(r() * a.length)], mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), mul = (a, k) => a.map(v => Math.min(.92, v * k));
  const kind = pick(['desierto', 'montana', 'nieve', 'volcan', 'selva', 'marte', 'desierto', 'montana', 'nieve', 'volcan', 'selva', 'marte', 'varios']), alt = r() < .4 ? '' : pick(Object.keys(NAMES[kind])), is = k => kind === k || alt === k;
  const mars = is('marte'), volc = is('volcan'), ice = is('nieve'), jungle = is('selva'), bias = [...BIAS[kind]];
  if (alt === 'montana') bias[2] = kind === 'desierto' ? .24 : .34; if (alt === 'desierto') bias[0] = bias[1] = kind === 'volcan' ? .22 : .30; if (alt === 'selva') bias[3] = .48; if (alt === 'volcan') bias[2] = kind === 'selva' ? .42 : .50;
  bias.forEach((b, i) => { const j = R(-.09, .09); if (b > NO) bias[i] = b + j; });
  // frío: todo el mundo, a zonas o nada
  const cold = kind === 'nieve' ? R(.75, 1) : ice ? R(.16, .30) : kind === 'varios' ? R(-.12, .04) : kind === 'montana' && !alt ? R(-.22, -.05) : -2;
  // paleta
  const [s0, s1] = pick(SANDS), k = R(.88, 1.12); let sandA = mul(s0, k), sandB = mul(s1, k), rock = mix([.205, .18, .16], pick([[.23, .19, .15], [.16, .165, .175], [.25, .22, .19]]), r()), stone = [.30, .20, .14], strata = WORLDS.primero.strata.map(c => mix(c, mul(sandA, .95), R(.1, .45)));
  if (volc && !mars) { const b = R(.85, 1.15); sandA = mul([.058, .052, .050], b); sandB = mul([.115, .102, .096], b); if (kind === 'selva' || alt === 'selva') sandB = mul(sandB, 1.25); rock = mul([.074, .066, .063], b); stone = [.070, .062, .060]; strata = [[.10, .085, .08], [.15, .10, .085], [.07, .062, .06], [.20, .11, .08], [.12, .10, .095], [.055, .05, .05]]; }
  if (mars) { const t = r(); sandA = mix([.40, .165, .070], [.46, .22, .115], t); sandB = mix([.56, .27, .125], [.62, .34, .19], t); rock = mix([.20, .105, .070], [.17, .115, .095], r()); stone = [.24, .12, .075]; strata = [[.38, .15, .07], [.46, .21, .11], [.30, .11, .06], [.54, .29, .17], [.42, .17, .08], [.25, .10, .07]]; }
  const leaf = pick(LEAVES), lum = c => c[0] + c[1] + c[2], order = [...strata].sort((a, b) => lum(a) - lum(b)), pale = kind === 'nieve' && !volc;
  if (pale) { rock = mix(rock, [.17, .18, .20], .7); }
  const agua = mars ? 0 : { desierto: .45, montana: 1, nieve: 1.15, volcan: .5, selva: 1.2, varios: 1 }[kind] + (alt === 'selva' ? .4 : 0), arena = mars ? 1.7 : volc || jungle || kind === 'nieve' ? 0 : { desierto: 1.4, montana: alt === 'desierto' ? 1 : 0, varios: 1 }[kind] || 0, ceniza = volc && !mars ? 1 : 0;
  return {
    ...BASE, code, seed, kind, alt, name: NAMES[kind][alt], bias, cold,
    rel: [R(.75, 1.45), R(.75, 1.3), kind === 'montana' || kind === 'nieve' ? R(1, 1.35) : R(.8, 1.1), R(.75, 1.3)], volc: +volc, lava: ceniza, crater: mars ? R(.75, 1.1) : 0, dry: +(mars || kind === 'desierto' && r() < .5 || kind === 'volcan' && !alt), ice: +(ice && !mars), snow: mars || volc ? +ice : 1, life: mars ? 0 : kind === 'desierto' ? .35 : volc && !jungle ? .25 : kind === 'nieve' ? .7 : 1, aurora: ice && !mars ? R(.7, 1) : 0,
    lat: kind === 'nieve' ? R(.8, 1.02) : R(.35, .85), haze: mars ? R(.9, 1.3) : jungle ? R(.9, 1.2) : ice ? R(.6, .85) : volc ? R(1, 1.35) : R(.75, 1.05), dust: mars ? R(1.6, 2.4) : kind === 'desierto' || volc ? R(1, 1.6) : R(.6, 1), clouds: mars ? R(.16, .28) : kind === 'desierto' ? R(.28, .46) : jungle ? R(.46, .55) : R(.38, .54), turb: mars ? R(1.7, 2.3) : volc ? R(1.5, 2.2) : R(.8, 1.5),
    ray: mars ? [12.4e-6, 9.4e-6, 6.7e-6] : WORLDS.primero.ray, // en Marte el polvo dispersa el rojo: cielo ocre de día y azul alrededor del ocaso
    sandA, sandB, rock, stone, strata, mesaA: order[0].map(v => v * 1.1), mesaB: order[order.length - 1], bounce: mix(sandA, sandB, .5).map(v => v * .64), dustC: mix(sandA, sandB, .7), dustM: volc && !mars ? [.20, .185, .175] : mars ? [.50, .27, .15] : BASE.dustM,
    leafA: leaf[0], leafB: mul(leaf[1], R(.85, 1.15)), water: jungle ? [.016, .055, .042] : mix([.010, .045, .055], [.012, .070, .075], r()),
    sky: { agua, rayos: kind === 'desierto' ? 1.3 : 1, arena, ceniza },
    skies: ['despejado', ...(agua ? ['nublado', 'lluvia', 'tormenta'] : []), ...(agua && kind !== 'nieve' ? ['arcoiris'] : []), ...(arena ? ['arena'] : []), ...(ceniza ? ['ceniza'] : [])],
    zones: mars ? { warm: ['Dunas marcianas', 'Valles marcianos', volc ? 'Volcanes dormidos' : 'Cumbres marcianas', ''], cold: ['Llanura helada', 'Valles helados', volc ? 'Volcanes helados' : 'Cumbres heladas', ''] } : volc ? { warm: ['Arenas negras', 'Cañones', 'Volcanes', 'Selva'], cold: ['Llanura helada', 'Cañones nevados', 'Volcanes nevados', 'Bosque nevado'] } : {},
    hour: r() < .5 ? R(8, 10.5) : R(15, 17.6),
  };
}

// Dónde empezar: delante de lo más vistoso que haya cerca del origen. scan: muestra de 256×256 puntos del mundo
export function findStart(w, { N, tx, x0, z0, b }) {
  const at = (i, j) => { const o = (Math.max(0, Math.min(N - 1, j)) * N + Math.max(0, Math.min(N - 1, i))) * 4, p = b[o + 2]; return { h: Math.max(0, b[o]), lava: w.lava ? (b[o + 1] - .5) / 2 : 0, wet: b[o] < 0, C: p % 256 / 255, M: Math.floor(p / 256) % 256 / 255, J: Math.floor(p / 65536) / 255, cold: b[o + 3] }; };
  let best = -1e9, f = null; const m = Math.round(3200 / tx), E = m + 6;
  for (let j = E; j < N - E; j += 2) for (let i = E; i < N - E; i += 2) {
    const a = at(i, j); let lo = 1e9; for (const [x, y] of [[4, 0], [-4, 0], [0, 4], [0, -4], [8, 8], [-8, -8]]) lo = Math.min(lo, at(i + x, j + y).h); const rise = Math.min(1, (a.h - lo) / 500);
    const v = { desierto: .8 * a.C + rise, montana: a.h / 900 * a.M + rise, nieve: a.h / 900 + rise + a.cold, volcan: (a.lava > .5 ? 1.2 : 0) + a.h / 800 * a.M, selva: a.J + rise * (.4 + a.J), marte: rise + .5 * a.C + (w.volc ? a.h / 900 * a.M : 0), varios: rise + .4 * a.C + .4 * a.J }[w.kind] + (w.alt === 'volcan' && a.lava > .5 ? 1 : 0);
    const s = v - Math.hypot(i - N / 2, j - N / 2) * tx / 26000; if (s > best) { best = s; f = { i, j }; }
  }
  let low = 1e9, out = null; for (let k = 0; k < 24; k++) { const t = k / 24 * 6.2832, dx = Math.cos(t), dz = Math.sin(t); let top = 0; for (let q = 2; q <= 5; q++) top = Math.max(top, at(Math.round(f.i + dx * m * q / 4), Math.round(f.j + dz * m * q / 4)).h); const e = at(Math.round(f.i + dx * m), Math.round(f.j + dz * m)), c = top + (w.kind === 'selva' ? (1 - e.J) * 400 : 0); if (c < low) { low = c; out = { x: x0 + (f.i + dx * m) * tx, z: z0 + (f.j + dz * m) * tx, yaw: Math.atan2(dx, dz) }; } }
  return { ...out, agl: 190, pitch: 0, roll: 0, speed: 150 };
}
