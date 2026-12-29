// Minimal in-memory clone of browser.storage.local.
export function memoryStorage(init = {}) {
  let data = structuredClone(init);
  return {
    async get(keys) {
      if (keys === undefined || keys === null) return structuredClone(data);
      const list =
        typeof keys === 'string' ? [keys]
        : Array.isArray(keys) ? keys
        : Object.keys(keys);
      const out = {};
      for (const k of list) if (k in data) out[k] = structuredClone(data[k]);
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) data[k] = structuredClone(v);
    },
    async remove(key) { delete data[key]; },
    _dump: () => structuredClone(data),
  };
}
