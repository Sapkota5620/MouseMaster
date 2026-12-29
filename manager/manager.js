import { PresetStore, toWindowUpdateParams } from '../background/preset-store.js';
import { buildModel } from './model.js';
import { loadSettings } from '../background/settings.js';
import { applyTheme, watchTheme } from '../shared/theme.js';

const browser = globalThis.browser ?? globalThis.chrome;
const store = new PresetStore(browser.storage.local);
const $windows = document.getElementById('windows');
const $search = document.getElementById('search');
const tplWindow = document.getElementById('tpl-window');
const tplTab = document.getElementById('tpl-tab');
let presets = [];
let query = '';

/* theme: apply stored pref (auto|light|dark), live-update on change */
let currentTheme = 'auto';
watchTheme(() => currentTheme);
try {
  currentTheme = (await loadSettings(browser.storage.local)).theme;
  applyTheme(currentTheme);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings?.newValue?.theme) {
      currentTheme = changes.settings.newValue.theme;
      applyTheme(currentTheme);
    }
  });
} catch {
  /* stay on auto */
}

$search.addEventListener('input', () => {
  query = $search.value.trim().toLowerCase();
  render();
});

async function snapshot() {
  const windows = await browser.windows.getAll();
  // Tabby lists the current window first, numbered Window 1.
  const ordered = [...windows.filter((w) => w.focused), ...windows.filter((w) => !w.focused)];
  const tabsByWindow = Object.fromEntries(
    await Promise.all(
      ordered.map(async (w) => [w.id, await browser.tabs.query({ windowId: w.id })]),
    ),
  );
  return buildModel(ordered, tabsByWindow);
}

function matches(tab) {
  if (!query) return true;
  return (
    (tab.label ?? '').toLowerCase().includes(query) || (tab.url ?? '').toLowerCase().includes(query)
  );
}

async function render() {
  const model = await snapshot();
  presets = await store.all();
  const others = (id) => model.filter((w) => w.id !== id);

  const winNumber = new Map(model.map((w, idx) => [w.id, idx + 1])); // stable across filtering
  const visible = model.filter((w) => !query || w.tabs.some(matches));
  $windows.replaceChildren(
    ...visible.map((w) => {
      const li = tplWindow.content.querySelector('section').cloneNode(true);
      li.classList.toggle('current', !!w.focused);
      const titleParts = [`Window ${winNumber.get(w.id)}`];
      if (w.focused) titleParts.push('– Current');
      if (query) titleParts.push(`(${w.tabCount})`);
      li.querySelector('.wtitle').textContent = titleParts.join(' ');
      const wfav = li.querySelector('.wfav');
      if (wfav) wfav.src = w.activeTab?.fav || '';
      li.querySelector('.window-header').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') browser.windows.update(w.id, { focused: true });
      });
      li.querySelector('.window-header').onclick = (e) => {
        if (e.target.closest('select,button')) return;
        browser.windows.update(w.id, { focused: true });
      };
      li.querySelector('.close-window').onclick = () => browser.windows.remove(w.id);
      li.querySelector('.window-header').tabIndex = 0;

      const sel = li.querySelector('.preset-select');
      for (const p of presets) sel.append(new Option(p.name, p.id));
      sel.onchange = async () => {
        const p = presets.find((x) => x.id === sel.value);
        if (p) await browser.windows.update(w.id, toWindowUpdateParams(p));
        sel.value = '';
        refresh();
      };

      const tabsUl = li.querySelector('.tabs');
      for (const t of w.tabs) {
        if (!matches(t)) continue;
        const tli = tplTab.content.querySelector('li').cloneNode(true);
        tli.classList.toggle('current', !!t.active);
        if (t.pinned) tli.classList.add('pinned');
        tli.querySelector('.tlabel').textContent = t.label;
        const fav = tli.querySelector('.fav');
        if (t.fav) fav.src = t.fav;
        tli.onclick = (e) => {
          if (e.target.closest('select,button')) return;
          browser.windows
            .update(w.id, { focused: true })
            .then(() => browser.tabs.update(t.id, { active: true }));
        };
        const wsel = tli.querySelector('.win-select');
        for (const o of others(w.id)) {
          wsel.append(new Option(`→ Window ${winNumber.get(o.id)}`, o.id));
        }
        wsel.disabled = wsel.options.length < 2; // only placeholder
        wsel.onchange = async () => {
          if (!wsel.value) return;
          await browser.tabs.move(t.id, { windowId: Number(wsel.value), index: -1 });
          wsel.value = '';
          refresh();
        };
        tli.tabIndex = 0;
        tli.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') tli.click();
        });
        tli.querySelector('.close-tab').onclick = async () => {
          await browser.tabs.remove(t.id);
          refresh();
        };
        tabsUl.append(tli);
      }
      return li;
    }),
  );

  if (model.length === 0) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'No browser windows found.';
    $windows.append(p);
  }
}

let timer = null;
function refresh() {
  clearTimeout(timer);
  timer = setTimeout(render, 150);
}

for (const ev of [
  browser.tabs.onUpdated,
  browser.tabs.onCreated,
  browser.tabs.onRemoved,
  browser.tabs.onMoved,
  browser.tabs.onAttached,
  browser.tabs.onDetached,
  browser.tabs.onActivated,
  browser.windows.onCreated,
  browser.windows.onRemoved,
  browser.windows.onFocusChanged,
])
  ev.addListener(refresh);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    window.close();
    return;
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const rows = [...document.querySelectorAll('.window-header, .tab-entry')];
  if (rows.length === 0) return;
  e.preventDefault();
  const cur = rows.indexOf(document.activeElement);
  const next =
    e.key === 'ArrowDown' ? (cur + 1) % rows.length : (cur - 1 + rows.length) % rows.length;
  rows[next < 0 ? 0 : next].focus();
  rows[next < 0 ? 0 : next].scrollIntoView({ block: 'nearest' });
});

document.getElementById('btn-open-options').onclick = () => browser.runtime.openOptionsPage();
document.getElementById('btn-new-window').onclick = async () => {
  const p = presets[0];
  await browser.windows.create(
    p ? { left: p.left, top: p.top, width: p.width, height: p.height } : {},
  );
  refresh();
};

await render();
