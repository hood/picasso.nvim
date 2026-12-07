#!/usr/bin/env node
// Packs everything nvim.wasm needs at runtime into public/nvim/:
//   nvim.wasm.bin         gzip(nvim.wasm): hosts don't reliably compress wasm (53 MiB raw)
//   runtime.bundle.bin     gzip(u32le indexLen | index JSON | bytes), paths relative to /nvim
//
// Bundle layout (/nvim/...):
//   runtime/                                  $VIMRUNTIME (no docs/tutor)
//   home/.config/nvim/init.lua                wasm/init.lua
//   home/.local/share/nvim/site/parser/*.so   empty markers; uv_dlopen is served from the registry
//   home/.local/share/nvim/site/queries/      nvim-treesitter queries (+ inherited query-only langs)
//   home/.local/share/nvim/site/plugin/       nvim-treesitter filetype map + custom predicates
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const BUILD = path.join(HERE, '.build');
const NVIM = path.join(BUILD, 'nvim-wasm');
const NTS = path.join(BUILD, 'nvim-treesitter');
const OUT = path.join(HERE, '..', 'public', 'nvim');
const SITE = 'home/.local/share/nvim/site';

const files = []; // [bundlePath, Buffer]
const add = (p, data) => files.push([p, data]);

function addTree(srcDir, destPrefix, skip = () => false) {
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    const abs = path.join(entry.parentPath, entry.name);
    const rel = path.relative(srcDir, abs);
    if (skip(rel)) continue;
    add(path.posix.join(destPrefix, rel.split(path.sep).join('/')), fs.readFileSync(abs));
  }
}

addTree(path.join(NVIM, 'neovim/runtime'), 'runtime', (rel) => /^(doc|tutor)\//.test(rel) || rel.endsWith('.desktop') || rel.endsWith('.png') || rel.endsWith('.svg'));
add('home/.config/nvim/init.lua', fs.readFileSync(path.join(HERE, 'init.lua')));

const manifest = JSON.parse(fs.readFileSync(path.join(BUILD, 'parsers/manifest.json'), 'utf8'));
const queryLangs = new Set();
const visit = (lang) => {
  if (queryLangs.has(lang)) return;
  const dir = path.join(NTS, 'runtime/queries', lang);
  if (!fs.existsSync(dir)) return;
  queryLangs.add(lang);
  for (const f of fs.readdirSync(dir)) {
    const m = fs.readFileSync(path.join(dir, f), 'utf8').match(/^;+\s*inherits\s*:?\s*(.+)$/m);
    if (m) m[1].split(',').map((s) => s.trim().replace(/[()]/g, '')).filter(Boolean).forEach(visit);
  }
};
for (const { lang } of manifest) {
  add(`${SITE}/parser/${lang}.so`, Buffer.alloc(0));
  visit(lang);
}
for (const lang of queryLangs) addTree(path.join(NTS, 'runtime/queries', lang), `${SITE}/queries/${lang}`);
for (const f of ['filetypes.lua', 'query_predicates.lua']) add(`${SITE}/plugin/${f}`, fs.readFileSync(path.join(NTS, 'plugin', f)));

const index = Buffer.from(JSON.stringify(files.map(([p, d]) => [p, d.length])));
const head = Buffer.alloc(4);
head.writeUInt32LE(index.length);
const raw = Buffer.concat([head, index, ...files.map(([, d]) => d)]);
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'runtime.bundle.bin'), zlib.gzipSync(raw, { level: 9 }));
fs.writeFileSync(path.join(OUT, 'nvim.wasm.bin'), zlib.gzipSync(fs.readFileSync(path.join(NVIM, 'build-wasm/bin/nvim')), { level: 9 }));
fs.rmSync(path.join(OUT, 'nvim.wasm'), { force: true });
fs.writeFileSync(
  path.join(OUT, 'languages.json'),
  JSON.stringify(manifest.map((m) => m.lang).filter((l) => !['comment', 'regex', 'luadoc', 'jsdoc', 'markdown_inline'].includes(l))),
);

const mib = (n) => (n / 1048576).toFixed(1);
console.log(`runtime: ${files.length} files, ${mib(raw.length)} MiB raw, ${mib(fs.statSync(path.join(OUT, 'runtime.bundle.bin')).size)} MiB gz`);
console.log(`queries: ${[...queryLangs].join(' ')}`);
console.log(`nvim.wasm.bin: ${mib(fs.statSync(path.join(OUT, 'nvim.wasm.bin')).size)} MiB gz`);
