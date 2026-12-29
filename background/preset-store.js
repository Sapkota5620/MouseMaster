export const PRESETS_KEY = 'presets';

export function makeId() {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function validatePreset(p) {
  const errors = [];
  if (typeof p?.name !== 'string' || !p.name.trim()) errors.push('name required');
  for (const k of ['left', 'top', 'width', 'height']) {
    if (!Number.isFinite(p?.[k])) errors.push(`${k} must be a number`);
  }
  if (Number.isFinite(p?.width) && p.width < 100) errors.push('width must be >= 100');
  if (Number.isFinite(p?.height) && p.height < 100) errors.push('height must be >= 100');
  return { ok: errors.length === 0, errors };
}

export function normalizePreset(p) {
  return {
    id: p.id || makeId(),
    name: String(p.name ?? '').trim(),
    left: Math.round(p.left),
    top: Math.round(p.top),
    width: Math.round(p.width),
    height: Math.round(p.height),
    offset: p.offset ? { x: Math.round(p.offset.x), y: Math.round(p.offset.y) } : null,
  };
}

export function captureFromWindow(win, name) {
  return normalizePreset({
    name,
    left: win.left,
    top: win.top,
    width: win.width,
    height: win.height,
    offset: { x: Math.round(win.left), y: Math.round(win.top) },
  });
}

export function suggestPresetName(count, win) {
  return `Position ${count + 1} — ${Math.round(win.left)},${Math.round(win.top)}`;
}

export function toWindowCreateParams(preset, url = '') {
  const params = {
    type: 'normal',
    left: preset.left,
    top: preset.top,
    width: preset.width,
    height: preset.height,
  };
  // Firefox windows.create({url: ''}) yields a jumbled/blank tab — omit the
  // key entirely when there is no real URL so the default new-tab page loads.
  if (url) params.url = url;
  return params;
}

export function toWindowUpdateParams(preset) {
  return { left: preset.left, top: preset.top, width: preset.width, height: preset.height };
}

export class PresetStore {
  constructor(storageArea) {
    this.area = storageArea;
  }
  async all() {
    const data = await this.area.get([PRESETS_KEY]);
    return data[PRESETS_KEY] ?? [];
  }
  async get(id) {
    return (await this.all()).find((p) => p.id === id) ?? null;
  }
  async save(preset) {
    const norm = normalizePreset(preset);
    const v = validatePreset(norm);
    if (!v.ok) throw new Error(`Invalid preset: ${v.errors.join('; ')}`);
    const list = await this.all();
    const i = list.findIndex((p) => p.id === norm.id);
    if (i === -1) list.push(norm);
    else list[i] = norm;
    await this.area.set({ [PRESETS_KEY]: list });
    return norm;
  }
  async remove(id) {
    const list = (await this.all()).filter((p) => p.id !== id);
    await this.area.set({ [PRESETS_KEY]: list });
    return list;
  }
}
