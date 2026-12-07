// Browser KeyboardEvent -> nvim key notation for nvim_input.

const SPECIAL: Record<string, string> = {
  Enter: 'CR',
  Escape: 'Esc',
  Backspace: 'BS',
  Tab: 'Tab',
  Delete: 'Del',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ' ': 'Space',
};

const PUNCT: Record<string, string> = { '<': 'lt', '\\': 'Bslash', '|': 'Bar' };

export function translateKey(e: KeyboardEvent): string | null {
  // leave browser/OS shortcuts (cmd+R, cmd+V, ...) alone
  if (e.metaKey) return null;
  const k = e.key;
  if (k === 'Dead' || k === 'Unidentified' || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(k)) return null;

  let name = SPECIAL[k];
  if (!name && /^F\d{1,2}$/.test(k)) name = k;
  const mods: string[] = [];
  if (e.ctrlKey) mods.push('C');
  // Option on macOS produces composed characters (e.g. ∂); treat those as text
  if (e.altKey && (name || k.length === 1 && /[\x20-\x7e]/.test(k))) mods.push('M');

  if (name) {
    if (e.shiftKey && name !== 'Space') mods.unshift('S');
    if (name === 'Space' && !mods.length) return ' ';
    return mods.length || name.length > 1 ? `<${[...mods, name].join('-')}>` : name;
  }
  if (k.length !== 1) return null;
  const ch = PUNCT[k] ?? k;
  if (mods.length) return `<${[...mods, ch].join('-')}>`;
  return PUNCT[k] ? `<${ch}>` : k;
}
