import { PresetStore } from '../background/preset-store.js';
import { toWindowUpdateParams } from '../background/preset-store.js';
import { buildModel } from './model.js';

const browser = globalThis.browser ?? globalThis.chrome;
const store = new PresetStore(browser.storage.local);
const $windows = document.getElementById('windows');
const tplWindow = document.getElementById('tpl-window');
const tplTab = document.getElementById('tpl-tab');
let presets = [];

async function snapshot() {
  const windows = await browser.windows.getAll();
  const tabsByWindow = {};
  for (const w of windows) tabsByWindow[w.id] = await browser.tabs.query({ windowId: w.id });
  return buildModel(windows, tabsByWindow);
}

function el(tpl, cls, sel) { return tpl.content.querySelector(sel ?? `.${cls}`); }

async function render() {
  const model = await snapshot();
  presets = await store.all();
  const otherWindows = (id) => model.filter((w) => w.id !== id);
  $windows.replaceChildren(...model.map((w) => {
    const li = tplWindow.content.querySelector('li').cloneNode(true);
    li.querySelector('.wtitle').textContent = w.title;
    li.querySelector('.coords').textContent = `${w.left},${w.top} — ${w.width}×${w.height}`;
    li.querySelector('.count').textContent = `${w.tabCount} tabs`;
    const sel = li.querySelector('.preset-select');
    for (const p of presets) sel.append(new Option(p.name, p.id));
    li.querySelector('.focus').onclick = () => browser.windows.update(w.id, { focused: true });
    li.querySelector('.close').onclick = () => browser.windows.remove(w.id);
    sel.onchange = async () => {
      const p = presets.find((x) => x.id === sel.value);
      if (p) await browser.windows.update(w.id, toWindowUpdateParams(p));
      refresh();
    };
    const tabsUl = li.querySelector('.tabs');
    li.querySelector('.expand').onclick = (e) => {
      tabsUl.hidden = !tabsUl.hidden;
      e.target.textContent = tabsUl.hidden ? 'Tabs ▾' : 'Tabs ▴';
    };
    for (const t of w.tabs) {
      const tli = tplTab.content.querySelector('li').cloneNode(true);
      tli.querySelector('.tlabel').textContent = `${t.pinned ? '[pin] ' : ''}${t.label}`;
      if (t.active) tli.querySelector('.dot').style.visibility = 'visible';
      else tli.querySelector('.dot').style.visibility = 'hidden';
      const wsel = tli.querySelector('.win-select');
      for (const o of otherWindows(w.id)) wsel.append(new Option(`${o.title} (${o.tabCount})`, o.id));
      wsel.onchange = async () => {
        await browser.tabs.move(t.id, { windowId: Number(wsel.value), index: -1 });
        refresh();
      };
      tli.querySelector('.focus').onclick = async () => {
        await browser.windows.update(w.id, { focused: true });
        await browser.tabs.update(t.id, { active: true });
      };
      tabsUl.append(tli);
    }
    return li;
  }));
}

let timer = null;
function refresh() { clearTimeout(timer); timer = setTimeout(render, 150); }

for (const ev of [browser.tabs.onUpdated, browser.tabs.onCreated, browser.tabs.onRemoved,
  browser.tabs.onMoved, browser.tabs.onAttached, browser.tabs.onDetached,
  browser.tabs.onActivated, browser.windows.onCreated, browser.windows.onRemoved,
  browser.windows.onFocusChanged]) ev.addListener(refresh);
browser.windows.onRemoved.addListener((id) => { if (id === browser.windows.WINDOW_ID_CURRENT) window.close(); });

document.getElementById('btn-open-options').onclick = () => browser.runtime.openOptionsPage();
document.getElementById('btn-new-window').onclick = async () => {
  const p = presets[0];
  await browser.windows.create(p ? { url: '', left: p.left, top: p.top, width: p.width, height: p.height } : { url: '' });
  refresh();
};

await render();
