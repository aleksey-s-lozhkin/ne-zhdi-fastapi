#!/usr/bin/env node
// Рендер схем в PNG для проверки глазами.
//   node art/maps/render.cjs                 — все схемы в art/maps/ при 1400 px
//   node art/maps/render.cjs tasks           — только tasks.svg
//   node art/maps/render.cjs tasks 900       — ширина 900 px
// resvg: @resvg/resvg-js в /tmp/guide-tools/npm/node_modules (переопределяется RESVG_DIR).
const fs = require('fs');
const path = require('path');

const resvgDir = process.env.RESVG_DIR || '/tmp/guide-tools/npm/node_modules';
const { Resvg } = require(path.join(resvgDir, '@resvg', 'resvg-js'));

const here = __dirname;
const mapDir = path.resolve(here, '../../site/assets/maps');
const names = process.argv[2] ? [process.argv[2]] : ['http-cycle', 'event-loop', 'tasks', 'sync-vs-async', 'blocking-loop', 'request-path', 'pydantic-validation', 'palka-structure', 'db-layer', 'n-plus-one', 'migrations', 'background-vs-queue', 'cache-cycle', 'sse-vs-ws', 'login-flow', 'jwt-anatomy', 'ownership', 'refresh-cycle', 'test-pipeline', 'docker-layers', 'prod-topology'];
const width = parseInt(process.argv[3] || '1400', 10);

for (const name of names) {
  const svg = fs.readFileSync(path.join(mapDir, `${name}.svg`), 'utf8');
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
  const out = path.join(here, width === 1400 ? `${name}.png` : `${name}-${width}.png`);
  fs.writeFileSync(out, png);
  console.log(`${name}.svg → ${path.relative(process.cwd(), out)}  ${width}px  ${(png.length / 1024).toFixed(0)} КБ`);
}
