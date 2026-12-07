// msgpack-RPC client over the worker's byte streams.
import { encode, StreamDecoder } from './msgpack.ts';
import { RingWriter } from './ring.ts';

export type Notification = (method: string, params: unknown[]) => void;

export class NvimError extends Error {
  raw: unknown;
  constructor(raw: unknown) {
    super(Array.isArray(raw) ? String(raw[1]) : String(raw));
    this.raw = raw;
  }
}

export class NvimClient {
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  private decoder = new StreamDecoder((msg) => this.dispatch(msg as unknown[]));
  private writer: RingWriter;
  private onNotification: Notification;
  private onRequest?: (method: string, params: unknown[]) => unknown;

  constructor(
    input: SharedArrayBuffer,
    onNotification: Notification,
    onRequest?: (method: string, params: unknown[]) => unknown,
  ) {
    this.writer = new RingWriter(input);
    this.onNotification = onNotification;
    this.onRequest = onRequest;
  }

  /** Feed raw stdout bytes from the worker. */
  feed(bytes: Uint8Array) {
    this.decoder.push(bytes);
  }

  request<T = unknown>(method: string, ...params: unknown[]): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.writer.push(encode([0, id, method, params]));
    });
  }

  notify(method: string, ...params: unknown[]) {
    this.writer.push(encode([2, method, params]));
  }

  lua<T = unknown>(code: string, ...args: unknown[]): Promise<T> {
    return this.request<T>('nvim_exec_lua', code, args);
  }

  private dispatch(msg: unknown[]) {
    const kind = msg[0];
    if (kind === 1) {
      const [, id, err, result] = msg as [number, number, unknown, unknown];
      const p = this.pending.get(id);
      this.pending.delete(id);
      if (!p) return;
      if (err != null) p.reject(new NvimError(err));
      else p.resolve(result);
    } else if (kind === 2) {
      this.onNotification(msg[1] as string, (msg[2] as unknown[]) ?? []);
    } else if (kind === 0) {
      const [, id, method, params] = msg as [number, number, string, unknown[]];
      let result: unknown = null;
      let error: unknown = null;
      try {
        result = this.onRequest?.(method, params) ?? null;
      } catch (e) {
        error = String(e);
      }
      this.writer.push(encode([1, id, error, result]));
    }
  }
}
