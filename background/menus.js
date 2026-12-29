export function shorten(str, max = 42) {
  const s = String(str ?? '').trim();
  if (!s) return '(untitled)';
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

function hostLabel(url) {
  try { return new URL(url).host || shorten(url, 24); } catch { return shorten(url, 24); }
}

export function buildWindowMenu({ presets, contexts }) {
  return {
    id: 'mm-win-root',
    title: 'MonitorMaster',
    contexts,
    children: [
      {
        id: 'mm-create',
        title: 'Create New Window',
        children: [
          ...presets.map((p) => ({ id: `mm-create-${p.id}`, title: p.name })),
          { id: 'mm-create-current', title: 'Use Current Position' },
        ],
      },
      {
        id: 'mm-move',
        title: 'Move Window to',
        children: presets.map((p) => ({ id: `mm-move-${p.id}`, title: p.name })),
      },
      { id: 'mm-open-manager', title: 'Current Windows…' },
    ],
  };
}

export function buildLinkMenu({ presets }) {
  return {
    id: 'mm-link-root',
    title: 'MonitorMaster',
    contexts: ['link'],
    children: [
      {
        id: 'mm-link',
        title: 'Open Link in New Window',
        children: presets.map((p) => ({ id: `mm-link-${p.id}`, title: p.name })),
      },
    ],
  };
}

export function buildTabMenu({ windows, tabsByWindow, presets, sourceWindowId, sourceTabId }) {
  const move = { id: 'mm-move-tab', title: 'Move Tab to Window', children: [] };
  for (const w of windows) {
    if (w.type !== 'normal' || w.id === sourceWindowId) continue;
    const label = w.title ? shorten(w.title, 30) : hostLabel(tabsByWindow[w.id]?.[0]?.url || '');
    const node = { id: `mm-mtw-win-${w.id}`, title: label, children: [] };
    for (const t of tabsByWindow[w.id] ?? []) {
      if (t.id === sourceTabId) continue;
      node.children.push({
        id: `mm-mtw-tab-${t.id}`,
        title: `${t.pinned ? '[pin] ' : ''}${shorten(t.title || hostLabel(t.url))}`,
      });
    }
    move.children.push(node);
  }
  move.children.push({
    id: 'mm-mtw-new',
    title: 'New Window at…',
    children: presets.map((p) => ({ id: `mm-mtw-new-${p.id}`, title: p.name })),
  });
  return {
    id: 'mm-tab-root',
    title: 'MonitorMaster',
    contexts: ['tab'],
    children: [move],
  };
}

const UNIVERSAL_CONTEXTS = new Set(['all', 'page', 'frame', 'selection', 'link', 'images', 'videos', 'audio', 'editable']);

export function createMenuTree(menusApi, node, parentId = null) {
  const create = (contexts) => menusApi.create({
    id: node.id,
    title: node.title,
    contexts,
    parentId: parentId ?? undefined,
  });
  try {
    create(node.contexts ?? undefined);
  } catch (err) {
    // Some Firefox versions reject newer context strings (e.g. 'action',
    // 'tools_menu'). Retry with universally supported contexts so the rest
    // of the menu still registers.
    const fallback = (node.contexts ?? []).filter((c) => UNIVERSAL_CONTEXTS.has(c));
    if (!node.contexts || fallback.length === 0) throw err;
    create(fallback);
  }
  for (const child of node.children ?? []) createMenuTree(menusApi, child, node.id);
}
