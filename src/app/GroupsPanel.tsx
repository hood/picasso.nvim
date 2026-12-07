import { Collapsible } from '@base-ui/react/collapsible';
import { ScrollArea } from '@base-ui/react/scroll-area';
import { Toggle } from '@base-ui/react/toggle';
import { useMemo, useState } from 'react';
import { useTheme } from '../theme/store.ts';
import { CATEGORIES, categorize, PINNED, type Category } from './groups.ts';
import { useApp } from './store.ts';
import { HlChip } from './ui.tsx';

export function GroupsPanel() {
  const catalog = useApp((s) => s.catalog);
  const defined = useTheme((s) => s.theme.groups);
  const selected = useTheme((s) => s.selectedGroup);
  const selectGroup = useTheme((s) => s.selectGroup);
  const setGroup = useTheme((s) => s.setGroup);
  const [query, setQuery] = useState('');
  const [onlyDefined, setOnlyDefined] = useState(false);

  const sections = useMemo(() => {
    const custom = new Set(Object.keys(defined).filter((g) => !catalog.includes(g)));
    const all = [...new Set([...catalog, ...Object.keys(defined)])];
    const q = query.trim().toLowerCase();
    const by = new Map<Category, string[]>(CATEGORIES.map((c) => [c, []]));
    for (const g of all) {
      if (q && !g.toLowerCase().includes(q)) continue;
      if (onlyDefined && !defined[g]) continue;
      by.get(categorize(g, custom))!.push(g);
    }
    const rank = (g: string) => (PINNED.includes(g) ? PINNED.indexOf(g) : PINNED.length);
    for (const list of by.values()) list.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    return [...by.entries()].filter(([, l]) => l.length);
  }, [catalog, defined, query, onlyDefined]);

  const canCreate = query.trim() && !catalog.includes(query.trim()) && !defined[query.trim()] && /^[@A-Za-z][\w.@-]*$/.test(query.trim());

  return (
    <div className="panel groups-panel">
      <div className="panel-head">
        <h2>Highlight groups</h2>
        <Toggle className="btn btn-small" pressed={onlyDefined} onPressedChange={setOnlyDefined}>
          Set in theme ({Object.keys(defined).length})
        </Toggle>
      </div>
      <input className="input" placeholder="Filter, or type a new group (e.g. TelescopeBorder)" value={query} onChange={(e) => setQuery(e.target.value)} />
      {canCreate && (
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            const name = query.trim();
            setGroup(name, { fg: 'NvimLightGrey2' });
            selectGroup(name);
            setQuery('');
          }}
        >
          + Add “{query.trim()}”
        </button>
      )}
      <ScrollArea.Root className="scroll">
        <ScrollArea.Viewport className="scroll-viewport">
          {sections.map(([cat, groups]) => (
            <Collapsible.Root key={cat} defaultOpen={cat !== 'Other' || !!query}>
              <Collapsible.Trigger className="section-trigger">
                {cat} <span className="muted">{groups.length}</span>
              </Collapsible.Trigger>
              <Collapsible.Panel className="section-panel">
                {groups.map((g) => (
                  <HlChip key={g} group={g} active={g === selected} onClick={() => selectGroup(g)}>
                    {g}
                    {defined[g] && <span className="dot" title="set in theme" />}
                  </HlChip>
                ))}
              </Collapsible.Panel>
            </Collapsible.Root>
          ))}
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar className="scrollbar">
          <ScrollArea.Thumb className="scrollbar-thumb" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    </div>
  );
}
