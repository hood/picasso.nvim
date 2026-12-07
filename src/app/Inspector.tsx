import { useTheme } from '../theme/store.ts';
import { useApp } from './store.ts';
import { HlChip } from './ui.tsx';

/** Like :Inspect, for the last clicked cell. Click a group to edit it. */
export function Inspector() {
  const ins = useApp((s) => s.inspection);
  const selectGroup = useTheme((s) => s.selectGroup);
  const selected = useTheme((s) => s.selectedGroup);
  if (!ins) {
    return <div className="inspector muted small">Click anything in Neovim to see which highlight groups paint it.</div>;
  }
  // ext_hlstate: what the UI composed for this cell, outermost first
  const layers = ins.cell.info.map((i) => i.hi_name ?? i.ui_name).filter((n): n is string => !!n);
  const captures = ins.treesitter ?? [];
  return (
    <div className="inspector">
      <span className="inspector-cell mono" title={`row ${ins.cell.row}, col ${ins.cell.col}`}>
        “{ins.cell.text || ' '}”
      </span>
      {captures.length > 0 && (
        <div className="inspector-group">
          <span className="field-label">Treesitter</span>
          {captures.map((c, i) => {
            // edit the generic capture, not the per-language one, unless asked
            const generic = c.capture;
            return (
              <span key={i} className="inspector-capture">
                <HlChip group={generic} active={selected === generic} onClick={() => selectGroup(generic)}>
                  {generic}
                  <span className="muted">.{c.lang}</span>
                </HlChip>
              </span>
            );
          })}
        </div>
      )}
      {(ins.extmarks?.length ?? 0) > 0 && (
        <div className="inspector-group">
          <span className="field-label">Extmarks</span>
          {ins.extmarks!.map((e, i) => (
            <HlChip key={i} group={e.group} active={selected === e.group} onClick={() => selectGroup(e.group)} />
          ))}
        </div>
      )}
      <div className="inspector-group">
        <span className="field-label">Screen</span>
        {layers.length ? (
          layers.map((g, i) => <HlChip key={i} group={g} active={selected === g} onClick={() => selectGroup(g)} />)
        ) : (
          <HlChip group="Normal" active={selected === 'Normal'} onClick={() => selectGroup('Normal')} />
        )}
      </div>
    </div>
  );
}
