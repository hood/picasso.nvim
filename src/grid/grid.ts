// nvim UI protocol (ext_linegrid + ext_hlstate) -> DOM. One grid, no multigrid:
// nvim composes floats/splits/popups itself, exactly like a TUI would see it.

export interface HlAttrs {
  foreground?: number;
  background?: number;
  special?: number;
  reverse?: boolean;
  italic?: boolean;
  bold?: boolean;
  strikethrough?: boolean;
  underline?: boolean;
  undercurl?: boolean;
  underdouble?: boolean;
  underdotted?: boolean;
  underdashed?: boolean;
  altfont?: boolean;
  blend?: number;
  url?: string;
}

/** One layer of what produced a highlight (ext_hlstate "info"). */
export interface HlInfo {
  kind: 'ui' | 'syntax' | 'terminal';
  ui_name?: string;
  hi_name?: string;
  id?: number;
}

export interface ModeInfo {
  name: string;
  cursor_shape?: 'block' | 'horizontal' | 'vertical';
  cell_percentage?: number;
  attr_id?: number;
}

export interface CellRef {
  row: number;
  col: number;
  text: string;
  hlId: number;
  attrs: HlAttrs;
  info: HlInfo[];
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

export class Grid {
  cols = 0;
  rows = 0;
  text: string[][] = [];
  hl: number[][] = [];
  attrs = new Map<number, HlAttrs>();
  info = new Map<number, HlInfo[]>();
  defaults = { fg: 0xe0e2ea, bg: 0x14161b, sp: 0xff0000 };
  cursor = { row: 0, col: 0 };
  modes: ModeInfo[] = [];
  mode = 0;
  modeName = 'normal';

  private dirtyRows = new Set<number>();
  private stylesDirty = true;
  private root: HTMLElement;
  private rowEls: HTMLDivElement[] = [];
  private cursorEl: HTMLDivElement;
  private styleEl: HTMLStyleElement;
  cellW = 8;
  cellH = 16;
  onFlush?: () => void;

  constructor(root: HTMLElement) {
    this.root = root;
    this.styleEl = document.createElement('style');
    document.head.appendChild(this.styleEl);
    this.cursorEl = document.createElement('div');
    this.cursorEl.className = 'nv-cursor';
  }

  setCellSize(w: number, h: number) {
    this.cellW = w;
    this.cellH = h;
    this.root.style.setProperty('--cell-w', `${w}px`);
    this.root.style.setProperty('--cell-h', `${h}px`);
    this.dirtyRows = new Set(this.rowEls.map((_, i) => i));
  }

  handleRedraw(batch: unknown[][]) {
    for (const [name, ...calls] of batch as [string, ...unknown[][]][]) {
      const handler = (this as unknown as Record<string, (...a: unknown[]) => void>)[`on_${name}`];
      if (!handler) continue;
      for (const args of calls) handler.apply(this, args);
    }
  }

  // -- redraw events -------------------------------------------------------

  on_grid_resize(_grid: number, cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    this.text = Array.from({ length: rows }, () => Array(cols).fill(' '));
    this.hl = Array.from({ length: rows }, () => Array(cols).fill(0));
    this.root.replaceChildren();
    this.rowEls = Array.from({ length: rows }, () => {
      const el = document.createElement('div');
      el.className = 'nv-row';
      this.root.appendChild(el);
      return el;
    });
    this.root.appendChild(this.cursorEl);
    this.dirtyRows = new Set(this.rowEls.map((_, i) => i));
  }

  on_default_colors_set(fg: number, bg: number, sp: number) {
    this.defaults = { fg: fg < 0 ? 0xe0e2ea : fg, bg: bg < 0 ? 0x14161b : bg, sp: sp < 0 ? 0xff0000 : sp };
    this.stylesDirty = true;
    this.dirtyRows = new Set(this.rowEls.map((_, i) => i));
  }

  on_hl_attr_define(id: number, rgb: HlAttrs, _cterm: unknown, info: HlInfo[]) {
    this.attrs.set(id, rgb);
    this.info.set(id, info ?? []);
    this.stylesDirty = true;
  }

  on_grid_line(_grid: number, row: number, colStart: number, cells: [string, number?, number?][]) {
    const text = this.text[row];
    const hl = this.hl[row];
    if (!text) return;
    let col = colStart;
    let hlId = 0;
    for (const [t, id, repeat] of cells) {
      if (id !== undefined) hlId = id;
      for (let i = 0; i < (repeat ?? 1); i++) {
        text[col] = t;
        hl[col] = hlId;
        col++;
      }
    }
    this.dirtyRows.add(row);
  }

  on_grid_clear() {
    for (let r = 0; r < this.rows; r++) {
      this.text[r].fill(' ');
      this.hl[r].fill(0);
      this.dirtyRows.add(r);
    }
  }

  on_grid_scroll(_g: number, top: number, bot: number, left: number, right: number, rows: number) {
    const move = (dst: number, src: number) => {
      for (let c = left; c < right; c++) {
        this.text[dst][c] = this.text[src][c];
        this.hl[dst][c] = this.hl[src][c];
      }
      this.dirtyRows.add(dst);
    };
    if (rows > 0) for (let r = top; r < bot - rows; r++) move(r, r + rows);
    else for (let r = bot - 1; r >= top - rows; r--) move(r, r + rows);
  }

  on_grid_cursor_goto(_g: number, row: number, col: number) {
    this.cursor = { row, col };
  }

  on_mode_info_set(_enabled: boolean, modes: ModeInfo[]) {
    this.modes = modes;
  }

  on_mode_change(name: string, idx: number) {
    this.modeName = name;
    this.mode = idx;
  }

  on_flush() {
    if (this.stylesDirty) this.writeStyles();
    for (const r of this.dirtyRows) this.renderRow(r);
    this.dirtyRows.clear();
    this.renderCursor();
    this.onFlush?.();
  }

  // -- rendering -----------------------------------------------------------

  /** Resolved colors the way a TUI with termguicolors would paint them. */
  resolve(id: number) {
    const a = this.attrs.get(id) ?? {};
    let fg = a.foreground ?? this.defaults.fg;
    let bg = a.background ?? this.defaults.bg;
    if (a.reverse) [fg, bg] = [bg, fg];
    const sp = a.special ?? (a.undercurl || a.underdouble || a.underdotted || a.underdashed || a.underline ? fg : this.defaults.sp);
    return { fg, bg, sp, a };
  }

  private writeStyles() {
    const rules: string[] = [];
    for (const id of [0, ...this.attrs.keys()]) {
      const { fg, bg, sp, a } = this.resolve(id);
      const deco: string[] = [];
      let style = 'solid';
      if (a.underline) deco.push('underline');
      if (a.undercurl) (deco.push('underline'), (style = 'wavy'));
      if (a.underdouble) (deco.push('underline'), (style = 'double'));
      if (a.underdotted) (deco.push('underline'), (style = 'dotted'));
      if (a.underdashed) (deco.push('underline'), (style = 'dashed'));
      if (a.strikethrough) deco.push('line-through');
      rules.push(
        `.nv-grid .h${id}{color:${hex(fg)};background:${hex(bg)};` +
          (a.bold ? 'font-weight:bold;' : '') +
          (a.italic ? 'font-style:italic;' : '') +
          (deco.length ? `text-decoration:${[...new Set(deco)].join(' ')} ${style} ${hex(sp)};` : '') +
          '}',
      );
    }
    rules.push(`.nv-grid{background:${hex(this.defaults.bg)};color:${hex(this.defaults.fg)}}`);
    this.styleEl.textContent = rules.join('\n');
    this.stylesDirty = false;
  }

  private renderRow(r: number) {
    const el = this.rowEls[r];
    if (!el) return;
    const text = this.text[r];
    const hl = this.hl[r];
    const frag = document.createDocumentFragment();
    let c = 0;
    while (c < this.cols) {
      const id = hl[c];
      let s = '';
      const start = c;
      while (c < this.cols && hl[c] === id) {
        // wide chars are followed by an empty cell
        s += text[c];
        c++;
      }
      const span = document.createElement('span');
      span.className = `h${id}`;
      span.style.width = `${(c - start) * this.cellW}px`;
      span.dataset.col = String(start);
      span.textContent = s;
      frag.appendChild(span);
    }
    el.replaceChildren(frag);
  }

  private renderCursor() {
    const { row, col } = this.cursor;
    const mode = this.modes[this.mode];
    const shape = mode?.cursor_shape ?? 'block';
    const pct = (mode?.cell_percentage || 100) / 100;
    const cellId = this.hl[row]?.[col] ?? 0;
    const cell = this.resolve(cellId);
    // attr_id 0 means "reverse of the cell under the cursor"
    const cur = mode?.attr_id ? this.resolve(mode.attr_id) : null;
    const curBg = cur && this.attrs.get(mode!.attr_id!)?.background !== undefined ? cur.bg : cell.fg;
    const curFg = cur && this.attrs.get(mode!.attr_id!)?.foreground !== undefined ? cur.fg : cell.bg;
    const s = this.cursorEl.style;
    s.left = `${col * this.cellW}px`;
    s.top = `${row * this.cellH}px`;
    s.background = hex(curBg);
    s.color = hex(curFg);
    if (shape === 'block') {
      s.width = `${this.cellW}px`;
      s.height = `${this.cellH}px`;
      s.marginTop = '0';
      this.cursorEl.textContent = this.text[row]?.[col] ?? ' ';
    } else if (shape === 'vertical') {
      s.width = `${Math.max(1, Math.round(this.cellW * pct))}px`;
      s.height = `${this.cellH}px`;
      s.marginTop = '0';
      this.cursorEl.textContent = '';
    } else {
      const h = Math.max(1, Math.round(this.cellH * pct));
      s.width = `${this.cellW}px`;
      s.height = `${h}px`;
      s.marginTop = `${this.cellH - h}px`;
      this.cursorEl.textContent = '';
    }
  }

  cellAt(row: number, col: number): CellRef | null {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) return null;
    const hlId = this.hl[row][col];
    return { row, col, text: this.text[row][col], hlId, attrs: this.attrs.get(hlId) ?? {}, info: this.info.get(hlId) ?? [] };
  }
}
