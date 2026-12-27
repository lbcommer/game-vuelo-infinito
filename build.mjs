// Empaqueta src/ en dos archivos autónomos:
//   index.html       página completa, para abrir o servir tal cual
//   dist/vuelo.html  el mismo juego sin doctype, para publicarlo como artefacto de Claude
import { build } from 'esbuild';
import fs from 'node:fs';

const js = await build({ entryPoints: ['src/main.js'], bundle: true, minify: !process.argv.includes('dev'), format: 'esm', write: false, target: 'es2022' });
const font = w => `@font-face{font-family:"Saira Semi Condensed";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(`node_modules/@fontsource/saira-semi-condensed/files/saira-semi-condensed-latin-${w}-normal.woff2`).toString('base64')}) format("woff2")}`;
const page = fs.readFileSync('src/index.html', 'utf8')
  .replace('/*FONT*/', () => font(500) + font(600))
  .replace('/*JS*/', () => js.outputFiles[0].text.replace(/<\/script/g, '<\\/script'));

fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/vuelo.html', page);
fs.writeFileSync('index.html', `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="icon" href="favicon.svg" type="image/svg+xml"><link rel="icon" href="favicon-32.png" sizes="32x32" type="image/png"><link rel="apple-touch-icon" href="apple-touch-icon.png"><meta name="theme-color" content="#0d0b0a">\n${page}`);
console.log(`index.html: ${Math.round(page.length / 1e3)} KB`);
