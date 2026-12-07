// usage: node tsparse.ts <lang> '<code>' ['<code>' ...] -> error nodes per snippet
import { boot } from './harness.ts';
const { client, worker } = await boot();
await client.request('nvim_ui_attach', 80, 24, { rgb: true, ext_linegrid: true });
const [lang, ...snippets] = process.argv.slice(2);
for (const code of snippets) {
  const r = await client.lua(`
    local code, lang = ...
    local p = vim.treesitter.get_string_parser(code, lang, { injections = { [lang] = '' } })
    p:parse(true)
    local errs = {}
    p:for_each_tree(function(t, lt)
      local function walk(n)
        if n:type() == 'ERROR' or n:missing() then local r, c = n:range(); errs[#errs+1] = lt:lang()..' '..(r+1)..':'..c..(n:missing() and ' MISSING '..n:type() or ''); return end
        for ch in n:iter_children() do walk(ch) end
      end
      walk(t:root())
    end)
    return errs`, code.replace(/\\n/g, '\n'), lang);
  console.log(JSON.stringify(r), '<=', code.slice(0, 90));
}
await worker.terminate();
process.exit(0);
