// UI-thread side of an nvim.wasm instance: worker lifecycle, RPC, redraws.
import { Grid } from '../grid/grid.ts';
import { NvimClient } from './client.ts';
import { createRingBuffer } from './ring.ts';
import type { WorkerIn, WorkerOut } from './worker.ts';

export type SessionStatus =
  | { state: 'loading'; stage: string }
  | { state: 'ready' }
  | { state: 'error'; message: string };

export class NvimSession {
  client: NvimClient;
  grid: Grid;
  private worker: Worker;
  private readyResolve!: () => void;
  ready = new Promise<void>((r) => (this.readyResolve = r));
  onStatus?: (s: SessionStatus) => void;
  onRedrawFlush?: () => void;

  constructor(gridEl: HTMLElement) {
    if (!crossOriginIsolated) {
      throw new Error('This page must be cross-origin isolated (COOP/COEP headers) to run nvim.');
    }
    const input = createRingBuffer();
    this.grid = new Grid(gridEl);
    this.grid.onFlush = () => this.onRedrawFlush?.();
    this.client = new NvimClient(input, (method, params) => {
      if (method === 'redraw') this.grid.handleRedraw(params as unknown[][]);
    });
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<WorkerOut>) => {
      const m = ev.data;
      if (m.type === 'out') this.client.feed(m.bytes);
      else if (m.type === 'progress') this.onStatus?.({ state: 'loading', stage: m.stage });
      else if (m.type === 'stderr') console.debug('[nvim]', m.text.trimEnd());
      else if (m.type === 'error') this.onStatus?.({ state: 'error', message: m.message });
      else if (m.type === 'exit') this.onStatus?.({ state: 'error', message: `nvim exited (${m.code})` });
    };
    const start: WorkerIn = { type: 'start', input, base: new URL(`${import.meta.env.BASE_URL}nvim/`, location.href).href };
    this.worker.postMessage(start);
  }

  async attach(cols: number, rows: number) {
    await this.client.request('nvim_get_api_info');
    // --embed defers init.lua/plugins until the UI attaches
    await this.client.request('nvim_ui_attach', cols, rows, { rgb: true, ext_linegrid: true, ext_hlstate: true });
    this.onStatus?.({ state: 'ready' });
    this.readyResolve();
  }

  resize(cols: number, rows: number) {
    this.client.request('nvim_ui_try_resize', cols, rows).catch(() => {});
  }

  input(keys: string) {
    this.client.request('nvim_input', keys).catch(() => {});
  }

  mouse(button: string, action: string, mods: string, row: number, col: number) {
    this.client.request('nvim_input_mouse', button, action, mods, 0, row, col).catch(() => {});
  }

  paste(text: string) {
    this.client.request('nvim_paste', text, true, -1).catch(() => {});
  }

  dispose() {
    this.worker.terminate();
  }
}
