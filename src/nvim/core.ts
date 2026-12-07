// Runs nvim.wasm (WASI) synchronously in the calling thread: a Web Worker in
// the browser, a worker_thread in tests. Bytes in via a SharedArrayBuffer ring,
// bytes out via onOutput. Everything else (msgpack-RPC, rendering) lives on
// the UI thread.
import {
  Fd,
  OpenDirectory,
  OpenFile,
  PreopenDirectory,
  WASI,
  WASIProcExit,
  wasi,
} from '@bjorn3/browser_wasi_shim';
import { buildTree } from './bundle.ts';
import { RingReader } from './ring.ts';

export interface NvimRunOptions {
  module: WebAssembly.Module;
  files: Map<string, Uint8Array>;
  input: SharedArrayBuffer;
  onOutput: (bytes: Uint8Array) => void;
  onStderr?: (text: string) => void;
  args?: string[];
  env?: Record<string, string>;
}

const ALL_RIGHTS = (1n << 30n) - 1n;

// wasi-libc's access()/fdopendir() check fs_rights_inheriting, which the shim
// reports as 0. Without this filereadable() is always 0 and readdir() empty.
let rightsPatched = false;
function patchRights() {
  if (rightsPatched) return;
  rightsPatched = true;
  for (const cls of [OpenDirectory, OpenFile] as const) {
    const orig = cls.prototype.fd_fdstat_get;
    cls.prototype.fd_fdstat_get = function (this: Fd) {
      const res = orig.call(this);
      if (res.fdstat) {
        res.fdstat.fs_rights_base = ALL_RIGHTS;
        res.fdstat.fs_rights_inherited = ALL_RIGHTS;
      }
      return res;
    };
  }
  // POSIX: stat("") is ENOENT, but the shim resolves "" to the directory
  // itself. nvim's netrw then sees the unnamed startup buffer as a directory
  // (isdirectory("") == 1) and takes it over.
  const dir = OpenDirectory.prototype;
  const filestat = dir.path_filestat_get;
  dir.path_filestat_get = function (this: OpenDirectory, flags: number, path: string) {
    if (path === '') return { ret: wasi.ERRNO_NOENT, filestat: null };
    return filestat.call(this, flags, path);
  };
  const open = dir.path_open;
  dir.path_open = function (this: OpenDirectory, ...args: Parameters<typeof open>) {
    if (args[1] === '') return { ret: wasi.ERRNO_NOENT, fd_obj: null };
    return open.apply(this, args);
  };
}

class StdinFd extends Fd {
  private reader: RingReader;
  constructor(reader: RingReader) {
    super();
    this.reader = reader;
  }
  fd_fdstat_get() {
    const fdstat = new wasi.Fdstat(wasi.FILETYPE_CHARACTER_DEVICE, 0);
    fdstat.fs_rights_base = BigInt(wasi.RIGHTS_FD_READ | wasi.RIGHTS_POLL_FD_READWRITE);
    return { ret: wasi.ERRNO_SUCCESS, fdstat };
  }
  fd_read(size: number) {
    if (this.reader.available() === 0) return { ret: wasi.ERRNO_AGAIN, data: new Uint8Array() };
    return { ret: wasi.ERRNO_SUCCESS, data: this.reader.read(size) };
  }
}

class SinkFd extends Fd {
  private write: (b: Uint8Array) => void;
  constructor(write: (b: Uint8Array) => void) {
    super();
    this.write = write;
  }
  fd_fdstat_get() {
    const fdstat = new wasi.Fdstat(wasi.FILETYPE_CHARACTER_DEVICE, 0);
    fdstat.fs_rights_base = BigInt(wasi.RIGHTS_FD_WRITE);
    return { ret: wasi.ERRNO_SUCCESS, fdstat };
  }
  fd_write(data: Uint8Array) {
    this.write(data.slice());
    return { ret: wasi.ERRNO_SUCCESS, nwritten: data.byteLength };
  }
}

export const NVIM_ROOT = '/nvim';

export function runNvim(opts: NvimRunOptions): number {
  patchRights();
  const reader = new RingReader(opts.input);
  const stdin = new StdinFd(reader);
  const stdout = new SinkFd(opts.onOutput);
  const decoder = new TextDecoder();
  const stderr = new SinkFd((b) => opts.onStderr?.(decoder.decode(b)));

  const nvimDir = buildTree(opts.files, ['home/.config/nvim', 'home/.local/state/nvim', 'tmp']);
  const root = new PreopenDirectory('/', new Map([['nvim', nvimDir]]));

  const env = {
    VIMRUNTIME: `${NVIM_ROOT}/runtime`,
    HOME: `${NVIM_ROOT}/home`,
    XDG_CONFIG_HOME: `${NVIM_ROOT}/home/.config`,
    XDG_DATA_HOME: `${NVIM_ROOT}/home/.local/share`,
    XDG_STATE_HOME: `${NVIM_ROOT}/home/.local/state`,
    TMPDIR: `${NVIM_ROOT}/tmp`,
    PWD: NVIM_ROOT,
    ...opts.env,
  };
  const args = ['nvim', '--embed', '-i', 'NONE', '-n', ...(opts.args ?? [])];
  const w = new WASI(
    args,
    Object.entries(env).map(([k, v]) => `${k}=${v}`),
    [stdin, stdout, stderr, root],
    { debug: false }, // default logs every FS call to the console
  );

  // Blocking poll: sleep on the input ring instead of the shim's busy loop.
  w.wasiImport.poll_oneoff = (inPtr: number, outPtr: number, nsubs: number, neventsPtr: number) => {
    const mem = () => new DataView((instance.exports.memory as WebAssembly.Memory).buffer);
    const now = () => BigInt(Math.round(performance.now() * 1e6));
    let deadline: bigint | null = null;
    const fdSubs: { userdata: bigint; type: number; fd: number }[] = [];
    const clockSubs: { userdata: bigint; at: bigint }[] = [];
    for (let i = 0; i < nsubs; i++) {
      const v = mem();
      const p = inPtr + i * 48;
      const userdata = v.getBigUint64(p, true);
      const tag = v.getUint8(p + 8);
      if (tag === wasi.EVENTTYPE_CLOCK) {
        const clockId = v.getUint32(p + 16, true);
        const timeout = v.getBigUint64(p + 24, true);
        const abs = (v.getUint16(p + 40, true) & wasi.SUBCLOCKFLAGS_SUBSCRIPTION_CLOCK_ABSTIME) !== 0;
        const base = clockId === wasi.CLOCKID_REALTIME ? BigInt(Date.now()) * 1000000n : now();
        const at = now() + (abs ? timeout - base : timeout);
        clockSubs.push({ userdata, at });
        deadline = deadline === null || at < deadline ? at : deadline;
      } else {
        fdSubs.push({ userdata, type: tag, fd: v.getUint32(p + 16, true) });
      }
    }
    const fdReady = (s: (typeof fdSubs)[number]) =>
      s.type === wasi.EVENTTYPE_FD_WRITE || s.fd !== 0 || reader.available() > 0;
    for (;;) {
      const events: { userdata: bigint; type: number; nbytes: bigint }[] = [];
      for (const s of fdSubs) {
        if (fdReady(s)) events.push({ userdata: s.userdata, type: s.type, nbytes: BigInt(s.fd === 0 ? reader.available() : 1) });
      }
      const t = now();
      for (const c of clockSubs) if (c.at <= t) events.push({ userdata: c.userdata, type: wasi.EVENTTYPE_CLOCK, nbytes: 0n });
      if (events.length) {
        const v = mem();
        events.forEach((e, i) => {
          const p = outPtr + i * 32;
          v.setBigUint64(p, e.userdata, true);
          v.setUint16(p + 8, 0, true);
          v.setUint8(p + 10, e.type);
          v.setBigUint64(p + 16, e.nbytes, true);
          v.setUint16(p + 24, 0, true);
        });
        v.setUint32(neventsPtr, events.length, true);
        return wasi.ERRNO_SUCCESS;
      }
      const waitMs = deadline === null ? Infinity : Math.max(0, Number(deadline - t) / 1e6);
      reader.wait(waitMs);
    }
  };

  const env_imports = {
    flock: () => 0,
    getpid: () => 1,
    uv_utf16_length_as_wtf8: () => 0,
    clock: () => Math.round(performance.now() * 1000),
  };

  let instance: WebAssembly.Instance;
  instance = new WebAssembly.Instance(opts.module, {
    wasi_snapshot_preview1: w.wasiImport,
    env: env_imports,
  });
  try {
    return w.start(instance as { exports: { memory: WebAssembly.Memory; _start: () => unknown } });
  } catch (e) {
    if (e instanceof WASIProcExit) return e.code;
    throw e;
  }
}
