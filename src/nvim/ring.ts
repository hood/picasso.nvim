// Single-producer/single-consumer byte ring over a SharedArrayBuffer.
// ctrl[0] = read index (owned by the nvim worker), ctrl[1] = write index (owned
// by the UI thread). The worker blocks on ctrl[1] with Atomics.wait while idle.

export const RING_CAPACITY = 1 << 20;

export function createRingBuffer(capacity = RING_CAPACITY): SharedArrayBuffer {
  return new SharedArrayBuffer(8 + capacity);
}

export class RingWriter {
  private ctrl: Int32Array;
  private data: Uint8Array;
  private backlog: Uint8Array[] = [];

  constructor(buffer: SharedArrayBuffer) {
    this.ctrl = new Int32Array(buffer, 0, 2);
    this.data = new Uint8Array(buffer, 8);
  }

  push(bytes: Uint8Array): void {
    this.backlog.push(bytes);
    this.flush();
  }

  /** Writes as much backlog as fits; returns true when the backlog is empty. */
  flush(): boolean {
    const cap = this.data.length;
    let tail = Atomics.load(this.ctrl, 1);
    while (this.backlog.length) {
      const head = Atomics.load(this.ctrl, 0);
      const free = (head - tail - 1 + cap) % cap;
      if (free === 0) break;
      const chunk = this.backlog[0];
      const n = Math.min(free, chunk.length);
      for (let i = 0; i < n; i++) this.data[(tail + i) % cap] = chunk[i];
      tail = (tail + n) % cap;
      if (n === chunk.length) this.backlog.shift();
      else this.backlog[0] = chunk.subarray(n);
    }
    Atomics.store(this.ctrl, 1, tail);
    Atomics.notify(this.ctrl, 1);
    if (this.backlog.length) setTimeout(() => this.flush(), 4);
    return this.backlog.length === 0;
  }
}

export class RingReader {
  private ctrl: Int32Array;
  private data: Uint8Array;

  constructor(buffer: SharedArrayBuffer) {
    this.ctrl = new Int32Array(buffer, 0, 2);
    this.data = new Uint8Array(buffer, 8);
  }

  available(): number {
    const cap = this.data.length;
    return (Atomics.load(this.ctrl, 1) - Atomics.load(this.ctrl, 0) + cap) % cap;
  }

  read(max: number): Uint8Array {
    const cap = this.data.length;
    let head = Atomics.load(this.ctrl, 0);
    const n = Math.min(max, this.available());
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = this.data[(head + i) % cap];
    head = (head + n) % cap;
    Atomics.store(this.ctrl, 0, head);
    return out;
  }

  /** Blocks until input arrives or timeoutMs elapses (Infinity = forever). */
  wait(timeoutMs: number): void {
    const tail = Atomics.load(this.ctrl, 1);
    if (tail !== Atomics.load(this.ctrl, 0)) return;
    Atomics.wait(this.ctrl, 1, tail, timeoutMs);
  }
}
