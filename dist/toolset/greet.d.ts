import { type RecommendCandidate } from './recommend.js';
import type { Page } from 'puppeteer-core';
export type GreetOptions = {
    candidateTarget: string;
    jobKeyword?: string;
    /** 搜索池按卡片序号定位（姓名被平台打码时用） */
    index?: number;
    /** 仅搜索池：点击沟通入口，出现确认弹层后取消，不改变持久模式。 */
    dryRun?: boolean;
};
export declare function runRecommendGreet(options: GreetOptions): Promise<string>;
export type BatchGreetOptions = {
    /** 本次最多实际点击多少人（1-10）。 */
    limit?: number;
    /** 不加 --execute 时只输出计划，不点击。 */
    execute?: boolean;
    /** 默认跳过已看过的候选人。 */
    includeViewed?: boolean;
    jobKeyword?: string;
};
/** 纯函数：从推荐列表里挑出可安全打招呼的目标。 */
export declare function selectBatchGreetTargets(candidates: RecommendCandidate[], options: {
    limit: number;
    includeViewed?: boolean;
}): RecommendCandidate[];
/**
 * 批量打招呼：默认 dry-run；必须显式 execute 才会点击，且命令层要求同时给 --limit。
 * 每步都重新读取列表、按 geekId 验证身份与按钮状态；任何一步不确认就停止并报告已点击人数，不重试。
 */
export declare function runRecommendGreetBatch(options: BatchGreetOptions): Promise<string>;
export declare function greetOnPage(page: Page, options: GreetOptions): Promise<string>;
//# sourceMappingURL=greet.d.ts.map