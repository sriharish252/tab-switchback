// Most-recently-used tab order.
//
// State is a plain array of [tabId, windowId] pairs, most recent first, so it
// can be written to chrome.storage.session as-is. Every function is pure and
// returns a new array, which keeps this file testable without a browser.

/** Move a tab to the front (it was just looked at). */
export function touch(state, tabId, windowId) {
  return [[tabId, windowId], ...state.filter(([id]) => id !== tabId)];
}

/** Forget a closed tab. */
export function remove(state, tabId) {
  return state.filter(([id]) => id !== tabId);
}

/** Chrome swapped a tab's ID (discard/prerender); keep its place in line. */
export function replace(state, oldId, newId) {
  return state
    .filter(([id]) => id !== newId)
    .map(([id, win]) => (id === oldId ? [newId, win] : [id, win]));
}

/** A tab was dragged into another window; keep its place in line. */
export function moveWindow(state, tabId, windowId) {
  return state.map(([id, win]) => (id === tabId ? [id, windowId] : [id, win]));
}

/**
 * Build an order from scratch using Tab.lastAccessed (Chrome 121+).
 * Tabs without a timestamp (discarded ones lose it) go last, in tab-strip
 * order, so the result is stable.
 */
export function seed(tabs) {
  return [...tabs]
    .map((t, i) => ({ t, i }))
    .sort((a, b) => {
      const la = a.t.lastAccessed ?? -1;
      const lb = b.t.lastAccessed ?? -1;
      if (la !== lb) return lb - la;
      return a.i - b.i;
    })
    .map(({ t }) => [t.id, t.windowId]);
}

/**
 * Bring a saved order in line with the tabs that actually exist: drop closed
 * tabs, fix window IDs, and append unknown tabs (seeded by lastAccessed).
 */
export function reconcile(state, tabs) {
  const live = new Map(tabs.map((t) => [t.id, t]));
  const kept = state
    .filter(([id]) => live.has(id))
    .map(([id]) => [id, live.get(id).windowId]);
  const known = new Set(kept.map(([id]) => id));
  const missing = seed(tabs.filter((t) => !known.has(t.id)));
  return [...kept, ...missing];
}

/**
 * Tab IDs to show in the switcher, current tab first.
 * scope: "window" keeps to the current window, "all" spans every window.
 */
export function view(state, { scope = 'window', windowId, currentTabId, limit = 5 }) {
  const inScope = scope === 'all' ? state : state.filter(([, win]) => win === windowId);
  const ids = inScope.map(([id]) => id).filter((id) => id !== currentTabId);
  const out = currentTabId != null ? [currentTabId, ...ids] : ids;
  return out.slice(0, Math.max(1, limit));
}

/** Next highlight position, wrapping both ways. */
export function step(index, delta, length) {
  if (length <= 0) return 0;
  return (((index + delta) % length) + length) % length;
}
