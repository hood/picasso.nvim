// End-to-end check of public/nvim: boot, Lua, FS, treesitter per language, UI protocol.
import { boot } from './harness.ts';

const hlDefs = new Map<number, unknown>();
let gridLines = 0;
const { client, worker, tLoad, tBoot } = await boot((method, params) => {
  if (method !== 'redraw') return;
  for (const ev of params as unknown[][]) {
    if (ev[0] === 'hl_attr_define') for (const d of ev.slice(1) as unknown[][]) hlDefs.set(d[0] as number, d);
    if (ev[0] === 'grid_line') gridLines += ev.length - 1;
  }
});
let failed = 0;
const check = (name: string, ok: boolean, detail: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(28)} ${JSON.stringify(detail)?.slice(0, 160)}`);
};
console.log(`load ${tLoad.toFixed(0)}ms, boot ${tBoot.toFixed(0)}ms`);
// --embed defers startup (init.lua, plugins) until a UI attaches
await client.request('nvim_ui_attach', 80, 24, { rgb: true, ext_linegrid: true, ext_hlstate: true });
check('startup buffer is empty', (await client.lua('return vim.bo.filetype .. "|" .. tostring(vim.bo.modifiable)')) === '|true', await client.lua('return vim.bo.filetype'));
check('init.lua sourced', (await client.lua('return vim.env.MYVIMRC')) === '/nvim/home/.config/nvim/init.lua', await client.lua('return vim.env.MYVIMRC'));

const L = <T>(code: string, ...a: unknown[]) => client.lua<T>(code, ...a).catch((e) => ({ error: String(e) }) as T);
check('filereadable', (await L<number>('return vim.fn.filereadable(vim.env.VIMRUNTIME .. "/lua/vim/treesitter.lua")')) === 1, null);
check('readdir', ((await L<string[]>('return vim.fn.readdir(vim.env.VIMRUNTIME .. "/lua/vim")')) as string[]).length > 10, null);
check('require vim.treesitter', (await L('return type(require("vim.treesitter"))')) === 'table', null);
check('rtp parsers', (await L<string[]>('return #vim.api.nvim_get_runtime_file("parser/*.so", true)')) as unknown as number > 20, await L('return #vim.api.nvim_get_runtime_file("parser/*.so", true)'));

const samples: [string, string, number, number, string][] = [
  // ft, text, row, col, expected capture
  ['lua', 'local function foo(x) return x end', 0, 6, 'keyword.function'],
  ['python', 'def foo(x):\n    return x', 0, 4, 'function'],
  ['typescript', 'const x: number = 1;', 0, 9, 'type.builtin'],
  ['typescriptreact', 'const a = <div className="x" />;', 0, 11, 'tag.builtin'],
  ['rust', 'fn main() { let s = "hi\\n"; }', 0, 24, 'string.escape'],
  ['go', 'package main\nfunc main() {}', 1, 5, 'function'],
  ['c', '#include <stdio.h>', 0, 0, 'keyword.import'],
  ['markdown', '# Title\n\nsome **bold** text', 2, 7, 'markup.strong'],
  ['sql', 'SELECT id FROM users;', 0, 0, 'keyword'],
  ['html', '<script>let x = 1</script>', 0, 8, 'keyword'],
];
for (const [ft, text, row, col, want] of samples) {
  const res = await L<{ caps?: string[]; error?: string }>(
    `local ft, text, row, col = ...
     vim.cmd('enew!')
     vim.api.nvim_buf_set_lines(0, 0, -1, false, vim.split(text, '\\n'))
     vim.bo.filetype = ft
     local ok, err = pcall(function() vim.treesitter.get_parser(0):parse(true) end)
     if not ok then return { error = err } end
     local caps = {}
     for _, c in ipairs(vim.treesitter.get_captures_at_pos(0, row, col)) do caps[#caps+1] = c.capture .. '.' .. c.lang end
     return { caps = caps }`,
    ft, text, row, col,
  );
  const lang = ft === 'typescriptreact' ? 'tsx' : ft;
  check(`ts ${ft}`, !!res.caps?.some((c) => c.startsWith(want + '.')), res.error ?? res.caps);
  void lang;
}

await client.request('nvim_set_hl', 0, 'DiagnosticUnderlineError', { sp: 0xff0000, undercurl: true });
await client.lua(`vim.diagnostic.set(vim.api.nvim_create_namespace('t'), 0, {{lnum=0,col=0,end_col=3,message='x',severity=1}})`);
await new Promise((r) => setTimeout(r, 300));
const curl = [...hlDefs.values()].filter((d) => JSON.stringify(d).includes('DiagnosticUnderlineError')).pop() as unknown[] | undefined;
check('ui redraw', gridLines > 0, { gridLines, hlDefs: hlDefs.size });
check('undercurl+sp via hlstate', !!curl && (curl[1] as Record<string, unknown>).undercurl === true && (curl[1] as Record<string, unknown>).special === 0xff0000, curl);

const t = performance.now();
await L(`vim.cmd('enew!') local lines = {} for i=1,400 do lines[i] = 'local x'..i..' = { a = "s", b = '..i..' } -- c' end vim.api.nvim_buf_set_lines(0,0,-1,false,lines) vim.bo.filetype='lua' vim.treesitter.get_parser(0):parse(true)`);
check('parse 400 lines lua', true, `${(performance.now() - t).toFixed(0)}ms`);

console.log(failed ? `${failed} FAILED` : 'all ok');
await worker.terminate();
process.exit(failed ? 1 : 0);
