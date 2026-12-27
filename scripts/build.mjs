import { readFileSync, writeFileSync } from 'node:fs';

const path = name => new URL('../' + name, import.meta.url);
const read = name => readFileSync(path(name), 'utf8').replace(/\r\n/g, '\n');
const core = read('src/core.mjs').replace(/^export /gm, '');
const app = read('src/app.mjs').replace(/^import .* from '\.\/core\.mjs';\n/, '');
const demo = JSON.stringify(JSON.parse(read('examples/studio.json'))).replaceAll('<', '\\u003c');
const html = read('src/index.html')
  .replace('/* STYLES */', () => read('src/style.css'))
  .replace('/* CORE */', () => core)
  .replace('/* EXAMPLE */', () => demo)
  .replace('/* APP */', () => app);
if (process.argv.includes('--check')) {
  if (html !== read('RecutMap.html')) throw new Error('Run npm run build and commit RecutMap.html');
} else {
  writeFileSync(path('RecutMap.html'), html);
}
