function label(tab) {
  if (tab.title?.trim()) return tab.title.trim();
  try {
    return new URL(tab.url).host || tab.url || '(empty)';
  } catch {
    return tab.url || '(empty)';
  }
}

export function buildModel(windows, tabsByWindow) {
  return windows
    .filter((w) => w.type === 'normal')
    .map((w) => {
      const tabs = (tabsByWindow[w.id] ?? []).map((t) => ({
        id: t.id,
        index: t.index,
        title: t.title,
        url: t.url,
        pinned: !!t.pinned,
        active: !!t.active,
        label: label(t),
        fav: /^https?:/.test(t.favIconUrl ?? '') ? t.favIconUrl : '',
      }));
      const activeTab = tabs.find((t) => t.active) ?? tabs[0] ?? { label: '(no tabs)' };
      return {
        id: w.id,
        title: w.title || `Window ${w.id}`,
        focused: !!w.focused,
        activeTab,
        tabCount: tabs.length,
        left: w.left,
        top: w.top,
        width: w.width,
        height: w.height,
        tabs,
      };
    });
}
