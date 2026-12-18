// In-page switcher strip. Sits idle until the service worker asks it to draw.
// It never takes focus or listens for keys (keys.js does that), so it can't
// clash with the page's own shortcuts.
(() => {
  // After a reload or update, Chrome leaves the old copy running but cut off;
  // the newest copy takes over (see keys.js).
  const me = Math.random().toString(36).slice(2);
  globalThis.__switchbackOverlay = me;
  const current = () => globalThis.__switchbackOverlay === me;

  // Remove any strip left on the page by an older copy (for example one that
  // was showing when the extension was reloaded).
  for (const stale of document.querySelectorAll('tab-switchback-overlay')) stale.remove();

  let host = null;
  let ui = null;
  let open = false;

  function ensure() {
    const doc = document.documentElement;
    if (!(doc instanceof HTMLElement)) return false; // XML, SVG and similar
    if (host?.isConnected) return true;

    for (const stale of document.querySelectorAll('tab-switchback-overlay')) stale.remove();
    host = document.createElement('tab-switchback-overlay');
    const supportsPopover = typeof host.showPopover === 'function';
    if (supportsPopover) host.setAttribute('popover', 'manual');
    const css = [
      'position: fixed', 'inset: 0', 'margin: 0', 'padding: 0', 'border: 0',
      'width: 100vw', 'height: 100vh', 'max-width: none', 'max-height: none',
      'background: transparent', 'overflow: visible', 'pointer-events: none',
      'z-index: 2147483647', 'color-scheme: normal',
    ];
    if (!supportsPopover) css.push('display: none');
    host.style.cssText = css.map((rule) => `${rule} !important`).join('; ');

    const shadow = host.attachShadow({ mode: 'closed' });
    ui = globalThis.SwitchbackUI.create(shadow, {
      onPick: (index) => send({ type: 'switchback:pick', index }),
      onHover: (index) => send({ type: 'switchback:hover', index }),
    });
    doc.append(host);
    return true;
  }

  // Once the extension is reloaded or updated, this copy can no longer reach it
  // and Chrome throws "Extension context invalidated". Quietly take the strip
  // down instead; the newer copy handles everything from then on.
  function send(msg) {
    try {
      chrome.runtime.sendMessage(msg).catch(() => {});
    } catch {
      retire();
    }
  }

  function retire() {
    hide();
    host?.remove();
    host = null;
    ui = null;
  }

  function show() {
    if (typeof host.showPopover === 'function') {
      // Re-open so it lands above anything that entered the top layer since
      // (fullscreen video, site dialogs).
      if (host.matches(':popover-open')) host.hidePopover();
      host.showPopover();
    } else {
      host.style.setProperty('display', 'block', 'important');
    }
    ui.show();
    open = true;
  }

  function hide() {
    if (!open || !host) return;
    open = false;
    ui.hide();
    if (typeof host.hidePopover === 'function') {
      if (host.matches(':popover-open')) host.hidePopover();
    } else {
      host.style.setProperty('display', 'none', 'important');
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!current()) return false;
    switch (msg?.type) {
      case 'switchback:show':
        if (!ensure()) {
          reply({ ok: false });
          return false;
        }
        ui.set(msg);
        show();
        reply({ ok: true });
        return false;
      case 'switchback:update':
        if (ui) ui.select(msg.index);
        return false;
      case 'switchback:hide':
        hide();
        return false;
    }
    return false;
  });

  addEventListener('pagehide', hide);
})();
