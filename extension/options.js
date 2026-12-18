import { DEFAULTS, loadSettings, saveSettings } from './settings.js';
import { KEYS, isMac, current, matches, applyCommand, kindOf } from './shortcuts.js';

const saved = document.getElementById('saved');
let savedTimer;
let snippet = '';

// --------------------------------------------------------- shortcut chooser

document.getElementById('devtoolsKey').textContent = isMac ? 'Cmd+Option+J' : 'F12';

document.getElementById('copy').addEventListener('click', async (e) => {
  await navigator.clipboard.writeText(snippet);
  e.target.textContent = 'Copied';
  setTimeout(() => (e.target.textContent = 'Copy command'), 1500);
});

document.getElementById('openShortcuts').addEventListener('click', () => {
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

async function renderShortcuts() {
  const { shortcutKey, reverse } = await loadSettings();
  const chosen = KEYS[shortcutKey];
  const bound = await current();
  const ok = matches(bound, shortcutKey, reverse);

  document.getElementById('leadKey').textContent = kindOf(bound.next) === 'tab' ? 'Tab' : kindOf(bound.next) === 'q' ? 'Q' : chosen.key;
  document.getElementById('reverseHint').textContent = `${chosen.backLabel} moves the highlight the other way`;
  document.getElementById('shortcutCard').classList.toggle('on', ok);

  const using = [bound.next || 'no shortcut', bound.prev && `${bound.prev} backward`].filter(Boolean).join(', ');
  document.getElementById('statusText').textContent = ok
    ? `Chrome is using ${using}`
    : `Chrome is using ${using}. To switch to ${chosen.label}${reverse ? ` and ${chosen.backLabel}` : ''}:`;

  snippet = applyCommand(chrome.runtime.id, shortcutKey, reverse);
  document.getElementById('snippet').textContent = snippet;
  document.getElementById('why').textContent =
    'Why the extra step: an extension can\'t change its own shortcuts. Chrome only lets you set them on its ' +
    'shortcuts page, and Ctrl+Tab can only be set from that page\'s console. The command changes nothing but ' +
    "Tab Switchback's two shortcuts." +
    (shortcutKey === 'q' ? ' You can also type the new keys into the boxes on that page instead.' : '');

  const table = document.getElementById('shortcuts');
  const row = (name, key) => {
    const tr = document.createElement('tr');
    const a = document.createElement('td');
    const b = document.createElement('td');
    a.textContent = name;
    b.textContent = key || 'Not set';
    tr.append(a, b);
    return tr;
  };
  table.replaceChildren(row('Recent tabs', bound.next), row('Recent tabs, backward', bound.prev));
}

addEventListener('focus', refresh);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});
// Keep the on/off switch in step with the toolbar popup.
chrome.storage.sync.onChanged.addListener((changes) => {
  if (changes.enabled) document.getElementById('enabled').checked = changes.enabled.newValue !== false;
});

chrome.storage.session.onChanged.addListener((changes) => {
  if (changes.diag) renderDiag(changes.diag.newValue || []);
});

function refresh() {
  renderShortcuts();
  chrome.storage.session.get('diag').then(({ diag = [] }) => renderDiag(diag));
}

function renderDiag(rows) {
  const table = document.getElementById('diag');
  const cell = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  const head = document.createElement('tr');
  for (const h of ['Time', 'Page', 'Ctrl held', 'Tab presses', 'Strip shown', 'Result']) head.append(cell('th', h));
  const body = rows.map((r) => {
    const tr = document.createElement('tr');
    tr.append(
      cell('td', new Date(r.at).toLocaleTimeString()),
      cell('td', r.page),
      cell('td', r.detected),
      cell('td', String(r.presses)),
      cell('td', r.shown ? 'yes' : 'no'),
      cell('td', r.result),
    );
    return tr;
  });
  if (!rows.length) {
    const tr = document.createElement('tr');
    tr.append(cell('td', 'No switches yet in this Chrome session.'));
    body.push(tr);
  }
  table.replaceChildren(head, ...body);
}

// ------------------------------------------------------------------ settings

async function initSettings() {
  const settings = await loadSettings();
  for (const radio of document.querySelectorAll('input[name="shortcutKey"]')) {
    radio.checked = radio.value === settings.shortcutKey;
    radio.addEventListener('change', async () => {
      await saveSettings({ shortcutKey: radio.value });
      flashSaved();
      renderShortcuts();
    });
  }
  for (const key of Object.keys(DEFAULTS)) {
    const input = document.getElementById(key);
    if (!input) continue;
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
  if (key === 'reverse') renderShortcuts();
  flashSaved();
}

function flashSaved() {
  saved.classList.add('on');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => saved.classList.remove('on'), 1200);
}

initSettings();
refresh();
