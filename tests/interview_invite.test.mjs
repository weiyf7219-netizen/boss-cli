import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { executeCommand } from '../dist/cli/cliRouter.js';
import { summarizeChatSnapshot } from '../dist/toolset/chat.js';
import {
  detectInterviewTrace,
  loadInterviewInviteGate,
  parseContextInterviewInviteSwitch,
  parseInterviewInvitePolicyYaml,
  resolvePolicyRole,
} from '../dist/toolset/interview-invite-config.js';
import { analyzeInterviewInviteDialog } from '../dist/toolset/interview-invite-page.js';

const CONTEXT_ON = `## 六、写操作授权

\`\`\`yaml
write_auth:
  mode: confirm_before_send
  auto_actions: [boss.favorite]
  boss:
    interview_invite: true
\`\`\`
`;

const CONTEXT_OFF = CONTEXT_ON.replace('interview_invite: true', 'interview_invite: false');

const POLICY_ON = `schema_version: 1
enabled: true
roles:
  - role_id: ROLE-01
    role_name: 电子厂普工
    aliases: [普工, 装配工]
  - role_id: ROLE-02
    role_name: IQC来料检验员
    aliases: [IQC, 来料检验员]
form:
  interview_type: 线下面试
  date_offset_days: 2
  time_range: "09:00-17:00"
  address: 工厂A
  contact: 王经理
  remark: |
    请携带身份证
    提前10分钟到
  remark_max_chars: 100
notify:
  enabled: true
  text: |
    您好，面试邀请已发送，请查收
limits:
  per_run: 3
  daily: 10
`;

const POLICY_OFF = POLICY_ON.replace('enabled: true', 'enabled: false');

async function makeWorkspace(t, { context = CONTEXT_ON, policy = POLICY_ON } = {}) {
  const root = await mkdtemp(path.join(process.cwd(), '.test-tmp-invite-'));
  t.after(async () => {
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(path.join(root, 'roles'), { recursive: true });
  await writeFile(path.join(root, 'CONTEXT.md'), context, 'utf8');
  if (policy !== null) await writeFile(path.join(root, 'roles', 'boss-invite-policy.yaml'), policy, 'utf8');
  return root;
}

test('interview-invite policy: parses roles/aliases, form, multi-line notify and limits', () => {
  const policy = parseInterviewInvitePolicyYaml(POLICY_ON);
  assert.equal(policy.enabled, true);
  assert.equal(policy.roles.length, 2);
  assert.deepEqual(policy.roles[0].aliases, ['普工', '装配工']);
  assert.equal(policy.form.interviewType, '线下面试');
  assert.equal(policy.form.dateOffsetDays, 2);
  assert.equal(policy.form.timeRange, '09:00-17:00');
  assert.match(policy.form.remark, /请携带身份证[\s\S]*提前10分钟到/);
  assert.equal(policy.form.remarkMaxChars, 100);
  assert.equal(policy.notify.enabled, true);
  assert.match(policy.notify.text, /面试邀请已发送/);
  assert.deepEqual(policy.limits, { perRun: 3, daily: 10 });

  const disabled = parseInterviewInvitePolicyYaml(POLICY_OFF);
  assert.equal(disabled.enabled, false);
});

test('interview-invite context switch: reads only write_auth.boss.interview_invite', () => {
  assert.equal(parseContextInterviewInviteSwitch(CONTEXT_ON), true);
  assert.equal(parseContextInterviewInviteSwitch(CONTEXT_OFF), false);
  assert.equal(parseContextInterviewInviteSwitch('write_auth.boss.interview_invite: true'), false);
});

test('interview-invite gate and role whitelist: default off, unique match and ambiguity fail closed', async t => {
  const policy = parseInterviewInvitePolicyYaml(POLICY_ON);
  assert.equal(resolvePolicyRole(policy, '普工').status, 'matched');
  assert.equal(resolvePolicyRole(policy, 'ROLE-02').status, 'matched');
  assert.equal(resolvePolicyRole(policy, 'Layout 工程师').status, 'not_found');

  const ambiguous = parseInterviewInvitePolicyYaml(`enabled: true
roles:
  - role_id: ROLE-01
    role_name: 普工A
    aliases: [普工]
  - role_id: ROLE-02
    role_name: 普工B
    aliases: [普工]
`);
  assert.equal(resolvePolicyRole(ambiguous, '普工').status, 'ambiguous');

  const wsOn = await makeWorkspace(t);
  const gateOn = await loadInterviewInviteGate(wsOn, '普工');
  assert.equal(gateOn.enabled, true);
  assert.deepEqual(gateOn.blockers, []);

  const gateUnknownRole = await loadInterviewInviteGate(wsOn, 'Layout 工程师');
  assert.equal(gateUnknownRole.enabled, false);
  assert.ok(gateUnknownRole.blockers.includes('ROLE_NOT_WHITELISTED'));

  const wsOff = await makeWorkspace(t, { context: CONTEXT_OFF, policy: POLICY_OFF });
  const gateOff = await loadInterviewInviteGate(wsOff, '普工');
  assert.equal(gateOff.enabled, false);
  assert.ok(gateOff.blockers.includes('CONTEXT_SWITCH_FALSE'));
  assert.ok(gateOff.blockers.includes('POLICY_DISABLED'));

  const wsMissingPolicy = await makeWorkspace(t, { policy: null });
  const gateMissing = await loadInterviewInviteGate(wsMissingPolicy, '普工');
  assert.ok(gateMissing.blockers.includes('POLICY_MISSING'));
});

test('interview-invite duplicate detection: only outgoing/system traces count; empty context fails closed', () => {
  const policy = parseInterviewInvitePolicyYaml(POLICY_ON);
  const candidate = {
    name: '张三', active: '', basicFacts: [], recentExperience: [], communicationPosition: '', expectation: '', remark: '',
  };
  const summary = (messages) => ({
    candidate,
    hasFriendResumeAttachment: false,
    candidateReplyCount: 1,
    hasIncomingHumanMessage: true,
    outgoingMessageCount: 0,
    hasOutgoingMessage: false,
    lastIncomingMessages: [],
    lastOutgoingMessages: [],
    recentMessages: messages,
  });

  const candidateAsks = detectInterviewTrace(
    summary([{ time: '', direction: 'candidate', type: 'text', text: '面试地址在哪里？' }]),
    policy,
  );
  assert.equal(candidateAsks.hasTrace, false);
  assert.equal(candidateAsks.contextUnavailable, false);

  const systemInvite = detectInterviewTrace(
    summary([{ time: '', direction: 'system', type: 'system', text: '已发送面试邀请' }]),
    policy,
  );
  assert.equal(systemInvite.hasTrace, true);

  const notifySent = detectInterviewTrace(
    summary([{ time: '', direction: 'me', type: 'text', text: '您好，面试邀请已发送，请查收' }]),
    policy,
  );
  assert.equal(notifySent.hasTrace, true);

  const outgoingInvite = detectInterviewTrace(
    summary([{ time: '', direction: 'me', type: 'text', text: '明天面试时间 10 点' }]),
    policy,
  );
  assert.equal(outgoingInvite.hasTrace, true);

  const empty = detectInterviewTrace(summary([]), policy);
  assert.equal(empty.contextUnavailable, true);
});

test('chat structured summary: candidate human replies count separately from cards and outgoing', () => {
  const candidate = {
    name: '张三', active: '今日活跃', basicFacts: ['25岁'], recentExperience: [], communicationPosition: '普工', expectation: '', remark: '',
  };
  const summary = summarizeChatSnapshot({
    messages: [
      { time: '10:00', from: 'friend', type: 'text', text: '你好' },
      { time: '10:01', from: 'friend', type: 'resume', text: '附件简历' },
      { time: '10:02', from: 'myself', type: 'text', text: '方便发一份简历吗' },
      { time: '10:03', from: 'system', type: 'system', text: '系统消息' },
    ],
    hasFriendResumeAttachment: true,
  }, candidate);
  assert.equal(summary.candidateReplyCount, 1);
  assert.equal(summary.hasIncomingHumanMessage, true);
  assert.equal(summary.outgoingMessageCount, 1);
  assert.equal(summary.hasOutgoingMessage, true);
  assert.deepEqual(summary.lastIncomingMessages, ['你好']);
  assert.deepEqual(summary.lastOutgoingMessages, ['方便发一份简历吗']);
  assert.equal(summary.recentMessages.length, 4);
  assert.equal(summary.recentMessages[1].type, 'resume');
});

test('interview-invite dialog probe analysis: missing job and readonly address fail closed', () => {
  const snapshot = {
    title: '线下面试邀请',
    typeOptions: ['线下面试', '线上面试'],
    selectedType: '线下面试',
    jobOptions: ['高级软件工程师(J10375)', '硬件测试工程师(J10313)'],
    selectedJob: '',
    addressPlaceholder: '请选择面试地址',
    addressValue: '',
    addressReadonly: true,
    remarkPlaceholder: '请输入备注事项，最多140字',
    remarkMaxChars: 140,
    datePlaceholder: '选择日期',
    dateReadonly: true,
    timePlaceholder: '选择开始时间',
    timeReadonly: true,
    contactOptions: ['张女士 13800000000'],
    buttonTexts: ['取消', '发送'],
  };
  const missingJob = analyzeInterviewInviteDialog(snapshot, '电装工程师(J10327)');
  assert.equal(missingJob.jobMatched, false);
  assert.ok(missingJob.blockers.includes('JOB_NOT_AVAILABLE_IN_DIALOG'));
  assert.ok(missingJob.blockers.includes('ADDRESS_NOT_AVAILABLE'));
  assert.ok(!missingJob.blockers.includes('PAGE_SELECTORS_UNVERIFIED'));

  const matchedJob = analyzeInterviewInviteDialog(snapshot, '硬件测试工程师(J10313)');
  assert.equal(matchedJob.jobMatched, true);
  assert.ok(!matchedJob.blockers.includes('JOB_NOT_AVAILABLE_IN_DIALOG'));
  assert.ok(matchedJob.blockers.includes('ADDRESS_NOT_AVAILABLE'));

  const withAddress = analyzeInterviewInviteDialog({ ...snapshot, addressValue: '测试市测试区测试路1号' }, '硬件测试工程师(J10313)');
  assert.deepEqual(withAddress.blockers, []);

  const notOpened = analyzeInterviewInviteDialog(null, '硬件测试工程师(J10313)');
  assert.deepEqual(notOpened.blockers, ['INVITE_DIALOG_NOT_OPENED']);
});

test('boss interview-invite CLI: disabled workspace is read-only, default dry-run and confirm fail closed', async t => {
  const ws = await makeWorkspace(t, { context: CONTEXT_OFF, policy: POLICY_OFF });
  const doctor = JSON.parse(await executeCommand(['interview-invite', 'doctor', '--workspace', ws, '--json']));
  assert.equal(doctor.ready, false);
  assert.ok(doctor.blockers.includes('CONTEXT_SWITCH_FALSE'));
  assert.ok(doctor.blockers.includes('POLICY_DISABLED'));
  assert.ok(!doctor.blockers.includes('PAGE_SELECTORS_UNVERIFIED'));

  const status = JSON.parse(await executeCommand([
    'interview-invite', 'status', '--workspace', ws, '--name', '张三', '--job', 'Layout 工程师', '--json',
  ]));
  assert.equal(status.eligible, false);
  assert.equal(status.dailyCount, 0);
  assert.ok(status.blockers.includes('ROLE_NOT_WHITELISTED'));

  const dry = JSON.parse(await executeCommand([
    'interview-invite', 'send', '--workspace', ws, '--name', '张三', '--job', '普工', '--json',
  ]));
  assert.equal(dry.mode, 'dry-run');
  assert.equal(dry.wouldSend, false);

  await assert.rejects(
    () => executeCommand([
      'interview-invite', 'send', '--workspace', ws, '--name', '张三', '--job', '普工', '--confirm', '--json',
    ]),
    /尚不可执行|尚未实现/,
  );
});
