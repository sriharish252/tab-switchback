# Tab Switchback

Switch Chrome tabs the way you switch apps. Hold **Ctrl** and tap **Q** to
move through your most recently used tabs on a strip of page previews, then let
go of Ctrl to land on the highlighted one. A quick tap jumps straight back to
the tab you were just on. Chrome's own Ctrl+Tab keeps working as usual, or you
can hand Ctrl+Tab to Tab Switchback instead.

| Keys | What happens |
| --- | --- |
| Tap Ctrl+Q | Back to your previous tab, nothing drawn |
| Hold Ctrl after Ctrl+Q | Strip of your last 5 tabs, 2nd one highlighted |
| Q again (Ctrl held) | Highlight moves right, wraps at the end |
| Let go of Ctrl | Switch to the highlighted tab |
| Esc (Ctrl held) | Close the strip, stay put |
| Move the mouse over a card / click it | Highlight it / switch to it |
| Ctrl+Shift+Q | Highlight moves left (can be turned off) |

With Ctrl+Tab chosen, read Tab for Q above. Recent tabs are kept per window by
default, so each window has its own list; the settings page can mix all
windows into one list instead.

## Install

### From source (now)

1. Download or clone this repo to a folder you'll keep, for example
   `C:\dev\tab-switchback`. Chrome remembers the extension by its folder, so
   don't move it later.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load
   unpacked**, and choose the `extension` folder.
3. That's it: Ctrl+Q works straight away (Control+Q on a Mac). The settings
   page opens so you can change anything below.

## Choosing the shortcut

The **Keyboard shortcut** card at the top of the settings page has two
choices and one option:

| Choice | Effect |
| --- | --- |
| **Ctrl+Q** (default) | Chrome's Ctrl+Tab and Ctrl+Shift+Tab keep their usual job |
| **Ctrl+Tab** | Tab Switchback takes over Ctrl+Tab: it goes to your recent tabs instead of the next one |
| **Go backward with Shift** (on by default) | Ctrl+Shift+Q (or Ctrl+Shift+Tab) moves the highlight left; turn off to leave that key to Chrome |

An extension can't change its own shortcuts, only Chrome's shortcuts page can,
and Ctrl+Tab can only be set from that page's console. So when your choice
differs from what Chrome has, the card turns amber and shows how to apply it:

1. Click **Copy command**.
2. Click **Open Chrome's shortcuts page**.
3. Press **F12** (Cmd+Option+J on a Mac), click **Console**, paste, and press
   Enter. If Chrome warns about pasting, type `allow pasting`, press Enter, and
   paste again.
4. Back on the settings page, the light turns green.

The command only changes Tab Switchback's two shortcuts. Switching back to
Ctrl+Q gives Ctrl+Tab back to Chrome. For Ctrl+Q you can also just type the
keys into the boxes on `chrome://extensions/shortcuts`.

## Turning it on and off

Click the Tab Switchback toolbar icon and flip the switch (it's also on the
settings page). When it's off, the icon shows **OFF**, no previews are taken,
and the shortcut does nothing; if the shortcut is Ctrl+Tab, it moves through
the tab strip the way Chrome normally does. Turning it back on needs no setup.

## Settings

Click the toolbar icon and choose **Settings**, or use **Details → Extension
options**.

| Setting | Default |
| --- | --- |
| Recent-tab switching | On |
| Keyboard shortcut | Ctrl+Q, with Ctrl+Shift+Q backward |
| Tabs in the switcher (2 to 20; more than 6 show as a grid) | 5 |
| Recent tabs from | This window only |
| Show the switcher after holding for | 120 ms |
| Page previews | On |

## How it works

- **Recent order** (`mru.js`): one list of tabs, most recent first, updated
  when you switch tabs or windows, close a tab, drag it to another window, or
  Chrome swaps a sleeping tab's ID. It lives in session storage, so it survives
  the background worker sleeping, and after a browser restart it's rebuilt from
  each tab's last-used time.
- **Knowing when Ctrl is released** (`keys.js`): Chrome tells the extension
  about the shortcut but not about letting go. A tiny script in every frame
  remembers which keys are down. On the first press the worker asks the page
  whether Ctrl is still held: no means a quick tap (switch now), yes means wait
  for the key-up. This works even when you're typing inside an embedded frame.
- **Switch logic** (`sw.js`): everything runs through one queue so a quick tap
  can't race itself. The strip only appears after the hold delay, and a 10 s
  watchdog closes it if a key-up is ever missed.
- **The strip** (`overlay.js`, `switcher-ui.js`): drawn in a closed shadow DOM
  inside a top-layer popover, so site styles can't touch it and it shows over
  fullscreen video. It never takes focus.
- **Previews** (`thumbs.js`): Chrome can only screenshot the visible tab, at
  most twice a second, so a small preview is taken shortly after each tab
  becomes active or finishes loading. The last 40 are kept in memory only.
- **Browser pages** (chrome:// pages, the New Tab page, the Web Store, the
  settings page itself) don't allow extension scripts, and a page can't see
  keys while the address bar or a side panel has focus. There, presses that
  come within about a third of a second of each other count as one held
  switch (Ctrl+Tab, Tab lands on your 3rd most recent tab), and the switch
  happens when you pause. No strip is drawn on those pages.

## Troubleshooting

The settings page has a **Recent switches** list showing, for each of the last
20 switches, the kind of page, whether the page saw Ctrl still held, how many
times Tab was pressed and where it went. If holding Ctrl doesn't open the
strip, that list shows why.

Nothing leaves your computer. See [PRIVACY.md](PRIVACY.md). Store listing text,
screenshots and permission justifications are in [store/](store/LISTING.md).

## Development

```sh
npm install
npm test        # recent-order unit tests (Node 20+)
npm run e2e     # real-keyboard browser test, Linux with xvfb + xdotool
npm run package # builds dist/tab-switchback-<version>.zip for the Chrome Web Store
```

The browser test sets `CHROME_PATH` to Chrome for Testing or Chromium (branded
Chrome ignores the flag it uses to load the extension), runs Chrome in a window
on a virtual display, and types with xdotool so Chrome's own shortcut handling
is exercised exactly as for a person. Screenshots land in `tests/out/`.

## License

[MIT](LICENSE). Fork it, change it, use it on your own devices.
