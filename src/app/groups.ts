// Sorting nvim's ~700 highlight groups into the sections people think in.

export const CATEGORIES = ['Editor', 'Syntax', 'Treesitter', 'Diagnostics', 'Diff', 'LSP', 'Custom', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];

// :h group-name
const SYNTAX = new Set(
  'Comment Constant String Character Number Boolean Float Identifier Function Statement Conditional Repeat Label Operator Keyword Exception PreProc Include Define Macro PreCondit Type StorageClass Structure Typedef Special SpecialChar Tag Delimiter SpecialComment Debug Underlined Ignore Error Todo Added Changed Removed'.split(
    ' ',
  ),
);

// :h highlight-groups (UI). Anything else without a known prefix lands in Other.
const EDITOR = new Set(
  'ColorColumn Conceal CurSearch Cursor lCursor CursorIM CursorColumn CursorLine Directory EndOfBuffer TermCursor OkMsg ErrorMsg StderrMsg StdoutMsg WinSeparator VertSplit Folded FoldColumn SignColumn IncSearch Substitute LineNr LineNrAbove LineNrBelow CursorLineNr CursorLineFold CursorLineSign MatchParen ModeMsg MsgArea MsgSeparator MoreMsg NonText Normal NormalFloat FloatBorder FloatShadow FloatShadowThrough FloatTitle FloatFooter NormalNC Pmenu PmenuSel PmenuKind PmenuKindSel PmenuExtra PmenuExtraSel PmenuSbar PmenuThumb PmenuMatch PmenuMatchSel PmenuBorder PmenuShadow PmenuShadowThrough ComplMatchIns ComplHint ComplHintMore PreInsert Question QuickFixLine Search SnippetTabstop SnippetTabstopActive SpecialKey SpellBad SpellCap SpellLocal SpellRare StatusLine StatusLineNC StatusLineTerm StatusLineTermNC TabLine TabLineFill TabLineSel Title Visual VisualNOS WarningMsg Whitespace WildMenu WinBar WinBarNC Menu Scrollbar Tooltip'.split(
    ' ',
  ),
);

export function categorize(name: string, custom: Set<string>): Category {
  if (name.startsWith('@lsp')) return 'LSP';
  if (name.startsWith('@')) return 'Treesitter';
  if (name.startsWith('Diagnostic')) return 'Diagnostics';
  if (name.startsWith('Lsp')) return 'LSP';
  if (name.startsWith('Diff')) return 'Diff';
  if (SYNTAX.has(name)) return 'Syntax';
  if (EDITOR.has(name)) return 'Editor';
  if (custom.has(name)) return 'Custom';
  return 'Other';
}

/** Groups worth seeing first in each section (the rest follow alphabetically). */
export const PINNED = ['Normal', 'Comment', 'CursorLine', 'Visual', 'Search', 'StatusLine', 'Pmenu', '@variable', '@keyword', '@function', '@string', '@comment'];

export const ATTR_LABELS: Record<string, { short: string; title: string }> = {
  bold: { short: 'B', title: 'bold' },
  italic: { short: 'I', title: 'italic' },
  underline: { short: 'U', title: 'underline' },
  undercurl: { short: '~', title: 'undercurl' },
  underdouble: { short: '=', title: 'underdouble' },
  underdotted: { short: '⋯', title: 'underdotted' },
  underdashed: { short: '‒', title: 'underdashed' },
  strikethrough: { short: 'S', title: 'strikethrough' },
  reverse: { short: 'R', title: 'reverse' },
  nocombine: { short: 'N', title: 'nocombine' },
};
