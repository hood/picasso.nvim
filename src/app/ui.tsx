import { Combobox } from '@base-ui/react/combobox';
import { Popover } from '@base-ui/react/popover';
import { Tooltip } from '@base-ui/react/tooltip';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { HexColorPicker } from 'react-colorful';
import { isHex, resolveColor, type ColorRef } from '../theme/model.ts';
import { useTheme } from '../theme/store.ts';
import { resolveHl, useApp, type NvimHl } from './store.ts';

const hex = (n: number | undefined) => (n === undefined ? undefined : `#${n.toString(16).padStart(6, '0')}`);

/** CSS for a group as nvim currently paints it (links/fallbacks followed). */
export function useHlStyle(group: string): CSSProperties {
  const hl = useApp((s) => s.hl);
  return hlStyle(hl, group);
}

export function hlStyle(hl: Record<string, NvimHl>, group: string): CSSProperties {
  const normal = resolveHl(hl, 'Normal').attrs;
  const a = resolveHl(hl, group).attrs;
  let fg = hex(a.fg ?? normal.fg) ?? '#e0e2ea';
  let bg = hex(a.bg ?? normal.bg) ?? '#14161b';
  if (a.reverse) [fg, bg] = [bg, fg];
  const deco = [a.underline || a.undercurl || a.underdouble || a.underdotted || a.underdashed ? 'underline' : '', a.strikethrough ? 'line-through' : '']
    .filter(Boolean)
    .join(' ');
  return {
    color: fg,
    background: bg,
    fontWeight: a.bold ? 700 : undefined,
    fontStyle: a.italic ? 'italic' : undefined,
    textDecorationLine: deco || undefined,
    textDecorationStyle: a.undercurl ? 'wavy' : a.underdouble ? 'double' : a.underdotted ? 'dotted' : a.underdashed ? 'dashed' : undefined,
    textDecorationColor: hex(a.sp),
  };
}

export function HlChip({ group, onClick, active, children }: { group: string; onClick?: () => void; active?: boolean; children?: ReactNode }) {
  const style = useHlStyle(group);
  return (
    <button type="button" className="hl-chip" data-active={active || undefined} onClick={onClick} title={group}>
      <span className="hl-chip-sample" style={style}>
        Aa
      </span>
      <span className="hl-chip-name">{children ?? group}</span>
    </button>
  );
}

export function Hint({ label, children }: { label: string; children: React.ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6}>
          <Tooltip.Popup className="tooltip">{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** fg/bg/sp picker: a palette reference, a literal hex, or nothing. */
export function ColorField({
  label,
  value,
  onChange,
  inherited,
}: {
  label: string;
  value: ColorRef | undefined;
  onChange: (v: ColorRef | undefined, editKey?: string) => void;
  /** What nvim uses when unset (from defaults or links), shown dimmed. */
  inherited?: string;
}) {
  const theme = useTheme((s) => s.theme);
  const addColor = useTheme((s) => s.addColor);
  const resolved = resolveColor(theme, value);
  const [draft, setDraft] = useState(resolved ?? '');
  useEffect(() => setDraft(resolved ?? ''), [resolved]);
  // one undo step per popover session, however long the color is dragged
  const editKey = useRef('');
  const [saveName, setSaveName] = useState('');

  return (
    <div className="color-field">
      <span className="color-field-label">{label}</span>
      <Popover.Root onOpenChange={(open) => open && (editKey.current = `field:${label}:${Date.now()}`)}>
        <Popover.Trigger className="color-field-trigger" data-unset={!value || undefined}>
          <span className="swatch" style={{ background: resolved ?? inherited ?? 'transparent' }} data-empty={!resolved && !inherited || undefined} />
          <span className="color-field-value">{value ? (isHex(value) ? value : value) : inherited ? <i>{inherited}</i> : <i>none</i>}</span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner sideOffset={6} align="start">
            <Popover.Popup className="popup color-popup">
              <div className="palette-grid">
                {theme.palette.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    className="palette-cell"
                    data-active={value === c.name || undefined}
                    style={{ background: c.hex }}
                    title={`${c.name} ${c.hex}`}
                    onClick={() => onChange(c.name)}
                  />
                ))}
              </div>
              <HexColorPicker color={resolved ?? inherited ?? '#808080'} onChange={(h) => onChange(h, editKey.current)} />
              <div className="color-popup-row">
                <input
                  className="input mono"
                  value={draft}
                  placeholder="#rrggbb"
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (isHex(e.target.value)) onChange(e.target.value.toLowerCase());
                  }}
                />
                <button type="button" className="btn" onClick={() => onChange(undefined)}>
                  Clear
                </button>
              </div>
              {value && isHex(value) && (
                <form
                  className="color-popup-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = saveName.trim();
                    if (!name || theme.palette.some((c) => c.name === name)) return;
                    addColor(name, value);
                    onChange(name);
                    setSaveName('');
                  }}
                >
                  <input className="input mono" value={saveName} placeholder="name, e.g. accent" onChange={(e) => setSaveName(e.target.value)} />
                  <button type="submit" className="btn" disabled={!saveName.trim()}>
                    Save to palette
                  </button>
                </form>
              )}
              {value && !isHex(value) && <p className="muted small">Linked to palette color “{value}”: editing it updates every group using it.</p>}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

/** Searchable picker over every known highlight group (or a new name). */
export function GroupPicker({
  value,
  onChange,
  placeholder,
  exclude,
}: {
  value: string | null;
  onChange: (g: string | null) => void;
  placeholder?: string;
  exclude?: string;
}) {
  const catalog = useApp((s) => s.catalog);
  const custom = useTheme((s) => s.theme.groups);
  const items = [...new Set([...catalog, ...Object.keys(custom)])].filter((g) => g !== exclude).sort();
  return (
    <Combobox.Root items={items} value={value} onValueChange={(v) => onChange((v as string | null) ?? null)} limit={200} autoHighlight>
      <Combobox.InputGroup className="combo">
        <Combobox.Input className="input mono" placeholder={placeholder ?? 'Search groups…'} />
        {value && <Combobox.Clear className="combo-clear" aria-label="Clear">×</Combobox.Clear>}
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} align="start">
          <Combobox.Popup className="popup combo-popup">
            <Combobox.Empty className="muted small pad">No matching group</Combobox.Empty>
            <Combobox.List className="combo-list">
              {(g: string) => (
                <Combobox.Item key={g} value={g} className="combo-item">
                  <PreviewDot group={g} /> {g}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

function PreviewDot({ group }: { group: string }) {
  const style = useHlStyle(group);
  return (
    <span className="preview-dot" style={{ background: style.background as string }}>
      <span style={{ color: style.color }}>●</span>
    </span>
  );
}
