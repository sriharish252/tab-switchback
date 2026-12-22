# Chrome Web Store listing

Everything needed to submit Tab Switchback, field by field. Build the upload
with `npm run package`, which writes `dist/tab-switchback-<version>.zip`.

## Package

Upload `dist/tab-switchback-1.0.0.zip`.

## Store listing tab

**Name** (from the manifest): Tab Switchback

**Summary** (from the manifest): Hold Ctrl and tap Q to switch between your most
recently used tabs, with page previews. Ctrl+Tab optional.

**Description:**

```
Switch tabs the way you switch apps.

Hold Ctrl and tap Q to see your most recently used tabs as a strip of page previews. Keep tapping Q to move along, then let go of Ctrl to land on the highlighted tab. A quick tap jumps straight back to the tab you were just on, so flipping between two tabs is one keystroke.

HOW IT WORKS
• Tap Ctrl+Q: back to your previous tab, nothing drawn.
• Hold Ctrl after Ctrl+Q: your 5 most recent tabs appear, the 2nd one highlighted.
• Q again while holding Ctrl: move to the next one. Ctrl+Shift+Q moves back.
• Let go of Ctrl: switch. Esc closes the strip without switching.
• Hover or click a card to pick it with the mouse.

SETTINGS
• Show 2 to 20 recent tabs (more than 6 appear as a grid).
• Keep each window's recent tabs separate, or mix all windows.
• Adjust how long you hold before the strip appears.
• Turn page previews on or off.
• One-click on/off switch from the toolbar.
• Prefer Ctrl+Tab? The settings page walks you through giving Ctrl+Tab to Tab Switchback instead. Chrome's own Ctrl+Tab stays untouched unless you choose this.

PRIVATE BY DESIGN
Nothing leaves your computer. No accounts, no analytics, no network requests. Tab order and small page previews are kept in memory only and cleared when Chrome closes. It never reads what you type; it only notices whether Ctrl, Alt or Esc is pressed while you're switching.

Open source under the MIT license.
```

**Category:** Tools

**Language:** English

**Graphic assets** (all in this folder):

| Field | File |
| --- | --- |
| Store icon (128×128) | `store-icon-128x128.png` (same as the extension's `icons/icon128.png`, with transparent padding) |
| Screenshot 1 | `screenshot-1-switcher.png`: switching back from Yosemite to the tab used just before it |
| Screenshot 2 | `screenshot-2-recent-order.png`: same tabs, different history, so the order changes |
| Screenshot 3 | `screenshot-3-grid.png`: eight tabs shown as a grid |
| Screenshot 4 | `screenshot-4-settings.png` |
| Screenshot 5 | `screenshot-5-toggle.png` |
| Small promo tile (440×280) | `promo-small-440x280.png` |

The screenshots show real public pages (Wikipedia, OpenStreetMap, the Python
docs, the U.S. National Park Service and NASA's Astronomy Picture of the Day)
with no account signed in. In shots 1 to 3, the blue numbers on Chrome's tabs
match the cards: the switcher lists tabs by when you last used them, not by
their place in the tab strip.

**Official URL:** none (needs a verified domain; skip)

**Homepage URL:** https://github.com/sriharish252/tab-switchback

**Support URL:** https://github.com/sriharish252/tab-switchback/issues

**Mature content:** No

## Privacy practices tab

**Single purpose:**

```
Switch between your recently used browser tabs with a keyboard shortcut, showing the recent tabs as a strip of page previews while the modifier key is held.
```

**Permission justifications:**

| Permission | Justification |
| --- | --- |
| `tabs` | Reads tab titles and URLs to label the cards in the switcher, and activates the tab the user picks. |
| `storage` | Keeps the recent-tab order and small page previews in session storage (cleared when Chrome closes) and the user's settings in sync storage. |
| `scripting` | Adds the switcher and key-release detection to tabs that were already open when the extension was installed or updated. |
| `favicon` | Shows each site's icon on its card, using Chrome's built-in favicon service. |
| Host permission `<all_urls>` | The switcher is drawn on whichever page the user is on, and the extension must notice when Ctrl is released on that page. Page previews are taken with captureVisibleTab, which needs access to the page. No page content is read, stored beyond the preview image, or sent anywhere. |

**Remote code:** No, I am not using remote code. All code ships in the package.

**Data usage:** the Store counts data that stays on the device too, so tick:

- **Web history**: tab titles, URLs and the order tabs were last used.
- **Website content**: the small page previews.
- **User activity**: whether Ctrl, Alt or Esc is held while switching, and
  mouse hover or clicks on the cards. Nothing is logged.

Leave the rest unticked. Tick all three certifications (no selling, no
unrelated use, no creditworthiness use). Nothing is transmitted; the
description and PRIVACY.md say everything stays on the device.

**Privacy policy URL:** https://github.com/sriharish252/tab-switchback/blob/main/PRIVACY.md

## Distribution tab

Free · Public · All regions

## Test instructions (for the reviewer)

```
1. Open three or four ordinary websites in one window and click into one.
2. Tap Ctrl+Q: the previous tab opens.
3. Hold Ctrl and tap Q: a strip of recent tabs appears. Tap Q again to move, release Ctrl to switch.
4. The toolbar icon opens an on/off switch; the settings page holds the other options.
No account or setup is needed.
```
