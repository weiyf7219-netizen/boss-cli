import assert from 'node:assert/strict';
import test from 'node:test';

import {
  filterRecommendCandidates,
  loadAllRecommendCards,
} from '../dist/toolset/recommend.js';
import { selectBatchGreetTargets } from '../dist/toolset/greet.js';

const originalTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...args) => originalTimeout(fn, 0, ...args);
test.after(() => { globalThis.setTimeout = originalTimeout; });

const base = {
  geekId: '', name: '', salary: '', baseInfo: '', expect: '', experience: '',
  advantage: '', highlights: [], canGreet: true, hasHistoryChat: false, hasViewed: false,
};

const candidates = [
  { ...base, index: 1, geekId: 'g1', name: '甲', canGreet: true, hasHistoryChat: false, hasViewed: false },
  { ...base, index: 2, geekId: 'g2', name: '乙', canGreet: false, hasHistoryChat: false, hasViewed: false },
  { ...base, index: 3, geekId: 'g3', name: '丙', canGreet: true, hasHistoryChat: true, hasViewed: false },
  { ...base, index: 4, geekId: 'g4', name: '丁', canGreet: true, hasHistoryChat: false, hasViewed: true },
];

test('filterRecommendCandidates: 客户端筛选保留原始 index', () => {
  const greetable = filterRecommendCandidates(candidates, { greetable: true });
  assert.deepEqual(greetable.map((c) => c.index), [1, 3, 4]);

  const fresh = filterRecommendCandidates(candidates, { greetable: true, unviewed: true });
  assert.deepEqual(fresh.map((c) => c.index), [1, 3]);

  const noHistory = filterRecommendCandidates(candidates, { noHistory: true, limit: 1 });
  assert.deepEqual(noHistory.map((c) => c.index), [1]);
});

test('selectBatchGreetTargets: 跳过不可打招呼、已沟通、已看过', () => {
  const targets = selectBatchGreetTargets(candidates, { limit: 5 });
  assert.deepEqual(targets.map((c) => c.name), ['甲']);

  const withViewed = selectBatchGreetTargets(candidates, { limit: 5, includeViewed: true });
  assert.deepEqual(withViewed.map((c) => c.name), ['甲', '丁']);
});

test('selectBatchGreetTargets: limit 上限 10', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({
    ...base, index: i + 1, geekId: `g${i}`, name: `人${i}`,
  }));
  assert.equal(selectBatchGreetTargets(many, { limit: 50 }).length, 10);
});

function scrollFrame(counts, finishedFrom = counts.length) {
  let stateIndex = 0;
  let scrolls = 0;
  return {
    get scrolls() { return scrolls; },
    async evaluate(script) {
      if (script.includes('scrollIntoView')) {
        scrolls += 1;
        return true;
      }
      const count = counts[Math.min(stateIndex, counts.length - 1)];
      const finished = stateIndex >= finishedFrom;
      stateIndex += 1;
      return { count, finished, loading: false, error: false };
    },
  };
}

test('loadAllRecommendCards: 滚动到平台 finished', async () => {
  const frame = scrollFrame([2, 4, 4], 2);
  assert.equal(await loadAllRecommendCards(frame), 4);
  assert.equal(frame.scrolls, 2);
});

test('loadAllRecommendCards: 达到 targetCount 即停止', async () => {
  const frame = scrollFrame([2, 4, 6], 3);
  assert.equal(await loadAllRecommendCards(frame, 3), 4);
  assert.equal(frame.scrolls, 1);
});

test('loadAllRecommendCards: 连续滚动无增长时报错，不假装读到全部', async () => {
  const frame = scrollFrame([2, 2, 2, 2], 10);
  await assert.rejects(() => loadAllRecommendCards(frame), /连续滚动后推荐列表仍停留在 2 人/);
});
