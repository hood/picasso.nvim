// Runtime bundle: gzip( u32le indexLength | index JSON | file bytes... ).
// The index is [[path, size], ...] in data order. Produced by wasm/pack-runtime.mjs.
import { Directory, File, type Inode } from '@bjorn3/browser_wasi_shim';

export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function parseBundle(raw: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const indexLen = view.getUint32(0, true);
  const index: [string, number][] = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + indexLen)));
  const files = new Map<string, Uint8Array>();
  let off = 4 + indexLen;
  for (const [p, size] of index) {
    files.set(p, raw.subarray(off, off + size));
    off += size;
  }
  return files;
}

/** Builds a shim directory tree; paths are relative to the preopened root. */
export function buildTree(files: Map<string, Uint8Array>, extraDirs: string[] = []): Directory {
  const root = new Directory(new Map());
  const dirFor = (parts: string[]): Directory => {
    let dir = root;
    for (const part of parts) {
      let next = dir.contents.get(part);
      if (!next) {
        next = new Directory(new Map());
        dir.contents.set(part, next);
      }
      dir = next as Directory;
    }
    return dir;
  };
  for (const d of extraDirs) dirFor(d.split('/').filter(Boolean));
  for (const [p, bytes] of files) {
    const parts = p.split('/').filter(Boolean);
    const name = parts.pop()!;
    dirFor(parts).contents.set(name, new File(bytes) as Inode);
  }
  return root;
}
