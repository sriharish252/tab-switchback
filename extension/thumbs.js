// Page previews for the switcher cards.
//
// chrome.tabs.captureVisibleTab only shoots the tab currently visible in a
// window and is limited to two calls per second, so previews are taken as you
// browse: shortly after a tab becomes active or finishes loading. Each shot is
// shrunk to a small 16:10 JPEG and the latest MAX are kept in session storage.

const MAX = 40; // enough for a full 20-tab switcher plus recent extras (~20 KB each)
const MIN_GAP_MS = 550;
const WIDTH = 360;
const RATIO = 10 / 16;

let cache = new Map(); // tabId -> data URL, oldest first
let lastCapture = 0;
let inFlight = Promise.resolve();
let isBlocked = () => false;
let saveTimer = null;
const timers = new Map(); // windowId -> pending capture timer

export async function init(blocked) {
  isBlocked = blocked;
  const { thumbs } = await chrome.storage.session.get('thumbs');
  if (Array.isArray(thumbs)) cache = new Map(thumbs);
}

export function get(tabId) {
  return cache.get(tabId) ?? null;
}

export function drop(tabId) {
  if (cache.delete(tabId)) save();
}

export function rename(oldId, newId) {
  const img = cache.get(oldId);
  if (!img) return;
  cache.delete(oldId);
  cache.set(newId, img);
  save();
}

/** Resolves once any capture already running has finished. */
export function idle() {
  return inFlight;
}

/** Capture a window's visible tab after `delay` ms (later calls replace earlier ones). */
export function schedule(windowId, tabId, delay = 500) {
  clearTimeout(timers.get(windowId));
  timers.set(
    windowId,
    setTimeout(() => {
      timers.delete(windowId);
      captureNow(windowId, tabId);
    }, delay),
  );
}

export function captureNow(windowId, tabId) {
  inFlight = inFlight.then(() => capture(windowId, tabId)).catch(() => {});
  return inFlight;
}

async function capture(windowId, tabId) {
  const wait = lastCapture + MIN_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  if (isBlocked()) return;

  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || !tab.active || tab.windowId !== windowId) return;
  if (!/^(https?|file):/.test(tab.url || '')) return; // browser pages can't be captured
  const win = await chrome.windows.get(windowId).catch(() => null);
  if (!win || win.state === 'minimized') return;

  lastCapture = Date.now();
  let raw;
  try {
    raw = await chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 70 });
  } catch {
    return;
  }
  if (isBlocked()) return; // the switcher may have appeared meanwhile

  const small = await shrink(raw).catch(() => null);
  if (!small) return;
  cache.delete(tabId);
  cache.set(tabId, small);
  while (cache.size > MAX) cache.delete(cache.keys().next().value);
  save();
}

async function shrink(dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  const bmp = await createImageBitmap(blob);
  // Crop to the card's 16:10 shape from the top-left, where pages start.
  const srcW = Math.min(bmp.width, Math.round(bmp.height / RATIO));
  const srcH = Math.min(bmp.height, Math.round(srcW * RATIO));
  const h = Math.round(WIDTH * RATIO);
  const canvas = new OffscreenCanvas(WIDTH, h);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, srcW, srcH, 0, 0, WIDTH, h);
  bmp.close();
  const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
  return blobToDataUrl(out);
}

async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return `data:${blob.type};base64,${btoa(bin)}`;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => chrome.storage.session.set({ thumbs: [...cache] }), 500);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
