-- Helpers the web app calls over RPC (loaded as _G.picasso).
-- Everything here only arranges state (buffers, windows, options) so that
-- nvim itself renders the highlight groups being designed.
local M = {}
local api = vim.api
local ns = api.nvim_create_namespace('picasso')

M.state = { buf = nil, scenes = {}, sample = nil }

local EXT = {
  lua = 'lua', typescript = 'ts', typescriptreact = 'tsx', javascript = 'js', python = 'py',
  rust = 'rs', go = 'go', c = 'c', cpp = 'cpp', java = 'java', ruby = 'rb', bash = 'sh',
  json = 'json', yaml = 'yaml', toml = 'toml', html = 'html', css = 'css', markdown = 'md',
  sql = 'sql', zig = 'zig', haskell = 'hs', kotlin = 'kt', scala = 'scala', php = 'php',
  vim = 'vim', query = 'scm', diff = 'diff', help = 'txt',
}

function M.setup()
  vim.treesitter.language.register('php_only', 'php')
  local o = vim.o
  o.termguicolors = true
  o.number = true
  o.cursorline = true
  o.signcolumn = 'yes'
  o.colorcolumn = '80'
  o.list = true
  o.listchars = 'tab:» ,trail:·,nbsp:␣,extends:›,precedes:‹'
  o.laststatus = 2
  o.showtabline = 2
  o.hlsearch = true
  o.wrap = false
  o.mouse = 'a'
  o.shortmess = o.shortmess .. 'I'
  o.completeopt = 'menuone,noinsert'
  vim.diagnostic.config({ virtual_text = true, signs = true, underline = true, severity_sort = true })
  -- second tab so TabLine (inactive) shows next to TabLineSel
  vim.cmd('tabnew')
  api.nvim_buf_set_name(0, 'README.md')
  vim.bo.buftype = 'nofile'
  vim.cmd('tabprevious')
end

local function find(lines, needle)
  for i, l in ipairs(lines) do
    local c = l:find(needle, 1, true)
    if c then return i - 1, c - 1 end
  end
end

---@param sample { ft: string, text: string, search?: string, diagnostics?: table[] }
function M.load(sample)
  M.reset_scenes()
  local buf = M.state.buf
  if not (buf and api.nvim_buf_is_valid(buf)) then
    buf = api.nvim_get_current_buf()
    M.state.buf = buf
  end
  api.nvim_win_set_buf(0, buf)
  local lines = vim.split(sample.text, '\n', { plain = true })
  if lines[#lines] == '' then table.remove(lines) end
  vim.bo[buf].modifiable = true
  api.nvim_buf_set_lines(buf, 0, -1, false, lines)
  pcall(api.nvim_buf_set_name, buf, 'sample.' .. (EXT[sample.ft] or sample.ft))
  vim.bo[buf].buftype = 'nofile'
  vim.bo[buf].filetype = sample.ft
  vim.bo[buf].modified = false
  M.state.sample = sample

  vim.diagnostic.reset(ns, buf)
  local diags = {}
  for _, d in ipairs(sample.diagnostics or {}) do
    local lnum, col = find(lines, d.at)
    if lnum then
      diags[#diags + 1] = { lnum = lnum, col = col, end_col = col + #d.at, severity = d.severity, message = d.message, source = 'picasso' }
    end
  end
  vim.diagnostic.set(ns, buf, diags)

  if sample.search and sample.search ~= '' then
    vim.fn.setreg('/', '\\<' .. sample.search .. '\\>')
    vim.v.hlsearch = 1
    local lnum, col = find(lines, sample.search)
    if lnum then api.nvim_win_set_cursor(0, { lnum + 1, col }) end
  else
    vim.cmd('nohlsearch')
    api.nvim_win_set_cursor(0, { 1, 0 })
  end
  vim.cmd('normal! zz')
end

-- Scenes ---------------------------------------------------------------------

local scenes = {}

scenes.split = {
  on = function()
    local cur = api.nvim_get_current_win()
    vim.cmd('rightbelow 44vsplit')
    api.nvim_win_set_cursor(0, { math.min(12, api.nvim_buf_line_count(0)), 0 })
    vim.cmd('normal! zt')
    api.nvim_set_current_win(cur)
  end,
  off = function()
    for _, w in ipairs(api.nvim_tabpage_list_wins(0)) do
      if w ~= api.nvim_get_current_win() and api.nvim_win_get_config(w).relative == '' then pcall(api.nvim_win_close, w, true) end
    end
  end,
}

scenes.float = {
  on = function()
    local b = api.nvim_create_buf(false, true)
    api.nvim_buf_set_lines(b, 0, -1, false, {
      '```lua',
      'function M.names(opts: table?): string[]',
      '```',
      '',
      'Returns palette color **names**, sorted.',
      '',
      '- `opts.prefix` prepended to each name',
      '- see `:help nvim_set_hl()`',
    })
    vim.bo[b].filetype = 'markdown'
    local w = api.nvim_open_win(b, false, {
      relative = 'editor', anchor = 'NE', row = 2, col = vim.o.columns - 2, width = 46, height = 8,
      border = 'rounded', title = ' Hover ', title_pos = 'center', footer = ' K ', footer_pos = 'right',
      style = 'minimal',
    })
    vim.wo[w].conceallevel = 2
    M.state.float = w
  end,
  off = function()
    if M.state.float and api.nvim_win_is_valid(M.state.float) then api.nvim_win_close(M.state.float, true) end
  end,
}

local COMPLETIONS = {
  { word = 'colors', kind = 'Field', menu = '[LSP]' },
  { word = 'colorscheme', kind = 'Function', menu = '[LSP] vim.cmd' },
  { word = 'colorcolumn', kind = 'Option', menu = '[opt]' },
  { word = 'color_name', kind = 'Variable', menu = '[buf]' },
  { word = 'ColorScheme', kind = 'Event', menu = '[autocmd]' },
  { word = 'collect', kind = 'Method', menu = '[LSP]' },
  { word = 'column', kind = 'Field', menu = '[buf]' },
  { word = 'cols', kind = 'Variable', menu = '[buf]' },
  { word = 'coloured', kind = 'Text', menu = '[spell]' },
  { word = 'colour', kind = 'Text', menu = '[spell]' },
  { word = 'comment', kind = 'Keyword', menu = '[ts]' },
  { word = 'compose', kind = 'Function', menu = '[LSP]' },
}

function M.complete(findstart, base)
  if findstart == 1 then
    local line, col = api.nvim_get_current_line(), vim.fn.col('.') - 1
    while col > 0 and line:sub(col, col):match('[%w_]') do col = col - 1 end
    return col
  end
  return vim.tbl_filter(function(it) return vim.startswith(it.word:lower(), base:lower()) end, COMPLETIONS)
end

-- Driven through the input queue (not complete()), so nvim is really in
-- insert mode when the menu opens. Errors in scheduled code would raise a
-- hit-enter prompt, which defers every RPC request until it's dismissed.
scenes.pmenu = {
  on = function()
    vim.bo.completefunc = 'v:lua.picasso.complete'
    api.nvim_feedkeys(api.nvim_replace_termcodes('A co<C-x><C-u>', true, false, true), 'n', false)
  end,
  off = function()
    api.nvim_feedkeys(api.nvim_replace_termcodes('<C-e><Esc>u', true, false, true), 'n', false)
  end,
}

scenes.visual = {
  on = function() vim.cmd('normal! 0vjj$h') end,
  off = function() api.nvim_feedkeys(api.nvim_replace_termcodes('<Esc>', true, false, true), 'n', false) end,
}

scenes.fold = {
  on = function()
    vim.wo.foldcolumn = '1'
    local row = api.nvim_win_get_cursor(0)[1]
    local last = api.nvim_buf_line_count(0)
    local s = math.min(row + 3, last - 1)
    vim.cmd(('%d,%dfold'):format(s, math.min(s + 4, last)))
  end,
  off = function()
    vim.cmd('normal! zE')
    vim.wo.foldcolumn = '0'
  end,
}

scenes.diff = {
  on = function()
    local lines = api.nvim_buf_get_lines(M.state.buf, 0, -1, false)
    local other = vim.deepcopy(lines)
    -- changed line, deleted line, added lines
    if #other > 6 then other[4] = other[4]:gsub('%a+', string.upper, 1) end
    if #other > 10 then table.remove(other, 9) end
    table.insert(other, math.min(14, #other), '-- added in the other version')
    table.insert(other, math.min(15, #other), '')
    local cur = api.nvim_get_current_win()
    vim.cmd('rightbelow vnew')
    vim.bo.buftype = 'nofile'
    api.nvim_buf_set_lines(0, 0, -1, false, other)
    vim.bo.filetype = vim.bo[M.state.buf].filetype
    vim.cmd('diffthis')
    api.nvim_set_current_win(cur)
    vim.cmd('diffthis')
  end,
  off = function()
    vim.cmd('diffoff!')
    scenes.split.off()
  end,
}

local MESSAGES = {
  { { 'E492: Not an editor command: Wq', 'ErrorMsg' } },
  { { 'W10: Warning: Changing a readonly file', 'WarningMsg' } },
  { { '-- More --', 'MoreMsg' } },
  { { 'Save changes to "sample"? ', 'Question' }, { '[Y]es, (N)o, (C)ancel: ', 'Question' } },
  { { '"sample.lua" 35L, 1024B written', 'Normal' } },
}
scenes.message = {
  on = function()
    M.state.msg = (M.state.msg or 0) % #MESSAGES + 1
    api.nvim_echo(MESSAGES[M.state.msg], false, {})
  end,
  off = function() api.nvim_echo({ { '' } }, false, {}) end,
}

function M.set_scene(name, on)
  local sc = scenes[name]
  if not sc then return end
  M.state.scenes[name] = on or nil
  pcall(on and sc.on or sc.off)
end

function M.reset_scenes()
  for _, name in ipairs({ 'pmenu', 'visual', 'diff', 'float', 'fold', 'split', 'message' }) do
    if M.state.scenes[name] then pcall(scenes[name].off) end
  end
  M.state.scenes = {}
end

-- Inspection -----------------------------------------------------------------

--- Screen cell (0-based) -> window + buffer position, or nil.
local function screen_to_buf(row, col)
  local wins = api.nvim_tabpage_list_wins(0)
  -- floats are drawn on top: check them first, highest zindex first
  table.sort(wins, function(a, b)
    return (api.nvim_win_get_config(a).zindex or 0) > (api.nvim_win_get_config(b).zindex or 0)
  end)
  for _, w in ipairs(wins) do
    local info = vim.fn.getwininfo(w)[1]
    local top, left = info.winrow - 1, info.wincol - 1
    if row >= top and row < top + info.height and col >= left + info.textoff and col < left + info.width then
      local buf = api.nvim_win_get_buf(w)
      for lnum = info.topline, info.botline do
        local pos = vim.fn.screenpos(w, lnum, 1)
        if pos.row - 1 == row then
          local view = api.nvim_win_call(w, vim.fn.winsaveview)
          local vcol = col - left - info.textoff + view.leftcol + 1
          local line = api.nvim_buf_get_lines(buf, lnum - 1, lnum, false)[1] or ''
          local bcol = api.nvim_win_call(w, function() return vim.fn.virtcol2col(w, lnum, vcol) end)
          if bcol < 1 or bcol > #line then return { win = w, buf = buf } end
          return { win = w, buf = buf, row = lnum - 1, col = bcol - 1 }
        end
      end
      return { win = w, buf = buf }
    end
  end
end

--- Highlight-group chain as nvim resolves it: dotted fallback then links.
function M.chain(name)
  local out, seen = {}, {}
  while name and not seen[name] do
    seen[name] = true
    local h = api.nvim_get_hl(0, { name = name, link = true, create = false })
    if vim.tbl_isempty(h) and name:find('%.') then
      out[#out + 1] = { name = name, undefined = true }
      name = name:gsub('%.[^.]*$', '')
    else
      out[#out + 1] = { name = name, link = h.link }
      name = h.link
    end
  end
  return out
end

function M.inspect(row, col)
  local pos = screen_to_buf(row, col)
  if not pos or not pos.row then return { ft = pos and vim.bo[pos.buf].filetype or nil } end
  local res = vim.inspect_pos(pos.buf, pos.row, pos.col, { semantic_tokens = false })
  local caps = {}
  for _, c in ipairs(res.treesitter) do
    caps[#caps + 1] = { capture = '@' .. c.capture, lang = c.lang, group = c.hl_group, link = c.hl_group_link }
  end
  local marks = {}
  for _, e in ipairs(res.extmarks) do
    local d = e.opts or {}
    if d.hl_group then marks[#marks + 1] = { group = d.hl_group, ns = e.ns } end
  end
  local syn = {}
  for _, s in ipairs(res.syntax) do syn[#syn + 1] = { group = s.hl_group, link = s.hl_group_link } end
  return { row = pos.row, col = pos.col, ft = vim.bo[pos.buf].filetype, treesitter = caps, extmarks = marks, syntax = syn }
end

--- Every highlight group nvim knows about plus the current buffer's captures.
function M.catalog()
  local names = vim.tbl_keys(api.nvim_get_hl(0, {}))
  local seen = {}
  for _, n in ipairs(names) do seen[n] = true end
  local buf = M.state.buf
  local ok, parser = pcall(vim.treesitter.get_parser, buf)
  if ok and parser then
    parser:for_each_tree(function(_, tree)
      local q = vim.treesitter.query.get(tree:lang(), 'highlights')
      for _, c in ipairs(q and q.captures or {}) do
        local n = '@' .. c
        if not c:find('^_') and c ~= 'spell' and c ~= 'nospell' and c ~= 'conceal' and not seen[n] then
          seen[n] = true
          names[#names + 1] = n
        end
      end
    end)
  end
  table.sort(names)
  return names
end

return M
