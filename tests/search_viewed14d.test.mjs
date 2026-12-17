import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { readSelectedViewed14d, selectNormalSearchViewed14d } from '../dist/toolset/normal-search.js';

function checkboxFixture() {
  const input = {
    checked: false,
    click() { this.checked = !this.checked; },
  };
  const el = {
    className: 'ui-checkbox high_search_checkbox',
    matches: () => false,
    querySelector: (sel) => sel === 'input[type="checkbox"]' ? input : null,
    querySelectorAll: () => [],
    getAttribute: () => null,
    scrollIntoView() {},
    click() {},
  };
  const document = { querySelector: (sel) => sel === '[ka="search_change_view_resume"]' ? el : null };
  return {
    frame: { evaluate: async (script) => vm.runInNewContext(script, { document }) },
    input,
  };
}

test('过滤近14天查看：checkbox 未选中→点击后选中，可回读', async () => {
  const f = checkboxFixture();
  assert.equal(await readSelectedViewed14d(f.frame), false);
  assert.equal(await selectNormalSearchViewed14d(f.frame), true);
  assert.equal(f.input.checked, true);
  assert.equal(await readSelectedViewed14d(f.frame), true);
  // 已选中时幂等，不再点击（点击会反向切换）
  assert.equal(await selectNormalSearchViewed14d(f.frame), true);
  assert.equal(f.input.checked, true);
});

test('过滤近14天查看：页面没有该控件时直接报错，不静默忽略', async () => {
  const frame = { evaluate: async () => false };
  await assert.rejects(() => selectNormalSearchViewed14d(frame), /过滤近14天查看/);
});
