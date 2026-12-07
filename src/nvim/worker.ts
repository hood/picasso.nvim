// Web Worker entry: boots nvim.wasm and pipes bytes to/from the UI thread.
import { gunzip, parseBundle } from './bundle.ts';
import { runNvim } from './core.ts';

export type WorkerIn = { type: 'start'; input: SharedArrayBuffer; base: string };
export type WorkerOut =
  | { type: 'progress'; stage: string }
  | { type: 'out'; bytes: Uint8Array }
  | { type: 'stderr'; text: string }
  | { type: 'exit'; code: number }
  | { type: 'error'; message: string };

const post = (m: WorkerOut, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = async (ev: MessageEvent<WorkerIn>) => {
  if (ev.data.type !== 'start') return;
  const { input, base } = ev.data;
  try {
    post({ type: 'progress', stage: 'downloading' });
    const get = async (name: string) => {
      const res = await fetch(new URL(name, base)).catch((e) => {
        throw new Error(`fetching ${name}: ${e}`);
      });
      if (!res.ok) throw new Error(`fetching ${name}: HTTP ${res.status}`);
      return res;
    };
    // Both ship gzipped and are inflated here: not every static host compresses
    // wasm, and a .gz name would make servers add Content-Encoding instead.
    const inflate = async (name: string) => gunzip(new Uint8Array(await (await get(name)).arrayBuffer()));
    const [wasm, bundle] = await Promise.all([inflate('nvim.wasm.bin'), inflate('runtime.bundle.bin')]);
    const module = await WebAssembly.compile(wasm as BufferSource);
    post({ type: 'progress', stage: 'starting' });
    const files = parseBundle(bundle);
    const code = runNvim({
      module,
      files,
      input,
      onOutput: (bytes) => post({ type: 'out', bytes }, [bytes.buffer]),
      onStderr: (text) => post({ type: 'stderr', text }),
    });
    post({ type: 'exit', code });
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? `${e.message}\n${e.stack}` : String(e) });
  }
};
