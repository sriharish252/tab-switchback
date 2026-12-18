import { loadSettings, saveSettings } from './settings.js';

const toggle = document.getElementById('enabled');
const hint = document.getElementById('hint');

function describe(on) {
  hint.textContent = on
    ? 'On: Ctrl+Tab goes to your recent tabs. Hold Ctrl to see them.'
    : 'Off: Ctrl+Tab moves through the tab strip, like Chrome normally does.';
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
