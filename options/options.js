import { PresetStore, captureFromWindow, suggestPresetName, validatePreset } from '../background/preset-store.js';

const browser = globalThis.browser ?? globalThis.chrome;
const store = new PresetStore(browser.storage.local);
const $ = (id) => document.getElementById(id);
let editingId = null;

function renderForm(p = null) {
  editingId = p?.id ?? null;
  $('f-name').value = p?.name ?? '';
  $('f-left').value = p?.left ?? '';
  $('f-top').value = p?.top ?? '';
  $('f-width').value = p?.width ?? '';
  $('f-height').value = p?.height ?? '';
  $('f-offset-note').textContent = p?.offset ? `Monitor offset captured: ${p.offset.x}, ${p.offset.y}` : '';
  $('btn-delete').hidden = !editingId;
}

async function renderList() {
  const presets = await store.all();
  $('empty-state').hidden = presets.length > 0;
  const ul = $('preset-list');
  ul.replaceChildren(...presets.map((p) => {
    const li = document.createElement('li');
    li.className = 'preset';
    const title = document.createElement('strong'); title.textContent = p.name;
    const coords = document.createElement('span'); coords.className = 'coords';
    coords.textContent = `${p.left}, ${p.top} — ${p.width}×${p.height}`;
    const badge = document.createElement('span'); badge.className = 'offset';
    badge.textContent = p.offset ? `offset ${p.offset.x},${p.offset.y}` : 'manual';
    const edit = document.createElement('button');
    edit.className = 'secondary'; edit.textContent = 'Edit';
    edit.onclick = () => renderForm(p);
    li.append(title, coords, badge, edit);
    return li;
  }));
  let drawMap;
  try { ({ drawMap } = await import('./map.js')); } catch { /* map.js lands in Task 7 */ }
  drawMap?.(presets, $('map'), renderForm);
}

$('preset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('form-error').textContent = '';
  const draft = {
    id: editingId ?? undefined,
    name: $('f-name').value,
    left: Number($('f-left').value), top: Number($('f-top').value),
    width: Number($('f-width').value), height: Number($('f-height').value),
  };
  const v = validatePreset(draft);
  if (!v.ok) { $('form-error').textContent = v.errors.join(' · '); return; }
  // keep previous offset when editing a captured preset
  const prev = editingId ? await store.get(editingId) : null;
  draft.offset = prev?.offset ?? null;
  await store.save(draft);
  renderForm(null);
  await renderList();
});

$('btn-new').addEventListener('click', () => renderForm(null));

$('btn-delete').addEventListener('click', async () => {
  if (!editingId) return;
  await store.remove(editingId);
  renderForm(null);
  await renderList();
});

$('btn-capture').addEventListener('click', async () => {
  const win = await browser.windows.getCurrent();
  if (!Number.isFinite(win.left)) {
    $('form-error').textContent = 'Firefox did not report a position for this window — cannot capture.';
    return;
  }
  const count = (await store.all()).length;
  renderForm({ ...captureFromWindow(win, suggestPresetName(count, win)), id: editingId ?? undefined });
});

await renderList();
