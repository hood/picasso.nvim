// Theme = named palette + highlight group definitions. Colors in a group are
// either a palette reference (the color's name) or a literal "#rrggbb".

export type ColorRef = string;

export const ATTRS = [
  'bold',
  'italic',
  'underline',
  'undercurl',
  'underdouble',
  'underdotted',
  'underdashed',
  'strikethrough',
  'reverse',
  'nocombine',
] as const;
export type Attr = (typeof ATTRS)[number];

export interface GroupDef extends Partial<Record<Attr, boolean>> {
  fg?: ColorRef;
  bg?: ColorRef;
  sp?: ColorRef;
  link?: string;
  blend?: number;
}

export interface PaletteColor {
  name: string;
  hex: string;
}

export interface Theme {
  name: string;
  background: 'dark' | 'light';
  palette: PaletteColor[];
  groups: Record<string, GroupDef>;
}

export const COLOR_FIELDS = ['fg', 'bg', 'sp'] as const;
export type ColorField = (typeof COLOR_FIELDS)[number];

export const isHex = (s: string) => /^#[0-9a-fA-F]{6}$/.test(s);

export function resolveColor(theme: Theme, ref: ColorRef | undefined): string | undefined {
  if (!ref) return undefined;
  if (isHex(ref)) return ref.toLowerCase();
  return theme.palette.find((c) => c.name === ref)?.hex;
}

/** Groups (and which field) referencing a palette color. */
export function usagesOf(theme: Theme, colorName: string): { group: string; field: ColorField }[] {
  const out: { group: string; field: ColorField }[] = [];
  for (const [group, def] of Object.entries(theme.groups)) {
    for (const field of COLOR_FIELDS) if (def[field] === colorName) out.push({ group, field });
  }
  return out.sort((a, b) => a.group.localeCompare(b.group));
}

export function isEmptyDef(def: GroupDef): boolean {
  return Object.values(def).every((v) => v === undefined || v === false);
}

/** Neovim's own default palette (src/nvim/highlight_group.c), as a starting point. */
export const NVIM_PALETTE: PaletteColor[] = [
  { name: 'NvimDarkGrey1', hex: '#07080d' },
  { name: 'NvimDarkGrey2', hex: '#14161b' },
  { name: 'NvimDarkGrey3', hex: '#2c2e33' },
  { name: 'NvimDarkGrey4', hex: '#4f5258' },
  { name: 'NvimLightGrey1', hex: '#eef1f8' },
  { name: 'NvimLightGrey2', hex: '#e0e2ea' },
  { name: 'NvimLightGrey3', hex: '#c4c6cd' },
  { name: 'NvimLightGrey4', hex: '#9b9ea4' },
  { name: 'NvimDarkBlue', hex: '#004c73' },
  { name: 'NvimDarkCyan', hex: '#007373' },
  { name: 'NvimDarkGreen', hex: '#005523' },
  { name: 'NvimDarkMagenta', hex: '#470045' },
  { name: 'NvimDarkRed', hex: '#590008' },
  { name: 'NvimDarkYellow', hex: '#6b5300' },
  { name: 'NvimLightBlue', hex: '#a6dbff' },
  { name: 'NvimLightCyan', hex: '#8cf8f7' },
  { name: 'NvimLightGreen', hex: '#b3f6c0' },
  { name: 'NvimLightMagenta', hex: '#ffcaff' },
  { name: 'NvimLightRed', hex: '#ffc0b9' },
  { name: 'NvimLightYellow', hex: '#fce094' },
];

/** Blank slate: nvim's defaults show through for every group you don't define. */
export function defaultTheme(): Theme {
  return { name: 'picasso', background: 'dark', palette: NVIM_PALETTE.map((c) => ({ ...c })), groups: {} };
}
