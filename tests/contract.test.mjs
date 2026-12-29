import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SCHEMA_VERSION,
  ContractError,
  buildEnvelope,
  buildErrorEnvelope,
  exitCodeForError,
} from '../dist/contract/envelope.js';
import { buildCapabilities } from '../dist/toolset/capabilities.js';
import { executeCommand } from '../dist/cli/cliRouter.js';

test('envelope: 成功/失败结构与版本字段', () => {
  const env = buildEnvelope('search', { candidates: [] }, {
    fetchedAt: '2026-12-12T00:00:00.000Z',
    page: 1,
    stopReason: 'end',
  }, '0.8.13-fork.1');
  assert.equal(env.schemaVersion, SCHEMA_VERSION);
  assert.equal(env.cliVersion, '0.8.13-fork.1');
  assert.equal(env.command, 'search');
  assert.equal(env.ok, true);
  assert.equal(env.meta.stopReason, 'end');

  const err = buildErrorEnvelope(
    'search',
    new ContractError('UNSUPPORTED_FILTER', '不支持 --page', '去掉该参数'),
    '0.8.13-fork.1',
  );
  assert.equal(err.ok, false);
  assert.equal(err.error.code, 'UNSUPPORTED_FILTER');
  assert.equal(err.error.hint, '去掉该参数');
});

test('exitCodeForError: 登录/风控/预算/用法/一般', () => {
  assert.equal(exitCodeForError(new ContractError('BUDGET_EXCEEDED', 'x')), 4);
  assert.equal(exitCodeForError(new ContractError('UNSUPPORTED_FILTER', 'x')), 5);
  assert.equal(exitCodeForError(Object.assign(new Error('请先登录'), { name: 'CliError' })), 2);
  assert.equal(exitCodeForError(new Error('触发风控，请人工处理')), 3);
  assert.equal(exitCodeForError(new Error('沟通权益已用完')), 4);
  assert.equal(exitCodeForError(Object.assign(new Error('本地节流'), { name: 'PaceLimitError' })), 6);
  assert.equal(exitCodeForError(new Error('一般失败')), 1);
});

test('capabilities: search 声明单页、稳定 ID 与 envelope 输出', () => {
  const caps = buildCapabilities('0.8.13');
  assert.equal(caps.cliVersion, '0.8.13');
  assert.equal(caps.idFields.search, 'encryptGeekId');
  assert.equal(caps.commands.search.filters.keyword.mode, 'server');
  assert.equal(caps.commands.search.pagination.mode, 'page');
  assert.equal(caps.commands.search.filters.page.mode, 'server');
  assert.equal(caps.commands.search.output.envelope, true);
  assert.equal(caps.commands.recommend.filters.degree.mode, 'server');
  assert.equal(caps.commands.recommend.filters.exp.mode, 'server');
  assert.equal(caps.commands.recommend.filters.age.mode, 'server');
  assert.equal(caps.commands.recommend.filters.active.mode, 'server');
  assert.equal(caps.commands.recommend.filters['hide-viewed-14d'].mode, 'server');
});

test('boss capabilities 命令输出可解析 JSON，不启动浏览器', async () => {
  const text = await executeCommand(['capabilities']);
  const caps = JSON.parse(text);
  assert.equal(caps.schemaVersion, SCHEMA_VERSION);
  assert.ok(caps.commands.search);
});

test('非法参数以 CliError 抛出并映射到退出码 5', async () => {
  await assert.rejects(
    () => executeCommand(['search', '--page', '0']),
    (error) => {
      assert.equal(error.name, 'CliError');
      assert.equal(exitCodeForError(error), 5);
      return true;
    },
  );
});
