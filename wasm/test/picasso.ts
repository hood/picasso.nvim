// Exercises src/nvim/picasso.lua against nvim.wasm: every sample, every scene.
import fs from 'node:fs';
import { SAMPLES } from '../../src/samples/index.ts';
import { boot } from './harness.ts';

const { client, worker } = await boot();
await client.request('nvim_ui_attach', 120, 40, { rgb: true, ext_linegrid: true, ext_hlstate: true });
const src = fs.readFileSync(new URL('../../src/nvim/picasso.lua', import.meta.url), 'utf8');
await client.lua(`local src = ...; _G.picasso = assert(loadstring(src, '=picasso.lua'))()`, src);
await client.lua('picasso.setup()');
let failed = 0;
const run = async (label: string, code: string, ...args: unknown[]) => {
  const t = performance.now();
  try {
    const r = await client.lua(code, ...args);
    return { r, ms: performance.now() - t };
  } catch (e) {
    failed++;
    console.log(`FAIL ${label}: ${String(e).slice(0, 300)}`);
    return { r: null, ms: 0 };
  }
};
for (const [key, sample] of Object.entries(SAMPLES)) {
  const { ms } = await run(key, 'picasso.load(...)', sample);
  const { r } = await run(`${key} check`, `
    local buf = picasso.state.buf
    local ok, p = pcall(vim.treesitter.get_parser, buf)
    local errs = 0
    if ok and p then p:parse(true); p:for_each_tree(function(t) if t:root():has_error() then errs = errs + 1 end end) end
    return { ts = ok and p ~= nil, errs = errs, diags = #vim.diagnostic.get(buf), lang = ok and p and p:lang() or '-' }`);
  console.log(`${key.padEnd(11)} ${String(Math.round(ms)).padStart(4)}ms ${JSON.stringify(r)}`);
}
await run('load lua', 'picasso.load(...)', SAMPLES.lua);
for (const sc of ['split', 'float', 'fold', 'diff', 'visual', 'message', 'pmenu']) {
  await run(`scene ${sc} on`, 'picasso.set_scene(..., true)', sc);
  await new Promise((r) => setTimeout(r, 50));
  const { r } = await run(`scene ${sc} state`, 'return { wins = #vim.api.nvim_tabpage_list_wins(0), mode = vim.api.nvim_get_mode().mode, pum = vim.fn.pumvisible() }');
  await run(`scene ${sc} off`, 'picasso.set_scene(..., false)', sc);
  console.log(`scene ${sc.padEnd(8)} ${JSON.stringify(r)}`);
}
const { r: cat } = await run('catalog', 'return picasso.catalog()');
console.log('catalog', (cat as string[]).length, (cat as string[]).filter((n) => n.startsWith('@')).length, 'captures/@groups');
const { r: insp } = await run('inspect', 'return picasso.inspect(...)', 2, 10);
console.log('inspect(2,10)', JSON.stringify(insp));
const { r: chain } = await run('chain', 'return picasso.chain(...)', '@keyword.return.lua');
console.log('chain', JSON.stringify(chain));
console.log(failed ? `${failed} FAILED` : 'all ok');
await worker.terminate();
process.exit(failed ? 1 : 0);
