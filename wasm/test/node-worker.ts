import { parentPort, workerData } from 'node:worker_threads';
import { runNvim } from '../../src/nvim/core.ts';

const { module, files, input } = workerData;
const code = runNvim({
  module,
  files,
  input,
  onOutput: (b) => parentPort!.postMessage({ out: b }, [b.buffer as ArrayBuffer]),
  onStderr: (t) => parentPort!.postMessage({ err: t }),
});
parentPort!.postMessage({ exit: code });
