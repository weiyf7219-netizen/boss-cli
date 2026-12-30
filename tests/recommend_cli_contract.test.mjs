import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

import * as envelope from '../dist/contract/envelope.js';

const source = await readFile(new URL('../src/cli/cliRouter.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function fixture() {
  const calls = [];

  const paceCalls = [];
  const errors = [];
  const proc = { env: {}, exitCode: 0 };
  const imports = {
    'node:readline/promises': {},
    'node:process': {},
    '../browser/index.js': { resolveHeadlessFromEnv: () => false },
    '../toolset/index.js': {
      parseFilterLabels: () => [],
      implRecommend: async (jobKeyword, options) => {
        calls.push({ command: 'recommend', jobKeyword, options });
        return 'recommend-ok';
      },
      implRecommendStructured: async (jobKeyword, options) => {
        calls.push({ command: 'recommend-structured', jobKeyword, options });
        return { text: 'recommend-ok', data: { kind: 'recommend-list', candidates: [] }, meta: {} };
      },
      implRecommendGreetBatch: async (options) => {
        calls.push({ command: 'greet-batch', options });
        return 'batch-ok';
      },
    },
    './banner.js': {},
    './version.js': { getPackageMeta: () => ({ version: '9.9.9-test' }) },
    '../common/busy_lock.js': {},
    '../common/pacing.js': { paceAcquire: async (cmd) => { paceCalls.push(cmd); }, assertPaceAllowed: () => {} },
    '../toolset/capabilities.js': { buildCapabilities: () => ({}) },
    '../contract/envelope.js': envelope,
  };
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    process: proc,
    console: { log: () => {}, error: (...args) => errors.push(args.join(' ')) },
    require: (name) => {
      assert.ok(Object.hasOwn(imports, name), '未隔离的依赖：' + name);
      return imports[name];
    },
  });
  return { calls, paceCalls, errors, proc, run: exports.runOneCommand };
}

test('recommend --json returns structured result', async () => {
  const f = fixture();
  await f.run(['recommend', '硬件', '--all', '--json']);
  assert.equal(f.calls[0].command, 'recommend-structured');
  assert.equal(f.calls[0].options.all, true);
});

test('recommend 每次调用经过本地节流', async () => {
  const f = fixture();
  await f.run(['recommend', '硬件']);
  assert.deepEqual(f.paceCalls, ['recommend']);
});

test('recommend --all/--limit/筛选参数正确传递，且保留原始语义', async () => {
  const f = fixture();
  await f.run(['recommend', '硬件', '--all', '--limit', '5', '--greetable', '--no-history']);
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0])), {
    command: 'recommend',
    jobKeyword: '硬件',
    options: { all: true, limit: 5, greetable: true, unviewed: false, noHistory: true },
  });
});

test('recommend --limit 不设 300 人上限', async () => {
  const f = fixture();
  await f.run(['recommend', '硬件', '--limit', '301']);
  assert.equal(f.calls[0].options.limit, 301);
});

test('recommend --limit 非法值在访问浏览器前拒绝', async () => {
  const f = fixture();
  await f.run(['recommend', '--limit', '0']);
  assert.equal(f.calls.length, 0);
  assert.match(f.errors.join('\n'), /--limit/);
  assert.equal(f.proc.exitCode, 5);
});

test('greet-batch 默认 dry-run：execute=false', async () => {
  const f = fixture();
  await f.run(['greet-batch', '--limit', '2']);
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0])), {
    command: 'greet-batch',
    options: { limit: 2, execute: false, includeViewed: false },
  });
});

test('greet-batch --execute 必须显式给 --limit', async () => {
  const f = fixture();
  await f.run(['greet-batch', '--execute']);
  assert.equal(f.calls.length, 0);
  assert.match(f.errors.join('\n'), /必须显式给 --limit/);
  assert.equal(f.proc.exitCode, 5);
});

test('greet-batch --execute --limit 才实际执行', async () => {
  const f = fixture();
  await f.run(['greet-batch', '--execute', '--limit', '1', '--job', '后端']);
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0])), {
    command: 'greet-batch',
    options: { limit: 1, execute: true, includeViewed: false, jobKeyword: '后端' },
  });
});


test('recommend --hide-viewed-14d 映射为仅未看过（--unviewed）并启用平台筛选', async () => {
  const f = fixture();
  await f.run(['recommend', '硬件', '--hide-viewed-14d']);
  assert.equal(f.calls[0].options.unviewed, true);
  assert.equal(f.calls[0].options.viewed14d, true);
});

test('recommend 平台筛选参数（学历/经验/年龄/活跃度）原样传递', async () => {
  const f = fixture();
  await f.run([
    'recommend', '硬件',
    '--degree', '本科及以上',
    '--exp', '3年及以上',
    '--age', '40岁及以下',
    '--active', '近30日活跃',
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].options)), {
    all: false,
    greetable: false,
    unviewed: false,
    noHistory: false,
    degree: '本科及以上',
    exp: '3年及以上',
    age: '40岁及以下',
    active: '近30日活跃',
  });
});
