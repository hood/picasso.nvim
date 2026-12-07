import { create } from 'zustand';
import { defaultTheme, isEmptyDef, type ColorField, type GroupDef, type Theme } from './model.ts';

const STORAGE_KEY = 'picasso.theme.v1';
const HISTORY_LIMIT = 200;

function load(): Theme {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...defaultTheme(), ...JSON.parse(raw) };
  } catch {
    // corrupted storage: start fresh
  }
  return defaultTheme();
}

interface State {
  theme: Theme;
  past: Theme[];
  future: Theme[];
  selectedGroup: string | null;
  selectedColor: string | null;
  /** Coalesces rapid edits (color dragging) into one undo step. */
  editKey: string | null;

  set: (fn: (t: Theme) => Theme, editKey?: string) => void;
  undo: () => void;
  redo: () => void;
  replace: (t: Theme) => void;
  selectGroup: (g: string | null) => void;
  selectColor: (c: string | null) => void;

  setGroup: (group: string, def: GroupDef | null, editKey?: string) => void;
  patchGroup: (group: string, patch: Partial<GroupDef>, editKey?: string) => void;
  assign: (groups: string[], field: ColorField, color: string | undefined) => void;
  setColor: (name: string, hex: string) => void;
  addColor: (name: string, hex: string) => void;
  renameColor: (from: string, to: string) => void;
  removeColor: (name: string) => void;
}

const clean = (def: GroupDef): GroupDef =>
  Object.fromEntries(Object.entries(def).filter(([, v]) => v !== undefined && v !== false && v !== '')) as GroupDef;

export const useTheme = create<State>((set, get) => ({
  theme: load(),
  past: [],
  future: [],
  selectedGroup: 'Normal',
  selectedColor: null,
  editKey: null,

  set: (fn, editKey) => {
    const { theme, past, editKey: lastKey } = get();
    const next = fn(theme);
    if (next === theme) return;
    const coalesce = editKey !== undefined && editKey === lastKey;
    set({
      theme: next,
      past: coalesce ? past : [...past, theme].slice(-HISTORY_LIMIT),
      future: [],
      editKey: editKey ?? null,
    });
  },
  undo: () => {
    const { past, theme, future } = get();
    if (!past.length) return;
    set({ theme: past[past.length - 1], past: past.slice(0, -1), future: [theme, ...future], editKey: null });
  },
  redo: () => {
    const { past, theme, future } = get();
    if (!future.length) return;
    set({ theme: future[0], past: [...past, theme], future: future.slice(1), editKey: null });
  },
  replace: (t) => get().set(() => t),
  selectGroup: (g) => set({ selectedGroup: g }),
  selectColor: (c) => set({ selectedColor: c }),

  setGroup: (group, def, editKey) =>
    get().set((t) => {
      const groups = { ...t.groups };
      if (!def || isEmptyDef(clean(def))) delete groups[group];
      else groups[group] = clean(def);
      return { ...t, groups };
    }, editKey),
  patchGroup: (group, patch, editKey) => {
    const current = get().theme.groups[group] ?? {};
    // linking and styling are mutually exclusive in nvim_set_hl
    const base = patch.link ? {} : 'link' in patch ? current : { ...current, link: undefined };
    get().setGroup(group, { ...base, ...patch }, editKey);
  },
  assign: (groups, field, color) =>
    get().set((t) => {
      const next = { ...t.groups };
      for (const g of groups) next[g] = clean({ ...next[g], link: undefined, [field]: color });
      return { ...t, groups: next };
    }),
  setColor: (name, hex) =>
    get().set((t) => ({ ...t, palette: t.palette.map((c) => (c.name === name ? { ...c, hex } : c)) }), `color:${name}`),
  addColor: (name, hex) => get().set((t) => ({ ...t, palette: [...t.palette, { name, hex }] })),
  renameColor: (from, to) =>
    get().set((t) => {
      if (!to || t.palette.some((c) => c.name === to)) return t;
      const groups = Object.fromEntries(
        Object.entries(t.groups).map(([g, d]) => [g, { ...d, fg: d.fg === from ? to : d.fg, bg: d.bg === from ? to : d.bg, sp: d.sp === from ? to : d.sp }]),
      );
      return { ...t, palette: t.palette.map((c) => (c.name === from ? { ...c, name: to } : c)), groups: Object.fromEntries(Object.entries(groups).map(([g, d]) => [g, clean(d)])) };
    }),
  removeColor: (name) =>
    get().set((t) => {
      const hex = t.palette.find((c) => c.name === name)?.hex;
      // keep groups looking the same: inline the hex where the color was used
      const groups = Object.fromEntries(
        Object.entries(t.groups).map(([g, d]) => [g, { ...d, fg: d.fg === name ? hex : d.fg, bg: d.bg === name ? hex : d.bg, sp: d.sp === name ? hex : d.sp }]),
      );
      return { ...t, palette: t.palette.filter((c) => c.name !== name), groups };
    }),
}));

useTheme.subscribe((s, prev) => {
  if (s.theme !== prev.theme) localStorage.setItem(STORAGE_KEY, JSON.stringify(s.theme));
});
