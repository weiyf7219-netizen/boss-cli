/**
 * CLI 机器可读契约（v1）
 *
 * 默认输出保持不变；只有 --envelope 时才输出本结构。
 * effective = 实际发出的参数；queryEcho = 页面实时回显，两者分开。
 */

export const SCHEMA_VERSION = 1;

export type StopReason = 'end' | 'limit' | 'risk' | 'auth' | 'budget';

export interface EnvelopeMeta {
  fetchedAt: string;
  durationMs?: number;
  page?: number | null;
  pageSize?: number | null;
  hasMore?: boolean | null;
  total?: number | null;
  effective?: Record<string, unknown>;
  resolved?: Record<string, unknown>;
  queryEcho?: Record<string, unknown> | null;
  queryEchoSource?: 'platform' | 'request' | null;
  applied?: string[];
  ignored?: string[];
  stopReason?: StopReason | null;
  [key: string]: unknown;
}

export interface Envelope {
  schemaVersion: number;
  cliVersion: string;
  command: string;
  ok: true;
  data: unknown;
  meta: EnvelopeMeta;
}

export interface ErrorEnvelope {
  schemaVersion: number;
  cliVersion: string;
  command: string;
  ok: false;
  error: {
    code: string;
    message: string;
    hint: string;
    retryable: boolean;
  };
}

export class ContractError extends Error {
  readonly code: string;
  readonly hint: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, hint = '', retryable = false) {
    super(message);
    this.name = 'ContractError';
    this.code = code;
    this.hint = hint;
    this.retryable = retryable;
  }
}

export function buildEnvelope(
  command: string,
  data: unknown,
  meta: EnvelopeMeta,
  cliVersion: string,
): Envelope {
  return {
    schemaVersion: SCHEMA_VERSION,
    cliVersion,
    command,
    ok: true,
    data,
    meta,
  };
}

export function buildErrorEnvelope(
  command: string,
  error: unknown,
  cliVersion: string,
): ErrorEnvelope {
  const err = error instanceof Error ? error : new Error(String(error));
  const contract = error instanceof ContractError ? error : null;
  return {
    schemaVersion: SCHEMA_VERSION,
    cliVersion,
    command,
    ok: false,
    error: {
      code: contract?.code ?? err.name ?? 'ERROR',
      message: err.message,
      hint: contract?.hint ?? '',
      retryable: contract?.retryable ?? false,
    },
  };
}

/**
 * 稳定退出码：0 成功，1 一般错误，2 登录失效，3 风控，4 预算/权益，5 能力或参数不支持，6 本地节流。
 * BOSS 的登录/风控/权益错误目前只有文案，先按文案归类；有明确错误类型后再优先用类型。
 */
export function exitCodeForError(error: unknown): number {
  const record = error && typeof error === 'object' ? error as { name?: unknown; message?: unknown } : null;
  const name = typeof record?.name === 'string' ? record.name : '';
  const message = typeof record?.message === 'string' ? record.message : String(error);
  if (name === 'AuthExpiredError') return 2;
  if (name === 'RiskControlError') return 3;
  if (name === 'PaceLimitError') return 6;
  if (error instanceof ContractError) {
    if (error.code === 'BUDGET_EXCEEDED') return 4;
    if (error.code === 'UNSUPPORTED_FILTER' || error.code === 'FEATURE_UNAVAILABLE') return 5;
  }
  if (/登录|未登录|登录态|重新登录/.test(message)) return 2;
  if (/风控|安全验证|验证码|异常访问|环境异常/.test(message)) return 3;
  if (/权益|额度|次数不足|已用完|已耗尽|畅聊卡.*(不足|耗尽)/.test(message)) return 4;
  if (name === 'CliError') return 5;
  if (/不支持|用法:|参数/.test(message)) return 5;
  return 1;
}
