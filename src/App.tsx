import { Tooltip } from '@base-ui/react/tooltip';
import { useEffect } from 'react';
import { GroupEditor } from './app/GroupEditor.tsx';
import { GroupsPanel } from './app/GroupsPanel.tsx';
import { Inspector } from './app/Inspector.tsx';
import { NvimView } from './app/NvimView.tsx';
import { PalettePanel } from './app/PalettePanel.tsx';
import { Toolbar } from './app/Toolbar.tsx';
import { useTheme } from './theme/store.ts';

export function App() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      const t = e.target as HTMLElement;
      // let text inputs keep their own undo
      if (t.matches('input, textarea')) return;
      e.preventDefault();
      const s = useTheme.getState();
      if (e.shiftKey) s.redo();
      else s.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <Tooltip.Provider delay={400}>
      <div className="app">
        <Toolbar />
        <main className="layout">
          <aside className="sidebar sidebar-left">
            <PalettePanel />
          </aside>
          <section className="center">
            <NvimView />
            <Inspector />
          </section>
          <aside className="sidebar sidebar-right">
            <GroupEditor />
            <GroupsPanel />
          </aside>
        </main>
      </div>
    </Tooltip.Provider>
  );
}
