import { Popover } from '@base-ui/react/popover';
import { ScrollArea } from '@base-ui/react/scroll-area';
import { Select } from '@base-ui/react/select';
import { useState } from 'react';
import { HexColorInput, HexColorPicker } from 'react-colorful';
import { COLOR_FIELDS, usagesOf, type ColorField } from '../theme/model.ts';
import { useTheme } from '../theme/store.ts';
import { GroupPicker, HlChip } from './ui.tsx';

export function PalettePanel() {
  const palette = useTheme((s) => s.theme.palette);
  const theme = useTheme((s) => s.theme);
  const selected = useTheme((s) => s.selectedColor);
  const selectColor = useTheme((s) => s.selectColor);
  const addColor = useTheme((s) => s.addColor);

  return (
    <div className="panel palette-panel">
      <div className="panel-head">
        <h2>Palette</h2>
        <button
          type="button"
          className="btn btn-small"
          onClick={() => {
            let i = palette.length + 1;
            while (palette.some((c) => c.name === `color${i}`)) i++;
            addColor(`color${i}`, '#888888');
            selectColor(`color${i}`);
          }}
        >
          + Color
        </button>
      </div>
      <ScrollArea.Root className="scroll">
        <ScrollArea.Viewport className="scroll-viewport">
          <ul className="palette-list">
            {palette.map((c) => (
              <PaletteRow key={c.name} name={c.name} hex={c.hex} uses={usagesOf(theme, c.name).length} active={selected === c.name} onSelect={() => selectColor(selected === c.name ? null : c.name)} />
            ))}
          </ul>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar className="scrollbar">
          <ScrollArea.Thumb className="scrollbar-thumb" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
      {selected && <ColorUsage name={selected} />}
    </div>
  );
}

function PaletteRow({ name, hex, uses, active, onSelect }: { name: string; hex: string; uses: number; active: boolean; onSelect: () => void }) {
  const setColor = useTheme((s) => s.setColor);
  const renameColor = useTheme((s) => s.renameColor);
  const [draft, setDraft] = useState(name);
  return (
    <li className="palette-row" data-active={active || undefined}>
      <Popover.Root>
        <Popover.Trigger className="swatch swatch-lg" style={{ background: hex }} aria-label={`Edit ${name}`} />
        <Popover.Portal>
          <Popover.Positioner sideOffset={6} side="right" align="start">
            <Popover.Popup className="popup color-popup">
              <HexColorPicker color={hex} onChange={(h) => setColor(name, h)} />
              <HexColorInput className="input mono" color={hex} prefixed onChange={(h) => h.length === 7 && setColor(name, h.toLowerCase())} />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      <input
        className="input input-bare mono"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => (draft && draft !== name ? renameColor(name, draft) : setDraft(name))}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        aria-label="color name"
      />
      <button type="button" className="palette-meta" onClick={onSelect} title="Show where it's used">
        <span className="mono muted">{hex}</span>
        <span className="badge" data-zero={uses === 0 || undefined}>
          {uses}
        </span>
      </button>
    </li>
  );
}

const FIELD_LABEL: Record<ColorField, string> = { fg: 'foreground', bg: 'background', sp: 'special' };

/** "Any color to any group": where a color is used, and assign it to more. */
function ColorUsage({ name }: { name: string }) {
  const theme = useTheme((s) => s.theme);
  const assign = useTheme((s) => s.assign);
  const removeColor = useTheme((s) => s.removeColor);
  const selectGroup = useTheme((s) => s.selectGroup);
  const selectColor = useTheme((s) => s.selectColor);
  const [target, setTarget] = useState<string | null>(null);
  const [field, setField] = useState<ColorField>('fg');
  const uses = usagesOf(theme, name);

  return (
    <div className="usage">
      <div className="panel-head">
        <h3 className="mono">{name}</h3>
        <button
          type="button"
          className="btn btn-small btn-danger"
          onClick={() => {
            removeColor(name);
            selectColor(null);
          }}
          title="Groups using it keep the same hex"
        >
          Delete
        </button>
      </div>
      <form
        className="assign"
        onSubmit={(e) => {
          e.preventDefault();
          if (!target) return;
          assign([target], field, name);
          setTarget(null);
        }}
      >
        <Select.Root items={COLOR_FIELDS.map((f) => ({ value: f, label: f }))} value={field} onValueChange={(v) => setField(v as ColorField)}>
          <Select.Trigger className="btn select-trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner sideOffset={4}>
              <Select.Popup className="popup select-popup">
                <Select.List>
                  {COLOR_FIELDS.map((f) => (
                    <Select.Item key={f} value={f} className="select-item">
                      <Select.ItemText>{f}</Select.ItemText>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        <span className="muted small">of</span>
        <GroupPicker value={target} onChange={setTarget} placeholder="group…" />
        <button type="submit" className="btn" disabled={!target}>
          Assign
        </button>
      </form>
      {uses.length === 0 ? (
        <p className="muted small">Not used yet.</p>
      ) : (
        <div className="chip-wrap">
          {uses.map((u) => (
            <span key={`${u.group}:${u.field}`} className="usage-item">
              <HlChip group={u.group} onClick={() => selectGroup(u.group)} />
              <span className="muted small" title={FIELD_LABEL[u.field]}>
                {u.field}
              </span>
              <button type="button" className="link small" onClick={() => assign([u.group], u.field, undefined)} aria-label={`Unassign from ${u.group}`}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
