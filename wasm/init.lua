-- init.lua baked into the picasso runtime bundle. Keep it minimal: the point
-- is to render exactly what stock nvim + nvim-treesitter would. The web app
-- drives everything else (buffer, options, highlights) over RPC.

-- no disk to recover from in a browser tab
vim.o.swapfile = false

vim.api.nvim_create_autocmd('FileType', {
  callback = function(ev)
    pcall(vim.treesitter.start, ev.buf)
  end,
})
