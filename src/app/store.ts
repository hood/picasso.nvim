import { create } from 'zustand';
import type { CellRef } from '../grid/grid.ts';
import type { NvimSession, SessionStatus } from '../nvim/session.ts';
import { DEFAULT_SAMPLE } from '../samples/index.ts';

/** nvim_get_hl(0, {}) entry: either a link or resolved attributes (rgb ints). */
export interface NvimHl {
  link?: string;
  fg?: number;
  bg?: number;
  sp?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  undercurl?: boolean;
  underdouble?: boolean;
  underdotted?: boolean;
  underdashed?: boolean;
  strikethrough?: boolean;
  reverse?: boolean;
  default?: boolean;
}

export interface Inspection {
  cell: CellRef;
  ft?: string;
  row?: number;
  col?: number;
  treesitter?: { capture: string; lang: string; group: string; link?: string }[];
  extmarks?: { group: string }[];
  syntax?: { group: string; link?: string }[];
}

export const SCENES = ['split', 'float', 'pmenu', 'visual', 'fold', 'diff', 'message'] as const;
export type Scene = (typeof SCENES)[number];

interface AppState {
  session: NvimSession | null;
  status: SessionStatus;
  sample: string;
  scenes: Scene[];
  /** Every highlight group nvim knows, plus captures of the current buffer. */
  catalog: string[];
  /** Live highlight state from nvim (defaults + theme), refreshed after each apply. */
  hl: Record<string, NvimHl>;
  inspection: Inspection | null;
  set: (p: Partial<AppState>) => void;
}

export const useApp = create<AppState>((set) => ({
  session: null,
  status: { state: 'loading', stage: 'downloading' },
  sample: localStorage.getItem('picasso.sample') ?? DEFAULT_SAMPLE,
  scenes: [],
  catalog: [],
  hl: {},
  inspection: null,
  set: (p) => set(p),
}));

useApp.subscribe((s, prev) => {
  if (s.sample !== prev.sample) localStorage.setItem('picasso.sample', s.sample);
});

/** Follows links (and nvim's dotted @capture fallback) to the attrs nvim paints with. */
export function resolveHl(hl: Record<string, NvimHl>, name: string): { attrs: NvimHl; chain: string[] } {
  const chain: string[] = [];
  let cur: string | undefined = name;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    chain.push(cur);
    const h: NvimHl | undefined = hl[cur];
    if (!h) {
      if (cur.startsWith('@') && cur.includes('.')) {
        cur = cur.slice(0, cur.lastIndexOf('.'));
        continue;
      }
      return { attrs: {}, chain };
    }
    if (h.link) {
      cur = h.link;
      continue;
    }
    return { attrs: h, chain };
  }
  return { attrs: {}, chain };
}
