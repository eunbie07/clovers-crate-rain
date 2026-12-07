// Prints the inline-SVG crest symbols (tile-blue/red/gold/green) drawn from src/client/charges.ts,
// and with --write replaces them in src/client/game.html and src/client/splash.html.
// Run: node --experimental-strip-types --no-warnings=ExperimentalWarning tools/crest-sprites.ts [--write]

import { readFileSync, writeFileSync } from 'node:fs';
import {
  CHARGES,
  FIELDS,
  chargeSvg,
  tileLayout,
} from '../src/client/charges.ts';

const IDS = ['tile-blue', 'tile-red', 'tile-gold', 'tile-green'];
const r1 = (v: number): string => String(Math.round(v * 100) / 100);

const symbols = IDS.map((id, i) => {
  const f = FIELDS[i];
  const c = CHARGES[i];
  if (!f || !c) throw new Error(`missing crest ${i}`);
  // Same seed as variant 0 of the Phaser texture, so the start card shows the board's tile.
  const t = tileLayout(i * 101 + 1);
  const deg = (t.rot * 180) / Math.PI;
  return [
    `      <symbol id="${id}" viewBox="0 0 128 128">`,
    `        <path d="${t.lip}" fill="${f.dark}" />`,
    `        <path d="${t.face}" fill="${f.base}" />`,
    `        <g transform="translate(${r1(t.dx)} ${r1(t.dy)}) rotate(${r1(deg)} 64 64)">${chargeSvg(c, f.base)}</g>`,
    `      </symbol>`,
  ].join('\n');
}).join('\n');

if (process.argv.includes('--write')) {
  for (const file of ['src/client/game.html', 'src/client/splash.html']) {
    const html = readFileSync(file, 'utf8');
    const out = html.replace(
      / *<symbol id="tile-blue"[\s\S]*?<symbol id="tile-green"[\s\S]*?<\/symbol>/,
      symbols
    );
    if (out === html) throw new Error(`no crest symbols found in ${file}`);
    writeFileSync(file, out);
    console.log(`updated ${file}`);
  }
} else console.log(symbols);
