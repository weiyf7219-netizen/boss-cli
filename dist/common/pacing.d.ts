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
/** 两次打开简历之间的最小间隔 */
export declare const PACE_MIN_INTERVAL_MS = 20000;
/** 最小间隔之上再叠加的随机抖动（0–15s，即 20–35s） */
export declare const PACE_JITTER_MS = 15000;
/** 本地节流错误（退出码 6）；批量入口可把它当作停止信号。当前只按间隔等待，不设上限。 */
export declare class PaceLimitError extends Error {
    constructor(message: string);
}
type PaceState = {
    version: 1;
    calls: string[];
};
export declare function readPaceState(dir?: string): PaceState;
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
/**
 * 在打开简历详情前调用：
 *   按上次调用时间等待 20–35s 随机间隔（不够就等待），并占位写入时间戳。
 */
export declare function paceAcquire(command: string, opts?: PaceOptions): Promise<void>;
export {};
//# sourceMappingURL=pacing.d.ts.map