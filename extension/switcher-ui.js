// Draws the switcher strip inside a shadow root for the in-page overlay
// (overlay.js).
(() => {

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .stage {
      position: fixed; inset: 0;
      display: flex; align-items: center; justify-content: center;
      pointer-events: none;
      font: 500 12.5px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      --cols: 5;
      --rows: 1;
      /* Cards shrink to fit the window both across and down. */
      --card: min(
        184px,
        calc((100vw - 120px) / var(--cols) - 10px),
        calc(((100vh - 104px) / var(--rows) - 45px) * 1.6 + 12px)
      );
      --bg: rgba(28, 28, 31, 0.78);
      --edge: rgba(255, 255, 255, 0.09);
      --text: #f2f2f4;
      --muted: rgba(255, 255, 255, 0.55);
      --tile: rgba(255, 255, 255, 0.06);
      --sel: rgba(255, 255, 255, 0.13);
      --ring: #8ab4ff;
    }
    @media (prefers-color-scheme: light) {
      .stage {
        --bg: rgba(248, 248, 250, 0.82);
        --edge: rgba(0, 0, 0, 0.08);
        --text: #1b1b1f;
        --muted: rgba(0, 0, 0, 0.5);
        --tile: rgba(0, 0, 0, 0.05);
        --sel: rgba(0, 0, 0, 0.07);
        --ring: #3b6fe0;
      }
    }
    .panel {
      pointer-events: auto;
      display: grid; gap: 10px; padding: 12px;
      grid-template-columns: repeat(var(--cols), var(--card));
      background: var(--bg);
      border: 1px solid var(--edge);
      border-radius: 18px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.35), 0 2px 8px rgba(0, 0, 0, 0.2);
      backdrop-filter: blur(28px) saturate(1.6);
      -webkit-backdrop-filter: blur(28px) saturate(1.6);
      opacity: 0; transform: scale(0.98);
      transition: opacity 50ms ease-out, transform 50ms ease-out;
      color: var(--text);
    }
    .stage.on .panel { opacity: 1; transform: none; }
    .card {
      width: var(--card); padding: 6px; border-radius: 12px;
      cursor: default; user-select: none;
    }
    .card.sel { background: var(--sel); }
    .thumb {
      position: relative; width: 100%; aspect-ratio: 16 / 10;
      border-radius: 8px; overflow: hidden;
      background: var(--tile);
      outline: 2px solid transparent; outline-offset: 0;
      display: flex; align-items: center; justify-content: center;
    }
    .card.sel .thumb { outline-color: var(--ring); }
    .thumb img.shot { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: top left; }
    .thumb img.big { width: 40px; height: 40px; opacity: 0.9; }
    .meta { display: flex; align-items: center; gap: 6px; margin-top: 7px; padding: 0 2px; }
    .meta img { width: 16px; height: 16px; flex: none; }
    .title { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .card:not(.sel) .title { color: var(--muted); }
  `;

  function el(tag, cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    return node;
  }

  function addStyles(root) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      root.adoptedStyleSheets = [sheet];
    } catch {
      const style = el('style');
      style.textContent = CSS;
      root.append(style);
    }
  }

  function create(root, { onPick, onHover } = {}) {
    addStyles(root);
    const stage = el('div', 'stage');
    const panel = el('div', 'panel');
    stage.append(panel);
    root.append(stage);

    let cards = [];
    let key = '';
    // The strip often appears under a pointer that isn't moving; only follow
    // the mouse once it has actually moved, as the macOS app switcher does.
    let pointerStart = null;
    let pointerLive = false;
    panel.addEventListener('mousemove', (e) => {
      if (!pointerLive) {
        if (!pointerStart) pointerStart = [e.screenX, e.screenY];
        const moved = Math.abs(e.screenX - pointerStart[0]) + Math.abs(e.screenY - pointerStart[1]);
        if (moved < 4) return;
        pointerLive = true;
      }
      const i = cards.indexOf(e.target.closest?.('.card'));
      if (i >= 0 && !cards[i].classList.contains('sel')) {
        select(i);
        onHover?.(i);
      }
    });

    function card(item, i) {
      const c = el('div', 'card');
      const thumb = el('div', 'thumb');
      const big = el('img', 'big');
      big.src = item.favicon.replace(/size=\d+/, 'size=64');
      big.alt = '';
      thumb.append(big);
      if (item.thumb) {
        const shot = el('img', 'shot');
        shot.alt = '';
        shot.onerror = () => shot.remove(); // e.g. blocked by a strict page policy
        shot.src = item.thumb;
        thumb.append(shot);
      }
      const meta = el('div', 'meta');
      const fav = el('img');
      fav.src = item.favicon;
      fav.alt = '';
      const title = el('span', 'title');
      title.textContent = item.title;
      meta.append(fav, title);
      c.append(thumb, meta);
      c.title = item.title;
      c.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onPick?.(i);
      });
      return c;
    }

    function select(index) {
      cards.forEach((c, i) => c.classList.toggle('sel', i === index));
    }

    function set({ items, index }) {
      const next = items.map((it) => `${it.id}|${it.title}|${it.thumb ? 1 : 0}`).join('\n');
      if (next !== key) {
        key = next;
        cards = items.map(card);
        panel.replaceChildren(...cards);
        // One row up to 6 tabs, then an even grid (10 tabs = 2 rows of 5,
        // 20 = 4 rows of 5), filled left to right, top to bottom.
        const n = items.length;
        const cols = n <= 6 ? n : Math.ceil(n / Math.ceil(n / 6));
        stage.style.setProperty('--cols', String(cols));
        stage.style.setProperty('--rows', String(Math.ceil(n / cols)));
      }
      select(index);
    }

    return {
      set,
      select,
      show() {
        pointerStart = null;
        pointerLive = false;
        requestAnimationFrame(() => stage.classList.add('on'));
      },
      hide() {
        stage.classList.remove('on');
      },
    };
  }

  globalThis.SwitchbackUI = { create };
})();
