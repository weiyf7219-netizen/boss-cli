import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { ChatStructuredSummary } from './chat.js';

export type InterviewInvitePolicyRole = {
  roleId: string;
  roleName: string;
  aliases: string[];
};

export type InterviewInvitePolicy = {
  enabled: boolean;
  roles: InterviewInvitePolicyRole[];
  form: {
    interviewType: string;
    dateOffsetDays: number;
    timeRange: string;
    address: string;
    contact: string;
    remark: string;
    remarkMaxChars: number;
  };
  notify: {
    enabled: boolean;
    text: string;
  };
  limits: {
    perRun: number;
    daily: number;
  };
};

export type InterviewInviteRoleMatch =
  | { status: 'matched'; role: InterviewInvitePolicyRole }
  | { status: 'not_found' }
  | { status: 'ambiguous'; roles: InterviewInvitePolicyRole[] };

export type InterviewInviteGate = {
  workspace: string;
  contextPath: string;
  policyPath: string;
  contextExists: boolean;
  policyExists: boolean;
  contextSwitch: boolean;
  policy: InterviewInvitePolicy;
  roleMatch: InterviewInviteRoleMatch | null;
  blockers: string[];
  enabled: boolean;
};

const DEFAULT_POLICY: InterviewInvitePolicy = {
  enabled: false,
  roles: [],
  form: {
    interviewType: '',
    dateOffsetDays: 1,
    timeRange: '',
    address: '',
    contact: '',
    remark: '',
    remarkMaxChars: 140,
  },
  notify: { enabled: false, text: '' },
  limits: { perRun: 5, daily: 20 },
};

function stripInlineComment(line: string): string {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote && line[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '#') return line.slice(0, i);
  }
  return line;
}

function unquote(value: string): string {
  const v = value.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return v;
}

function parseScalar(raw: string): string | number | boolean | null {
  const value = raw.trim();
  if (!value) return '';
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null' || value === '~') return null;
  if (/^-?\d+$/.test(value)) return Number(value);
  return unquote(value);
}

function splitInlineList(raw: string): string[] {
  const inner = raw.trim().slice(1, -1);
  if (!inner.trim()) return [];
  const out: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      cur += ch;
      if (ch === quote && inner[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === ',') {
      out.push(unquote(cur));
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(unquote(cur));
  return out.map((x) => x.trim()).filter(Boolean);
}

function parseInlineValue(raw: string): unknown {
  const value = raw.trim();
  if (value.startsWith('[') && value.endsWith(']')) return splitInlineList(value);
  return parseScalar(value);
}

/** 解析当前 policy 模板使用的 YAML 子集（标量、嵌套映射、单层列表、行内数组、块字符串）。 */
export function parseInterviewInvitePolicyYaml(yamlText: string): InterviewInvitePolicy {
  const source = String(yamlText ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const rawLines = source.split('\n');
  const roles: InterviewInvitePolicyRole[] = [];
  let currentRole: Partial<InterviewInvitePolicyRole> | null = null;
  let section: 'roles' | 'form' | 'notify' | 'limits' | 'other' | '' = '';
  const maps: Record<string, Record<string, unknown>> = { form: {}, notify: {}, limits: {} };
  let enabled: unknown = false;
  let block: { section: string; key: string; indent: number; style: '|' | '>'; lines: string[] } | null = null;

  const flushBlock = () => {
    if (!block) return;
    const value = block.style === '|' ? block.lines.join('\n') : block.lines.join(' ').replace(/\s+/g, ' ').trim();
    if (block.section === 'form' || block.section === 'notify' || block.section === 'limits') {
      maps[block.section][block.key] = value;
    }
    block = null;
  };
  const flushRole = () => {
    if (!currentRole) return;
    roles.push({
      roleId: String(currentRole.roleId ?? '').trim(),
      roleName: String(currentRole.roleName ?? '').trim(),
      aliases: Array.isArray(currentRole.aliases) ? currentRole.aliases.map(String) : [],
    });
    currentRole = null;
  };
  const setMapValue = (targetSection: string, key: string, value: unknown) => {
    if (targetSection === 'form' || targetSection === 'notify' || targetSection === 'limits') {
      maps[targetSection][key] = value;
    }
  };

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i] ?? '';
    const indent = (rawLine.match(/^\s*/) ?? [''])[0].length;
    const trimmed = stripInlineComment(rawLine).trim();
    if (!trimmed) {
      if (block) block.lines.push('');
      continue;
    }
    if (block) {
      if (indent > block.indent) {
        block.lines.push(rawLine.slice(Math.min(rawLine.length, block.indent + 2)));
        continue;
      }
      flushBlock();
    }

    const top = trimmed.match(/^([A-Za-z0-9_]+):(?:\s*(.*))?$/);
    if (indent === 0 && top) {
      flushRole();
      const key = top[1]!;
      const rest = (top[2] ?? '').trim();
      section = key === 'roles' || key === 'form' || key === 'notify' || key === 'limits' ? key : 'other';
      if (key === 'enabled') enabled = parseScalar(rest);
      if (key === 'roles') {
        if (rest.startsWith('[')) {
          const items = splitInlineList(rest);
          for (const item of items) roles.push({ roleId: '', roleName: item, aliases: [] });
        }
      } else if (key === 'form' || key === 'notify' || key === 'limits') {
        maps[key] = {};
      }
      continue;
    }

    if (section === 'roles') {
      if (trimmed.startsWith('- ')) {
        const content = trimmed.slice(2).trim();
        if (content.includes(':')) {
          flushRole();
          currentRole = {};
          const [k, ...restParts] = content.split(':');
          const val = restParts.join(':').trim();
          const key = k!.trim();
          if (key === 'role_id') currentRole.roleId = String(parseScalar(val));
          else if (key === 'role_name') currentRole.roleName = String(parseScalar(val));
          else if (key === 'aliases') currentRole.aliases = splitInlineList(val);
        } else if (content) {
          if (!currentRole) currentRole = {};
          currentRole.aliases = [...(currentRole.aliases ?? []), content];
        } else {
          flushRole();
          currentRole = {};
        }
        continue;
      }
      if (currentRole) {
        const field = trimmed.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
        if (field) {
          const key = field[1]!;
          const val = field[2]!.trim();
          if (key === 'role_id') currentRole.roleId = String(parseScalar(val));
          else if (key === 'role_name') currentRole.roleName = String(parseScalar(val));
          else if (key === 'aliases') currentRole.aliases = splitInlineList(val);
        }
      }
      continue;
    }

    if (section === 'form' || section === 'notify' || section === 'limits') {
      const field = trimmed.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (!field) continue;
      const key = field[1]!;
      const val = field[2]!.trim();
      if (val === '|' || val === '>') {
        block = { section, key, indent, style: val, lines: [] };
      } else {
        setMapValue(section, key, parseInlineValue(val));
      }
    }
  }
  flushBlock();
  flushRole();

  const form = maps.form ?? {};
  const notify = maps.notify ?? {};
  const limits = maps.limits ?? {};
  const num = (value: unknown, fallback: number): number => {
    const parsed = typeof value === 'number' ? value : Number(String(value ?? '').trim());
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };
  return {
    enabled: enabled === true || String(enabled).trim().toLowerCase() === 'true',
    roles: roles.filter((role) => role.roleId || role.roleName),
    form: {
      interviewType: String(form.interview_type ?? DEFAULT_POLICY.form.interviewType),
      dateOffsetDays: Number.isFinite(Number(form.date_offset_days))
        ? Number(form.date_offset_days)
        : DEFAULT_POLICY.form.dateOffsetDays,
      timeRange: String(form.time_range ?? DEFAULT_POLICY.form.timeRange),
      address: String(form.address ?? DEFAULT_POLICY.form.address),
      contact: String(form.contact ?? DEFAULT_POLICY.form.contact),
      remark: String(form.remark ?? DEFAULT_POLICY.form.remark),
      remarkMaxChars: num(form.remark_max_chars, DEFAULT_POLICY.form.remarkMaxChars),
    },
    notify: {
      enabled: notify.enabled === true || String(notify.enabled).trim().toLowerCase() === 'true',
      text: String(notify.text ?? DEFAULT_POLICY.notify.text),
    },
    limits: {
      perRun: num(limits.per_run, DEFAULT_POLICY.limits.perRun),
      daily: num(limits.daily, DEFAULT_POLICY.limits.daily),
    },
  };
}

/** 从 CONTEXT.md 的 write_auth YAML 里读取 boss.interview_invite；缺省 false。 */
export function parseContextInterviewInviteSwitch(contextText: string): boolean {
  const lines = String(contextText ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  let inWriteAuth = false;
  let writeAuthIndent = 0;
  let inBoss = false;
  let bossIndent = 0;
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (/^\s*```/.test(line)) continue;
    const stripped = stripInlineComment(line);
    const indent = (stripped.match(/^\s*/) ?? [''])[0].length;
    const trimmed = stripped.trim();
    if (!inWriteAuth) {
      if (/^write_auth:\s*$/.test(trimmed)) {
        inWriteAuth = true;
        writeAuthIndent = indent;
        inBoss = false;
      }
      continue;
    }
    if (trimmed && indent <= writeAuthIndent && !trimmed.startsWith('-')) {
      inWriteAuth = false;
      inBoss = false;
      continue;
    }
    if (!inBoss) {
      if (/^boss:\s*$/.test(trimmed) && indent > writeAuthIndent) {
        inBoss = true;
        bossIndent = indent;
      }
      continue;
    }
    if (trimmed && indent <= bossIndent) {
      inBoss = false;
      continue;
    }
    const match = trimmed.match(/^interview_invite:\s*(.*)$/);
    if (match) {
      const value = unquote(match[1] ?? '').trim().toLowerCase();
      return value === 'true';
    }
  }
  return false;
}

export function resolvePolicyRole(policy: InterviewInvitePolicy, job: string): InterviewInviteRoleMatch {
  const target = String(job ?? '').normalize('NFKC').trim().toLowerCase();
  if (!target) return { status: 'not_found' };
  const matches = policy.roles.filter((role) => {
    const names = [role.roleId, role.roleName, ...role.aliases]
      .map((x) => String(x ?? '').normalize('NFKC').trim().toLowerCase())
      .filter(Boolean);
    return names.includes(target);
  });
  if (matches.length === 0) return { status: 'not_found' };
  if (matches.length > 1) return { status: 'ambiguous', roles: matches };
  return { status: 'matched', role: matches[0]! };
}

async function readTextOrNull(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
    throw error;
  }
}

export async function loadInterviewInviteGate(workspace: string, job?: string): Promise<InterviewInviteGate> {
  const root = path.resolve(workspace);
  const contextPath = path.join(root, 'CONTEXT.md');
  const policyPath = path.join(root, 'roles', 'boss-invite-policy.yaml');
  const contextText = await readTextOrNull(contextPath);
  const policyText = await readTextOrNull(policyPath);
  const blockers: string[] = [];
  let contextSwitch = false;
  let policy: InterviewInvitePolicy = { ...DEFAULT_POLICY };
  if (contextText === null) {
    blockers.push('CONTEXT_MISSING');
  } else {
    contextSwitch = parseContextInterviewInviteSwitch(contextText);
    if (!contextSwitch) blockers.push('CONTEXT_SWITCH_FALSE');
  }
  if (policyText === null) {
    blockers.push('POLICY_MISSING');
  } else {
    try {
      policy = parseInterviewInvitePolicyYaml(policyText);
    } catch {
      blockers.push('POLICY_INVALID');
    }
  }
  if (!policy.enabled) blockers.push('POLICY_DISABLED');
  if (policy.roles.length === 0) blockers.push('POLICY_ROLES_EMPTY');
  let roleMatch: InterviewInviteRoleMatch | null = null;
  if (job !== undefined) {
    roleMatch = resolvePolicyRole(policy, job);
    if (roleMatch.status === 'not_found') blockers.push('ROLE_NOT_WHITELISTED');
    if (roleMatch.status === 'ambiguous') blockers.push('ROLE_AMBIGUOUS');
  }
  const uniqueBlockers = Array.from(new Set(blockers));
  return {
    workspace: root,
    contextPath,
    policyPath,
    contextExists: contextText !== null,
    policyExists: policyText !== null,
    contextSwitch,
    policy,
    roleMatch,
    blockers: uniqueBlockers,
    enabled: uniqueBlockers.length === 0,
  };
}

export async function countDailyInvites(workspace: string, date: string): Promise<number> {
  const ledgerPath = path.join(path.resolve(workspace), 'data', 'ledger.csv');
  const ledger = await readTextOrNull(ledgerPath);
  if (ledger === null) return 0;
  const needle = `面试邀请：${date}`;
  let count = 0;
  let index = 0;
  while ((index = ledger.indexOf(needle, index)) !== -1) {
    count += 1;
    index += needle.length;
  }
  return count;
}

function normalizeForCompare(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

/** 上下文先行：只看我方/系统/卡片的约面痕迹，不把候选人自己的提问当作已约面。 */
export function detectInterviewTrace(
  chat: ChatStructuredSummary,
  policy: InterviewInvitePolicy,
): { hasTrace: boolean; contextUnavailable: boolean; reasons: string[] } {
  const messages = chat.recentMessages ?? [];
  if (messages.length === 0) {
    return { hasTrace: false, contextUnavailable: true, reasons: ['NO_CHAT_MESSAGES'] };
  }
  const notifyText = normalizeForCompare(policy.notify.text);
  const interviewPattern = /面试邀请|约面|面试时间|面试地址|面试安排|邀请.{0,6}面试/;
  const reasons: string[] = [];
  for (const message of messages) {
    const text = normalizeForCompare(message.text);
    if (!text) continue;
    if (message.direction === 'me') {
      if (notifyText && text.includes(notifyText)) {
        reasons.push('NOTIFY_TEXT_ALREADY_SENT');
        continue;
      }
      if (interviewPattern.test(text)) reasons.push('OUTGOING_INTERVIEW_TRACE');
    } else if (message.direction === 'system' || message.type === 'card') {
      if (interviewPattern.test(text)) reasons.push('SYSTEM_INTERVIEW_TRACE');
    }
  }
  return { hasTrace: reasons.length > 0, contextUnavailable: false, reasons: Array.from(new Set(reasons)) };
}
