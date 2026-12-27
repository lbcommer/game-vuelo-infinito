// Un mundo es solo este objeto. El futuro generador de mundos producirá objetos como este.
export const WORLDS = {
  primero: {
    name: 'Primer mundo', seed: 20261227, bias: [0.16, 0.12, 0.0, -0.06], cold: -0.06, lat: 0.62,
    haze: 0.85, dust: 1.0, clouds: 0.46, turb: 1.25, ray: [5.8e-6, 13.5e-6, 33.1e-6],
    sandA: [0.50, 0.275, 0.135], sandB: [0.66, 0.42, 0.235], rock: [0.205, 0.180, 0.160],
    leafA: [0.013, 0.030, 0.010], leafB: [0.058, 0.082, 0.022], water: [0.012, 0.050, 0.048],
    strata: [[.46, .17, .08], [.52, .23, .11], [.60, .33, .18], [.40, .13, .07], [.66, .44, .28], [.50, .20, .10], [.35, .14, .10], [.58, .28, .14]],
    start: { x: 0, z: 0, agl: 160, yaw: 0, pitch: 0, roll: 0, speed: 150 },
  },
};
