import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  paceAcquire,
  readPaceState,
  PACE_MIN_INTERVAL_MS,
  PACE_JITTER_MS,
} from '../dist/common/pacing.js';

function makeDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'boss-pace-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** 本地中午的时间戳，避开零点/日界 */
function localNoon() {
  return new Date(2026, 11, 28, 12, 0, 0).getTime();
}

test('pace: 首次调用不等待并写入时间戳；二次调用按 20–35s 间隔等待', async (t) => {
  const dir = makeDir(t);
  const base = localNoon();
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };

  await paceAcquire('preview', { dir, now: base, sleep, random: () => 0.5 });
  assert.deepEqual(sleeps, []);
  assert.deepEqual(readPaceState(dir).calls, [new Date(base).toISOString()]);

  await paceAcquire('preview', { dir, now: base + 1000, sleep, random: () => 0.5 });
  assert.deepEqual(sleeps, [PACE_MIN_INTERVAL_MS + Math.floor(PACE_JITTER_MS * 0.5) - 1000]);
  const calls = readPaceState(dir).calls;
  assert.equal(calls.length, 2);
  assert.equal(calls[1], new Date(base + 1000 + sleeps[0]).toISOString());
});

test('pace: 间隔足够时不等待', async (t) => {
  const dir = makeDir(t);
  const base = localNoon();
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };

  await paceAcquire('preview', { dir, now: base, sleep, random: () => 0 });
  await paceAcquire('preview', { dir, now: base + PACE_MIN_INTERVAL_MS + PACE_JITTER_MS, sleep, random: () => 1 });
  assert.deepEqual(sleeps, []);
  assert.equal(readPaceState(dir).calls.length, 2);
});

test('pace: 不设上限——已有多条记录仍只按间隔等待', async (t) => {
  const dir = makeDir(t);
  const base = localNoon();
  const state = {
    version: 1,
    calls: Array.from({ length: 40 }, (_, i) => new Date(base - i * 1000).toISOString()),
  };
  writeFileSync(join(dir, 'pace.json'), JSON.stringify(state));
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };

  await paceAcquire('preview', { dir, now: base, sleep, random: () => 0 });
  assert.equal(sleeps.length, 1, '只按最小间隔等待，不因条数拦截');
  assert.equal(readPaceState(dir).calls.length, 41);
});

test('pace: 状态文件损坏时重置而不是阻塞', async (t) => {
  const dir = makeDir(t);
  const base = localNoon();
  writeFileSync(join(dir, 'pace.json'), '{broken json');

  await paceAcquire('preview', { dir, now: base, sleep: async () => {}, random: () => 0 });
  assert.deepEqual(readPaceState(dir).calls, [new Date(base).toISOString()]);
});
