import type { Frame, Page } from 'puppeteer-core';
import type { EnvelopeMeta } from '../contract/envelope.js';
export type RecommendCommandData = {
    kind: 'recommend-list';
    job: string | null;
    count: number;
    total: number;
    filtered: boolean;
    notes: string[];
    candidates: Array<RecommendCandidate & {
        platform: 'boss';
    }>;
};
export type RecommendCommandResult = {
    text: string;
    data: RecommendCommandData;
    meta: EnvelopeMeta;
};
export type RecommendCandidate = {
    index: number;
    geekId: string;
    name: string;
    salary: string;
    baseInfo: string;
    expect: string;
    experience: string;
    advantage: string;
    highlights: string[];
    canGreet: boolean;
    hasHistoryChat: boolean;
    hasViewed: boolean;
};
export type RecommendListOptions = {
    /** 滚动加载到平台“没有更多” */
    all?: boolean;
    /** 最多输出多少名候选人；同时作为滚动加载的目标条数 */
    limit?: number;
    /** 只保留当前可打招呼的人 */
    greetable?: boolean;
    /** 只保留未看过的人 */
    unviewed?: boolean;
    /** 只保留没有同事沟通记录的人 */
    noHistory?: boolean;
    /** 平台筛选：学历（如 本科及以上 / 本科,硕士 / 不限） */
    degree?: string;
    /** 平台筛选：经验（如 3年及以上 / 3-5年 / 不限） */
    exp?: string;
    /** 平台筛选：年龄（如 40岁及以下 / 20-35 / 不限） */
    age?: string;
    /** 平台筛选：活跃度（如 本月活跃 / 近30日活跃） */
    active?: string;
    /** 平台筛选：性别（不限 / 男 / 女） */
    gender?: string;
    /** 平台筛选：薪资待遇（固定档位：3K以下 / 3-5K / 5-10K / 10-20K / 20-50K / 50K以上） */
    salary?: string;
    /** 平台筛选：近期没有看过=近14天没有（--hide-viewed-14d） */
    viewed14d?: boolean;
};
export type RecommendFilterSelection = {
    degree: string[];
    experience: string[];
    age: [number, number] | null;
    active: string | null;
    gender: string | null;
    salary: string | null;
    viewed14d: boolean;
    hasAny: boolean;
};
export declare function normalizeRecommendDegreeFilter(raw?: string): string[];
export declare function normalizeRecommendExperienceFilter(raw?: string): string[];
export declare function normalizeRecommendAgeFilter(raw?: string): [number, number] | null;
export declare function normalizeRecommendActiveFilter(raw?: string): string | null;
/** 推荐页「性别」选单：不限 / 男 / 女；不限返回 null。 */
export declare function normalizeRecommendGenderFilter(raw?: string): string | null;
/** 推荐页「薪资待遇[单选]」：只接受平台固定档位文案；无法精确匹配直接报错列出可选值。 */
export declare function normalizeRecommendSalaryFilter(raw?: string): string | null;
export declare function buildRecommendFilterSelection(options: RecommendListOptions): RecommendFilterSelection;
export type CandidateListSource = 'recommend' | 'favorites';
export type CandidateListSelection = {
    source: CandidateListSource;
    snapshotId: string;
    index: number;
    name: string;
    geekId: string;
};
export declare const FAVORITE_LIST_STATE_SCRIPT = "(() => {\n  \n  const candidateComponent = card => {\n    const root = card.__vue__;\n    const owners = [root, ...(root?.$children ?? [])].filter(component =>\n      component?.$options?.name === \"RecommendCandidateCard\" && component.$el === card);\n    if (owners.length > 1) throw new Error(\"\u5019\u9009\u5361\u7247\u5BF9\u5E94\u591A\u4E2A\u8EAB\u4EFD\u7EC4\u4EF6\uFF1B\u505C\u6B62\u64CD\u4F5C\u3002\");\n    return owners[0] ?? null;\n  };\n  const candidateId = card => {\n    const id = candidateComponent(card)?.$props?.geekInfo?.encryptGeekId;\n    return typeof id === \"string\" ? id.trim() : \"\";\n  };\n\n  const topWindow = window.top;\n  if (topWindow.location.origin !== \"https://www.zhipin.com\" || topWindow.location.pathname.replace(/\\/+$/, \"\") !== \"/web/chat/interaction\") throw new Error(\"\u4E3B\u9875\u9762\u5DF2\u79BB\u5F00\u6536\u85CF\u5165\u53E3\uFF1B\u505C\u6B62\u8BFB\u53D6\u3002\");\n  const visible = el => {\n    const rect = el.getBoundingClientRect();\n    if (rect.width <= 0 || rect.height <= 0) return false;\n    for (let node = el; node; node = node.parentElement) {\n      const style = topWindow.getComputedStyle(node);\n      if (style.display === \"none\" || style.visibility === \"hidden\" || Number(style.opacity) === 0) return false;\n    }\n    return true;\n  };\n  const frames = Array.from(topWindow.document.querySelectorAll('iframe[name=\"interactionFrame\"]')).filter(visible);\n  if (frames.length !== 1 || frames[0].contentDocument !== document) throw new Error(\"\u5F53\u524D\u6536\u85CF frame \u7ED1\u5B9A\u5DF2\u53D8\u5316\uFF1B\u505C\u6B62\u8BFB\u53D6\u3002\");\n  if (!document.querySelector('li.tab-item[title=\"\u6536\u85CF\u725B\u4EBA\"].curr')) return { ready: false };\n  const view = document.querySelector(\".list-wrap.card-list-wrap\")?.__vue__?.$props;\n  const pageList = document.querySelector(\".card-list\")?.__vue__?.$props?.pageList;\n  if (!view || !Array.isArray(pageList)) return { ready: false };\n  if (view.error !== false) throw new Error(\"\u5E73\u53F0\u6536\u85CF\u5217\u8868\u52A0\u8F7D\u51FA\u9519\uFF1B\u672A\u8BFB\u53D6\u6210\u529F\u3002\");\n  if (view.loading !== false) return { ready: false };\n  if (typeof view.finished !== \"boolean\") throw new Error(\"\u65E0\u6CD5\u8BC6\u522B\u6536\u85CF\u5217\u8868\u52A0\u8F7D\u72B6\u6001\u3002\");\n  const cards = Array.from(document.querySelectorAll(\".candidate-card-wrap\"));\n  const components = cards.map(candidateComponent);\n  if (components.some(component => !component) || cards.some(card => !candidateId(card))) return { ready: false };\n  if (components.some(component => component.$props.status !== 9)) throw new Error(\"\u5F53\u524D\u5217\u8868\u5E76\u975E\u6536\u85CF\u725B\u4EBA\uFF1B\u505C\u6B62\u64CD\u4F5C\u3002\");\n  if (cards.length !== pageList.length) return { ready: false };\n  if (cards.length === 0 && !view.finished) return { ready: false };\n  return {\n    ready: true, finished: view.finished,\n    signature: JSON.stringify([view.finished, cards.map(card => [candidateId(card), card.textContent])]),\n  };\n})()";
export declare function validatedCandidateListSelectionScript(selection: CandidateListSelection, validateList?: boolean): string;
export declare function isBossChatRecommendUrl(url: string): boolean;
export declare function getCandidateListFrame(page: Page, source: CandidateListSource): Promise<Frame>;
export declare function selectRecommendJob(frame: Frame, keyword: string): Promise<string>;
export declare function ensureInRecommendPage(page: Page): Promise<Frame>;
/**
 * 供 `preview` 使用：不导航；若当前主页面不在推荐页或未就绪推荐 iframe，直接抛错。
 */
export declare function assertRecommendPageReady(page: Page, actionName: string): Promise<Frame>;
export declare function assertRecommendPageReadyForPreview(page: Page): Promise<Frame>;
/**
 * 滚动推荐列表直到平台标记 finished 或到达 targetCount。
 * 每次滚动后都要求 DOM 卡片数增长或 loading 结束；连续无增长直接报错，不假装读到全部。
 */
export declare function loadAllRecommendCards(frame: Frame, targetCount?: number): Promise<number>;
/** 推荐结果的客户端筛选；index 始终保留平台列表里的原始序号。 */
export declare function filterRecommendCandidates(candidates: RecommendCandidate[], options: RecommendListOptions): RecommendCandidate[];
export declare function readRecommendList(frame: Frame, source?: CandidateListSource): Promise<RecommendCandidate[]>;
export declare function renderRecommendList(candidates: RecommendCandidate[]): string;
export declare function clickGreet(frame: Frame, target: string): Promise<{
    message: string;
}>;
/** 按平台 encryptGeekId 定位并点击“打招呼”，避免同名候选人点错。 */
export declare function clickGreetById(frame: Frame, geekId: string): Promise<{
    message: string;
    name: string;
}>;
export declare function markGreetProduced(before: RecommendCandidate[], after: RecommendCandidate[]): void;
export declare function openRecommendResumePreview(frame: Frame, target: string, index?: number): Promise<{
    name: string;
    index: number;
}>;
export declare function openCandidateListResumeDetail(frame: Frame, target: string, index?: number, source?: CandidateListSource): Promise<CandidateListSelection>;
export declare function runRecommend(jobKeyword?: string, options?: RecommendListOptions): Promise<string>;
export declare function runRecommendStructured(jobKeyword?: string, options?: RecommendListOptions): Promise<RecommendCommandResult>;
//# sourceMappingURL=recommend.d.ts.map