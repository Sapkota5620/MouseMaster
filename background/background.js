import { PresetStore } from './preset-store.js';
import { handleMenuClick, handleCommand } from './actions.js';
import { refreshMenus, seedDefaultsIfEmpty } from './background-core.js';

const browser = globalThis.browser ?? globalThis.chrome;
// Firefox's canonical permission name is "menus"; contextMenus is the Chrome
// alias for the same API surface. Resolve defensively so a missing API never
// takes down the whole event page.
const menusApi = browser.menus ?? browser.contextMenus;
const store = new PresetStore(browser.storage.local);

function notify(message) {
  console.info(`MonitorMaster: ${message}`); // fallback channel (hardened profiles)
  browser.notifications
    .create({
      type: 'basic',
      iconUrl: browser.runtime.getURL('icons/icon.svg'),
      title: 'MonitorMaster',
      message,
    })
    .catch?.(() => {});
}

let debounce = null;
function scheduleRefresh() {
  clearTimeout(debounce);
  debounce = setTimeout(() => refreshMenus({ browser, store, menus: menusApi }), 200);
}

for (const ev of [
  browser.tabs.onCreated,
  browser.tabs.onRemoved,
  browser.tabs.onMoved,
  browser.tabs.onAttached,
  browser.tabs.onDetached,
  browser.tabs.onActivated,
  browser.windows.onCreated,
  browser.windows.onRemoved,
  browser.windows.onFocusChanged,
]) {
  ev.addListener(scheduleRefresh);
}

browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status || changeInfo.title !== undefined) {
    scheduleRefresh();
  }
});

if (menusApi) {
  menusApi.onClicked.addListener((info, tab) => {
    const id = info.menuItemId;
    // Guard: if the clicked tab is itself the menu target (menu slightly stale),
    // skip instead of moving onto itself.
    if (id.startsWith('mm-mtw-tab-') && tab && Number(id.slice('mm-mtw-tab-'.length)) === tab.id)
      return;
    handleMenuClick(id, { ...info, tabId: info.tabId ?? tab?.id }, { browser, store, notify });
  });
} else {
  console.error('MonitorMaster: menus API unavailable — context features disabled.');
}

// Keyboard shortcuts: preset-N moves the focused window to the Nth preset.
browser.commands.onCommand.addListener((command) =>
  handleCommand(command, { browser, store, notify }),
);

browser.runtime.onStartup.addListener(scheduleRefresh);
browser.runtime.onInstalled.addListener(async () => {
  const seeded = await seedDefaultsIfEmpty({ browser, store }).catch(() => null);
  if (seeded)
    notify(
      'Welcome! 5 general presets were created from this window. Right-click a tab or page to start.',
    );
  scheduleRefresh();
});
// Note: the manager is an action popup (manifest default_popup); action.onClicked
// never fires while a popup is set, so no handler is registered here.

// Initial build; MV3 Firefox reloads this module on wake, so calling at
// top level is the documented pattern.
if (menusApi) {
  refreshMenus({ browser, store, menus: menusApi }).catch((e) => notify(e.message));
}
