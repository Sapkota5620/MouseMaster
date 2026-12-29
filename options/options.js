import { PresetStore, captureFromWindow, suggestPresetName, validatePreset } from '../background/preset-store.js';

const browser = globalThis.browser ?? globalThis.chrome;
const store = new PresetStore(browser.storage.local);
const $ = (id) => document.getElementById(id);
let editingId = null;
let activeOffset = null;

function renderForm(p = null) {
  editingId = p?.id ?? null;
  activeOffset = p?.offset ?? null;
  $('form-title').textContent = editingId ? 'Edit preset' : 'Add preset';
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
  const list = $('preset-list');
  list.replaceChildren(...presets.map((p) => {
    const row = document.createElement('div');
    row.className = 'preset';
    row.classList.toggle('editing', p.id === editingId);
    const name = document.createElement('span'); name.className = 'name'; name.textContent = p.name;
    const coords = document.createElement('span'); coords.className = 'coords';
    coords.textContent = `${p.left}, ${p.top} · ${p.width}×${p.height}`;
    const badge = document.createElement('span'); badge.className = 'offset';
    badge.textContent = p.offset ? `offset ${p.offset.x},${p.offset.y}` : 'manual';
    const spacer = document.createElement('span'); spacer.className = 'spacer';
    const edit = document.createElement('button');
    edit.className = 'secondary'; edit.textContent = 'Edit';
    edit.onclick = () => renderForm(p);
    const del = document.createElement('button');
    del.className = 'secondary danger'; del.textContent = 'Delete';
    del.onclick = async () => {
      await store.remove(p.id);
      if (editingId === p.id) renderForm(null);
      await renderList();
    };
    row.append(name, coords, badge, spacer, edit, del);
    return row;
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
  draft.offset = activeOffset;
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
