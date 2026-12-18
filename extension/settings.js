// User settings, stored in chrome.storage.sync.
export const DEFAULTS = Object.freeze({
  enabled: true, // off = the shortcut does nothing (Ctrl+Tab steps through the strip)
  shortcutKey: 'q', // 'q' = Ctrl+Q, Chrome keeps Ctrl+Tab; 'tab' = take over Ctrl+Tab
  reverse: false, // also bind Shift+shortcut to move the highlight backward
  count: 5, // tabs shown in the switcher
  scope: 'window', // 'window' = recents of the current window, 'all' = every window
  holdDelay: 120, // ms Ctrl must stay down before the switcher appears
  previews: true, // page screenshots on the cards
});

export async function loadSettings() {
  const saved = await chrome.storage.sync.get(DEFAULTS);
  return { ...DEFAULTS, ...saved };
}

export async function saveSettings(patch) {
  await chrome.storage.sync.set(patch);
}
