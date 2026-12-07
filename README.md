# picasso.nvim

<img width="1667" height="1087" alt="image" src="https://github.com/user-attachments/assets/5747bac1-a66b-46af-b233-9003d60b7ea4" />


Build Neovim colorschemes with a live preview rendered by a **real Neovim**,
compiled to WebAssembly and running in your browser tab. No emulation: the
same `highlights.scm` queries, extmark priorities, attribute merging and
default links you get in nvim, because it *is* nvim.

- Palette ↔ groups both ways: assign any color to any group, see every group a
  color is used by, rename a color and every reference follows.
- Click anything in the editor to see what paints it (treesitter captures,
  extmarks, the final screen group) and edit that group.
- 28 showcase buffers (33 tree-sitter parsers with injections), editable with
  real vim keybindings. Scenes for splits, floats, completion menu, folds,
  diff mode, visual mode and messages.
- Exports `colors/<name>.lua`. The preview runs that exact Lua.

## How it works

```mermaid
flowchart LR
  UI[React + Base UI] -- "nvim_set_hl via exported Lua" --> W
  subgraph W[Web Worker]
    N[nvim.wasm<br/>+ static TS parsers]
  end
  W -- "redraw: ext_linegrid + ext_hlstate" --> G[DOM grid renderer]
  G -- "click: hl group of cell" --> UI
```

- `nvim --embed` runs in a worker on [nvim-wasm](https://github.com/MuNeNICK/nvim-wasm)'s WASI port. stdin
  is a `SharedArrayBuffer` ring; the worker sleeps on `Atomics.wait` when idle
  (no busy loop), so the page must be cross-origin isolated (COOP/COEP).
- The UI attaches with `ext_linegrid` + `ext_hlstate`, so each cell carries the
  highlight group that produced it. Undercurl, `sp` and friends map to CSS
  `text-decoration`.

## Layout

| Path | What |
| --- | --- |
| `src/nvim/` | worker, WASI host (`core.ts`), msgpack-RPC, keys, `picasso.lua` (scenes, inspect) |
| `src/grid/` | UI protocol → DOM |
| `src/theme/` | theme model, store (undo/redo, localStorage), Lua export |
| `src/app/` | panels (Base UI) |
| `src/samples/` | showcase buffers |
| `wasm/` | builds `public/nvim/{nvim.wasm.bin,runtime.bundle.bin}` |

## Develop

```sh
npm install
npm run dev          # http://localhost:5173 (headers set by vite.config.ts)
npm test             # boots public/nvim in Node: FS, treesitter, scenes, painting
npm run test:e2e     # Playwright against a running dev server
```

## Rebuilding nvim.wasm

Only needed to change Neovim, parsers or queries; the outputs are in `public/nvim`.

```sh
brew install luajit gnu-sed tree-sitter   # macOS; Linux needs luajit + build tools
npm run wasm   # parsers (~7 min first time) → nvim.wasm → runtime bundle
```

Pins live in `wasm/pins.env` (nvim-wasm, nvim-treesitter). Parsers are built at
the revisions nvim-treesitter pins (`wasm/languages.txt`), so queries always
match their grammar.

### Patches

| Patch / file | Why |
| --- | --- |
| `patches/neovim/0001-deps-forward-wasi-toolchain` | dep sub-builds ignored the WASI toolchain (breaks on macOS) |
| `patches/neovim/0002-ts-ranges-32bit` | `included_ranges()` pushed `UINT32_MAX` through 32-bit `lua_Integer` → `-1`; on wasm32 the highlighter dropped every root-tree capture |
| `patches/nvim-wasm/0001-*` | makes libuv-wasi's ENOSYS stubs weak + adds a link hook |
| `src/ts_registry.c` (generated) | `uv_dlopen`/`uv_dlsym` over statically linked parsers (no `dlopen` in WASI) |
| `src/wasi_fs.c` | scandir/opendir (globbing, `readdir()`), `stat("")` = ENOENT (netrw hijacked the startup buffer), cwd/realpath |
| `src/wasi_os.c` | `os_uname` (`vim.fs` crashed on require), env, homedir, tmpdir, pid |

The JS WASI shim (`@bjorn3/browser_wasi_shim`) also gets two fixes in
`src/nvim/core.ts`: real fd rights (else `access()`/`fdopendir()` fail) and a
blocking `poll_oneoff`.

## Hosting

Any static host. nvim needs a cross-origin isolated page (`SharedArrayBuffer`):

- **GitHub Pages** (`.github/workflows/pages.yml`, deployed on push to `main`):
  can't set headers, so `public/coi-serviceworker.js` adds them via a service
  worker. First visit reloads once.
- **Netlify / Cloudflare**: `public/_headers` sets COOP/COEP directly; the
  service worker then does nothing.

`nvim.wasm` (53 MiB) and the runtime ship pre-gzipped as `.bin` and are inflated
in the worker, so the first visit is ~10 MiB on any host, cached afterwards.
