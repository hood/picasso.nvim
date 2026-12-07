#!/usr/bin/env bash
# Builds nvim.wasm from nvim-wasm (pinned) with picasso's patches applied.
# Usage: wasm/build-nvim.sh            (macOS arm64 or Linux)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/pins.env"
BUILD="$HERE/.build"
SRC="$BUILD/nvim-wasm"
JOBS="${JOBS:-$(getconf _NPROCESSORS_ONLN)}"

mkdir -p "$BUILD"
if [ ! -d "$SRC/.git" ]; then
  git clone -q https://github.com/MuNeNICK/nvim-wasm.git "$SRC"
fi
git -C "$SRC" fetch -q origin "$NVIM_WASM_REV" 2>/dev/null || true
git -C "$SRC" checkout -q "$NVIM_WASM_REV"
git -C "$SRC" submodule update --init --depth 1 neovim

# Re-apply our patches on a clean tree so reruns are idempotent.
git -C "$SRC" checkout -q -- .
git -C "$SRC/neovim" checkout -q -- .
apply_patches() { # <patch dir> <repo>
  for p in "$1"/*.patch; do
    [ -e "$p" ] || continue
    git -C "$2" apply "$p"
  done
}
apply_patches "$HERE/patches/nvim-wasm" "$SRC"
apply_patches "$HERE/patches/neovim" "$SRC/neovim"

T="$SRC/.toolchains"
MAKE_ARGS=(CMAKE_BUILD_JOBS="$JOBS" WASM_DEPS_JOBS="$JOBS")
if [ "$(uname -s)" = Darwin ]; then
  CMAKE_DIR="$T/cmake-3.29.6-macos-universal"
  MAKE_ARGS+=(
    WASI_SDK_OS=macos WASI_SDK_ARCH=arm64
    CMAKE_TAR=cmake-3.29.6-macos-universal.tar.gz
    CMAKE_ROOT="$CMAKE_DIR"
    CMAKE="$CMAKE_DIR/CMake.app/Contents/bin/cmake"
  )
  CMAKE_BIN="$CMAKE_DIR/CMake.app/Contents/bin/cmake"
  # bundled Lua's configure step relies on GNU sed -i
  GNUBIN="$(brew --prefix)/opt/gnu-sed/libexec/gnubin"
  [ -x "$GNUBIN/sed" ] || { echo "need GNU sed: brew install gnu-sed" >&2; exit 1; }
  export PATH="$GNUBIN:$PATH"
  # host deps (bundled Lua's plain Makefile) don't pass -isysroot themselves
  export SDKROOT="${SDKROOT:-$(xcrun --show-sdk-path)}"
else
  ARCH="$(uname -m | sed 's/aarch64/arm64/')"
  CMAKE_BIN="$T/cmake-3.29.6-linux-$ARCH/bin/cmake"
fi
# Link our parser archive + libuv overrides when build-parsers.mjs has run.
# Objects (not an archive) so they override libuv-wasi's weak stubs.
P="$BUILD/parsers"
if [ -f "$P/libts_parsers.a" ]; then
  LINK=("$P"/*.o)
  LINK=("${LINK[@]/*-parser.o/}"); LINK=("${LINK[@]/*-scanner.o/}")
  PICASSO_LINK_FLAGS="${LINK[*]} $P/libts_parsers.a"
fi
MAKE_ARGS+=("PICASSO_LINK_FLAGS=${PICASSO_LINK_FLAGS:-}")
echo "extra link inputs: ${PICASSO_LINK_FLAGS:-none}"

cd "$SRC"
make "${MAKE_ARGS[@]}" wasm-toolchain wasm-build-tools
# Host Lua (codegen) must be built natively, so no cross toolchain in env yet.
# It links against luv etc.; build nvim's bundled host deps instead of relying
# on distro packages.
if [ ! -f neovim/.deps/usr/lib/libluv.a ]; then
  "$CMAKE_BIN" -S neovim/cmake.deps -B neovim/.deps \
    -DUSE_BUNDLED_LUAJIT=OFF -DUSE_BUNDLED_LUA=ON -DENABLE_WASMTIME=OFF
  "$CMAKE_BIN" --build neovim/.deps -j "$JOBS"
fi
# Point codegen at the host Lua/nlua0 we just built (nvim-wasm defaults to
# paths from its author's machine layout).
export HOST_LUA_PRG="$SRC/neovim/.deps/usr/bin/lua"
export HOST_NLUA0="$SRC/build-host/lib/libnlua0.so"
[ -f "$SRC/build-host/lib/libnlua0.dylib" ] && export HOST_NLUA0="$SRC/build-host/lib/libnlua0.dylib"
MAKE_ARGS+=(HOST_LUA_PRG="$HOST_LUA_PRG" HOST_NLUA0="$HOST_NLUA0")
make "${MAKE_ARGS[@]}" host-lua
make "${MAKE_ARGS[@]}" wasm
echo "built: $SRC/build-wasm/bin/nvim"
