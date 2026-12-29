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

const structuredResult = {
  text: '常规搜索结果（关键词：FPGA）\n共 1 人\n\n1. 张**',
  data: {
    kind: 'normal-search',
    keyword: 'FPGA',
    job: '不限职位',
    city: '',
    filters: { degree: '', schools: [], exp: '', age: '', others: [] },
    candidates: [{ index: 1, encryptGeekId: 'enc-1', name: '张**' }],
  },
  meta: {
    fetchedAt: '2026-12-12T00:00:00.000Z',
    durationMs: 10,
    page: 1,
    pageSize: 1,
    hasMore: null,
    total: null,
    effective: { keyword: 'FPGA' },
    queryEcho: { keyword: 'FPGA', job: '不限职位' },
    queryEchoSource: 'platform',
    applied: ['keyword'],
    ignored: [],
    stopReason: 'end',
  },
};

function fixture(impl) {
  const calls = [];

  const paceCalls = [];
  const out = [];
  const err = [];
  const proc = { env: {}, exitCode: 0 };
  const imports = {
    'node:readline/promises': {},
    'node:process': {},
    '../browser/index.js': { resolveHeadlessFromEnv: () => false },
    '../toolset/index.js': {
      parseFilterLabels: (raw) => (raw ? String(raw).split(',').map((s) => s.trim()).filter(Boolean) : []),
      implNormalSearch: async (opts) => {
        calls.push(JSON.parse(JSON.stringify(opts)));
        return impl(opts);
      },
    },
    './banner.js': {},
    './version.js': { getPackageMeta: () => ({ version: '9.9.9-test' }) },
    '../common/busy_lock.js': {},
    '../common/pacing.js': { paceAcquire: async (cmd) => { paceCalls.push(cmd); }, assertPaceAllowed: () => {} },
    '../toolset/capabilities.js': { buildCapabilities: () => ({ schemaVersion: 1 }) },
    '../contract/envelope.js': envelope,
  };
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    process: proc,
    console: {
      log: (...args) => out.push(args.join(' ')),
      error: (...args) => err.push(args.join(' ')),
    },
    require: (name) => {
      assert.ok(Object.hasOwn(imports, name), '未隔离的依赖：' + name);
      return imports[name];
    },
  });
  return { calls, paceCalls, out, err, proc, run: exports.runOneCommand };
}

test('search 每次调用经过本地节流', async () => {
  const f = fixture(() => structuredResult.text);
  await f.run(['search', 'FPGA']);
  assert.deepEqual(f.paceCalls, ['search']);
});

test('search 默认仍输出纯文本', async () => {
  const f = fixture(() => structuredResult.text);
  await f.run(['search', 'FPGA']);
  assert.equal(f.calls[0].structured, false);
  assert.match(f.out.join('\n'), /常规搜索结果/);
});

test('search --json 输出结构化 data', async () => {
  const f = fixture(() => structuredResult);
  await f.run(['search', 'FPGA', '--json']);
  assert.equal(f.calls[0].structured, true);
  const data = JSON.parse(f.out.join('\n'));
  assert.equal(data.kind, 'normal-search');
  assert.equal(data.candidates[0].encryptGeekId, 'enc-1');
});

test('search --envelope 输出信封与 meta', async () => {
  const f = fixture(() => structuredResult);
  await f.run(['search', 'FPGA', '--envelope']);
  const env = JSON.parse(f.out.join('\n'));
  assert.equal(env.schemaVersion, 1);
  assert.equal(env.cliVersion, '9.9.9-test');
  assert.equal(env.command, 'search');
  assert.equal(env.ok, true);
  assert.equal(env.meta.queryEchoSource, 'platform');
  assert.equal(env.meta.applied[0], 'keyword');
});

test('search --envelope 出错时输出错误信封并按权益映射退出码 4', async () => {
  const f = fixture(() => {
    throw new Error('沟通权益已用完');
  });
  await f.run(['search', 'FPGA', '--envelope']);
  const env = JSON.parse(f.err.join('\n'));
  assert.equal(env.ok, false);
  assert.equal(env.command, 'search');
  assert.match(env.error.message, /权益/);
  assert.equal(f.proc.exitCode, 4);
});

test('search 参数错误在访问浏览器前拒绝，退出码 5', async () => {
  const f = fixture(() => structuredResult);
  await f.run(['search', '--unknown', 'x']);
  assert.equal(f.calls.length, 0);
  assert.match(f.err.join('\n'), /用法/);
  assert.equal(f.proc.exitCode, 5);
});

test('search --page 传递页码', async () => {
  const f = fixture(() => structuredResult);
  await f.run(['search', 'FPGA', '--page', '3', '--json']);
  assert.equal(f.calls[0].page, 3);
});

test('search --page 非法值在访问浏览器前拒绝，退出码 5', async () => {
  const f = fixture(() => structuredResult);
  await f.run(['search', 'FPGA', '--page', '0']);
  assert.equal(f.calls.length, 0);
  assert.match(f.err.join('\n'), /--page/);
  assert.equal(f.proc.exitCode, 5);
});

test('search --active 传递牛人活跃度', async () => {
  const f = fixture(() => structuredResult);
  await f.run(['search', 'FPGA', '--active', '今日活跃']);
  assert.equal(f.calls[0].active, '今日活跃');
});


test('search --hide-viewed-14d 传递平台过滤近14天查看', async () => {
  const f = fixture(() => structuredResult);
  await f.run(['search', 'FPGA', '--hide-viewed-14d']);
  assert.equal(f.calls[0].viewed14d, true);
});
