import { loadSettings, saveSettings } from './settings.js';
import { current, kindOf } from './shortcuts.js';

const toggle = document.getElementById('enabled');
const hint = document.getElementById('hint');

const { next } = await current();
const key = next || 'The shortcut';
const ownsTab = kindOf(next) === 'tab';

function describe(on) {
  hint.textContent = on
    ? `On: ${key} goes to your recent tabs. Hold Ctrl to see them.`
    : ownsTab
      ? 'Off: Ctrl+Tab moves through the tab strip, like Chrome normally does.'
      : `Off: ${key} does nothing until you turn this back on.`;
}

const { enabled } = await loadSettings();
toggle.checked = enabled;
describe(enabled);

toggle.addEventListener('change', async () => {
  describe(toggle.checked);
  await saveSettings({ enabled: toggle.checked });
});

document.getElementById('settings').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
  window.close();
});
