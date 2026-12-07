// Minimal msgpack codec for nvim's RPC: streaming decode (stdout arrives in
// arbitrary chunks) and encode for requests. Ext types (Buffer/Window/Tabpage)
// decode to { ext, data } and encode back unchanged.

export class Ext {
  type: number;
  data: Uint8Array;
  constructor(type: number, data: Uint8Array) {
    this.type = type;
    this.data = data;
  }
}

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

class Incomplete extends Error {}

export class StreamDecoder {
  private buf: Uint8Array = new Uint8Array(0);
  private pos = 0;

  private onValue: (v: unknown) => void;
  constructor(onValue: (v: unknown) => void) {
    this.onValue = onValue;
  }

  push(chunk: Uint8Array) {
    if (this.pos < this.buf.length) {
      const merged = new Uint8Array(this.buf.length - this.pos + chunk.length);
      merged.set(this.buf.subarray(this.pos));
      merged.set(chunk, this.buf.length - this.pos);
      this.buf = merged;
    } else {
      this.buf = chunk;
    }
    this.pos = 0;
    for (;;) {
      if (this.pos >= this.buf.length) return;
      const start = this.pos;
      let value: unknown;
      try {
        value = this.read();
      } catch (e) {
        if (e instanceof Incomplete) {
          this.pos = start;
          return;
        }
        throw e;
      }
      this.onValue(value);
    }
  }

  private need(n: number) {
    if (this.pos + n > this.buf.length) throw new Incomplete();
  }
  private u8() {
    this.need(1);
    return this.buf[this.pos++];
  }
  private view(n: number) {
    this.need(n);
    const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, n);
    this.pos += n;
    return v;
  }
  private bytes(n: number) {
    this.need(n);
    const b = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return b;
  }
  private str(n: number) {
    return textDecoder.decode(this.bytes(n));
  }
  private arr(n: number) {
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = this.read();
    return out;
  }
  private map(n: number) {
    const out: Record<string, unknown> = {};
    for (let i = 0; i < n; i++) {
      const k = this.read();
      out[String(k)] = this.read();
    }
    return out;
  }
  private ext(n: number) {
    const type = this.view(1).getInt8(0);
    return new Ext(type, this.bytes(n).slice());
  }

  private read(): unknown {
    const b = this.u8();
    if (b <= 0x7f) return b;
    if (b >= 0xe0) return b - 0x100;
    if ((b & 0xf0) === 0x80) return this.map(b & 0x0f);
    if ((b & 0xf0) === 0x90) return this.arr(b & 0x0f);
    if ((b & 0xe0) === 0xa0) return this.str(b & 0x1f);
    switch (b) {
      case 0xc0: return null;
      case 0xc2: return false;
      case 0xc3: return true;
      case 0xc4: return this.bytes(this.u8()).slice();
      case 0xc5: return this.bytes(this.view(2).getUint16(0)).slice();
      case 0xc6: return this.bytes(this.view(4).getUint32(0)).slice();
      case 0xc7: return this.ext(this.u8());
      case 0xc8: return this.ext(this.view(2).getUint16(0));
      case 0xc9: return this.ext(this.view(4).getUint32(0));
      case 0xca: return this.view(4).getFloat32(0);
      case 0xcb: return this.view(8).getFloat64(0);
      case 0xcc: return this.u8();
      case 0xcd: return this.view(2).getUint16(0);
      case 0xce: return this.view(4).getUint32(0);
      case 0xcf: return Number(this.view(8).getBigUint64(0));
      case 0xd0: return this.view(1).getInt8(0);
      case 0xd1: return this.view(2).getInt16(0);
      case 0xd2: return this.view(4).getInt32(0);
      case 0xd3: return Number(this.view(8).getBigInt64(0));
      case 0xd4: return this.ext(1);
      case 0xd5: return this.ext(2);
      case 0xd6: return this.ext(4);
      case 0xd7: return this.ext(8);
      case 0xd8: return this.ext(16);
      case 0xd9: return this.str(this.u8());
      case 0xda: return this.str(this.view(2).getUint16(0));
      case 0xdb: return this.str(this.view(4).getUint32(0));
      case 0xdc: return this.arr(this.view(2).getUint16(0));
      case 0xdd: return this.arr(this.view(4).getUint32(0));
      case 0xde: return this.map(this.view(2).getUint16(0));
      case 0xdf: return this.map(this.view(4).getUint32(0));
    }
    throw new Error(`msgpack: bad byte 0x${b.toString(16)}`);
  }
}

export function encode(value: unknown): Uint8Array {
  const out: number[] = [];
  const u16 = (n: number) => out.push((n >> 8) & 0xff, n & 0xff);
  const u32 = (n: number) => out.push((n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
  const write = (v: unknown): void => {
    if (v === null || v === undefined) out.push(0xc0);
    else if (v === false) out.push(0xc2);
    else if (v === true) out.push(0xc3);
    else if (typeof v === 'number') {
      if (Number.isInteger(v) && v >= -0x80000000 && v <= 0xffffffff) {
        if (v >= 0 && v <= 0x7f) out.push(v);
        else if (v < 0 && v >= -32) out.push(v & 0xff);
        else if (v >= 0) {
          out.push(0xce);
          u32(v);
        } else {
          out.push(0xd2);
          u32(v >>> 0);
        }
      } else {
        const b = new Uint8Array(8);
        new DataView(b.buffer).setFloat64(0, v);
        out.push(0xcb, ...b);
      }
    } else if (typeof v === 'string') {
      const b = textEncoder.encode(v);
      if (b.length < 32) out.push(0xa0 | b.length);
      else if (b.length < 0x100) out.push(0xd9, b.length);
      else if (b.length < 0x10000) {
        out.push(0xda);
        u16(b.length);
      } else {
        out.push(0xdb);
        u32(b.length);
      }
      for (const x of b) out.push(x);
    } else if (v instanceof Uint8Array) {
      out.push(0xc6);
      u32(v.length);
      for (const x of v) out.push(x);
    } else if (v instanceof Ext) {
      out.push(0xc9);
      u32(v.data.length);
      out.push(v.type & 0xff, ...v.data);
    } else if (Array.isArray(v)) {
      if (v.length < 16) out.push(0x90 | v.length);
      else {
        out.push(0xdd);
        u32(v.length);
      }
      v.forEach(write);
    } else if (typeof v === 'object') {
      const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
      if (entries.length < 16) out.push(0x80 | entries.length);
      else {
        out.push(0xdf);
        u32(entries.length);
      }
      for (const [k, x] of entries) {
        write(k);
        write(x);
      }
    } else throw new Error(`msgpack: cannot encode ${typeof v}`);
  };
  write(value);
  return new Uint8Array(out);
}
