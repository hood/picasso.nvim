// Boots public/nvim/* in a worker_thread exactly like the browser worker does.
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { gunzip, parseBundle } from '../../src/nvim/bundle.ts';
import { NvimClient } from '../../src/nvim/client.ts';
import { createRingBuffer } from '../../src/nvim/ring.ts';

export async function boot(onNotification: (m: string, p: unknown[]) => void = () => {}) {
  const root = new URL('../../public/nvim/', import.meta.url);
  const t0 = performance.now();
  const module = await WebAssembly.compile((await gunzip(fs.readFileSync(new URL('nvim.wasm.bin', root)))) as BufferSource);
  const files = parseBundle(await gunzip(fs.readFileSync(new URL('runtime.bundle.bin', root))));
  const tLoad = performance.now() - t0;
  const input = createRingBuffer();
  const client = new NvimClient(input, onNotification);
  const worker = new Worker(new URL('./node-worker.ts', import.meta.url), { workerData: { module, files, input } });
  worker.on('message', (m) => {
    if (m.out) client.feed(new Uint8Array(m.out.buffer ?? m.out));
    if (m.err) process.stderr.write(`[nvim stderr] ${m.err}`);
    if (m.exit !== undefined) console.log('nvim exited', m.exit);
  });
  worker.on('error', (e) => console.error('worker error', e));
  await client.request('nvim_get_api_info');
  return { client, worker, tLoad, tBoot: performance.now() - t0 };
}
