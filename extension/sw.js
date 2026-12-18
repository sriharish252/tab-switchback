// Tab Switchback service worker.
//
// Two commands drive everything:
//   switch-next  Ctrl+Q by default, or Ctrl+Tab if chosen in settings
//   switch-prev  optional: Ctrl+Shift+Q or Ctrl+Shift+Tab (unbound by default)
//
// On the first press the page is asked whether the modifier is still held
// (keys.js). Not held means a quick tap: jump straight to the previous tab.
// Held means the user is browsing the list: show the strip after a short delay
// and switch when keys.js reports the modifier was released.

import * as mru from './mru.js';
import * as thumbs from './thumbs.js';
import { loadSettings } from './settings.js';
import { current as currentShortcuts, kindOf } from './shortcuts.js';

const FAVICON_URL = chrome.runtime.getURL('/_favicon/');
const WATCHDOG_MS = 10_000;
// On pages that can't report key-ups, presses this close together count as one
// held switch (Ctrl+Tab, Tab lands on the 3rd tab); a pause ends it.
const BLIND_MS = 350;
const DIAG_MAX = 20;

let order = []; // [tabId, windowId][], most recent first
let session = null;
let sessionSeq = 0;
let persistTimer = null;
let enabled = true; // mirrors the "enabled" setting

// Every event and command runs through one queue, so a quick tap (start, then
// release) or a tab event caused by our own switch can never interleave.
let chain = Promise.resolve();
function queue(fn) {
  chain = chain.then(fn).catch((err) => console.error('[tab-switchback]', err));
  return chain;
}

const ready = queue(init);

async function init() {
  enabled = (await loadSettings()).enabled;
  showOnOff();
  await thumbs.init(() => Boolean(session?.shown));
  const [{ mru: saved }, tabs] = await Promise.all([
    chrome.storage.session.get('mru'),
    chrome.tabs.query({}),
  ]);
  order = Array.isArray(saved) ? mru.reconcile(saved, tabs) : mru.seed(tabs);
  persist();
}

function persist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => chrome.storage.session.set({ mru: order }), 250);
}

// ---------------------------------------------------------------- tab events

chrome.tabs.onActivated.addListener(({ tabId, windowId }) =>
  queue(() => {
    order = mru.touch(order, tabId, windowId);
    persist();
    if (enabled) thumbs.schedule(windowId, tabId, 500);
  }),
);

chrome.windows.onFocusChanged.addListener((windowId) =>
  queue(async () => {
    if (windowId === chrome.windows.WINDOW_ID_NONE) return;
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    if (!tab) return;
    order = mru.touch(order, tab.id, windowId);
    persist();
  }),
);

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (enabled && info.status === 'complete' && tab.active) thumbs.schedule(tab.windowId, tabId, 300);
});

chrome.tabs.onRemoved.addListener((tabId) =>
  queue(async () => {
    order = mru.remove(order, tabId);
    persist();
    thumbs.drop(tabId);
    if (session && session.tabs.some((t) => t.id === tabId)) await dropFromSession(tabId);
  }),
);

chrome.tabs.onReplaced.addListener((addedId, removedId) =>
  queue(() => {
    order = mru.replace(order, removedId, addedId);
    persist();
    thumbs.rename(removedId, addedId);
    if (session) {
      for (const t of session.tabs) if (t.id === removedId) t.id = addedId;
    }
  }),
);

chrome.tabs.onAttached.addListener((tabId, { newWindowId }) =>
  queue(() => {
    order = mru.moveWindow(order, tabId, newWindowId);
    persist();
  }),
);

// ------------------------------------------------------------------ commands

chrome.commands.onCommand.addListener((command, tab) => queue(() => onCommand(command, tab)));

async function onCommand(command, tab) {
  await ready;
  const delta = command === 'switch-next' ? 1 : command === 'switch-prev' ? -1 : 0;
  if (!delta) return;
  if (!enabled) {
    // Off. If Tab Switchback owns Ctrl+Tab, keep Ctrl+Tab doing what Chrome
    // normally does; any other shortcut (Ctrl+Q) simply does nothing.
    const { next } = await currentShortcuts();
    return kindOf(next) === 'tab' ? stepInStrip(delta, tab) : undefined;
  }
  if (session) return move(delta);
  return start(delta, tab);
}

// Switched off: behave like Chrome's own Ctrl+Tab, moving to the neighbouring
// tab in the tab strip (wrapping at the ends).
async function stepInStrip(delta, tab) {
  const current = tab?.id != null ? tab : await activeTab();
  if (!current) return;
  const tabs = await chrome.tabs.query({ windowId: current.windowId });
  if (tabs.length < 2) return;
  tabs.sort((a, b) => a.index - b.index);
  const at = tabs.findIndex((t) => t.id === current.id);
  const next = tabs[mru.step(at, delta, tabs.length)];
  await chrome.tabs.update(next.id, { active: true }).catch(() => {});
}

// ---------------------------------------------------------------- on / off

chrome.storage.sync.onChanged.addListener((changes) => {
  if (!changes.enabled) return;
  queue(async () => {
    enabled = changes.enabled.newValue !== false;
    showOnOff();
    if (!enabled && session) await cancel();
  });
});

function showOnOff() {
  chrome.action.setBadgeText({ text: enabled ? '' : 'OFF' });
  chrome.action.setBadgeBackgroundColor({ color: '#6b6b70' });
  chrome.action.setTitle({
    title: enabled ? 'Tab Switchback: on' : 'Tab Switchback: off',
  });
}

// Wake at browser start so the toolbar badge shows the right state.
chrome.runtime.onStartup.addListener(() => {});

async function start(delta, tab) {
  const settings = await loadSettings();
  const current = tab?.id != null ? tab : await activeTab();
  if (!current) return;

  const ids = mru.view(order, {
    scope: settings.scope,
    windowId: current.windowId,
    currentTabId: current.id,
    limit: settings.count,
  });
  const tabs = (await Promise.all(ids.map((id) => chrome.tabs.get(id).catch(() => null)))).filter(Boolean);
  if (tabs.length < 2) return;

  const id = ++sessionSeq;
  session = {
    id,
    origin: current,
    tabs,
    index: delta > 0 ? 1 : tabs.length - 1,
    settings,
    shown: false,
    showTimer: null,
    watchdog: null,
    blindTimer: null,
    blind: false,
    detected: '',
    steps: 1,
  };

  // Ask the page whether the modifier is still down.
  const modifier = await shortcutModifier();
  const answer = await chrome.tabs
    .sendMessage(current.id, { type: 'switchback:arm', id, modifier })
    .catch(() => null);

  session.detected = answer == null ? 'no reply' : String(answer.held);

  if (answer == null) {
    // This page can't report key-ups (chrome:// pages, New Tab, the address
    // bar or a side panel has focus). Treat quick repeat presses as one held
    // switch and finish after a short pause.
    session.blind = true;
    armBlindTimer();
    return;
  }
  if (answer.held === false) return commit(); // quick tap: Ctrl already up

  // Freshen the current tab's preview before anything is drawn over it.
  if (settings.previews) thumbs.captureNow(current.windowId, current.id);
  session.showTimer = setTimeout(() => queue(() => show(id)), settings.holdDelay);
  armWatchdog();
}

function move(delta) {
  session.index = mru.step(session.index, delta, session.tabs.length);
  session.steps++;
  if (session.blind) return armBlindTimer();
  armWatchdog();
  if (session.shown) return sendToOrigin({ type: 'switchback:update', index: session.index });
}

function armBlindTimer() {
  clearTimeout(session.blindTimer);
  const id = session.id;
  session.blindTimer = setTimeout(() => queue(() => (session?.id === id ? commit() : undefined)), BLIND_MS);
}

async function commit(indexOverride) {
  if (!session) return;
  const s = endSession();
  if (indexOverride != null && s.tabs[indexOverride]) s.index = indexOverride;
  logSwitch(s, s.index === 0 ? 'stayed' : `went to #${s.index + 1}`);
  const target = s.tabs[s.index];
  await hideOverlay(s);
  if (!target || s.index === 0) return;
  await chrome.tabs.update(target.id, { active: true }).catch(() => {});
  if (target.windowId !== s.origin.windowId) {
    await chrome.windows.update(target.windowId, { focused: true }).catch(() => {});
  }
}

async function cancel() {
  if (!session) return;
  const s = endSession();
  logSwitch(s, 'cancelled');
  await hideOverlay(s);
}

function endSession() {
  const s = session;
  session = null;
  clearTimeout(s.showTimer);
  clearTimeout(s.watchdog);
  clearTimeout(s.blindTimer);
  return s;
}

function armWatchdog() {
  clearTimeout(session.watchdog);
  const id = session.id;
  session.watchdog = setTimeout(
    () => queue(() => (session?.id === id ? cancel() : undefined)),
    WATCHDOG_MS,
  );
}

async function dropFromSession(tabId) {
  const s = session;
  const at = s.tabs.findIndex((t) => t.id === tabId);
  s.tabs.splice(at, 1);
  if (at === 0 || s.tabs.length < 2) return cancel();
  if (s.index >= at) s.index = Math.max(1, s.index - 1);
  if (s.shown) await sendToOrigin(payload(s));
}

// ------------------------------------------------------------------- drawing

function payload(s) {
  return {
    type: 'switchback:show',
    index: s.index,
    items: s.tabs.map((t) => ({
      id: t.id,
      title: t.title || t.url || 'Untitled',
      favicon: `${FAVICON_URL}?pageUrl=${encodeURIComponent(t.url || '')}&size=32`,
      thumb: s.settings.previews ? thumbs.get(t.id) : null,
    })),
  };
}

async function show(id) {
  const s = session;
  if (!s || s.id !== id || s.shown) return;
  // Don't let a screenshot in progress catch the strip.
  await Promise.race([thumbs.idle(), sleep(200)]);
  if (session !== s) return;
  const reply = await chrome.tabs
    .sendMessage(s.origin.id, payload(s), { frameId: 0 })
    .catch(() => null);
  s.shown = Boolean(reply?.ok);
}

function sendToOrigin(msg, s = session) {
  if (!s) return;
  return chrome.tabs.sendMessage(s.origin.id, msg, { frameId: 0 }).catch(() => {});
}

async function hideOverlay(s) {
  // Every frame forgets the pending release; the top frame hides the strip.
  chrome.tabs.sendMessage(s.origin.id, { type: 'switchback:disarm' }).catch(() => {});
  if (s.shown) await sendToOrigin({ type: 'switchback:hide' }, s);
}

// ------------------------------------------------- messages from the page

chrome.runtime.onMessage.addListener((msg, sender) => {
  const fromOrigin = (s) => s && sender.tab?.id === s.origin.id;
  switch (msg?.type) {
    case 'switchback:release':
      queue(() => (fromOrigin(session) && session.id === msg.id ? commit() : undefined));
      break;
    case 'switchback:cancel':
      queue(() => (fromOrigin(session) && session.id === msg.id ? cancel() : undefined));
      break;
    case 'switchback:pick':
      queue(() => (fromOrigin(session) ? commit(msg.index) : undefined));
      break;
    case 'switchback:hover':
      queue(() => {
        if (fromOrigin(session) && session.tabs[msg.index]) session.index = msg.index;
      });
      break;
  }
  return false;
});

// ------------------------------------------------------------- install/setup

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  // Content scripts only load into pages opened after install; add them now.
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs
      .filter((t) => /^(https?|file):/.test(t.url || '') && !t.discarded)
      .map(async (t) => {
        await chrome.scripting
          .executeScript({ target: { tabId: t.id, allFrames: true }, files: ['keys.js'] })
          .catch(() => {});
        await chrome.scripting
          .executeScript({ target: { tabId: t.id }, files: ['switcher-ui.js', 'overlay.js'] })
          .catch(() => {});
      }),
  );
  if (reason === 'install') chrome.runtime.openOptionsPage();
});


// -------------------------------------------------------------- diagnostics

// A short log of recent switches, shown on the settings page, so a problem on
// someone's machine can be seen without a debugger. Records only the kind of
// page, never its address or title. Cleared when Chrome closes.
function logSwitch(s, result) {
  const url = s.origin.url || s.origin.pendingUrl || '';
  const page = /^(https?|file):/.test(url) ? 'web page' : url.split(':')[0] + ' page';
  const entry = { at: Date.now(), page, detected: s.detected, presses: s.steps, shown: s.shown, result };
  chrome.storage.session
    .get('diag')
    .then(({ diag = [] }) => chrome.storage.session.set({ diag: [entry, ...diag].slice(0, DIAG_MAX) }))
    .catch(() => {});
}

// -------------------------------------------------------------------- utils

/** Which key-up ends a switch: the modifier of the current shortcut. */
async function shortcutModifier() {
  const commands = await chrome.commands.getAll();
  const shortcut = commands.find((c) => c.name === 'switch-next')?.shortcut || '';
  if (/Alt|Option|⌥/.test(shortcut)) return 'Alt';
  if (/Command|⌘/.test(shortcut)) return 'Meta';
  return 'Control';
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab ?? null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Read-only view for the automated browser test (tests/e2e.mjs).
globalThis.__switchback = {
  state: () => ({
    order,
    session: session && { index: session.index, tabs: session.tabs.map((t) => t.id), shown: session.shown },
  }),
};
