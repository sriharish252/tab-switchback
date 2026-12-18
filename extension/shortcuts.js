// Shortcut choices and how they map to Chrome's command bindings.
//
// Extensions can't change their own shortcuts, so the setting records what you
// want, the settings page compares it with what Chrome actually has, and gives
// a one-line command to apply it on Chrome's shortcuts page.

export const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
const CTRL = isMac ? 'MacCtrl' : 'Ctrl';

export const KEYS = {
  q: { label: 'Ctrl+Q', binding: `${CTRL}+Q`, back: `${CTRL}+Shift+Q`, backLabel: 'Ctrl+Shift+Q', key: 'Q' },
  tab: { label: 'Ctrl+Tab', binding: `${CTRL}+Tab`, back: `${CTRL}+Shift+Tab`, backLabel: 'Ctrl+Shift+Tab', key: 'Tab' },
};

/** Classify a shortcut string from chrome.commands ("Ctrl+Q", "⌃⇥", ""...). */
export function kindOf(shortcut = '') {
  if (!shortcut) return 'none';
  if (/Tab|⇥/.test(shortcut)) return 'tab';
  if (/(^|\+|[⌃⌘⌥⇧])Q$/.test(shortcut)) return 'q';
  return 'other';
}

/** Chrome's current bindings for the two commands. */
export async function current() {
  const commands = await chrome.commands.getAll();
  const next = commands.find((c) => c.name === 'switch-next')?.shortcut || '';
  const prev = commands.find((c) => c.name === 'switch-prev')?.shortcut || '';
  return { next, prev };
}

/** Does Chrome's binding match the chosen key and backward option? */
export function matches({ next, prev }, key, reverse) {
  if (kindOf(next) !== key) return false;
  if (!reverse) return !prev;
  return kindOf(prev) === key && /Shift|⇧/.test(prev);
}

/** The one-line command that applies the choice on chrome://extensions/shortcuts. */
export function applyCommand(extensionId, key, reverse) {
  const k = KEYS[key];
  const pairs = `[['switch-next','${k.binding}'],['switch-prev','${reverse ? k.back : ''}']]`;
  return (
    `for (const [c, k] of ${pairs}) ` +
    `await chrome.developerPrivate.updateExtensionCommand({extensionId:'${extensionId}',commandName:c,keybinding:k});`
  );
}
