import { ContractError } from '../contract/envelope.js';
import { withBossSessionPage } from '../common/boss_session_page.js';
import { runOpenCandidateChatStructured, type ChatStructuredSummary } from './chat.js';
import {
  closeInterviewInviteDialog,
  fillInterviewInviteDialog,
  openInterviewInviteDialog,
  probeInterviewInviteDialog,
  sendPolicyNotification,
  submitInterviewInvite,
  type InterviewInviteNotifyResult,
  type InterviewInvitePageProbe,
  type InterviewInviteSubmitResult,
} from './interview-invite-page.js';
import {
  countDailyInvites,
  detectInterviewTrace,
  loadInterviewInviteGate,
  type InterviewInviteGate,
  type InterviewInvitePolicy,
} from './interview-invite-config.js';

function todayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

function summarizeGate(gate: InterviewInviteGate): Record<string, unknown> {
  return {
    contextSwitch: gate.contextSwitch,
    policyEnabled: gate.policy.enabled,
    rolesCount: gate.policy.roles.length,
    notifyEnabled: gate.policy.notify.enabled,
    limits: gate.policy.limits,
    roleMatched: gate.roleMatch?.status ?? null,
    blockers: gate.blockers,
    enabled: gate.enabled,
  };
}

function policyCompletenessBlockers(policy: InterviewInvitePolicy): string[] {
  const blockers: string[] = [];
  if (!policy.form.interviewType.trim()) blockers.push('FORM_INTERVIEW_TYPE_EMPTY');
  if (!policy.form.timeRange.trim()) blockers.push('FORM_TIME_RANGE_EMPTY');
  if (!policy.form.address.trim()) blockers.push('FORM_ADDRESS_EMPTY');
  if (!policy.form.contact.trim()) blockers.push('FORM_CONTACT_EMPTY');
  if (!policy.notify.enabled) blockers.push('NOTIFY_DISABLED');
  if (!policy.notify.text.trim()) blockers.push('NOTIFY_TEXT_EMPTY');
  return blockers;
}

export type InterviewInviteStatus = {
  ok: true;
  command: 'interview-invite status';
  workspace: string;
  name: string;
  job: string;
  date: string;
  gate: Record<string, unknown>;
  chat?: ChatStructuredSummary;
  pageProbe?: InterviewInvitePageProbe;
  duplicate?: { hasTrace: boolean; contextUnavailable: boolean; reasons: string[] };
  dailyCount: number;
  limits: { perRun: number; daily: number };
  contextEligible: boolean;
  pageActionReady: boolean;
  eligible: boolean;
  blockers: string[];
  note: string;
};

export async function getInterviewInviteStatus(params: {
  workspace: string;
  name: string;
  job: string;
  date?: string;
}): Promise<InterviewInviteStatus> {
  const date = params.date ?? todayLocalDate();
  const gate = await loadInterviewInviteGate(params.workspace, params.job);
  const base: InterviewInviteStatus = {
    ok: true,
    command: 'interview-invite status',
    workspace: gate.workspace,
    name: params.name,
    job: params.job,
    date,
    gate: summarizeGate(gate),
    dailyCount: 0,
    limits: gate.policy.limits,
    contextEligible: false,
    pageActionReady: false,
    eligible: false,
    blockers: gate.blockers,
    note: '只读检查；不会提交约面或发送通知。',
  };
  if (!gate.enabled) {
    return base;
  }

  const { chat, pageProbe } = await withBossSessionPage(async (page) => {
    const opened = await runOpenCandidateChatStructured(page, params.name, true);
    const duplicateNow = detectInterviewTrace(opened, gate.policy);
    const probe = opened.hasIncomingHumanMessage && !duplicateNow.contextUnavailable && !duplicateNow.hasTrace
      ? await probeInterviewInviteDialog(page, params.job)
      : undefined;
    return { chat: opened, pageProbe: probe };
  });
  const dailyCount = await countDailyInvites(gate.workspace, date);
  const duplicate = detectInterviewTrace(chat, gate.policy);
  const blockers = [...gate.blockers, ...policyCompletenessBlockers(gate.policy)];
  if (!chat.hasIncomingHumanMessage) blockers.push('SKIP_NOT_COMMUNICATED');
  if (duplicate.contextUnavailable) blockers.push('SKIP_CONTEXT_UNAVAILABLE');
  else if (duplicate.hasTrace) blockers.push('SKIP_ALREADY_INVITED');
  if (dailyCount >= gate.policy.limits.daily) blockers.push('DAILY_LIMIT_REACHED');
  if (pageProbe) blockers.push(...pageProbe.blockers);
  const uniqueBlockers = unique(blockers);
  const contextEligible =
    gate.enabled &&
    chat.hasIncomingHumanMessage &&
    !duplicate.contextUnavailable &&
    !duplicate.hasTrace &&
    dailyCount < gate.policy.limits.daily;
  const pageActionReady = gate.enabled && Boolean(pageProbe) && pageProbe!.blockers.length === 0;
  return {
    ...base,
    chat,
    pageProbe,
    duplicate,
    dailyCount,
    contextEligible,
    pageActionReady,
    eligible: uniqueBlockers.length === 0,
    blockers: uniqueBlockers,
    note: '只读检查；不会提交约面或发送通知。pageProbe 为真机弹窗只读探测结果（会自动关闭弹窗）。',
  };
}

export type InterviewInviteDoctor = {
  ok: true;
  command: 'interview-invite doctor';
  workspace: string;
  ready: boolean;
  gate: Record<string, unknown>;
  blockers: string[];
  note: string;
};

export async function runInterviewInviteDoctor(workspace: string): Promise<InterviewInviteDoctor> {
  const gate = await loadInterviewInviteGate(workspace);
  const blockers = unique([...gate.blockers, ...policyCompletenessBlockers(gate.policy)]);
  return {
    ok: true,
    command: 'interview-invite doctor',
    workspace: gate.workspace,
    ready: blockers.length === 0,
    gate: summarizeGate(gate),
    blockers,
    note: '配置检查；页面入口、弹窗字段和提交结果由 status/send 真机探测；doctor 不修改页面。',
  };
}

export type InterviewInviteDryRun = InterviewInviteStatus & {
  mode: 'dry-run';
  dryRun: true;
  wouldSend: boolean;
  actionChain: string[];
};

export type InterviewInviteConfirmResult = {
  ok: true;
  command: 'interview-invite send';
  mode: 'confirm';
  dryRun: false;
  workspace: string;
  name: string;
  job: string;
  date: string;
  submitted: boolean;
  inviteConfirmed: boolean;
  dialogClosed: boolean;
  filled: Record<string, string>;
  notify: InterviewInviteNotifyResult;
  blockers: string[];
  note: string;
};

export type InterviewInviteSendResult = InterviewInviteDryRun | InterviewInviteConfirmResult;

export async function runInterviewInviteSend(params: {
  workspace: string;
  name: string;
  job: string;
  confirm: boolean;
  date?: string;
}): Promise<InterviewInviteSendResult> {
  const date = params.date ?? todayLocalDate();
  const status = await getInterviewInviteStatus(params);
  if (!params.confirm) {
    return {
      ...status,
      mode: 'dry-run',
      dryRun: true,
      wouldSend: status.blockers.length === 0,
      actionChain: [
        'fill_interview_form',
        'submit_and_verify_invite_sent',
        'send_policy_notification',
        'readback_chat',
      ],
    };
  }
  if (status.blockers.length > 0) {
    throw new ContractError(
      'FEATURE_UNAVAILABLE',
      `BOSS 蓝领约面 --confirm 尚不可执行：${status.blockers.join(', ')}`,
      '先按 status/dry-run 输出修正阻断项；不要绕过 CLI 手工重试。',
    );
  }
  const gate = await loadInterviewInviteGate(params.workspace, params.job);
  const baseDate = params.date ? new Date(`${params.date}T00:00:00`) : undefined;
  return withBossSessionPage(async (page) => {
    // 上下文先行：提交前必须再做一次同样的硬检查。
    const chatNow = await runOpenCandidateChatStructured(page, params.name, true);
    if (!chatNow.hasIncomingHumanMessage) {
      throw new ContractError('FEATURE_UNAVAILABLE', '提交前复核失败：SKIP_NOT_COMMUNICATED', '未发送。');
    }
    const duplicateNow = detectInterviewTrace(chatNow, gate.policy);
    if (duplicateNow.contextUnavailable) {
      throw new ContractError('FEATURE_UNAVAILABLE', '提交前复核失败：SKIP_CONTEXT_UNAVAILABLE', '未发送。');
    }
    if (duplicateNow.hasTrace) {
      throw new ContractError('FEATURE_UNAVAILABLE', '提交前复核失败：SKIP_ALREADY_INVITED', '未发送；不要重试。');
    }
    const dailyCount = await countDailyInvites(gate.workspace, date);
    if (dailyCount >= gate.policy.limits.daily) {
      throw new ContractError('FEATURE_UNAVAILABLE', '提交前复核失败：DAILY_LIMIT_REACHED', '未发送。');
    }
    const opened = await openInterviewInviteDialog(page);
    if (!opened) {
      throw new ContractError('FEATURE_UNAVAILABLE', '打开约面弹窗失败：INVITE_DIALOG_NOT_OPENED', '未发送。');
    }
    let fill;
    let submit: InterviewInviteSubmitResult | undefined;
    try {
      fill = await fillInterviewInviteDialog(page, gate.policy, params.job, baseDate);
      if (fill.blockers.length > 0) {
        throw new ContractError(
          'FEATURE_UNAVAILABLE',
          `约面表单填写未通过：${fill.blockers.join(', ')}`,
          '未点击发送，请修正后重试。',
        );
      }
      submit = await submitInterviewInvite(page);
      if (!submit.submitted) {
        throw new ContractError(
          'FEATURE_UNAVAILABLE',
          `约面提交失败：${submit.blockers.join(', ')}`,
          '未确认提交，请人工核对页面。',
        );
      }
    } finally {
      await closeInterviewInviteDialog(page).catch(() => {});
    }
    if (!submit.inviteConfirmed) {
      return {
        ok: true,
        command: 'interview-invite send',
        mode: 'confirm',
        dryRun: false,
        workspace: gate.workspace,
        name: params.name,
        job: params.job,
        date,
        submitted: true,
        inviteConfirmed: false,
        dialogClosed: submit.dialogClosed,
        filled: fill.values,
        notify: { enabled: gate.policy.notify.enabled, sent: false, readback: false },
        blockers: ['INVITE_SUBMIT_UNCONFIRMED'],
        note: '约面点击发送后未确认成功；不重试、不发通知，请人工核对聊天和平台约面记录。',
      };
    }
    let notify: InterviewInviteNotifyResult = { enabled: gate.policy.notify.enabled, sent: false, readback: false };
    if (gate.policy.notify.enabled && gate.policy.notify.text.trim()) {
      notify = await sendPolicyNotification(page, gate.policy.notify.text.trim());
    }
    const blockers = notify.readback ? [] : ['NOTIFY_UNCONFIRMED'];
    return {
      ok: true,
      command: 'interview-invite send',
      mode: 'confirm',
      dryRun: false,
      workspace: gate.workspace,
      name: params.name,
      job: params.job,
      date,
      submitted: true,
      inviteConfirmed: true,
      dialogClosed: submit.dialogClosed,
      filled: fill.values,
      notify,
      blockers,
      note: notify.readback
        ? '约面成功且固定通知已回读。'
        : '约面已确认，但固定通知未回读；不要重发约面，转人工核实通知。',
    };
  });
}
