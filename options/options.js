import {
  PresetStore,
  captureFromWindow,
  suggestPresetName,
  validatePreset,
  makeId,
} from '../background/preset-store.js';
import {
  LAYOUTS,
  layoutZones,
  presetsFromLayout,
  generalPresets,
  rectFromPoints,
} from '../background/zones.js';
import { loadSettings, saveSettings } from '../background/settings.js';
import { serializePresets, parsePresets } from '../background/transfer.js';
import { applyTheme, watchTheme } from '../shared/theme.js';
import { createMap } from './map.js';

const browser = globalThis.browser ?? globalThis.chrome;
const store = new PresetStore(browser.storage.local);
const $ = (id) => document.getElementById(id);

let editingId = null;
let activeOffset = null;
let layoutBounds = { left: 0, top: 0, width: 1920, height: 1080 };
let selectedLayout = null;
let allPresets = [];

const map = createMap($('map'));

/* ---------- theming ---------- */
let currentTheme = 'auto';
function syncThemeUI() {
  applyTheme(currentTheme);
  const r = document.querySelector(`input[name="theme"][value="${currentTheme}"]`);
  if (r) r.checked = true;
}
watchTheme(() => currentTheme);

for (const radio of document.querySelectorAll('input[name="theme"]')) {
  radio.addEventListener('change', async () => {
    currentTheme = radio.value;
    syncThemeUI();
    await saveSettings(browser.storage.local, { theme: currentTheme });
    redraw(); // canvas colours follow theme
  });
}

/* ---------- form ---------- */
function renderForm(p = null) {
  editingId = p?.id ?? null;
  activeOffset = p?.offset ?? null;
  $('form-title').textContent = editingId ? 'Edit preset' : 'Add preset';
  $('f-name').value = p?.name ?? '';
  $('f-left').value = p?.left ?? '';
  $('f-top').value = p?.top ?? '';
  $('f-width').value = p?.width ?? '';
  $('f-height').value = p?.height ?? '';
  $('f-offset-note').textContent = p?.offset
    ? `Area offset captured: ${p.offset.x}, ${p.offset.y}`
    : '';
  $('btn-delete').hidden = !editingId;
  redraw();
}

async function renderList() {
  allPresets = await store.all();
  $('empty-state').hidden = allPresets.length > 0;
  $('preset-list').replaceChildren(
    ...allPresets.map((p) => {
      const row = document.createElement('div');
      row.className = 'preset';
      if (p.id === editingId) row.classList.add('editing');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = p.name;
      const coords = document.createElement('span');
      coords.className = 'coords';
      coords.textContent = `${p.left}, ${p.top} · ${p.width}×${p.height}`;
      const badge = document.createElement('span');
      badge.className = 'offset';
      badge.textContent = p.offset ? `area ${p.offset.x},${p.offset.y}` : 'manual';
      const spacer = document.createElement('span');
      spacer.className = 'spacer';
      const edit = document.createElement('button');
      edit.className = 'secondary';
      edit.textContent = 'Edit';
      edit.onclick = () => renderForm(p);
      const del = document.createElement('button');
      del.className = 'secondary danger';
      del.textContent = 'Delete';
      del.onclick = async () => {
        await store.remove(p.id);
        if (editingId === p.id) renderForm(null);
        await renderList();
      };
      row.append(name, coords, badge, spacer, edit, del);
      return row;
    }),
  );
  map.setPresets(allPresets);
  redraw();
}

/* ---------- shared redraw ---------- */
let initialized = false;
function redraw() {
  if (!initialized) return; // batch: single draw once data is in
  map.setBounds(layoutBounds);
  map.setPresets(allPresets);
  const preview = selectedLayout ? map.previewBoxes(layoutZones(selectedLayout, layoutBounds)) : [];
  map.redraw(preview, editingId);
}

/* ---------- bounds ---------- */
async function setBoundsFromWindow() {
  const win = await browser.windows.getCurrent();
  if (Number.isFinite(win.left)) {
    layoutBounds = { left: win.left, top: win.top, width: win.width, height: win.height };
    redraw();
  } else {
    $('form-error').textContent = 'Firefox did not report a position for this window.';
  }
}

/* ---------- layout picker ---------- */
function buildPicker() {
  const wrap = $('layout-picker');
  wrap.replaceChildren(
    ...LAYOUTS.map((l) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'layout-opt';
      btn.setAttribute('aria-pressed', 'false');
      btn.dataset.layout = l.id;
      const mini = document.createElement('div');
      mini.className = 'mini';
      // approximate a mini preview: lay out zones scaled into a grid by column
      const zones = layoutZones(l.id, { left: 0, top: 0, width: 100, height: 100 });
      const cols = new Set(zones.map((z) => z.left)).size;
      mini.style.gridTemplateColumns = `repeat(${cols || 1}, 1fr)`;
      const rows = new Set(zones.map((z) => z.top)).size;
      if (rows > 1) mini.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
      else mini.style.gridTemplateRows = '1fr';
      for (const z of zones) {
        const cell = document.createElement('i');
        cell.style.gridColumn = `${Math.round(z.left / (100 / cols)) + 1}`;
        cell.style.gridRow = `${Math.round(z.top / (100 / rows)) + 1}`;
        mini.append(cell);
      }
      const label = document.createElement('div');
      label.textContent = l.name;
      btn.append(mini, label);
      btn.onclick = () => {
        selectedLayout = selectedLayout === l.id ? null : l.id;
        for (const b of wrap.children)
          b.setAttribute('aria-pressed', String(b.dataset.layout === selectedLayout));
        $('btn-apply-layout').disabled = !selectedLayout;
        redraw();
      };
      return btn;
    }),
  );
}

$('btn-apply-layout').addEventListener('click', async () => {
  if (!selectedLayout) return;
  const prefix = $('layout-prefix').value.trim() || 'Zone';
  const created = presetsFromLayout(selectedLayout, prefix, layoutBounds, makeId);
  for (const p of created) await store.save(p);
  selectedLayout = null;
  $('btn-apply-layout').disabled = true;
  for (const b of $('layout-picker').children) b.setAttribute('aria-pressed', 'false');
  await renderList();
});

$('btn-bounds').addEventListener('click', setBoundsFromWindow);

$('btn-general').addEventListener('click', async () => {
  for (const p of generalPresets(layoutBounds, makeId)) await store.save(p);
  await renderList();
});

$('btn-capture').addEventListener('click', async () => {
  const win = await browser.windows.getCurrent();
  if (!Number.isFinite(win.left)) {
    $('form-error').textContent =
      'Firefox did not report a position for this window — cannot capture.';
    return;
  }
  layoutBounds = { left: win.left, top: win.top, width: win.width, height: win.height };
  redraw();
  const count = (await store.all()).length;
  renderForm({ ...captureFromWindow(win, suggestPresetName(count, win)) });
});

/* ---------- drag-to-create on the map ---------- */
let dragStart = null;
const canvas = $('map');
canvas.addEventListener('pointerdown', (ev) => {
  dragStart = map.toScreen(ev);
  canvas.setPointerCapture(ev.pointerId);
});
canvas.addEventListener('pointermove', (ev) => {
  if (!dragStart) return;
  const cur = map.toScreen(ev);
  const rect = rectFromPoints(dragStart, cur);
  map.redraw(
    map.previewBox({ left: rect.left, top: rect.top, width: rect.width, height: rect.height }),
    editingId,
  );
});
canvas.addEventListener('pointerup', async (ev) => {
  if (!dragStart) return;
  const start = dragStart;
  dragStart = null;
  const cur = map.toScreen(ev);
  const rect = rectFromPoints(start, cur);
  // Treat as a click (select) when the drag is tiny.
  if (rect.width < 8 && rect.height < 8) {
    const hit = map.hitPreset(ev);
    if (hit) renderForm(hit.preset);
    else redraw();
    return;
  }
  const count = (await store.all()).length;
  renderForm({
    name: suggestPresetName(count, { left: Math.round(rect.left), top: Math.round(rect.top) }),
    left: Math.round(rect.left),
    top: Math.round(rect.top),
    width: Math.max(100, Math.round(rect.width)),
    height: Math.max(100, Math.round(rect.height)),
    offset: { x: layoutBounds.left, y: layoutBounds.top },
  });
});

/* ---------- form submit / clear / delete ---------- */
$('preset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('form-error').textContent = '';
  const draft = {
    id: editingId ?? undefined,
    name: $('f-name').value,
    left: Number($('f-left').value),
    top: Number($('f-top').value),
    width: Number($('f-width').value),
    height: Number($('f-height').value),
  };
  const v = validatePreset(draft);
  if (!v.ok) {
    $('form-error').textContent = v.errors.join(' · ');
    return;
  }
  draft.offset = activeOffset;
  await store.save(draft);
  renderForm(null);
  await renderList();
});

$('btn-new').addEventListener('click', () => renderForm(null));

/* ---------- import / export ---------- */
$('btn-export').addEventListener('click', () => {
  const blob = new Blob([serializePresets(allPresets)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'monitormaster-presets.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $('transfer-status').textContent = 'Exported \u2014 file downloaded.';
});

$('btn-import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const { presets, errors } = parsePresets(await file.text());
  for (const p of presets) await store.save(p);
  await renderList();
  const status =
    `${presets.length} imported` + (errors.length ? ` \u00b7 ${errors.length} skipped` : '');
  $('transfer-status').textContent = status;
  $('form-error').textContent = errors.join(' \u00b7 ');
});

$('btn-delete').addEventListener('click', async () => {
  if (!editingId) return;
  await store.remove(editingId);
  renderForm(null);
  await renderList();
});

/* ---------- init ---------- */
currentTheme = (await loadSettings(browser.storage.local)).theme;
syncThemeUI();
await setBoundsFromWindow().catch(() => {});
buildPicker();
renderForm(null);
await renderList();
initialized = true;
redraw();
