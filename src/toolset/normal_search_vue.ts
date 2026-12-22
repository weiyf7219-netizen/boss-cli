import type { Frame, HTTPRequest, HTTPResponse, Page } from 'puppeteer-core';

/**
 * BOSS 常规搜索页的 Vue 直控驱动。
 *
 * 页面（/web/chat/search 里的 searchFrame iframe）是 Vue 2，筛选状态挂在组件共享的
 * 响应式 `params$` 上；所有筛选控件通过 `d.J.setParam(...)` 改它并**立刻发一次请求**。
 * 实测：
 *  - 直接改 `params$` 的字段不会发请求；随后 `SearchPart.searchText = kw; SearchPart.search()`
 *    只发 1 个 geeks.json 请求，且带上全部改过的筛选值；
 *  - 连调多个筛选控件的 setter 会连发多个请求，还可能触发平台「数据加载异常」；
 *  - `params$.jobId/city` 会被 `SearchPart` 内部状态覆盖，岗位/城市必须走
 *    `selectJob(job)` / `checkCity({code,name})`；
 *  - `params$.page` 也会被覆盖，翻页必须走 `window.searchVue.nextPage()`。
 *
 * 本模块只做「页面内调用平台自己的方法」，不直接请求平台接口；找不到 Vue 驱动时
 * 返回 `{ available: false }`，由调用方回退到原有 DOM 流程。
 */

const GEEKS_ORIGIN = 'https://www.zhipin.com';
const GEEKS_PATH = '/wapi/zpitem/web/boss/search/geeks.json';
const VUE_RESPONSE_TIMEOUT_MS = 18_000;

export type VueSearchSalaryRange = { low: number; high: number };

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

const DEGREE_SLIDER_LABELS = [
  '初中及以下',
  '中专/中技',
  '高中',
  '大专',
  '本科',
  '硕士',
  '博士',
] as const;
/** 与页面 DegreeCommon.valueList[1..7] 对齐：209/208/206/202/203/204/205。 */
const DEGREE_SLIDER_CODES = [209, 208, 206, 202, 203, 204, 205] as const;

const DEGREE_PRESETS: Record<string, { codes: [number, number]; label: string }> = {
  '不限': { codes: [201, 201], label: '' },
  '本科及以上': { codes: [203, 201], label: '本科及以上' },
  '硕士及以上': { codes: [204, 201], label: '硕士及以上' },
  '博士': { codes: [205, 205], label: '博士' },
};

const AGE_PRESETS: Record<string, { range: [number, number]; label: string }> = {
  '不限': { range: [-1, -1], label: '' },
  '20-25': { range: [20, 25], label: '20-25' },
  '25-30': { range: [25, 30], label: '25-30' },
  '30-35': { range: [30, 35], label: '30-35' },
  '35-40': { range: [35, 40], label: '35-40' },
  '40-50': { range: [40, 50], label: '40-50' },
  '50以上': { range: [50, -1], label: '50以上' },
};

const ACTIVE_CODES: Record<string, number> = {
  '不限': 0,
  '刚刚活跃': 1,
  '今日活跃': 2,
  '3日内活跃': 3,
  '近一周活跃': 4,
  '近一个月活跃': 5,
};

const GENDER_CODES: Record<string, number> = {
  '': -1,
  '不限': -1,
  '男': 1,
  '女': 0,
};

const AGE_PLUS_VALUE = 10000;
const EXP_SLIDER_STOPS = 12;

function splitRange(raw: string): { min: string; max: string } {
  const parts = raw
    .trim()
    .split(/[-－~～]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length !== 2) {
    throw new Error(`区间要写成「下限-上限」两段，收到「${raw}」。`);
  }
  return { min: parts[0]!, max: parts[1]! };
}

function degreeTokenToIndex(token: string): number {
  const t = token.trim();
  const i = (DEGREE_SLIDER_LABELS as readonly string[]).indexOf(t);
  if (i < 0) {
    throw new Error(`学历区间只认：${DEGREE_SLIDER_LABELS.join('｜')}，收到「${token}」。`);
  }
  return i + 1;
}

function degreeSliderLabel(index: number): string {
  return DEGREE_SLIDER_LABELS[index - 1] ?? `第${index}档`;
}

function expTokenToIndex(token: string): number {
  const t = token.trim();
  if (t === '应届' || t === '在校' || t === '在校/应届' || t === '0') {
    return 1;
  }
  if (t === '10+' || t === '10以上' || t === '10年以上') {
    return EXP_SLIDER_STOPS;
  }
  const years = Number(t.replace(/年$/, ''));
  if (!Number.isInteger(years) || years < 1 || years > 10) {
    throw new Error(`经验区间只认「应届」、1-10 的整数年、或「10+」，收到「${token}」。`);
  }
  return years + 1;
}

function expIndexToValue(index: number): number {
  return index === 1 ? -3 : index - 1;
}

function expSliderLabel(index: number): string {
  if (index === 1) return '在校/应届';
  if (index === EXP_SLIDER_STOPS) return '10年以上';
  return `${index - 1}年`;
}

function ageTokenInfo(token: string): { value: number; label: string } {
  const t = token.trim();
  if (t === '46+' || t === '46以上' || t === '46岁+') {
    return { value: AGE_PLUS_VALUE, label: '46岁+' };
  }
  const age = Number(t.replace(/岁$/, ''));
  if (!Number.isInteger(age) || age < 16 || age > 46) {
    throw new Error(`年龄区间只认 16-46 的整数、或「46+」，收到「${token}」。`);
  }
  return { value: age, label: `${age}岁` };
}

function salaryLabel(value: number): string {
  return value === -1 ? '不限' : `${value}K`;
}

/**
 * 把本轮筛选值映射成页面 `params$` 需要的值 + 结果回显文案。
 * 返回 `null` 表示该组合暂不走 Vue 直控（例如经验预设档位、院校/求职状态/跳槽频率/专业），
 * 调用方应回退到原有 DOM 流程。
 */
export function planVueSearchFilters(input: VueSearchFilterInput): VueSearchFilterPlan | null {
  // 学历
  let degree: [number, number] = [201, 201];
  let degreeDisplay = '';
  if (input.degreeRange) {
    const { min, max } = splitRange(input.degreeRange);
    const minIndex = degreeTokenToIndex(min);
    const maxIndex = degreeTokenToIndex(max);
    if (minIndex > maxIndex) {
      throw new Error(
        `学历区间的下限「${degreeSliderLabel(minIndex)}」比上限「${degreeSliderLabel(maxIndex)}」还大。`,
      );
    }
    degree = [DEGREE_SLIDER_CODES[minIndex - 1]!, DEGREE_SLIDER_CODES[maxIndex - 1]!];
    degreeDisplay = `${degreeSliderLabel(minIndex)}-${degreeSliderLabel(maxIndex)}（自定义）`;
  } else if (input.degree) {
    const preset = DEGREE_PRESETS[input.degree.trim()];
    if (!preset) return null;
    degree = [...preset.codes] as [number, number];
    degreeDisplay = preset.label;
  }

  // 经验（预设档位仍在 DOM 流程里，Vue 路径只支持不限 / 自定义区间）
  let experience: [number, number] = [-1, -1];
  let expDisplay = '';
  if (input.expRange) {
    const { min, max } = splitRange(input.expRange);
    const minIndex = expTokenToIndex(min);
    const maxIndex = expTokenToIndex(max);
    if (minIndex > maxIndex) {
      throw new Error(
        `经验区间的下限「${expSliderLabel(minIndex)}」比上限「${expSliderLabel(maxIndex)}」还大。`,
      );
    }
    experience = [expIndexToValue(minIndex), expIndexToValue(maxIndex)];
    expDisplay = `${expSliderLabel(minIndex)}-${expSliderLabel(maxIndex)}（自定义）`;
  } else if (input.exp && input.exp.trim() !== '不限') {
    return null;
  }

  // 年龄
  let age: [number, number] = [-1, -1];
  let ageDisplay = '';
  if (input.ageRange) {
    const { min, max } = splitRange(input.ageRange);
    const minInfo = ageTokenInfo(min);
    const maxInfo = ageTokenInfo(max);
    if (minInfo.value !== AGE_PLUS_VALUE && maxInfo.value !== AGE_PLUS_VALUE && minInfo.value > maxInfo.value) {
      throw new Error(`年龄区间的下限「${minInfo.label}」比上限「${maxInfo.label}」还大。`);
    }
    age = [minInfo.value, maxInfo.value];
    ageDisplay = `${minInfo.label}-${maxInfo.label}（自定义）`;
  } else if (input.age) {
    const preset = AGE_PRESETS[input.age.trim()];
    if (!preset) return null;
    age = [...preset.range] as [number, number];
    ageDisplay = preset.label;
  }

  // 活跃度
  let activeness = 0;
  if (input.active) {
    const code = ACTIVE_CODES[input.active.trim()];
    if (code === undefined) return null;
    activeness = code;
  }

  // 性别
  const gender = GENDER_CODES[input.gender.trim()];
  if (gender === undefined) return null;

  // 薪资
  const salary: [number, number] = input.salary
    ? [input.salary.low, input.salary.high]
    : [-1, -1];

  const others: string[] = [];
  if (input.gender.trim() && input.gender.trim() !== '不限') {
    others.push(`性别：${input.gender.trim()}`);
  }
  if (input.active.trim() && input.active.trim() !== '不限') {
    others.push(`牛人活跃度：${input.active.trim()}`);
  }
  if (input.salary) {
    others.push(`薪资：${salaryLabel(input.salary.low)}-${salaryLabel(input.salary.high)}`);
  }

  return {
    params: {
      degree,
      experience,
      salary,
      age,
      gender,
      activeness,
      viewResume: input.viewed14d ? 1 : 0,
    },
    display: {
      degree: degreeDisplay,
      exp: expDisplay,
      age: ageDisplay,
      others,
    },
  };
}

/** 最终请求里必须回显的筛选参数（字符串形式，直接和 URL query 比对）。 */
export function buildVueSearchEchoExpectations(plan: VueSearchFilterPlan): Record<string, string> {
  const { params } = plan;
  return {
    degree: params.degree.join(','),
    experience: params.experience.join(','),
    salary: params.salary.join(','),
    age: params.age.join(','),
    gender: String(params.gender),
    activeness: String(params.activeness),
    viewResume: String(params.viewResume),
  };
}

export function describeVueEchoMismatches(
  expected: Record<string, string>,
  actual: Record<string, string | undefined>,
): string[] {
  const out: string[] = [];
  for (const [key, want] of Object.entries(expected)) {
    const got = actual[key];
    if (got === undefined || got !== want) {
      out.push(`${key} 期望「${want}」实际「${got === undefined ? '（缺失）' : got}」`);
    }
  }
  return out;
}

const DRIVER_LOOKUP_JS = `
  const sv = window.searchVue;
  let driver = null;
  if (sv && sv.$root) {
    const all = [];
    const walk = (vm) => {
      if (!vm) return;
      all.push(vm);
      for (const child of (vm.$children || [])) walk(child);
    };
    walk(sv.$root);
    const sp = all.find((vm) => vm.$options && vm.$options.methods
      && typeof vm.$options.methods.selectJob === "function"
      && Array.isArray(vm.onlineJobList));
    const expVm = all.find((vm) => vm.$options && vm.$options.methods
      && typeof vm.$options.methods.handleCustomParams === "function")
      || all.find((vm) => vm.params$ && typeof vm.params$ === "object");
    if (sp && expVm && expVm.params$ && typeof expVm.params$ === "object") {
      driver = { sv, sp, params: expVm.params$ };
    }
  }
`;

type GeeksPayload = {
  code?: unknown;
  zpData?: {
    page?: unknown;
    geeks?: Array<{ geekCard?: { encryptGeekId?: unknown } }>;
  };
};

function isGeeksRequest(request: HTTPRequest, frame: Frame): URLSearchParams | null {
  if (request.frame() !== frame) return null;
  const url = new URL(request.url());
  if (url.origin !== GEEKS_ORIGIN || url.pathname !== GEEKS_PATH) return null;
  return url.searchParams;
}

async function withGeeksResponse<T>(
  page: Page,
  frame: Frame,
  predicate: (params: URLSearchParams) => boolean,
  action: () => Promise<T>,
  shouldWait: (result: T) => boolean,
  timeoutMs = VUE_RESPONSE_TIMEOUT_MS,
): Promise<{ result: T; payload?: GeeksPayload; params?: URLSearchParams }> {
  const pending = new Set<HTTPRequest>();
  let resolveResponse!: (value: { response: HTTPResponse; params: URLSearchParams }) => void;
  let rejectResponse!: (error: Error) => void;
  const responsePromise = new Promise<{ response: HTTPResponse; params: URLSearchParams }>((resolve, reject) => {
    resolveResponse = resolve;
    rejectResponse = reject;
  });
  responsePromise.catch(() => { /* 不等待响应时避免未处理拒绝 */ });
  const onRequest = (request: HTTPRequest) => {
    const params = isGeeksRequest(request, frame);
    if (params && predicate(params)) pending.add(request);
  };
  const onResponse = (response: HTTPResponse) => {
    const request = response.request();
    if (!pending.has(request)) return;
    const params = isGeeksRequest(request, frame);
    if (params) {
      pending.delete(request);
      resolveResponse({ response, params });
    }
  };
  page.on('request', onRequest);
  page.on('response', onResponse);
  const timeout = setTimeout(() => rejectResponse(new Error('没有等到与本次搜索操作绑定的结果响应；停止操作。')), timeoutMs);
  try {
    const result = await action();
    if (!shouldWait(result)) {
      return { result };
    }
    const { response, params } = await responsePromise;
    if (response.status() < 200 || response.status() >= 300) {
      throw new Error(`搜索结果 HTTP ${response.status()}；停止操作。`);
    }
    let payload: GeeksPayload;
    try {
      payload = await response.json() as GeeksPayload;
    } catch (error) {
      throw new Error(`搜索结果响应解析失败：${error instanceof Error ? error.message : String(error)}；停止操作。`);
    }
    return { result, payload, params };
  } finally {
    clearTimeout(timeout);
    page.off('request', onRequest);
    page.off('response', onResponse);
  }
}

function assertPayloadOk(payload: GeeksPayload | undefined, context: string): void {
  if (!payload || payload.code !== 0 || !payload.zpData) {
    throw new Error(`${context}业务状态或数据结构异常（code=${payload?.code}）。`);
  }
}

function extractPageIds(payload: GeeksPayload, expectedPage: number, context: string): string[] {
  const ids = (payload.zpData?.geeks ?? []).map((geek) => geek?.geekCard?.encryptGeekId);
  const responsePage = Number(payload.zpData?.page);
  if (payload.code !== 0 || !Array.isArray(payload.zpData?.geeks) || responsePage !== expectedPage) {
    throw new Error(`${context}业务状态或数据结构异常（code=${payload.code}）。`);
  }
  if (ids.some((id) => typeof id !== 'string' || !id.trim()) || new Set(ids).size !== ids.length) {
    throw new Error(`${context}缺少唯一候选人ID。`);
  }
  return ids as string[];
}

type VueJobInfo = {
  jid: string;
  jobName: string;
  cityCode?: number;
  cityName?: string;
};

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
export async function selectVueSearchJob(page: Page, frame: Frame, keyword: string): Promise<VueSearchJobPick> {
  const kw = keyword.trim();
  const listed = (await frame.evaluate(`(() => {
    ${DRIVER_LOOKUP_JS}
    if (!driver) return { available: false };
    const jobs = (driver.sp.onlineJobList || []).map((job) => ({
      jid: String(job.jid ?? ""),
      jobName: String(job.jobName ?? "").replace(/\\s+/g, " ").trim(),
      cityCode: Number(job.cityCode),
      cityName: String(job.cityName ?? "").trim(),
    })).filter((job) => job.jid && job.jobName);
    return { available: true, jobs };
  })()`)) as { available: boolean; jobs?: VueJobInfo[] };
  if (!listed.available) return { available: false };
  const jobs = listed.jobs ?? [];
  if (kw && jobs.length === 0) return { available: false };

  let target: VueJobInfo | null = null;
  if (kw) {
    const norm = (value: string) => value.replace(/\s+/g, '').trim().toLowerCase();
    const matches = jobs.filter((job) => norm(job.jobName).includes(norm(kw)));
    if (matches.length > 1) {
      return { available: true, ok: false, reason: 'ambiguous', availableJobs: matches.map((job) => job.jobName) };
    }
    if (matches.length === 0) {
      return { available: true, ok: false, reason: 'not_found', availableJobs: jobs.map((job) => job.jobName) };
    }
    target = matches[0]!;
  }
  const targetJid = target ? target.jid : '';
  const label = target ? target.jobName : '不限职位';
  const { payload } = await withGeeksResponse(
    page,
    frame,
    (params) => (params.get('jobId') ?? '') === targetJid
      && (params.get('keywords') ?? '') === ''
      && params.get('page') === '1',
    () => frame.evaluate(`(() => {
      ${DRIVER_LOOKUP_JS}
      if (!driver) return { available: false };
      const targetJid = ${JSON.stringify(targetJid)};
      const job = targetJid
        ? (driver.sp.onlineJobList || []).find((item) => String(item.jid) === targetJid)
        : undefined;
      if (targetJid && !job) throw new Error("岗位已不在当前岗位列表：" + targetJid);
      driver.sp.selectJob(job);
      return { available: true };
    })()`) as Promise<{ available: boolean }>,
    (result) => result.available,
  );
  assertPayloadOk(payload, '切换搜索岗位结果');
  return {
    available: true,
    ok: true,
    label,
    id: targetJid,
    cityCode: target?.cityCode,
    cityName: target?.cityName,
  };
}

export type VueSearchCityPick = {
  available: boolean;
  ok: boolean;
  used: boolean;
  label?: string;
  code?: number;
  reason?: 'no_city_code' | 'no_exact';
};

/** 用 `SearchPart.checkCity({code,name})` 设城市；拿不到 cityCode 时让调用方回退 DOM 城市联想。 */
export async function selectVueSearchCity(
  page: Page,
  frame: Frame,
  city: string,
  jobHint?: { cityCode?: number; cityName?: string },
): Promise<VueSearchCityPick> {
  const target = city.trim();
  if (!target) {
    return { available: true, ok: true, used: false, reason: 'no_exact' };
  }
  const current = (await frame.evaluate(`(() => {
    ${DRIVER_LOOKUP_JS}
    if (!driver) return { available: false };
    return {
      available: true,
      cityName: String(driver.params.cityName ?? "").trim(),
      city: Number(driver.params.city),
    };
  })()`)) as { available: boolean; cityName?: string; city?: number };
  if (!current.available) return { available: false, ok: false, used: false };
  const norm = (value: string) => value.replace(/\s+/g, '').trim();
  if (current.cityName && norm(current.cityName) === norm(target)) {
    return { available: true, ok: true, used: false, label: current.cityName, code: current.city };
  }
  const hintCode = Number(jobHint?.cityCode);
  const hintName = String(jobHint?.cityName ?? '').trim();
  if (!Number.isFinite(hintCode) || hintCode <= 0 || !hintName || norm(hintName) !== norm(target)) {
    return { available: true, ok: false, used: false, reason: 'no_city_code' };
  }
  const { payload } = await withGeeksResponse(
    page,
    frame,
    (params) => params.get('city') === String(hintCode) && params.get('page') === '1',
    () => frame.evaluate(`(() => {
      ${DRIVER_LOOKUP_JS}
      if (!driver) return { available: false };
      driver.sp.checkCity({ code: ${JSON.stringify(hintCode)}, name: ${JSON.stringify(hintName)} });
      return { available: true };
    })()`) as Promise<{ available: boolean }>,
    (result) => result.available,
  );
  assertPayloadOk(payload, '切换搜索城市结果');
  return { available: true, ok: true, used: true, label: hintName, code: hintCode };
}

export type VueSearchApplyResult = {
  available: boolean;
  ids: string[];
};

/** 一次性写入筛选字段 + 关键词并发起第 1 页搜索（只发 1 个 geeks.json 请求）。 */
export async function applyVueSearchFiltersAndKeyword(
  page: Page,
  frame: Frame,
  plan: VueSearchFilterPlan,
  options: { keyword: string; jobId: string; cityCode?: number | null },
): Promise<VueSearchApplyResult> {
  const { keyword, jobId } = options;
  const patch = {
    ...plan.params,
    exchangeResume: 0,
    switchFreq: 0,
    manageExperience: 0,
    geekJobRequirements: [0],
    schoolLevel: [-1],
    applyStatus: [-1],
    majorCodes: '',
    certificates: '',
    certificateNames: '',
    firstDegree: 0,
    tag: '',
    source: 1,
    page: 1,
  };
  const expectedEcho: Record<string, string> = {
    ...buildVueSearchEchoExpectations(plan),
    keywords: keyword,
    jobId: jobId || '',
    page: '1',
  };
  if (options.cityCode !== undefined && options.cityCode !== null) {
    expectedEcho.city = String(options.cityCode);
  }
  const { payload, params } = await withGeeksResponse(
    page,
    frame,
    (requestParams) => requestParams.get('keywords') === keyword
      && (requestParams.get('jobId') ?? '') === (jobId || '')
      && requestParams.get('page') === '1'
      && requestParams.get('gender') === String(plan.params.gender),
    () => frame.evaluate(`(() => {
      ${DRIVER_LOOKUP_JS}
      if (!driver) return { available: false };
      const p = driver.params;
      const patch = ${JSON.stringify(patch)};
      for (const key of Object.keys(patch)) p[key] = patch[key];
      let filterParams = {};
      try {
        const parsed = JSON.parse(String(p.filterParams || "{}"));
        filterParams = parsed && typeof parsed === "object" ? parsed : {};
      } catch { filterParams = {}; }
      delete filterParams.experienceV2;
      if (!filterParams.region) {
        filterParams.region = { cityCode: p.city, cityName: p.cityName, areas: [] };
      }
      p.filterParams = JSON.stringify(filterParams);
      driver.sp.searchText = ${JSON.stringify(keyword)};
      driver.sp.search();
      return { available: true };
    })()`) as Promise<{ available: boolean }>,
    (result) => result.available,
  );
  if (!params) return { available: false, ids: [] };
  const actual: Record<string, string | undefined> = {};
  for (const key of Object.keys(expectedEcho)) {
    actual[key] = params.get(key) ?? '';
  }
  const mismatches = describeVueEchoMismatches(expectedEcho, actual);
  if (mismatches.length > 0) {
    throw new Error(`搜索请求参数未按预期生效：${mismatches.join('；')}；停止搜索。`);
  }
  const ids = extractPageIds(payload as GeeksPayload, 1, '搜索结果');
  return { available: true, ids };
}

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

export async function readVueSearchParams(frame: Frame): Promise<VueSearchParamsSnapshot | null> {
  const snapshot = (await frame.evaluate(`(() => {
    ${DRIVER_LOOKUP_JS}
    if (!driver) return null;
    const p = driver.params;
    const toNumArray = (value) => {
      if (Array.isArray(value)) return value.map((item) => Number(item));
      if (typeof value === "string" && value.trim()) return value.split(",").map((item) => Number(item.trim()));
      return [];
    };
    const jobId = p.jobId == null ? "" : String(p.jobId);
    const job = jobId ? (driver.sp.onlineJobList || []).find((item) => String(item.jid) === jobId) : null;
    return {
      jobId,
      jobLabel: jobId ? String(job && job.jobName || "") : "不限职位",
      keywords: String(p.keywords ?? "").trim(),
      city: Number(p.city),
      cityName: String(p.cityName ?? "").trim(),
      degree: toNumArray(p.degree),
      experience: toNumArray(p.experience),
      salary: toNumArray(p.salary),
      age: toNumArray(p.age),
      gender: Number(p.gender),
      activeness: Number(p.activeness),
      viewResume: Number(p.viewResume ?? 0),
      page: Number(p.page ?? 0),
      listPage: Number(driver.sv.page ?? 0),
      dataLen: Array.isArray(driver.sv.dataList) ? driver.sv.dataList.length : -1,
      loading: !!(driver.sv.loadding$ ?? driver.sv.loadding),
    };
  })()`)) as VueSearchParamsSnapshot | null;
  return snapshot;
}

export type VueNextPageResult = {
  available: boolean;
  ids: string[];
};

/** 调 `window.searchVue.nextPage()` 加载下一页，返回该页响应新增的候选人 ID。 */
export async function loadNextVueSearchPage(
  page: Page,
  frame: Frame,
  expected: { keyword: string; jobId: string; page: number },
): Promise<VueNextPageResult> {
  try {
    await frame.waitForFunction(
      `(() => { const sv = window.searchVue; return !!sv && !sv.loadding$; })()`,
      { timeout: 5_000, polling: 100 },
    );
  } catch {
    // 继续尝试；失败时 nextPage 自己会抛错或响应超时。
  }
  const { payload } = await withGeeksResponse(
    page,
    frame,
    (params) => params.get('page') === String(expected.page)
      && (params.get('keywords') ?? '') === expected.keyword
      && (params.get('jobId') ?? '') === (expected.jobId || ''),
    () => frame.evaluate(`(() => {
      ${DRIVER_LOOKUP_JS}
      if (!driver || typeof driver.sv.nextPage !== "function") return { available: false };
      if (driver.sv.loadding$) throw new Error("当前列表仍在加载，无法翻到下一页。");
      driver.sv.nextPage();
      return { available: true };
    })()`) as Promise<{ available: boolean }>,
    (result) => result.available,
  );
  if (!payload) return { available: false, ids: [] };
  const ids = extractPageIds(payload, expected.page, `第 ${expected.page} 页结果`);
  return { available: true, ids };
}
