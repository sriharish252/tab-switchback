import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as mru from '../extension/mru.js';

const ids = (state) => state.map(([id]) => id);

test('touch moves a tab to the front without duplicating it', () => {
  let s = [];
  s = mru.touch(s, 1, 10);
  s = mru.touch(s, 2, 10);
  s = mru.touch(s, 3, 10);
  s = mru.touch(s, 1, 10);
  assert.deepEqual(ids(s), [1, 3, 2]);
});

test('remove drops a closed tab', () => {
  const s = mru.remove([[1, 10], [2, 10], [3, 10]], 2);
  assert.deepEqual(ids(s), [1, 3]);
});

test('replace keeps the position of a discarded tab', () => {
  const s = mru.replace([[1, 10], [2, 10], [3, 10]], 2, 99);
  assert.deepEqual(s, [[1, 10], [99, 10], [3, 10]]);
});

test('replace does not duplicate when the new id was already tracked', () => {
  const s = mru.replace([[1, 10], [2, 10], [99, 10]], 2, 99);
  assert.deepEqual(ids(s), [1, 99]);
});

test('moveWindow updates the window and keeps order', () => {
  const s = mru.moveWindow([[1, 10], [2, 10]], 2, 20);
  assert.deepEqual(s, [[1, 10], [2, 20]]);
});

test('seed orders by lastAccessed, untimed tabs last in strip order', () => {
  const s = mru.seed([
    { id: 1, windowId: 10, lastAccessed: 100 },
    { id: 2, windowId: 10 },
    { id: 3, windowId: 10, lastAccessed: 300 },
    { id: 4, windowId: 10 },
    { id: 5, windowId: 20, lastAccessed: 200 },
  ]);
  assert.deepEqual(ids(s), [3, 5, 1, 2, 4]);
});

test('reconcile drops closed tabs, fixes windows, appends new ones', () => {
  const saved = [[1, 10], [2, 10], [3, 10]];
  const tabs = [
    { id: 1, windowId: 10 },
    { id: 3, windowId: 20 },
    { id: 7, windowId: 10, lastAccessed: 5 },
  ];
  assert.deepEqual(mru.reconcile(saved, tabs), [[1, 10], [3, 20], [7, 10]]);
});

test('view keeps to the current window and puts the current tab first', () => {
  const s = [[2, 10], [5, 20], [1, 10], [3, 10], [4, 10], [6, 10], [7, 10]];
  assert.deepEqual(mru.view(s, { windowId: 10, currentTabId: 1, limit: 5 }), [1, 2, 3, 4, 6]);
});

test('view with all scope spans windows', () => {
  const s = [[1, 10], [5, 20], [2, 10]];
  assert.deepEqual(mru.view(s, { scope: 'all', windowId: 10, currentTabId: 1 }), [1, 5, 2]);
});

test('view adds the current tab even if it was never tracked', () => {
  assert.deepEqual(mru.view([[2, 10]], { windowId: 10, currentTabId: 9 }), [9, 2]);
});

test('step wraps forward and backward', () => {
  assert.equal(mru.step(4, 1, 5), 0);
  assert.equal(mru.step(0, -1, 5), 4);
  assert.equal(mru.step(1, 1, 5), 2);
});

test('a quick tap lands on the previous tab', () => {
  // Visit A, B, C in order; you are on C. Next then commit = B.
  let s = [];
  for (const id of [1, 2, 3]) s = mru.touch(s, id, 10);
  const list = mru.view(s, { windowId: 10, currentTabId: 3 });
  assert.equal(list[1], 2);
  // Ctrl+Shift+Tab from cold start = the oldest of the shown tabs.
  assert.equal(list[list.length - 1], 1);
});
