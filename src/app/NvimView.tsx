import { useEffect, useRef } from 'react';
import { translateKey } from '../nvim/keys.ts';
import picassoLua from '../nvim/picasso.lua?raw';
import { NvimSession } from '../nvim/session.ts';
import { SAMPLES } from '../samples/index.ts';
import { themeToPreviewLua } from '../theme/lua.ts';
import { useTheme } from '../theme/store.ts';
import { useApp, type Inspection, type NvimHl } from './store.ts';

const FONT_SIZE = 14;
const LINE_HEIGHT = 1.3;

function measureCell(el: HTMLElement) {
  const probe = document.createElement('span');
  probe.textContent = 'M'.repeat(100);
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  el.appendChild(probe);
  const w = probe.getBoundingClientRect().width / 100;
  probe.remove();
  return { w, h: Math.ceil(FONT_SIZE * LINE_HEIGHT) };
}

/** Sends the latest theme to nvim; coalesces bursts (e.g. dragging a color). */
function themeSync(session: NvimSession) {
  let inflight = false;
  let pending = false;
  const refreshHl = async () => {
    const hl = await session.client.request<Record<string, NvimHl>>('nvim_get_hl', 0, {});
    useApp.getState().set({ hl });
  };
  const push = async () => {
    if (inflight) {
      pending = true;
      return;
    }
    inflight = true;
    try {
      await session.client.lua(themeToPreviewLua(useTheme.getState().theme));
      await refreshHl();
    } catch (e) {
      console.error('theme apply failed', e);
    } finally {
      inflight = false;
      if (pending) {
        pending = false;
        push();
      }
    }
  };
  return push;
}

export function NvimView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const status = useApp((s) => s.status);

  useEffect(() => {
    const host = hostRef.current!;
    const gridEl = gridRef.current!;
    let session: NvimSession;
    try {
      session = new NvimSession(gridEl);
    } catch (e) {
      useApp.getState().set({ status: { state: 'error', message: String(e instanceof Error ? e.message : e) } });
      return;
    }
    const cell = measureCell(gridEl);
    session.grid.setCellSize(cell.w, cell.h);
    session.onStatus = (s) => useApp.getState().set({ status: s });
    const size = () => ({
      cols: Math.max(40, Math.floor(host.clientWidth / cell.w)),
      rows: Math.max(10, Math.floor(host.clientHeight / cell.h)),
    });

    let disposed = false;
    const pushTheme = themeSync(session);
    (async () => {
      const { cols, rows } = size();
      await session.attach(cols, rows);
      if (disposed) return;
      const c = session.client;
      await c.lua(`local src = ...; _G.picasso = assert(loadstring(src, '=picasso.lua'))()`, picassoLua);
      await c.lua('picasso.setup()');
      await loadSample(session, useApp.getState().sample);
      await pushTheme();
      useApp.getState().set({ session });
      gridEl.focus();
    })().catch((e) => useApp.getState().set({ status: { state: 'error', message: String(e) } }));

    const ro = new ResizeObserver(() => {
      const { cols, rows } = size();
      if (cols !== session.grid.cols || rows !== session.grid.rows) session.resize(cols, rows);
    });
    ro.observe(host);

    const unsubTheme = useTheme.subscribe((s, prev) => {
      if (s.theme !== prev.theme) pushTheme();
    });

    return () => {
      disposed = true;
      ro.disconnect();
      unsubTheme();
      session.dispose();
      useApp.getState().set({ session: null });
    };
  }, []);

  const session = useApp((s) => s.session);

  const cellFromEvent = (e: React.MouseEvent) => {
    const g = session!.grid;
    const r = gridRef.current!.getBoundingClientRect();
    return { row: Math.floor((e.clientY - r.top) / g.cellH), col: Math.floor((e.clientX - r.left) / g.cellW) };
  };
  const mods = (e: React.MouseEvent | React.WheelEvent) => (e.ctrlKey ? 'C' : '') + (e.shiftKey ? 'S' : '') + (e.altKey ? 'A' : '');
  const button = (b: number) => (b === 2 ? 'right' : b === 1 ? 'middle' : 'left');

  return (
    <div className="nv-host" ref={hostRef}>
      <div
        ref={gridRef}
        className="nv-grid"
        tabIndex={0}
        style={{ fontSize: FONT_SIZE, lineHeight: `${Math.ceil(FONT_SIZE * LINE_HEIGHT)}px` }}
        onKeyDown={(e) => {
          if (!session) return;
          if (e.metaKey && (e.key === 'z' || e.key === 'Z')) return; // app undo/redo
          const keys = translateKey(e.nativeEvent);
          if (keys) {
            e.preventDefault();
            session.input(keys);
          }
        }}
        onPaste={(e) => {
          e.preventDefault();
          session?.paste(e.clipboardData.getData('text/plain'));
        }}
        onMouseDown={(e) => {
          if (!session) return;
          gridRef.current!.focus();
          const { row, col } = cellFromEvent(e);
          session.mouse(button(e.button), 'press', mods(e), row, col);
          inspect(session, row, col);
        }}
        onMouseMove={(e) => {
          if (!session || !e.buttons) return;
          const { row, col } = cellFromEvent(e);
          session.mouse(button(e.button), 'drag', mods(e), row, col);
        }}
        onMouseUp={(e) => {
          if (!session) return;
          const { row, col } = cellFromEvent(e);
          session.mouse(button(e.button), 'release', mods(e), row, col);
        }}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => {
          if (!session) return;
          const { row, col } = cellFromEvent(e);
          session.mouse('wheel', e.deltaY > 0 ? 'down' : 'up', mods(e), row, col);
        }}
      />
      {status.state !== 'ready' && (
        <div className="nv-overlay">
          {status.state === 'loading' ? (
            <p>{status.stage === 'downloading' ? 'Downloading Neovim (≈10 MB, cached after the first visit)…' : 'Starting Neovim…'}</p>
          ) : (
            <pre className="nv-error">{status.message}</pre>
          )}
        </div>
      )}
    </div>
  );
}

async function inspect(session: NvimSession, row: number, col: number) {
  const cell = session.grid.cellAt(row, col);
  if (!cell) return;
  const base: Inspection = { cell };
  useApp.getState().set({ inspection: base });
  try {
    const pos = await session.client.lua<Omit<Inspection, 'cell'>>('return picasso.inspect(...)', row, col);
    useApp.getState().set({ inspection: { ...base, ...pos } });
  } catch (e) {
    console.warn('inspect failed', e);
  }
}

export async function loadSample(session: NvimSession, key: string) {
  const sample = SAMPLES[key] ?? SAMPLES.lua;
  await session.client.lua('picasso.load(...)', sample);
  const catalog = await session.client.lua<string[]>('return picasso.catalog()');
  useApp.getState().set({ catalog, scenes: [], inspection: null });
}
