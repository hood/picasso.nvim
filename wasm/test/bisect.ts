// usage: node bisect.ts <sampleKey> -> lines whose removal fixes the parse
import { SAMPLES } from '../../src/samples/index.ts';
import { boot } from './harness.ts';
const { client, worker } = await boot();
await client.request('nvim_ui_attach', 80, 24, { rgb: true, ext_linegrid: true });
for (const key of process.argv.slice(2)) {
  const r = await client.lua(`
    local text, ft = ...
    local lang = vim.treesitter.language.get_lang(ft) or ft
    local lines = vim.split(text, '\\n')
    local function bad(ls) return vim.treesitter.get_string_parser(table.concat(ls, '\\n'), lang):parse()[1]:root():has_error() end
    local culprits = {}
    for i = 1, #lines do
      local l = vim.deepcopy(lines); table.remove(l, i)
      if not bad(l) then culprits[#culprits+1] = i .. ': ' .. lines[i] end
    end
    return { lang = lang, bad = bad(lines), culprits = culprits }`, SAMPLES[key].text, SAMPLES[key].ft);
  console.log(key, JSON.stringify(r, null, 1));
}
await worker.terminate();
process.exit(0);
