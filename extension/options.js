import { DEFAULTS, loadSettings, saveSettings } from './settings.js';

const isMac = /Mac/.test(navigator.platform);
const saved = document.getElementById('saved');
let savedTimer;

// ------------------------------------------------------------ Ctrl+Tab setup

const ctrl = isMac ? 'MacCtrl' : 'Ctrl';
const snippet =
  `for (const [c, k] of [['switch-next','${ctrl}+Tab'],['switch-prev','${ctrl}+Shift+Tab']]) ` +
  `await chrome.developerPrivate.updateExtensionCommand({extensionId:'${chrome.runtime.id}',commandName:c,keybinding:k});`;

document.getElementById('snippet').textContent = snippet;
document.getElementById('devtoolsKey').textContent = isMac ? 'Cmd+Option+J' : 'F12';
if (isMac) document.getElementById('defaultKey').textContent = 'Option+Q';

document.getElementById('copy').addEventListener('click', async (e) => {
  await navigator.clipboard.writeText(snippet);
  e.target.textContent = 'Copied';
  setTimeout(() => (e.target.textContent = 'Copy command'), 1500);
});

document.getElementById('openShortcuts').addEventListener('click', () => {
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

async function renderShortcuts() {
  const commands = (await chrome.commands.getAll()).filter((c) => c.name?.startsWith('switch-'));
  const table = document.getElementById('shortcuts');
  table.replaceChildren(
    ...commands.map((c) => {
      const tr = document.createElement('tr');
      const name = document.createElement('td');
      const key = document.createElement('td');
      name.textContent = c.name === 'switch-next' ? 'Next recent tab' : 'Previous recent tab';
      key.textContent = c.shortcut || 'Not set';
      tr.append(name, key);
      return tr;
    }),
  );
  const next = commands.find((c) => c.name === 'switch-next')?.shortcut || '';
  const on = /Tab|⇥/.test(next);
  document.getElementById('ctrlTab').classList.toggle('on', on);
  document.getElementById('statusText').textContent = on ? 'Ctrl+Tab is on' : 'Ctrl+Tab is not set up yet';
}

addEventListener('focus', renderShortcuts);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) renderShortcuts();
});

// ------------------------------------------------------------------ settings

async function initSettings() {
  const settings = await loadSettings();
  for (const key of Object.keys(DEFAULTS)) {
    const input = document.getElementById(key);
    if (input.type === 'checkbox') input.checked = settings[key];
    else input.value = settings[key];
    input.addEventListener('change', () => save(key, input));
  }
}

async function save(key, input) {
  let value;
  if (input.type === 'checkbox') value = input.checked;
  else if (input.type === 'number') {
    const n = Number(input.value);
    value = Math.min(Number(input.max), Math.max(Number(input.min), Number.isFinite(n) ? n : DEFAULTS[key]));
    input.value = value;
  } else value = input.value;
  await saveSettings({ [key]: value });
  saved.classList.add('on');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => saved.classList.remove('on'), 1200);
}

initSettings();
renderShortcuts();
