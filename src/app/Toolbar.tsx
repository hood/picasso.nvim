import { AlertDialog } from '@base-ui/react/alert-dialog';
import { Dialog } from '@base-ui/react/dialog';
import { Select } from '@base-ui/react/select';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { useMemo, useRef, useState } from 'react';
import { SAMPLES } from '../samples/index.ts';
import { themeToLua } from '../theme/lua.ts';
import { defaultTheme, type Theme } from '../theme/model.ts';
import { useTheme } from '../theme/store.ts';
import { loadSample } from './NvimView.tsx';
import { SCENES, useApp, type Scene } from './store.ts';
import { Hint } from './ui.tsx';

const SCENE_HINTS: Record<Scene, string> = {
  split: 'Vertical split: StatusLineNC, WinSeparator',
  float: 'Floating window: NormalFloat, FloatBorder, FloatTitle',
  pmenu: 'Completion menu: Pmenu*, enters insert mode',
  visual: 'Visual selection',
  fold: 'Closed fold: Folded, FoldColumn',
  diff: 'Diff mode: DiffAdd, DiffChange, DiffDelete, DiffText',
  message: 'Cycle messages: ErrorMsg, WarningMsg, MoreMsg, Question',
};

const sampleItems = Object.entries(SAMPLES)
  .map(([value, s]) => ({ value, label: s.label }))
  .sort((a, b) => a.label.localeCompare(b.label));

export function Toolbar() {
  const session = useApp((s) => s.session);
  const sample = useApp((s) => s.sample);
  const scenes = useApp((s) => s.scenes);
  const set = useApp((s) => s.set);
  const { undo, redo, past, future } = useTheme();
  const theme = useTheme((s) => s.theme);
  const setTheme = useTheme((s) => s.set);

  return (
    <header className="toolbar">
      <div className="brand">
        <span className="brand-mark">◐</span> picasso<span className="muted">.nvim</span>
      </div>
      <input
        className="input theme-name mono"
        value={theme.name}
        aria-label="Colorscheme name"
        onChange={(e) => setTheme((t) => ({ ...t, name: e.target.value.replace(/[^\w-]/g, '') }), 'name')}
      />
      <Select.Root
        items={[
          { value: 'dark', label: 'dark' },
          { value: 'light', label: 'light' },
        ]}
        value={theme.background}
        onValueChange={(v) => setTheme((t) => ({ ...t, background: v as Theme['background'] }))}
      >
        <Hint label="'background': also switches nvim's own defaults">
          <Select.Trigger className="btn select-trigger">
            bg: <Select.Value />
          </Select.Trigger>
        </Hint>
        <Select.Portal>
          <Select.Positioner sideOffset={4}>
            <Select.Popup className="popup select-popup">
              <Select.List>
                {['dark', 'light'].map((v) => (
                  <Select.Item key={v} value={v} className="select-item">
                    <Select.ItemText>{v}</Select.ItemText>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>

      <span className="toolbar-sep" />

      <Select.Root
        items={sampleItems}
        value={sample}
        onValueChange={(v) => {
          set({ sample: v as string });
          if (session) loadSample(session, v as string);
        }}
      >
        <Select.Trigger className="btn select-trigger" disabled={!session}>
          <Select.Value />
          <Select.Icon className="muted">▾</Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner sideOffset={4} alignItemWithTrigger={false}>
            <Select.Popup className="popup select-popup select-popup-tall">
              <Select.List>
                {sampleItems.map((it) => (
                  <Select.Item key={it.value} value={it.value} className="select-item">
                    <Select.ItemText>{it.label}</Select.ItemText>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>

      <ToggleGroup
        multiple
        className="scene-toggles"
        value={scenes}
        disabled={!session}
        onValueChange={(next) => {
          const vals = next as Scene[];
          const added = vals.filter((v) => !scenes.includes(v));
          const removed = scenes.filter((v) => !vals.includes(v));
          for (const s of removed) session?.client.lua('picasso.set_scene(...)', s, false);
          for (const s of added) session?.client.lua('picasso.set_scene(...)', s, true);
          // "message" is a one-shot: keep it unpressed so each click cycles
          set({ scenes: vals.filter((v) => v !== 'message') });
          document.querySelector<HTMLElement>('.nv-grid')?.focus();
        }}
      >
        {SCENES.map((s) => (
          <Hint key={s} label={SCENE_HINTS[s]}>
            <Toggle value={s} className="btn btn-small scene-toggle">
              {s}
            </Toggle>
          </Hint>
        ))}
      </ToggleGroup>

      <span className="toolbar-spacer" />

      <Hint label="Undo (⌘Z)">
        <button type="button" className="btn btn-small" onClick={undo} disabled={!past.length} aria-label="Undo">
          ↶
        </button>
      </Hint>
      <Hint label="Redo (⇧⌘Z)">
        <button type="button" className="btn btn-small" onClick={redo} disabled={!future.length} aria-label="Redo">
          ↷
        </button>
      </Hint>
      <ExportDialog />
    </header>
  );
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

function ExportDialog() {
  const theme = useTheme((s) => s.theme);
  const replace = useTheme((s) => s.replace);
  const lua = useMemo(() => themeToLua(theme), [theme]);
  const [copied, setCopied] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const name = theme.name || 'picasso';

  return (
    <Dialog.Root>
      <Dialog.Trigger className="btn btn-primary">Export</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="dialog-backdrop" />
        <Dialog.Popup className="dialog">
          <div className="panel-head">
            <Dialog.Title className="dialog-title">
              Export <span className="mono">colors/{name}.lua</span>
            </Dialog.Title>
            <Dialog.Close className="btn btn-small" aria-label="Close">
              ✕
            </Dialog.Close>
          </div>
          <Dialog.Description className="muted small">
            Drop it in <span className="mono">~/.config/nvim/colors/</span> and run <span className="mono">:colorscheme {name}</span>. Groups you didn't set keep Neovim's defaults, exactly as in the
            preview.
          </Dialog.Description>
          <pre className="code">{lua}</pre>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                navigator.clipboard.writeText(lua);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => download(`${name}.lua`, lua, 'text/x-lua')}>
              Download .lua
            </button>
            <span className="toolbar-spacer" />
            <button type="button" className="btn" onClick={() => download(`${name}.picasso.json`, JSON.stringify(theme, null, 2), 'application/json')}>
              Save project (.json)
            </button>
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
              Open project…
            </button>
            <AlertDialog.Root>
              <AlertDialog.Trigger className="btn btn-danger">New</AlertDialog.Trigger>
              <AlertDialog.Portal>
                <AlertDialog.Backdrop className="dialog-backdrop" />
                <AlertDialog.Popup className="dialog dialog-small">
                  <AlertDialog.Title className="dialog-title">Start a blank theme?</AlertDialog.Title>
                  <AlertDialog.Description className="muted small">Your current theme is replaced. Undo (⌘Z) still brings it back.</AlertDialog.Description>
                  <div className="dialog-actions">
                    <span className="toolbar-spacer" />
                    <AlertDialog.Close className="btn">Cancel</AlertDialog.Close>
                    <AlertDialog.Close className="btn btn-danger" onClick={() => replace(defaultTheme())}>
                      Start over
                    </AlertDialog.Close>
                  </div>
                </AlertDialog.Popup>
              </AlertDialog.Portal>
            </AlertDialog.Root>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setOpenError(null);
                try {
                  const t = JSON.parse(await f.text()) as Theme;
                  if (!Array.isArray(t.palette) || typeof t.groups !== 'object') throw new Error('not a picasso project');
                  replace({ ...defaultTheme(), ...t });
                } catch (err) {
                  setOpenError(`Could not open ${f.name}: ${err instanceof Error ? err.message : err}`);
                }
                e.target.value = '';
              }}
            />
          </div>
          {openError && <p className="error small">{openError}</p>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
