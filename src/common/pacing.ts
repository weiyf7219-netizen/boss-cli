/**
 * 在线简历预览/搜索/推荐（preview / search / recommend）的本地节流。
 *
 * 背景：猎聘账号因 3 分钟内连开 90+ 份在线简历被判「账号行为异常」；BOSS 的 `preview`
 * 同样每打开一次就消耗平台查看额度，脚本循环调用有同样的风险。节流放在 CLI 这一层，
 * 脚本循环也绕不过去：
 *   - 相邻两次操作之间随机间隔 20–35 秒（不满足就等待，不退出）；
 *   - 不设小时/日上限。
 *
 * 状态文件：`~/.boss-cli/pace.json`，记录每次打开的时间戳。
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_HOME } from '../config.js';

/** 两次打开简历之间的最小间隔 */
export const PACE_MIN_INTERVAL_MS = 20_000;
/** 最小间隔之上再叠加的随机抖动（0–15s，即 20–35s） */
export const PACE_JITTER_MS = 15_000;

const DAY_MS = 24 * 3600_000;
/** 本地节流错误（退出码 6）；批量入口可把它当作停止信号。当前只按间隔等待，不设上限。 */
export class PaceLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaceLimitError';
  }
}

type PaceState = { version: 1; calls: string[] };

function statePath(dir: string): string {
  return join(dir, 'pace.json');
}

export function readPaceState(dir: string = APP_HOME): PaceState {
  try {
    const raw = JSON.parse(readFileSync(statePath(dir), 'utf8'));
    if (raw && typeof raw === 'object' && raw.version === 1 && Array.isArray(raw.calls)) {
      return { version: 1, calls: raw.calls.filter((x: unknown): x is string => typeof x === 'string') };
    }
    console.error('[pace] 本地节流状态格式不符，已重置。');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      console.error(`[pace] 本地节流状态读取失败（${code ?? '未知'}），已重置。`);
    }
  }
  return { version: 1, calls: [] };
}

function writePaceState(dir: string, state: PaceState): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(statePath(dir), JSON.stringify(state), { mode: 0o600 });
}

export interface PaceCheckOptions {
  /** 状态文件目录，默认 APP_HOME（~/.boss-cli） */
  dir?: string;
  /** 当前时间（毫秒），默认 Date.now()。测试注入用。 */
  now?: number;
}

export interface PaceOptions extends PaceCheckOptions {
  /** 等待函数，默认真实 sleep。测试注入用。 */
  sleep?: (ms: number) => Promise<void>;
  /** 随机数来源，默认 Math.random。测试注入用。 */
  random?: () => number;
}

function paceCounts(opts: PaceCheckOptions): { now: number; calls: number[] } {
  const dir = opts.dir ?? APP_HOME;
  const now = opts.now ?? Date.now();
  const state = readPaceState(dir);
  const calls = state.calls
    .map(t => Date.parse(t))
    .filter(t => Number.isFinite(t) && t > now - DAY_MS)
    .sort((a, b) => a - b);
  return { now, calls };
}

/**
 * 在打开简历详情前调用：
 *   按上次调用时间等待 20–35s 随机间隔（不够就等待），并占位写入时间戳。
 */
export async function paceAcquire(command: string, opts: PaceOptions = {}): Promise<void> {
  const dir = opts.dir ?? APP_HOME;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const random = opts.random ?? Math.random;

  const { now, calls } = paceCounts(opts);

  const last = calls.length ? calls[calls.length - 1] : 0;
  const wait = last ? last + PACE_MIN_INTERVAL_MS + Math.floor(random() * PACE_JITTER_MS) - now : 0;
  if (wait > 0) {
    console.error(`[pace] ${command}: 距上次打开简历不足间隔，等待 ${(wait / 1000).toFixed(1)}s 后继续…`);
    await sleep(wait);
  }

  // 先占位再发请求：即使这次请求失败或撞风控，也计入次数
  calls.push(now + Math.max(wait, 0));
  writePaceState(dir, { version: 1, calls: calls.map(t => new Date(t).toISOString()) });
}
