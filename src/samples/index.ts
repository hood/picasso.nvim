// Showcase buffers. Each tries to hit as many treesitter captures as the
// language's highlights.scm offers, plus injections (regex, doc comments,
// comment tags). `diagnostics` anchor on the first line matching `at`.

export interface Sample {
  label: string;
  ft: string;
  text: string;
  search?: string;
  diagnostics?: { at: string; severity: 1 | 2 | 3 | 4; message: string }[];
}

// Raw so \n etc. stay literal in the buffer; only undo the escapes needed to
// write backticks, \${ and backslashes inside a template literal.
const s = (strings: TemplateStringsArray) => {
  if (strings.length > 1) throw new Error('sample contains an interpolation; escape ${');
  return strings.raw[0].replace(/^\n/, '').replace(/\\(`|\$\{|\\)/g, '$1');
};

export const SAMPLES: Record<string, Sample> = {
  lua: {
    label: 'Lua',
    ft: 'lua',
    search: 'opts',
    diagnostics: [
      { at: 'unused', severity: 2, message: 'Unused local `unused`.' },
      { at: 'undefined_global', severity: 1, message: 'Undefined global `undefined_global`.' },
      { at: 'vim.loop', severity: 4, message: 'vim.loop is deprecated, use vim.uv' },
    ],
    text: s`
--- Palette helpers for picasso.
---@class Palette
---@field name string
---@field colors table<string, string>
local M = {}

local MAX_COLORS <const> = 256
local unused = nil

-- TODO: support 'blend' and 'nocombine' (FIXME: cterm fallback)
---@param opts? { bright: boolean, prefix: string }
---@return string[]
function M.names(opts)
  opts = opts or {}
  local out, n = {}, 0
  for name, hex in pairs(M.colors or {}) do
    if hex:match('^#%x%x%x%x%x%x$') and not name:find('_', 1, true) then
      n = n + 1
      out[n] = (opts.prefix or '') .. name:upper()
    elseif #out >= MAX_COLORS then
      break
    end
  end
  table.sort(out, function(a, b) return a < b end)
  print(("found %d colors\n"):format(n), undefined_global)
  return vim.tbl_map(string.lower, out)
end

vim.api.nvim_create_autocmd('ColorScheme', {
  pattern = '*',
  callback = function(ev) vim.notify(ev.match, vim.log.levels.INFO) end,
})
local uv = vim.loop
return setmetatable(M, { __index = function(_, k) return k == true and 0x1F or 3.14e-2 end })
`,
  },
  typescript: {
    label: 'TypeScript',
    ft: 'typescript',
    search: 'theme',
    diagnostics: [
      { at: 'any', severity: 2, message: "Unexpected any. Specify a different type." },
      { at: 'parseInt', severity: 1, message: "Argument of type 'number' is not assignable to parameter of type 'string'." },
      { at: 'readonly', severity: 3, message: 'Property is never reassigned.' },
    ],
    text: s`
import { readFile } from 'node:fs/promises';
import type { Theme } from './model';

/**
 * Loads a theme from disk.
 * @param path - absolute path to a JSON file
 * @returns the parsed {@link Theme}
 */
export async function loadTheme(path: string, strict = true): Promise<Theme | null> {
  const raw = await readFile(path, 'utf8');
  const theme = JSON.parse(raw) as Theme;
  if (!/^#[0-9a-f]{6}$/i.test(theme.palette[0]?.hex ?? '')) {
    throw new TypeError(\`bad color in \${path}\n\`);
  }
  return strict ? theme : null;
}

enum Mode { Dark = 'dark', Light = 'light' }

interface Options<T extends object = {}> extends Partial<T> {
  readonly mode: Mode;
  callback?: (err: Error | undefined, ...rest: any[]) => void;
}

// NOTE: decorators and generics
@sealed
class Registry<K, V> extends Map<K, V> implements Iterable<[K, V]> {
  static #count = 0n;
  private label = 'registry' satisfies string;
  constructor(public readonly id: number = parseInt(42, 10)) {
    super();
    Registry.#count++;
  }
  get size2(): number { return this.size * 2 >>> 0; }
}

export default { loadTheme, Registry, enabled: true, ratio: 0.5e-3, nothing: undefined } as const;
`,
  },
  tsx: {
    label: 'TSX (React)',
    ft: 'typescriptreact',
    search: 'swatch',
    diagnostics: [{ at: 'key=', severity: 2, message: 'Missing "key" prop for element in iterator.' }],
    text: s`
import { useState, type ReactNode } from 'react';

type Props = { colors: string[]; title?: ReactNode };

export function Palette({ colors, title = 'Palette' }: Props) {
  const [active, setActive] = useState<string | null>(null);
  return (
    <section className="palette" aria-label="palette">
      <h2>{title}</h2>
      {/* swatches */}
      <ul>
        {colors.map((c, i) => (
          <li key={i} style={{ background: c }} onClick={() => setActive(c)}>
            <Swatch hex={c} selected={c === active} />
            &nbsp;{c.toUpperCase()}
          </li>
        ))}
      </ul>
      <input type="color" disabled={!active} value={active ?? '#000000'} />
    </section>
  );
}

const Swatch = ({ hex, selected }: { hex: string; selected: boolean }) =>
  selected ? <span data-hex={hex}>●</span> : <>○</>;
`,
  },
  javascript: {
    label: 'JavaScript',
    ft: 'javascript',
    search: 'color',
    diagnostics: [{ at: 'var ', severity: 2, message: "Unexpected var, use let or const instead." }],
    text: s`
'use strict';
// @ts-check
const { EventEmitter } = require('node:events');

/**
 * Matches #rgb and #rrggbb.
 * @type {RegExp}
 */
const HEX = /^#(?<rgb>[\da-f]{3}){1,2}$/iu;

class ColorBus extends EventEmitter {
  #queue = [];
  static instances = 0;

  emitColor(color, ...rest) {
    if (typeof color !== 'string' || !HEX.test(color)) return void 0;
    this.#queue.push({ color, at: Date.now(), rest });
    var done = this.emit('color', color);
    return done ?? false;
  }

  async *drain() {
    while (this.#queue.length > 0) yield await Promise.resolve(this.#queue.shift());
  }
}

label: for (let i = 0; i < 10; i++) {
  try {
    if (i % 2 === 0) continue label;
    console.log(\`odd: \${i}\`, i ** 2, 0xff, 1_000n, NaN, Infinity);
  } catch (err) {
    throw new Error('unreachable', { cause: err });
  } finally {
    debugger;
  }
}

module.exports = { ColorBus, HEX, null: null, this: globalThis };
`,
  },
  python: {
    label: 'Python',
    ft: 'python',
    search: 'color',
    diagnostics: [
      { at: 'import os', severity: 2, message: '"os" imported but unused' },
      { at: 'return None', severity: 3, message: 'Function returns None explicitly' },
    ],
    text: s`
#!/usr/bin/env python3
"""Palette utilities.

Docstrings are @string.documentation.
"""
from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from typing import ClassVar, Iterator

HEX = re.compile(r"^#([0-9a-f]{6})$", re.IGNORECASE)


@dataclass(frozen=True)
class Color:
    """A named color."""

    name: str
    hex: str = "#000000"
    tags: list[str] = field(default_factory=list)
    count: ClassVar[int] = 0

    def __post_init__(self) -> None:
        if not HEX.match(self.hex):
            raise ValueError(f"bad hex {self.hex!r}\n")

    @property
    def rgb(self) -> tuple[int, ...]:
        return tuple(int(self.hex[i : i + 2], 16) for i in (1, 3, 5))


def lighten(colors: list[Color], amount: float = 0.1, *args, **kwargs) -> Iterator[Color]:
    # TODO: clamp to gamut
    for color in colors:
        if color.name.startswith("_") or amount is None:
            continue
        yield color
    return None


async def main() -> int:
    global DEBUG
    async with open_palette() as palette:
        data = {c.name: c.rgb for c in palette if c} | {"len": len(palette)}
    print(data, True, False, None, 0x1F, 1e-3, b"bytes", lambda x: x ** 2)
    assert DEBUG is not True, "nope"
    return 0
`,
  },
  rust: {
    label: 'Rust',
    ft: 'rust',
    search: 'color',
    diagnostics: [
      { at: 'let mut unused', severity: 2, message: 'unused variable: `unused`' },
      { at: 'unwrap()', severity: 4, message: 'consider using `?` instead of `unwrap()`' },
    ],
    text: s`
//! Color math for picasso.
use std::{collections::HashMap, fmt, str::FromStr};

/// An sRGB color.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Rgb(pub u8, pub u8, pub u8);

#[derive(Debug, thiserror::Error)]
pub enum ParseError {
    #[error("expected '#', got {0:?}")]
    MissingHash(char),
    BadDigit { pos: usize },
}

impl FromStr for Rgb {
    type Err = ParseError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let s = s.strip_prefix('#').ok_or(ParseError::MissingHash(s.chars().next().unwrap()))?;
        let parse = |i: usize| u8::from_str_radix(&s[i..i + 2], 16).map_err(|_| ParseError::BadDigit { pos: i });
        Ok(Rgb(parse(0)?, parse(2)?, parse(4)?))
    }
}

impl fmt::Display for Rgb {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "#{:02x}{:02x}{:02x}", self.0, self.1, self.2)
    }
}

pub fn index<'a, T: AsRef<str> + 'a>(names: &'a [T]) -> HashMap<&'a str, usize> {
    let mut unused = 0_u32;
    // FIXME: handle duplicate names
    names.iter().enumerate().map(|(i, n)| (n.as_ref(), i)).collect()
}

const WHITE: Rgb = Rgb(0xff, 255, 0b1111_1111);
static mut COUNT: usize = 0;

fn main() {
    let color: Rgb = "#a6dbff".parse().unwrap();
    unsafe { COUNT += 1 };
    println!("{color} {WHITE:?} {}\n", 1.5e3 as f32);
    if let Some(&v) = index(&["a", "b"]).get("a") { assert!(v == 0, "oops"); }
}
`,
  },
  go: {
    label: 'Go',
    ft: 'go',
    search: 'color',
    diagnostics: [{ at: 'fmt.Println', severity: 3, message: 'should use fmt.Printf with a format verb' }],
    text: s`
// Package palette parses colors.
package palette

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
)

var hexRe = regexp.MustCompile(\`^#([0-9a-fA-F]{6})$\`)

// ErrBadHex is returned for malformed input.
var ErrBadHex = errors.New("bad hex\n")

type Color struct {
	Name string \`json:"name"\`
	RGB  [3]uint8
}

type Palette interface {
	Get(name string) (Color, bool)
	~[]Color | map[string]Color
}

func Parse[T ~string](s T) (c Color, err error) {
	m := hexRe.FindStringSubmatch(string(s))
	if m == nil {
		return Color{}, fmt.Errorf("%w: %q", ErrBadHex, s)
	}
	for i := range 3 {
		v, _ := strconv.ParseUint(m[1][i*2:i*2+2], 16, 8)
		c.RGB[i] = uint8(v)
	}
	defer func() { recover() }()
	go func(ch chan<- int) { ch <- len(m) }(make(chan int, 1))
	switch {
	case c.RGB[0] > 0x7f:
		fallthrough
	default:
		fmt.Println(c, nil, true, 3.14, 'x', iota)
	}
	return
}
`,
  },
  c: {
    label: 'C',
    ft: 'c',
    search: 'color',
    diagnostics: [{ at: 'strcpy', severity: 1, message: "'strcpy' is unsafe; consider 'strncpy'" }],
    text: s`
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "palette.h"

#define MAX_COLORS 256
#define RGB(r, g, b) (((r) << 16) | ((g) << 8) | (b))

#ifdef DEBUG
#  define LOG(...) fprintf(stderr, __VA_ARGS__)
#else
#  define LOG(...) ((void)0)
#endif

typedef struct {
  const char *name;
  uint32_t rgb;
  unsigned bold : 1;
} color_t;

enum mode { MODE_DARK = 0, MODE_LIGHT };

static color_t palette[MAX_COLORS];
extern volatile int g_count;

/* Parses "#rrggbb"; returns -1 on failure. */
static inline int parse_hex(const char *restrict s, uint32_t *out) {
  if (s == NULL || *s != '#' || strlen(s) != 7) return -1;
  char buf[8];
  strcpy(buf, s);
  *out = (uint32_t)strtoul(buf + 1, NULL, 16);
  return 0;
}

int main(int argc, char **argv) {
  for (int i = 1; i < argc && i < MAX_COLORS; ++i) {
    uint32_t v = 0;
    if (parse_hex(argv[i], &v) != 0) goto fail;
    palette[i] = (color_t){.name = argv[i], .rgb = v, .bold = true};
    printf("%s -> 0x%06x\n", argv[i], v);
  }
  return sizeof(palette) > 0 ? 0 : 1;
fail:
  LOG("bad color: %c\n", '?');
  return 1;
}
`,
  },
  cpp: {
    label: 'C++',
    ft: 'cpp',
    search: 'color',
    text: s`
#include <array>
#include <format>
#include <string_view>

namespace picasso {

template <typename T>
concept Channel = std::is_arithmetic_v<T>;

/// An RGB color with arbitrary channel type.
template <Channel T = std::uint8_t>
struct Color final {
  std::array<T, 3> rgb{};

  constexpr auto operator<=>(const Color &) const = default;
  [[nodiscard]] static constexpr Color from_hex(std::string_view hex) noexcept;
};

template <Channel T>
constexpr Color<T> Color<T>::from_hex(std::string_view hex) noexcept {
  Color c;
  for (std::size_t i = 0; i < 3; ++i) {
    c.rgb[i] = static_cast<T>(std::stoi(std::string{hex.substr(1 + i * 2, 2)}, nullptr, 16));
  }
  return c;
}

class Registry : public virtual Base {
 public:
  explicit Registry(int n) : n_{n} {}
  ~Registry() override = default;
  auto size() const -> int { return n_; }

 private:
  int n_ = 0;
  mutable bool dirty_ = false;
};

}  // namespace picasso

int main() {
  using namespace picasso;
  auto c = Color<>::from_hex("#a6dbff");
  auto lambda = [&c](auto x) mutable { return x * 2; };
  std::puts(std::format("{} {}\n", c.rgb[0], lambda(21)).c_str());
  return nullptr == &c ? 1 : 0;
}
`,
  },
  java: {
    label: 'Java',
    ft: 'java',
    search: 'color',
    text: s`
package dev.picasso.palette;

import java.util.*;
import java.util.regex.Pattern;

/**
 * A named color.
 * @param name the color name
 */
public record Color(String name, int rgb) implements Comparable<Color> {
  private static final Pattern HEX = Pattern.compile("^#([0-9a-f]{6})$");

  public static Color parse(String name, String hex) throws IllegalArgumentException {
    var m = HEX.matcher(hex.toLowerCase());
    if (!m.matches()) throw new IllegalArgumentException("bad hex: %s%n".formatted(hex));
    return new Color(name, Integer.parseInt(m.group(1), 16));
  }

  @Override
  public int compareTo(Color o) {
    return switch (Integer.signum(rgb - o.rgb)) {
      case -1 -> -1;
      case 1 -> 1;
      default -> name.compareTo(o.name);
    };
  }

  public sealed interface Mode permits Dark, Light {}
  public final class Dark implements Mode {}
  public non-sealed class Light implements Mode {}

  @SuppressWarnings("unchecked")
  static <T extends Comparable<? super T>> List<T> sorted(Collection<T> xs) {
    List<T> out = new ArrayList<>(xs);
    Collections.sort(out);
    synchronized (Color.class) { assert out != null : "never"; }
    return out.isEmpty() ? List.of() : out; // 0x1F, 1.5e3f, 'c', true, null
  }
}
`,
  },
  ruby: {
    label: 'Ruby',
    ft: 'ruby',
    search: 'color',
    text: s`
# frozen_string_literal: true

require 'json'

module Picasso
  # A named color.
  class Color < Struct.new(:name, :hex)
    HEX = /\A#([0-9a-f]{6})\z/i
    attr_accessor :tags

    def self.parse(name, hex = '#000000', **opts, &block)
      raise ArgumentError, "bad hex #{hex.inspect}\n" unless HEX.match?(hex)

      new(name.to_sym, hex).tap { |c| block&.call(c) }
    end

    def rgb = hex[1..].scan(/../).map { _1.to_i(16) }

    def <=>(other)
      @rank ||= rgb.sum
      @rank <=> other.rgb.sum
    end

    private

    def to_h
      { name:, hex:, tags: @tags || [], count: @@count ||= 0, ratio: 1.5e-3, none: nil, ok: true }
    end
  end
end

colors = %w[#a6dbff #fce094].each_with_index.map do |hex, i|
  Picasso::Color.parse(:"c#{i}", hex) if hex.start_with?('#')
end
puts JSON.pretty_generate(colors.compact.map(&:to_h)), :done, $stdout.sync, __FILE__
`,
  },
  bash: {
    label: 'Bash',
    ft: 'bash',
    search: 'color',
    diagnostics: [{ at: 'for f in $(ls', severity: 2, message: 'SC2045: Iterating over ls output is fragile. Use globs.' }],
    text: s`
#!/usr/bin/env bash
# Export every theme in ./themes as a Lua colorscheme.
set -euo pipefail

readonly OUT_DIR="\${1:-colors}"
declare -A seen=()
count=0

log() { printf '[%s] %s\n' "$(date +%T)" "$*" >&2; }

mkdir -p -- "$OUT_DIR"
for f in $(ls themes/*.json); do
  name="$(basename "$f" .json)"
  [[ -n "\${seen[$name]:-}" ]] && continue
  if ! jq -e '.palette | length > 0' "$f" >/dev/null 2>&1; then
    log "skipping $name: empty palette"
    continue
  fi
  case "$name" in
    *-light) bg=light ;;
    *) bg=dark ;;
  esac
  seen[$name]=1
  ((count += 1))
  picasso export --bg "$bg" "$f" > "$OUT_DIR/$name.lua" || exit 1
done

cat <<EOF
exported $count color schemes to $OUT_DIR
EOF
exit $((count > 0 ? 0 : 2))
`,
  },
  json: {
    label: 'JSON',
    ft: 'json',
    search: 'hex',
    text: s`
{
  "name": "picasso",
  "background": "dark",
  "version": 1.0,
  "palette": [
    { "name": "bg", "hex": "#14161b" },
    { "name": "fg", "hex": "#e0e2ea" },
    { "name": "accent", "hex": "#a6dbff" }
  ],
  "groups": {
    "Normal": { "fg": "fg", "bg": "bg" },
    "Comment": { "fg": "#9b9ea4", "italic": true },
    "@keyword.return": { "link": "Statement" }
  },
  "escapes": "tab\tnewline\n\"quoted\"",
  "nothing": null,
  "count": 42,
  "enabled": false
}
`,
  },
  yaml: {
    label: 'YAML',
    ft: 'yaml',
    search: 'hex',
    text: s`
%YAML 1.2
---
# picasso theme
name: picasso
background: &bg dark
palette:
  - { name: bg, hex: "#14161b" }
  - name: accent
    hex: '#a6dbff'
    tags: [ui, "syntax"]
groups:
  Normal:
    fg: fg
    bg: *bg
  Comment: { fg: "#9b9ea4", italic: true }
<<: &defaults
  enabled: yes
  ratio: 0.5
  count: 0x2A
  empty: ~
  when: 2026-12-07
description: |
  Multi-line
  block scalar
folded: >-
  folded text
...
`,
  },
  toml: {
    label: 'TOML',
    ft: 'toml',
    search: 'hex',
    text: s`
# picasso theme
name = "picasso"
background = 'dark'
version = 1.0
updated = 2026-12-07T10:00:00Z
enabled = true

[palette]
bg = "#14161b"
fg = { hex = "#e0e2ea", tags = ["ui", "text"] }

[[groups]]
name = "Comment"
fg = "#9b9ea4"
italic = true

[groups.extra."@keyword.return"]
link = "Statement"
multi = """
escaped \t tab
"""
count = 0x2A
ratio = 1e-3
`,
  },
  html: {
    label: 'HTML',
    ft: 'html',
    search: 'swatch',
    text: s`
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>picasso &mdash; palette</title>
    <link rel="stylesheet" href="style.css" />
    <style>
      .swatch { color: #a6dbff; border: 1px solid currentColor; }
    </style>
  </head>
  <body>
    <!-- TODO: generate from the theme -->
    <h1 class="title">Palette</h1>
    <p>Some <strong>bold</strong>, <em>italic</em> and <a href="https://neovim.io">a link</a>.</p>
    <ul id="swatches" data-count="3">
      <li class="swatch" hidden>#14161b</li>
    </ul>
    <script type="module">
      const el = document.querySelector('#swatches');
      el.dataset.count = String(el.children.length + 1);
    </script>
  </body>
</html>
`,
  },
  css: {
    label: 'CSS',
    ft: 'css',
    search: 'swatch',
    text: s`
@import url("reset.css");

:root {
  --bg: #14161b;
  --fg: rgb(224 226 234 / 100%);
  --radius: 0.25rem;
}

/* swatches */
.palette > .swatch:not(.hidden)::before,
#active[data-hex^="#"] {
  content: "\\25CF";
  color: var(--fg, white) !important;
  border-radius: calc(var(--radius) * 2);
  transition: transform 120ms ease-in-out;
}

@media (prefers-color-scheme: light) and (min-width: 600px) {
  .swatch:hover { transform: scale(1.1) rotate(-2deg); }
}

@keyframes pulse {
  from { opacity: 0.4; }
  to { opacity: 1; }
}
`,
  },
  markdown: {
    label: 'Markdown',
    ft: 'markdown',
    search: 'theme',
    text: s`
# picasso.nvim

Build Neovim color schemes with a **live** preview, running _real_ nvim.

## Features

- [x] Palette with ~~hex~~ named colors
- [ ] Export to \`colors/<name>.lua\`
  1. Nested *ordered* item
  2. Another one with a [link](https://neovim.io "nvim")

> [!NOTE]
> Quotes, callouts and \`inline code\`.

| Group     | Link       |
| --------- | :--------: |
| @keyword  | Statement  |

\`\`\`lua
vim.cmd.colorscheme('picasso') -- injected Lua
\`\`\`

---

![screenshot](./theme.png) and a footnote[^1].

[^1]: Rendered by tree-sitter-markdown.
`,
  },
  sql: {
    label: 'SQL',
    ft: 'sql',
    search: 'theme',
    text: s`
-- themes and their most used colors
CREATE TABLE IF NOT EXISTS theme (
  id         BIGSERIAL PRIMARY KEY,
  name       VARCHAR(64) NOT NULL UNIQUE,
  background TEXT CHECK (background IN ('dark', 'light')),
  created_at TIMESTAMPTZ DEFAULT now()
);

WITH usage AS (
  SELECT t.name, c.hex, COUNT(*) AS uses
  FROM theme t
  JOIN color c ON c.theme_id = t.id
  LEFT JOIN groups g ON g.color_id = c.id
  WHERE t.background = 'dark' AND c.hex LIKE '#%'
  GROUP BY t.name, c.hex
  HAVING COUNT(*) > 1
)
SELECT name, hex, uses, RANK() OVER (PARTITION BY name ORDER BY uses DESC) AS rnk
FROM usage
ORDER BY uses DESC NULLS LAST
LIMIT 10 OFFSET 0;

UPDATE theme SET name = lower(name) WHERE id = 1 RETURNING *;
`,
  },
  zig: {
    label: 'Zig',
    ft: 'zig',
    search: 'color',
    text: s`
//! Color parsing.
const std = @import("std");

/// An sRGB color.
pub const Rgb = packed struct { r: u8, g: u8, b: u8 };

pub const ParseError = error{ MissingHash, BadDigit };

pub fn parse(s: []const u8) ParseError!Rgb {
    if (s.len != 7 or s[0] != '#') return error.MissingHash;
    var out: [3]u8 = undefined;
    inline for (0..3) |i| {
        out[i] = std.fmt.parseInt(u8, s[1 + i * 2 ..][0..2], 16) catch return error.BadDigit;
    }
    return .{ .r = out[0], .g = out[1], .b = out[2] };
}

test "parse color" {
    const c = try parse("#a6dbff");
    try std.testing.expectEqual(@as(u8, 0xa6), c.r);
    defer std.debug.print("ok {d} {s}\n", .{ 1.5, "done" });
    const maybe: ?u8 = null;
    _ = maybe orelse comptime 42;
}
`,
  },
  haskell: {
    label: 'Haskell',
    ft: 'haskell',
    search: 'color',
    text: s`
{-# LANGUAGE OverloadedStrings #-}
module Picasso.Color (Color (..), parse) where

import qualified Data.Text as T
import Numeric (readHex)

-- | An RGB color.
data Color = Color
  { name :: T.Text
  , rgb  :: (Int, Int, Int)
  } deriving (Show, Eq)

class Pretty a where
  pretty :: a -> String

instance Pretty Color where
  pretty Color {name = n} = "color " <> T.unpack n

parse :: T.Text -> String -> Maybe Color
parse n ('#' : hex)
  | length hex == 6 = Just $ Color n (ch 0, ch 2, ch 4)
  | otherwise = Nothing
  where
    ch i = case readHex (take 2 (drop i hex)) of
      [(v, "")] -> v
      _ -> 0
parse _ _ = Nothing

main :: IO ()
main = do
  let c = parse "accent" "#a6dbff"
  mapM_ (putStrLn . pretty) c >> print (3.14 :: Double, 'x', True)
`,
  },
  kotlin: {
    label: 'Kotlin',
    ft: 'kotlin',
    search: 'color',
    text: s`
package dev.picasso

import kotlin.math.roundToInt

/** A named color. */
data class Color(val name: String, val rgb: Int) {
    companion object {
        private val HEX = Regex("^#([0-9a-f]{6})$", RegexOption.IGNORE_CASE)

        fun parse(name: String, hex: String): Color? =
            HEX.matchEntire(hex)?.let { Color(name, it.groupValues[1].toInt(16)) }
    }
}

sealed interface Mode { object Dark : Mode; object Light : Mode }

suspend fun <T : Comparable<T>> sorted(items: List<T>, lazy: Boolean = false): List<T> {
    val out = items.sortedBy { it }
    when {
        out.isEmpty() -> return emptyList()
        lazy -> println("lazy \${out.size}\n")
        else -> out.forEach(::println)
    }
    return out
}

fun main() {
    val c = Color.parse("accent", "#a6dbff") ?: error("bad")
    var ratio = 0.5f * 1.5e3.roundToInt()
    println("$c $ratio \${'$'}{null} true 0xFF 'c'")
}
`,
  },
  scala: {
    label: 'Scala',
    ft: 'scala',
    search: 'color',
    text: s`
package picasso

import scala.util.matching.Regex

/** A named color. */
final case class Color(name: String, rgb: Int) derives CanEqual

object Color:
  private val Hex: Regex = "^#([0-9a-fA-F]{6})$".r

  def parse(name: String, hex: String): Option[Color] = hex match
    case Hex(digits) => Some(Color(name, Integer.parseInt(digits, 16)))
    case _           => None

enum Mode:
  case Dark, Light

trait Pretty[A]:
  extension (a: A) def pretty: String

given Pretty[Color] with
  extension (c: Color) def pretty: String = s"\${c.name} -> \${c.rgb}%06x\n"

@main def run(args: String*): Unit =
  val colors = for
    (a, i) <- args.zipWithIndex
    c <- Color.parse(s"c$i", a)
  yield c
  colors.foreach(c => println(c.pretty))
  lazy val ratio = 1.5e3 * 0x1F
  if colors.isEmpty then throw IllegalStateException("none") else ()
`,
  },
  php: {
    label: 'PHP',
    ft: 'php',
    search: 'color',
    text: s`
<?php

declare(strict_types=1);

namespace Picasso;

use InvalidArgumentException;

/**
 * A named color.
 */
final class Color implements \\JsonSerializable
{
    public const HEX = '/^#([0-9a-f]{6})$/i';

    public function __construct(
        public readonly string $name,
        private int $rgb = 0x000000,
    ) {}

    public static function parse(string $name, string $hex): static
    {
        if (!preg_match(self::HEX, $hex, $m)) {
            throw new InvalidArgumentException("bad hex: {$hex}\n");
        }
        return new static($name, hexdec($m[1]));
    }

    public function jsonSerialize(): array
    {
        return ['name' => $this->name, 'rgb' => $this->rgb, 'ok' => true, 'none' => null];
    }
}

$colors = array_map(fn ($h) => Color::parse('c', $h), ['#a6dbff', '#fce094']);
echo json_encode($colors, JSON_PRETTY_PRINT), PHP_EOL;
`,
  },
  vim: {
    label: 'Vimscript',
    ft: 'vim',
    search: 'color',
    text: s`
" picasso: legacy vimscript colorscheme loader
if exists('g:loaded_picasso') | finish | endif
let g:loaded_picasso = 1

let s:palette = #{bg: '#14161b', fg: '#e0e2ea', accent: '#a6dbff'}

function! s:Hi(group, fg, ...) abort
  let l:bg = a:0 > 0 ? a:1 : 'NONE'
  execute printf('highlight %s guifg=%s guibg=%s', a:group, a:fg, l:bg)
endfunction

augroup picasso
  autocmd!
  autocmd ColorScheme * call s:Hi('Normal', s:palette.fg, s:palette.bg)
augroup END

for [name, color] in items(s:palette)
  if color =~# '^#\\x\\{6}$'
    echo name .. ' = ' .. color
  endif
endfor

command! -nargs=? PicassoReload call s:Hi(<f-args>)
nnoremap <silent> <Leader>pr :PicassoReload<CR>
`,
  },
  query: {
    label: 'Tree-sitter query',
    ft: 'query',
    search: 'keyword',
    text: s`
; highlights.scm
(comment) @comment @spell

[
  "local"
  "function"
] @keyword

(function_declaration
  name: (identifier) @function)

((identifier) @constant
  (#lua-match? @constant "^[A-Z][A-Z_0-9]*$"))

(call
  function: (identifier) @function.builtin
  (#any-of? @function.builtin "print" "require")
  (#set! priority 105))

(string) @string
_ @variable
`,
  },
  diff: {
    label: 'Diff',
    ft: 'diff',
    text: s`
diff --git a/colors/picasso.lua b/colors/picasso.lua
index 3b18e51..a9c8f2d 100644
--- a/colors/picasso.lua
+++ b/colors/picasso.lua
@@ -1,7 +1,8 @@
 vim.cmd('highlight clear')
 vim.g.colors_name = 'picasso'
-local p = { bg = '#14161b', fg = '#e0e2ea' }
+local p = { bg = '#14161b', fg = '#e0e2ea', accent = '#a6dbff' }
 local hl = function(name, val) vim.api.nvim_set_hl(0, name, val) end
 hl('Normal', { fg = p.fg, bg = p.bg })
-hl('Comment', { fg = '#9b9ea4' })
+hl('Comment', { fg = '#9b9ea4', italic = true })
+hl('Function', { fg = p.accent })
`,
  },
  vimdoc: {
    label: 'Vim help',
    ft: 'help',
    search: 'colorscheme',
    text: s`
*picasso.txt*  Live colorscheme builder                    *picasso*

==============================================================================
1. Introduction                                         *picasso-intro*

picasso builds |colorscheme|s. Load one with: >lua
    vim.cmd.colorscheme('picasso')
<
                                                        *:Picasso*
:Picasso {name}         Load the theme {name}. See |picasso-themes|.

Note: groups you don't set fall back to nvim's defaults.
WARNING: requires 'termguicolors'.

Option ~
    'background'        dark or light, see |'background'|.
    CTRL-W              window commands.

 vim:tw=78:ts=8:ft=help:norl:
`,
  },
};

export const DEFAULT_SAMPLE = 'lua';
