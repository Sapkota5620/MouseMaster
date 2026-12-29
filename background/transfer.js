// Preset import/export. Pure serialize/parse so both are unit-tested;
// file plumbing stays in the options page.
import { validatePreset, normalizePreset, makeId } from './preset-store.js';

export function serializePresets(presets) {
  return JSON.stringify({ app: 'monitormaster', version: 1, presets }, null, 2);
}

// Accepts raw JSON text. Returns { presets: normalized drafts with FRESH ids
// (import never overwrites local presets), errors: string[] for skipped items.
export function parsePresets(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { presets: [], errors: ['File is not valid JSON.'] };
  }
  const list = Array.isArray(data) ? data : data?.presets;
  if (!Array.isArray(list)) {
    return { presets: [], errors: ['No presets array found in file.'] };
  }
  const presets = [];
  const errors = [];
  for (const [i, p] of list.entries()) {
    const off =
      Number.isFinite(p?.offset?.x) && Number.isFinite(p?.offset?.y)
        ? { x: Math.round(p.offset.x), y: Math.round(p.offset.y) }
        : null;
    const norm = normalizePreset({ ...p, id: makeId(), offset: off });
    const v = validatePreset(norm);
    if (v.ok) presets.push(norm);
    else errors.push(`Skipped entry ${i + 1} (${p?.name ?? 'unnamed'}): ${v.errors.join('; ')}`);
  }
  if (list.length && !presets.length && !errors.length) {
    errors.push('No usable presets found.');
  }
  return { presets, errors };
}
