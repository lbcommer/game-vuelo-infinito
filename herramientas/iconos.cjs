// Genera favicon.svg, favicon-32.png y apple-touch-icon.png. Uso: node herramientas/iconos.cjs (requiere Playwright)
const { chromium } = require('playwright'), fs = require('fs');
// silueta de la nave vista desde arriba, simplificada para que se lea a 16 px
const half = [[0, -27], [2.6, -13], [4.2, -5], [21, 15], [20.2, 19.5], [9.5, 13], [7.6, 17.5], [4, 17.5], [2.6, 14.5], [0, 15.5]];
const poly = (pts, s = 1) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * s).toFixed(1)} ${y}`).join('') ;
const hull = poly(half) + [...half].reverse().slice(1, -1).map(([x, y]) => `L${-x} ${y}`).join('') + 'Z';
const tip = s => `<path d="M${13.6 * s} 6.2L${21 * s} 15L${20.2 * s} 19.5L${12.4 * s} 14.8Z" fill="#c8431a"/>`;
const svg = r => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f5f86"/><stop offset=".62" stop-color="#f3a24e"/></linearGradient>
<linearGradient id="d" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b4541d"/><stop offset="1" stop-color="#5e2510"/></linearGradient>
<clipPath id="c"><rect width="64" height="64" rx="${r}"/></clipPath></defs>
<g clip-path="url(#c)"><rect width="64" height="64" fill="url(#s)"/><circle cx="17" cy="35" r="9" fill="#ffe9b8"/>
<path d="M0 44C14 34 25 37 36 44S56 50 64 41V64H0Z" fill="url(#d)"/><path d="M0 44C14 34 25 37 36 44C24 42 12 46 0 54Z" fill="#e58a3c"/>
<g transform="translate(33.5 32.5) rotate(38)"><path d="${hull}" transform="translate(-1.6 3.4)" fill="#3a150a" opacity=".45"/>
<path d="${hull}" fill="#fff8ec"/><path d="M0 -27L0 15.5L2.6 14.5L4 17.5L7.6 17.5L9.5 13L20.2 19.5L21 15L4.2 -5L2.6 -13Z" fill="#d9cdbb"/>${tip(1)}${tip(-1)}
<path d="M0 -12C2 -8 2 -1 0 3C-2 -1 -2 -8 0 -12Z" fill="#14171c"/><path d="M4 17.5H7.6L5.8 24ZM-4 17.5H-7.6L-5.8 24Z" fill="#7fd6ff"/></g></g></svg>`;
(async () => {
  fs.writeFileSync('favicon.svg', svg(13));
  const b = await chromium.launch(), p = await b.newPage();
  for (const [f, n, r] of [['favicon-32.png', 32, 13], ['apple-touch-icon.png', 180, 0]]) { // iOS redondea las esquinas por su cuenta
    await p.setViewportSize({ width: n, height: n });
    await p.setContent(`<style>body{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${svg(r)}`);
    await p.screenshot({ path: f, omitBackground: true });
  }
  // hoja de revisión a varios tamaños
  fs.mkdirSync('dist', { recursive: true }); await p.setViewportSize({ width: 760, height: 300 });
  await p.setContent(`<style>body{margin:0;display:flex;height:300px}div{flex:1;display:flex;gap:18px;align-items:center;justify-content:center}</style>${['#fff', '#202124'].map(c => `<div style="background:${c}">${[180, 64, 32, 16].map(n => `<span style="width:${n}px;height:${n}px;flex:none">${svg(13)}</span>`).join('')}</div>`).join('')}`);
  await p.screenshot({ path: 'dist/iconos.png' }); await b.close();
})();
