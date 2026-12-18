// Watches the keyboard so Tab Switchback knows when you let go of Ctrl.
//
// Chrome sends Ctrl+Tab to the extension as a command, but never says when the
// modifier is released. Pages do see that key-up, so this small script runs in
// every frame, keeps track of whether Ctrl/Alt/Cmd are down, and reports the
// release of the shortcut's modifier (or Esc) while a switch is in progress.
(() => {
  // After the extension is reloaded or updated, Chrome leaves the old copy of
  // this script running but cut off from the extension. Each copy has its own
  // id; only the newest one answers, older ones step aside.
  const me = Math.random().toString(36).slice(2);
  globalThis.__switchbackKeys = me;
  const current = () => globalThis.__switchbackKeys === me;

  const MODIFIERS = ['Control', 'Alt', 'Meta'];
  const down = new Set(); // only ever holds the modifier names above
  let sure = false; // have we seen an event since this page got focus?
  let armed = null; // { id, modifier } while a switch waits for the release

  function send(msg) {
    try {
      chrome.runtime.sendMessage(msg).catch(() => {});
    } catch {
      // Extension context is gone (this copy was orphaned by a reload).
    }
  }

  // Every key and mouse event carries the modifier flags, so one event is
  // enough to know what's held, even if Ctrl went down before this page had
  // focus (for example right after a switch landed here).
  function sync(e) {
    const flags = { Control: e.ctrlKey, Alt: e.altKey, Meta: e.metaKey };
    for (const m of MODIFIERS) {
      if (flags[m]) down.add(m);
      else down.delete(m);
    }
    sure = true;
  }

  function checkRelease() {
    if (armed && !down.has(armed.modifier)) {
      const { id } = armed;
      armed = null;
      send({ type: 'switchback:release', id });
    }
  }

  addEventListener(
    'keydown',
    (e) => {
      if (!current()) return;
      sync(e);
      if (armed && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        send({ type: 'switchback:cancel', id: armed.id });
        armed = null;
        return;
      }
      checkRelease();
    },
    true,
  );

  addEventListener(
    'keyup',
    (e) => {
      if (!current()) return;
      sync(e);
      checkRelease();
    },
    true,
  );

  for (const type of ['mousemove', 'mousedown']) {
    addEventListener(type, (e) => current() && sync(e), { capture: true, passive: true });
  }

  // Keys released while another tab or window had focus never reach us.
  addEventListener('blur', () => {
    down.clear();
    sure = false;
  });

  function hasKeyboard() {
    if (!document.hasFocus()) return false;
    // If an iframe inside this frame has focus, that frame answers instead.
    const tag = document.activeElement?.tagName;
    return tag !== 'IFRAME' && tag !== 'FRAME';
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!current()) return false;
    if (msg?.type === 'switchback:arm') {
      if (!hasKeyboard()) return false; // stay silent; the focused frame replies
      if (!sure) {
        // No event seen yet: wait for the next one (the Tab key-up that
        // follows every Ctrl+Tab), which says whether Ctrl is still down.
        armed = { id: msg.id, modifier: msg.modifier };
        reply({ held: 'unknown' });
      } else {
        const held = down.has(msg.modifier);
        armed = held ? { id: msg.id, modifier: msg.modifier } : null;
        reply({ held });
      }
    } else if (msg?.type === 'switchback:disarm') {
      armed = null;
    }
    return false;
  });
})();
