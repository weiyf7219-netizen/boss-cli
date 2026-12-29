import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../src/cli/cliRouter.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function fixture(overrides = {}) {
  const calls = [];
  const paceCalls = [];
  const imports = {
    'node:readline/promises': {},
    'node:process': {},
    '../browser/index.js': { resolveHeadlessFromEnv: () => false },
    '../toolset/index.js': {
      implPreview: overrides.implPreview ?? (async options => {
        calls.push(JSON.parse(JSON.stringify(options)));
        return '预览完成';
      }),
    },
    './banner.js': {},
    './version.js': {},
    '../common/busy_lock.js': {},
    '../common/pacing.js': {
      paceAcquire: overrides.paceAcquire ?? (async (cmd) => { paceCalls.push(cmd); }),
      assertPaceAllowed: overrides.assertPaceAllowed ?? (() => {}),
    },
    '../toolset/capabilities.js': { buildCapabilities: () => ({}) },
    '../contract/envelope.js': {
      buildEnvelope: () => ({}),
      buildErrorEnvelope: () => ({}),
      exitCodeForError: () => 1,
    },
  };
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    process: { env: {} },
    require: specifier => {
      assert.ok(Object.hasOwn(imports, specifier), '未隔离的依赖：' + specifier);
      return imports[specifier];
    },
  });
  return { calls, paceCalls, execute: exports.executeCommand };
}

test('preview 保留姓名入口', async () => {
  const f = fixture();
  assert.equal(await f.execute(['preview', '张三']), '预览完成');
  assert.deepEqual(f.calls, [{ candidateTarget: '张三' }]);
});

test('preview 允许仅用列表序号定位', async () => {
  const f = fixture();
  assert.equal(await f.execute(['preview', '--index', '2']), '预览完成');
  assert.deepEqual(f.calls, [{ candidateTarget: '', candidateIndex: 2 }]);
});

test('preview 同时传递姓名与序号，由列表校验同一目标', async () => {
  const f = fixture();
  assert.equal(await f.execute(['preview', '张**', '--index=2']), '预览完成');
  assert.deepEqual(f.calls, [{ candidateTarget: '张**', candidateIndex: 2 }]);
});

test('preview 无效定位参数在访问浏览器前拒绝', async () => {
  for (const args of [
    [], ['--index'], ['--index='], ['--index', '0'], ['--index=-1'],
    ['--index', '1.5'], ['--index', 'NaN'], ['--index', '9007199254740992'],
    ['张三', '--job', '研发'], ['张三', '--json'],
  ]) {
    const f = fixture();
    await assert.rejects(f.execute(['preview', ...args]), /preview/);
    assert.deepEqual(f.calls, [], args.join(' '));
  }
});


test('preview --keep-open 传递保留弹层选项', async () => {
  const f = fixture();
  assert.equal(await f.execute(['preview', '张**', '--index=2', '--keep-open']), '预览完成');
  assert.deepEqual(f.calls, [{ candidateTarget: '张**', candidateIndex: 2, keepOpen: true }]);
});

test('preview --close 只关闭弹层且不能夹带目标', async () => {
  const f = fixture();
  assert.equal(await f.execute(['preview', '--close']), '预览完成');
  assert.deepEqual(f.calls, [{ candidateTarget: '', closeOnly: true }]);
  for (const args of [['--close', '张三'], ['--close', '--keep-open'], ['--close', '--index', '1']]) {
    const bad = fixture();
    await assert.rejects(bad.execute(['preview', ...args]), /preview/);
    assert.deepEqual(bad.calls, []);
  }
});

test('preview --indices 批量按序预览并逐个节流', async () => {
  const f = fixture();
  const out = await f.execute(['preview', '--indices', '3,1,2,3']);
  assert.equal(out, '批量预览完成：成功 3，失败 0（共 3）');
  assert.deepEqual(f.calls, [
    { candidateTarget: '', candidateIndex: 3 },
    { candidateTarget: '', candidateIndex: 1 },
    { candidateTarget: '', candidateIndex: 2 },
  ]);
  assert.deepEqual(f.paceCalls, ['preview', 'preview', 'preview']);
});

test('preview --indices 非法参数与冲突选项在预览前拒绝', async () => {
  for (const args of [
    ['--indices='], ['--indices', '0'], ['--indices', '-1'], ['--indices', 'a'],
    ['--indices', '1', '--keep-open'], ['--indices', '1', '--close'],
    ['--indices', '1', '--index', '2'], ['--indices', '1', '张三'],
  ]) {
    const f = fixture();
    await assert.rejects(f.execute(['preview', ...args]), /preview/);
    assert.deepEqual(f.calls, [], args.join(' '));
    assert.deepEqual(f.paceCalls, [], args.join(' '));
  }
});

test('preview --indices 单条失败继续，风控/节流立即停止', async () => {
  const failOnce = fixture({
    implPreview: async (options) => {
      if (options.candidateIndex === 2) throw new Error('列表中没有该序号');
      return '预览完成';
    },
  });
  const out = await failOnce.execute(['preview', '--indices', '1,2,3']);
  assert.equal(out, '批量预览完成：成功 2，失败 1（共 3）');

  const paceErr = Object.assign(new Error('本地节流：已达上限'), { name: 'PaceLimitError' });
  let n = 0;
  const opened = [];
  const f = fixture({
    paceAcquire: async () => { n += 1; if (n === 2) throw paceErr; },
    implPreview: async (options) => { opened.push(options.candidateIndex); return '预览完成'; },
  });
  await assert.rejects(f.execute(['preview', '--indices', '1,2,3']), /本地节流/);
  assert.deepEqual(opened, [1], '第 2 个序号节流失败后不再预览后续序号');
});
