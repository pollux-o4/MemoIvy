'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isExpanded, toggleExpanded } = require('./window_expansion.cjs');

function fakeWindow({ maximized = false, fullScreen = false } = {}) {
  return {
    isMaximized: () => maximized,
    isFullScreen: () => fullScreen,
    maximize: () => { maximized = true; },
    unmaximize: () => { maximized = false; },
    setFullScreen: (flag) => { fullScreen = flag; },
  };
}

test('toggling restores whatever the window reports as expanded', () => {
  for (const initial of [{ maximized: true }, { fullScreen: true }]) {
    const win = fakeWindow(initial);
    assert.equal(isExpanded(win), true);
    toggleExpanded(win);
    assert.equal(isExpanded(win), false);
  }
  const win = fakeWindow();
  toggleExpanded(win);
  assert.equal(win.isMaximized(), true);
});

test('fullscreen over maximize returns to maximize first', () => {
  const win = fakeWindow({ maximized: true, fullScreen: true });
  toggleExpanded(win);
  assert.deepEqual([win.isMaximized(), win.isFullScreen()], [true, false]);
});
