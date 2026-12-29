// Minimal in-memory clone of browser.storage.local.
export function memoryStorage(init = {}) {
  const data = structuredClone(init);
  return {
    async get(keys) {
      if (keys === undefined || keys === null) return structuredClone(data);
      const list =
        typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const out = {};
      for (const k of list) if (k in data) out[k] = structuredClone(data[k]);
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) data[k] = structuredClone(v);
    },
    async remove(key) {
      delete data[key];
    },
    _dump: () => structuredClone(data),
  };
}

// Minimal fake of the browser.* namespaces used by background/actions.js.
export function fakeBrowser({ windows = [], tabs = [], nextId = 100 } = {}) {
  const calls = { created: [], updated: [], moved: [], manager: null };
  let idSeq = nextId;
  const state = {
    windows: windows.map((w) => ({ type: 'normal', focused: false, ...w })),
    tabs: tabs.map((t) => ({ ...t })),
  };
  return {
    calls,
    state,
    windows: {
      WINDOW_ID_NONE: -1,
      async getCurrent() {
        return (
          state.windows.find((w) => w.focused) ??
          state.windows[0] ?? { id: 1, left: 0, top: 0, width: 1280, height: 1024 }
        );
      },
      async get(windowId) {
        const w = state.windows.find((x) => x.id === windowId);
        if (!w) throw new Error(`Window ${windowId} not found`);
        return w;
      },
      async create(params) {
        calls.created.push(params);
        const w = { id: ++idSeq, type: 'normal', ...params };
        state.windows.push(w);
        if (params.url) {
          state.tabs.push({ id: ++idSeq, windowId: w.id, url: params.url });
        }
        return w;
      },
      async update(windowId, params) {
        calls.updated.push({ windowId, params });
        return { id: windowId, ...params };
      },
    },
    tabs: {
      async query(queryInfo) {
        let results = [...state.tabs];
        if (queryInfo && queryInfo.url) {
          results = results.filter((t) => t.url === queryInfo.url);
        }
        if (queryInfo && queryInfo.windowId !== undefined) {
          results = results.filter((t) => t.windowId === queryInfo.windowId);
        }
        return results;
      },
      async move(tabId, props) {
        calls.moved.push({ tabId, ...props });
        // Firefox semantics: moving to WINDOW_ID_NONE (-1) detaches the tab
        // into a brand-new window; the returned tab carries the new windowId.
        if (props.windowId === -1) {
          const newId = ++idSeq;
          state.windows.push({ id: newId, type: 'normal' });
          const t = state.tabs.find((x) => x.id === tabId);
          if (t) t.windowId = newId;
          return { id: tabId, ...props, windowId: newId };
        }
        const t = state.tabs.find((x) => x.id === tabId);
        if (t) t.windowId = props.windowId;
        return { id: tabId, ...props };
      },
      async get(tabId) {
        const t = state.tabs.find((x) => x.id === tabId);
        if (!t) throw new Error(`Tab ${tabId} not found`);
        return t;
      },
    },
    runtime: { getURL: (path) => `moz-extension://fake/${path}` },
  };
}
