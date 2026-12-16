// Watches the keyboard so Tab Switchback knows when you let go of Ctrl.
//
// Chrome sends Ctrl+Tab to the extension as a command, but it never says when
// the modifier is released. Pages do see that key-up, so this small script runs
// in every frame, remembers which keys are down, and reports the release of
// the shortcut's modifier (or Esc) while a switch is in progress.
(() => {
  if (globalThis.__switchbackKeys) return;
  globalThis.__switchbackKeys = true;

  const WATCHED = new Set(['Control', 'Alt', 'Meta']);
  const down = new Set(); // only ever holds the modifier keys above
  let armed = null; // { id, modifier } while a switch is waiting for release

  function send(msg) {
    try {
      chrome.runtime.sendMessage(msg).catch(() => {});
    } catch {
      // Extension was reloaded; this copy of the script is orphaned.
    }
  }

  addEventListener(
    'keydown',
    (e) => {
      if (WATCHED.has(e.key)) down.add(e.key);
      if (armed && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        send({ type: 'switchback:cancel', id: armed.id });
        armed = null;
      }
    },
    true,
  );

  addEventListener(
    'keyup',
    (e) => {
      down.delete(e.key);
      if (armed && e.key === armed.modifier) {
        const { id } = armed;
        armed = null;
        send({ type: 'switchback:release', id });
      }
    },
    true,
  );

  // Keys released while another window had focus never send a key-up here.
  addEventListener('blur', () => down.clear());

  function hasKeyboard() {
    if (!document.hasFocus()) return false;
    // If an iframe inside this frame has focus, that frame answers instead.
    const tag = document.activeElement?.tagName;
    return tag !== 'IFRAME' && tag !== 'FRAME';
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type === 'switchback:arm') {
      if (!hasKeyboard()) return false; // stay silent; the focused frame replies
      const held = down.has(msg.modifier);
      armed = held ? { id: msg.id, modifier: msg.modifier } : null;
      reply({ held });
    } else if (msg?.type === 'switchback:disarm') {
      armed = null;
    }
    return false;
  });
})();
