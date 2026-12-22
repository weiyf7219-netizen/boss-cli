import type { Frame, Page } from 'puppeteer-core';
export type VueSearchSalaryRange = {
    low: number;
    high: number;
};
export type VueSearchFilterInput = {
    degree: string;
    degreeRange: string;
    exp: string;
    expRange: string;
    age: string;
    ageRange: string;
    active: string;
    gender: string;
    salary: VueSearchSalaryRange | null;
    viewed14d: boolean;
};
export type VueSearchFilterPlan = {
    params: {
        degree: [number, number];
        experience: [number, number];
        salary: [number, number];
        age: [number, number];
        gender: number;
        activeness: number;
        viewResume: number;
    };
    display: {
        degree: string;
        exp: string;
        age: string;
        others: string[];
    };
};
/**
 * 把本轮筛选值映射成页面 `params$` 需要的值 + 结果回显文案。
 * 返回 `null` 表示该组合暂不走 Vue 直控（例如经验预设档位、院校/求职状态/跳槽频率/专业），
 * 调用方应回退到原有 DOM 流程。
 */
export declare function planVueSearchFilters(input: VueSearchFilterInput): VueSearchFilterPlan | null;
/** 最终请求里必须回显的筛选参数（字符串形式，直接和 URL query 比对）。 */
export declare function buildVueSearchEchoExpectations(plan: VueSearchFilterPlan): Record<string, string>;
export declare function describeVueEchoMismatches(expected: Record<string, string>, actual: Record<string, string | undefined>): string[];
export type VueSearchJobPick = {
    available: boolean;
    ok?: boolean;
    label?: string;
    id?: string;
    cityCode?: number;
    cityName?: string;
    reason?: 'ambiguous' | 'not_found';
    availableJobs?: string[];
};
/** 按 `onlineJobList` 选岗位；keyword 为空切「不限职位」。 */
export declare function selectVueSearchJob(page: Page, frame: Frame, keyword: string): Promise<VueSearchJobPick>;
export type VueSearchCityPick = {
    available: boolean;
    ok: boolean;
    used: boolean;
    label?: string;
    code?: number;
    reason?: 'no_city_code' | 'no_exact';
};
/** 用 `SearchPart.checkCity({code,name})` 设城市；拿不到 cityCode 时让调用方回退 DOM 城市联想。 */
export declare function selectVueSearchCity(page: Page, frame: Frame, city: string, jobHint?: {
    cityCode?: number;
    cityName?: string;
}): Promise<VueSearchCityPick>;
export type VueSearchApplyResult = {
    available: boolean;
    ids: string[];
};
/** 一次性写入筛选字段 + 关键词并发起第 1 页搜索（只发 1 个 geeks.json 请求）。 */
export declare function applyVueSearchFiltersAndKeyword(page: Page, frame: Frame, plan: VueSearchFilterPlan, options: {
    keyword: string;
    jobId: string;
    cityCode?: number | null;
}): Promise<VueSearchApplyResult>;
export type VueSearchParamsSnapshot = {
    jobId: string;
    jobLabel: string;
    keywords: string;
    city: number;
    cityName: string;
    degree: number[];
    experience: number[];
    salary: number[];
    age: number[];
    gender: number;
    activeness: number;
    viewResume: number;
    page: number;
    listPage: number;
    dataLen: number;
    loading: boolean;
};
export declare function readVueSearchParams(frame: Frame): Promise<VueSearchParamsSnapshot | null>;
export type VueNextPageResult = {
    available: boolean;
    ids: string[];
};
/** 调 `window.searchVue.nextPage()` 加载下一页，返回该页响应新增的候选人 ID。 */
export declare function loadNextVueSearchPage(page: Page, frame: Frame, expected: {
    keyword: string;
    jobId: string;
    page: number;
}): Promise<VueNextPageResult>;
//# sourceMappingURL=normal_search_vue.d.ts.map