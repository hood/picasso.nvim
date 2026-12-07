import fs from 'node:fs';
import { SAMPLES } from '../../src/samples/index.ts';
import { themeToPreviewLua } from '../../src/theme/lua.ts';
import { defaultTheme } from '../../src/theme/model.ts';
import { boot } from './harness.ts';
// minimal headless grid: row text + hl ids
const rows: string[][] = [], ids: number[][] = [];
const attrs = new Map<number, Record<string, unknown>>();
let events: string[] = [];
const { client, worker } = await boot((m, params) => {
  if (m !== 'redraw') return;
  for (const [name, ...calls] of params as [string, ...unknown[][]][]) {
    events.push(`${name}x${calls.length}`);
    for (const a of calls) {
      if (name === 'grid_resize') { for (let r = 0; r < (a[2] as number); r++) { rows[r] = Array(a[1] as number).fill(' '); ids[r] = Array(a[1] as number).fill(0); } }
      if (name === 'hl_attr_define') attrs.set(a[0] as number, a[1] as Record<string, unknown>);
      if (name === 'grid_line') { let c = a[2] as number, id = 0; for (const [t, h, rep] of a[3] as [string, number?, number?][]) { if (h !== undefined) id = h; for (let i = 0; i < (rep ?? 1); i++) { rows[a[1] as number][c] = t; ids[a[1] as number][c] = id; c++; } } }
    }
  }
});
await client.request('nvim_ui_attach', 120, 40, { rgb: true, ext_linegrid: true, ext_hlstate: true });
await client.lua(`local src = ...; _G.picasso = assert(loadstring(src, '=picasso.lua'))()`, fs.readFileSync('src/nvim/picasso.lua', 'utf8'));
await client.lua('picasso.setup()');
const probe = async (key: string, needles: string[]) => {
  await client.lua('picasso.load(...)', SAMPLES[key]);
  await new Promise((r) => setTimeout(r, 300));
  const out: string[] = [];
  for (const n of needles) {
    const r = rows.findIndex((row) => row.join('').includes(n));
    if (r < 0) { out.push(`${n}:offscreen`); continue; }
    const c = rows[r].join('').indexOf(n);
    const id = ids[r][c];
    out.push(`${n}:${id}${id ? JSON.stringify(attrs.get(id)) : ''}`);
  }
  console.log(key, out.join('  '));
  return out;
};
// regression: root-tree captures must be painted (32-bit included_ranges bug)
let failed = 0;
for (const [key, needles] of [
  ['lua', ['local M', 'function M', "'ColorScheme'", '-- TODO']],
  ['python', ['def lighten', 'import re', '"bad hex']],
  ['rust', ['pub struct', 'use std']],
] as [string, string[]][]) {
  const out = await probe(key, needles);
  const unpainted = out.filter((o) => /:0$/.test(o));
  if (unpainted.length) { failed++; console.log('FAIL unpainted:', unpainted.join(' ')); }
}
console.log(failed ? 'FAILED' : 'all painted');
await worker.terminate();
process.exit(failed ? 1 : 0);
