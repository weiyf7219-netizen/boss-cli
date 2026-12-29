/**
 * CLI 机器可读契约（v1）
 *
 * 默认输出保持不变；只有 --envelope 时才输出本结构。
 * effective = 实际发出的参数；queryEcho = 页面实时回显，两者分开。
 */
export declare const SCHEMA_VERSION = 1;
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
export declare class ContractError extends Error {
    readonly code: string;
    readonly hint: string;
    readonly retryable: boolean;
    constructor(code: string, message: string, hint?: string, retryable?: boolean);
}
export declare function buildEnvelope(command: string, data: unknown, meta: EnvelopeMeta, cliVersion: string): Envelope;
export declare function buildErrorEnvelope(command: string, error: unknown, cliVersion: string): ErrorEnvelope;
/**
 * 稳定退出码：0 成功，1 一般错误，2 登录失效，3 风控，4 预算/权益，5 能力或参数不支持，6 本地节流。
 * BOSS 的登录/风控/权益错误目前只有文案，先按文案归类；有明确错误类型后再优先用类型。
 */
export declare function exitCodeForError(error: unknown): number;
//# sourceMappingURL=envelope.d.ts.map