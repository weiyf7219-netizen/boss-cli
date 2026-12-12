import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { selectNormalSearchActive } from '../dist/toolset/normal-search.js';

function fixture(options) {
  const state = { open: false, clicked: null };

  class El {
    constructor(textContent = '') { this.textContent = textContent; }
    scrollIntoView() {}
    getAttribute() { return '牛人活跃度'; }
    click() {
      if (this.textContent === '') {
        state.open = true;
        return;
      }
      state.clicked = this.textContent;
    }
    closest() { return wrap; }
  }

  const trigger = new El('');
  const items = options.map((text) => new El(text));
  const wrap = {
    querySelector: (selector) => selector === '.dropdown-select' ? trigger : null,
    querySelectorAll: (selector) => selector === '.dropdown-menu li' && state.open ? items : [],
  };
  const input = new El('');
  const document = {
    querySelector: (selector) => selector.includes('牛人活跃度') ? input : null,
  };
  const frame = {
    evaluate: async (script) => vm.runInNewContext(script, {
      document,
      HTMLElement: El,
    }),
  };
  return { state, frame };
}

test('牛人活跃度：完全匹配平台文案后才点击', async () => {
  const f = fixture(['不限', '今日活跃', '本周活跃']);
  assert.equal(await selectNormalSearchActive(f.frame, '今日活跃'), '今日活跃');
  assert.equal(f.state.clicked, '今日活跃');
});

test('牛人活跃度：选错时列出平台可选值，不猜近似项', async () => {
  const f = fixture(['不限', '今日活跃', '本周活跃']);
  await assert.rejects(
    () => selectNormalSearchActive(f.frame, '昨天活跃'),
    /牛人活跃度没有「昨天活跃」这一项。可选：不限｜今日活跃｜本周活跃/,
  );
  assert.equal(f.state.clicked, null);
});

test('牛人活跃度：空值直接跳过，不碰页面', async () => {
  const f = fixture(['今日活跃']);
  assert.equal(await selectNormalSearchActive(f.frame, '   '), '');
  assert.equal(f.state.open, false);
});
