import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { ATTRS, COLOR_FIELDS, type Attr } from '../theme/model.ts';
import { useTheme } from '../theme/store.ts';
import { ATTR_LABELS } from './groups.ts';
import { resolveHl, useApp } from './store.ts';
import { ColorField, GroupPicker, HlChip, useHlStyle } from './ui.tsx';

const hex = (n?: number) => (n === undefined ? undefined : `#${n.toString(16).padStart(6, '0')}`);

export function GroupEditor() {
  const group = useTheme((s) => s.selectedGroup);
  const def = useTheme((s) => (group ? s.theme.groups[group] : undefined));
  const patchGroup = useTheme((s) => s.patchGroup);
  const setGroup = useTheme((s) => s.setGroup);
  const selectGroup = useTheme((s) => s.selectGroup);
  const hl = useApp((s) => s.hl);
  const style = useHlStyle(group ?? 'Normal');
  if (!group) return <div className="panel muted pad">Select a group, or click anything in the editor.</div>;

  const { attrs: effective, chain } = resolveHl(hl, group);
  const linkedFrom = Object.entries(hl)
    .filter(([, h]) => h.link === group)
    .map(([g]) => g)
    .sort();
  const pressed = ATTRS.filter((a) => def?.[a]);
  const isLinked = !!def?.link;

  return (
    <div className="panel editor-panel">
      <div className="panel-head">
        <h2 className="mono">{group}</h2>
        {def ? (
          <button type="button" className="btn btn-small" onClick={() => setGroup(group, null)} title="Remove from theme: nvim's default applies">
            Reset
          </button>
        ) : (
          <span className="muted small">nvim default</span>
        )}
      </div>
      <div className="preview-line" style={style}>
        The quick brown fox <span className="muted-inherit">fn(x) -&gt; 0x1F</span>
      </div>

      <div className="field">
        <span className="field-label">Link to</span>
        <GroupPicker value={def?.link ?? null} exclude={group} placeholder={isLinked ? '' : 'none (set colors below)'} onChange={(link) => patchGroup(group, { link: link ?? undefined })} />
      </div>

      <fieldset className="fieldset" disabled={isLinked} data-disabled={isLinked || undefined}>
        {COLOR_FIELDS.map((f) => (
          <ColorField
            key={f}
            label={f}
            value={def?.[f]}
            inherited={isLinked ? undefined : hex(effective[f])}
            onChange={(v, editKey) => patchGroup(group, { [f]: v }, editKey)}
          />
        ))}
        <ToggleGroup
          multiple
          className="attr-toggles"
          value={pressed}
          onValueChange={(vals) => {
            const next = Object.fromEntries(ATTRS.map((a) => [a, (vals as string[]).includes(a) || undefined])) as Partial<Record<Attr, true>>;
            patchGroup(group, next);
          }}
        >
          {ATTRS.map((a) => (
            <Toggle key={a} value={a} className={`attr-toggle attr-${a}`} aria-label={ATTR_LABELS[a].title} title={ATTR_LABELS[a].title}>
              {ATTR_LABELS[a].short}
            </Toggle>
          ))}
        </ToggleGroup>
      </fieldset>

      <div className="field">
        <span className="field-label">Resolves to</span>
        <div className="chain">
          {chain.map((g, i) => (
            <span key={g} className="chain-step">
              {i > 0 && <span className="muted">→</span>}
              <button type="button" className="link mono" onClick={() => selectGroup(g)}>
                {g}
              </button>
            </span>
          ))}
        </div>
      </div>

      {linkedFrom.length > 0 && (
        <div className="field">
          <span className="field-label">Linked from ({linkedFrom.length})</span>
          <div className="chip-wrap">
            {linkedFrom.slice(0, 40).map((g) => (
              <HlChip key={g} group={g} onClick={() => selectGroup(g)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
